"""Run V2 from a natural question or the locked six-question experiment."""

import argparse
import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from copy import deepcopy
from decimal import Decimal, InvalidOperation
from pathlib import Path
from threading import Condition, Lock
from time import perf_counter
from uuid import uuid4

import httpx
from dotenv import dotenv_values
from vietnamese_financial_multi_agent.agents.eo_v2 import EvidenceObligationAgent
from vietnamese_financial_multi_agent.core.llm_gateway import SharedLLMGateway
from vietnamese_financial_multi_agent.core.openai_adapter import (
    OPENAI_PRICING,
    OpenAIAdapter,
    OpenAISettings,
    token_cost,
)
from vietnamese_financial_multi_agent.core.runtime_assets import ensure_assets
from vietnamese_financial_multi_agent.tools.eo_v2_evidence import (
    DocumentResolver,
    EvidenceWorkspace,
)
from vietnamese_financial_multi_agent.tools.hybrid_rag import HybridRAGTool

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "artifacts/evidence"
PILOT = EVIDENCE / "OPENAI-GENERALIZATION-PILOT-01"
BACKUP = None
LIMIT = Decimal("0.10")
INPUT_PRICE = Decimal("0.00000015")
OUTPUT_PRICE = Decimal("0.00000060")
URL = "https://api.openai.com/v1"
CASES = {"VFB-SH-0105", "VFB-SH-0142", "VFB-MH-0052", "VFB-MH-0176", "VFB-NR-0048", "VFB-NR-0181"}
CODE = [
    "src/agents/eo_v2.py",
    "src/tools/eo_v2_evidence.py",
    "scripts/run_agent_v2.py",
    "src/agents/NR_FORMULA_GUIDE.md",
    "src/agents/MH_EVIDENCE_GUIDE.md",
]


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def save(path, value, secret=""):
    data = json.dumps(value, ensure_ascii=False, indent=2) + "\n"
    if secret and secret in data:
        raise ValueError("credential_detected_in_trace")
    with path.open("x", encoding="utf-8") as stream:
        stream.write(data)


def git(*args):
    if not (ROOT / ".git").exists():
        return "source-install"
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def runtime():
    return {
        str(path.relative_to(ROOT)): sha(path)
        for path in sorted((ROOT / "src").rglob("*.py"))
        if path.relative_to(ROOT).as_posix() not in CODE
    }


def load_selected():
    original = read(PILOT / "selection.json")
    selected = [
        {key: row[key] for key in ("id", "type", "question")}
        for row in original["selected"]
        if row["id"] in CASES
    ]
    assert len(selected) == 6 and {row["id"] for row in selected} == CASES
    assert all(sum(row["type"] == kind for row in selected) == 2 for kind in ("SH", "MH", "NR"))
    return selected


def assets(root):
    os.environ.update(
        RAG_PROJECTION_ROOT=str(root / "artifacts/evidence/RAG-CHUNK-01/run-02"),
        RAG_INDEX_ROOT=str(root / "artifacts/evidence/RAG-HYBRID-01/index-01"),
        RAG_MODEL_CACHE=str(root / "artifacts/models/huggingface"),
        HF_HUB_OFFLINE="1",
    )


class Budget:
    def __init__(
        self, limit=LIMIT, rates=(INPUT_PRICE, INPUT_PRICE / 2, OUTPUT_PRICE), *, before_send=None
    ):
        self.before_send = before_send
        self.rates = rates
        self.unknown_pricing = rates is None
        self.limit = limit
        self.lock = Lock()
        self.condition = Condition(self.lock)
        self.total = Decimal("0")
        self.unknown_usage_bound = Decimal("0")
        self.reserved = Decimal("0")
        self.stop = None

    def reserve(self, data, limit):
        # Count each UTF-8 byte plus framing as a conservative upper bound on input tokens.
        maximum = Decimal("0")
        if self.rates:
            input_price = self.rates[3] if len(self.rates) == 4 else self.rates[0]
            maximum = (len(data) + 1024) * input_price + limit * self.rates[2]
        with self.condition:
            while (
                not self.stop
                and self.reserved
                and self.total + self.unknown_usage_bound + maximum
                <= self.limit
                < self.total + self.unknown_usage_bound + self.reserved + maximum
            ):
                self.condition.wait()
            if (
                self.stop
                or self.total + self.unknown_usage_bound + self.reserved + maximum > self.limit
            ):
                self.stop = self.stop or "budget_limit"
                raise httpx.RequestError(self.stop)
            self.reserved += maximum
        return maximum

    def finish(self, maximum, usage, status, *, dispatched=True):
        with self.condition:
            self.reserved -= maximum
            self.condition.notify_all()
            if self.before_send is not None and not dispatched:
                return None
            if usage and "prompt_tokens" in usage and "completion_tokens" in usage:
                if self.rates is None:
                    return None
                actual = token_cost(usage, self.rates)
                self.total += actual
                return str(actual)
            if self.before_send is not None:
                # A dispatched Cloud call with unclear billing must never be replayed.
                self.stop = self.stop or "unknown_usage"
            if self.before_send is not None or status is None or status == 200:
                self.unknown_usage_bound += maximum
        return None


def billable_usage(usage):
    if not isinstance(usage, dict):
        return False
    details = usage.get("prompt_tokens_details") or {}
    if not isinstance(details, dict):
        return False
    inputs, outputs = usage.get("prompt_tokens"), usage.get("completion_tokens")
    cached, writes = details.get("cached_tokens", 0), details.get("cache_write_tokens", 0)
    return (
        all(type(n) is int and n >= 0 for n in (inputs, outputs, cached, writes))
        and cached <= inputs
        and writes <= inputs
        and usage.get("total_tokens", inputs + outputs) == inputs + outputs
    )


@contextmanager
def recorded_gateway(settings, budget, wire, directory):
    with httpx.HTTPTransport(retries=0, trust_env=False) as transport:

        def send(request):
            body = json.loads(request.content)
            if (
                request.url != httpx.URL(settings.base_url + "/chat/completions")
                or body["model"] != settings.model
            ):
                raise httpx.RequestError("different_provider_or_model")
            reserve = budget.reserve(request.content, body["max_completion_tokens"])
            index = len(wire) + 1
            call_start = perf_counter()
            raw, parsed, status = None, None, None
            dispatched = False
            try:
                save(directory() / f"{index:02d}-request.json", body, settings.api_key)
                if budget.before_send is not None:
                    try:
                        # Revalidate after any wait for budget, including recovery calls.
                        budget.before_send()
                    except Exception:
                        with budget.lock:
                            budget.stop = "authorization_failed"
                        raise httpx.RequestError(budget.stop) from None
                    with budget.lock:
                        if budget.stop:
                            raise httpx.RequestError(budget.stop)
                dispatched = True
                raw = transport.handle_request(request)
                raw.read()
                status = raw.status_code
                if settings.api_key.encode() in raw.content:
                    raise httpx.RequestError("credential_detected_in_response")
                (directory() / f"{index:02d}-response.json").write_bytes(raw.content)
                try:
                    parsed = raw.json()
                except ValueError:
                    parsed = {}
                if status in {401, 403, 429} or (status is not None and status >= 500):
                    with budget.lock:
                        budget.stop = f"incompatible_provider_response_{status}"
                    raise httpx.RequestError(budget.stop)
                return raw
            finally:
                if not isinstance(parsed, dict):
                    parsed = {}
                usage = parsed.get("usage")
                if budget.before_send is not None and not billable_usage(usage):
                    usage = None
                cost = budget.finish(reserve, usage, status, dispatched=dispatched)
                wire.append(
                    dict(
                        index=index,
                        http_status=status,
                        model=parsed.get("model"),
                        usage=usage,
                        seconds=perf_counter() - call_start,
                        cost_usd=cost,
                    )
                )

        with httpx.Client(transport=httpx.MockTransport(send), trust_env=False) as client:
            gateway = SharedLLMGateway({"openai": OpenAIAdapter(settings, client=client)})
            yield gateway


def execute_case(
    resolver,
    row,
    out,
    settings,
    hybrid,
    budget,
    paired=False,
    formula_guide=True,
    *,
    agent_factory=EvidenceObligationAgent,
    resolve_question=None,
):
    target = out / row["id"]
    target.mkdir()
    pair_root = target
    if paired:
        target = pair_root / "shared"
        target.mkdir()
    wire = []
    started = perf_counter()
    agent = None
    try:
        sources = EvidenceWorkspace(resolver, hybrid)
        with recorded_gateway(settings, budget, wire, lambda: target) as gateway:
            if resolve_question is not None:
                original_question = row["question"]
                row = dict(row, question=resolve_question(gateway, original_question))
                row["original_question"] = original_question
            agent = agent_factory(
                gateway,
                sources,
                row["question"],
                uuid4().hex,
                row.get("filing"),
                formula_guide=formula_guide and not paired,
                model=settings.model,
            )
            if not paired:
                result = agent.run()
            else:
                agent.prepare()
                shared = agent.snapshot()
                shared.update(item=row, api=wire, seconds=perf_counter() - started)
                save(target / "result.json", shared, settings.api_key)
                # Each branch owns its mutable request-local workspace, obligations and trace.
                other = deepcopy(
                    agent, {id(gateway): gateway, id(resolver): resolver, id(hybrid): hybrid}
                )
                other.request_id = uuid4().hex
                other.formula_guide = True
                results = {}
                for label, branch in (("A", agent), ("B", other)):
                    target = pair_root / label
                    target.mkdir()
                    # The recorder holds this list for the lifetime of the shared gateway.
                    wire.clear()
                    branch_start = perf_counter()
                    try:
                        branch_result = branch.run_prepared()
                    except Exception as error:
                        branch_result = branch.snapshot()
                        detail = (
                            str(error).replace(settings.api_key, "[redacted]")
                            if settings.api_key
                            else str(error)
                        )
                        branch_result.update(
                            status="technical_failure",
                            error=type(error).__name__,
                            detail=detail,
                        )
                    branch_result.update(
                        item=row,
                        api=wire,
                        seconds=perf_counter() - branch_start,
                        branch=label,
                        shared="../shared/result.json",
                    )
                    save(target / "result.json", branch_result, settings.api_key)
                    results[label] = branch_result["status"]
                    print(
                        f"{row['id']} {label} {branch_result['status']} {len(wire)} calls",
                        flush=True,
                    )
                return results
    except Exception as error:
        result = agent.snapshot() if agent else {}
        detail = str(error)
        if settings.api_key:
            detail = detail.replace(settings.api_key, "[redacted]")
        result.update(status="technical_failure", error=type(error).__name__, detail=detail)
        print(f"{row['id']} {type(error).__name__}: {detail}", flush=True)
    result.update(item=row, api=wire, seconds=perf_counter() - started)
    for event in result.get("events", []):
        if event.get("event") == "model" and event.get("status") != "success":
            print(
                f"ERROR {row['id']} {event.get('role')}: {event.get('issue')} (raw: {target})",
                flush=True,
            )
    save(target / "result.json", result, settings.api_key)
    print(f"{row['id']} {result['status']} {len(wire)} calls {result['seconds']:.1f}s", flush=True)
    return result


def execute_group(
    rows,
    resolver,
    out,
    settings,
    budget,
    paired=False,
    formula_guide=True,
    agent_factory=EvidenceObligationAgent,
):
    hybrid = HybridRAGTool()
    try:
        for row in rows:
            if budget.stop:
                break
            execute_case(
                resolver,
                row,
                out,
                settings,
                hybrid,
                budget,
                paired,
                formula_guide,
                agent_factory=agent_factory,
            )
    finally:
        hybrid.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--pilot", action="store_true")
    mode.add_argument("--manifest", type=Path)
    mode.add_argument("--question")
    parser.add_argument("--paired-guide", action="store_true")
    parser.add_argument("--no-formula-guide", action="store_true")
    parser.add_argument("--filing")
    parser.add_argument("--metadata", type=Path)
    parser.add_argument("--assets", type=Path, default=BACKUP)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--budget", type=parse_budget, default=LIMIT)
    parser.add_argument("--workers", type=int, default=1, choices=(1, 2, 3, 4))
    parser.add_argument("--runner", "--nr-runner", choices=("classic", "langgraph", "hybrid"))
    args = parser.parse_args()
    args.runner = args.runner or ("classic" if args.paired_guide else "langgraph")
    agent_factory = EvidenceObligationAgent
    if args.runner in {"langgraph", "hybrid"}:
        if args.paired_guide:
            parser.error(
                "--paired-guide requires the classic runner; omit --runner or use --runner classic"
            )
        from vietnamese_financial_multi_agent.agents.eo_graph import EOGraphAgent, HybridAgent

        agent_factory = HybridAgent if args.runner == "hybrid" else EOGraphAgent
    if not Decimal("0") < args.budget <= Decimal("0.60"):
        parser.error("Budget must be positive and at most 0.60 USD.")
    if (args.pilot or args.manifest) and args.filing:
        parser.error("--filing is only available with --question")
    if args.paired_guide and not args.manifest:
        parser.error("--paired-guide requires --manifest")
    env = {**dotenv_values(ROOT / ".env", interpolate=False), **os.environ}
    settings = OpenAISettings.from_environment(env)
    root = args.assets.resolve() if args.assets else ensure_assets()
    metadata = select_metadata(root, args.metadata, downloaded=args.assets is None)
    corpus = root / "artifacts/evidence/VFB-IMPORT-03/full-final"
    resolver = DocumentResolver(metadata, root / "ViFinBench/refined", corpus)
    assets(root)
    probe = HybridRAGTool()
    if not probe.available:
        parser.error("Hybrid assets missing: --assets must contain the pinned index and projection")
    probe.close()
    if args.pilot or args.manifest:
        rows = (
            load_selected()
            if args.pilot
            else [
                {key: row[key] for key in ("id", "type", "question")}
                for row in read(args.manifest)["selected"]
            ]
        )
        assert 1 <= len(rows) <= 90 and len({r["id"] for r in rows}) == len(rows)
        assert all(r["type"] in ({"NR"} if args.paired_guide else {"SH", "MH", "NR"}) for r in rows)
        paths = {metadata.resolve(), corpus / "catalog-index.json"}
        for key in resolver.metadata:
            symbol, year = key.split("_")
            paths.update((corpus / key).rglob("*.json"))
            paths.update((corpus / key).rglob("*.jsonl"))
            paths.update((resolver.refined / symbol / year).glob("page_*.json"))
        for path in (Path(os.environ["RAG_INDEX_ROOT"]), Path(os.environ["RAG_PROJECTION_ROOT"])):
            paths.update(p for p in path.rglob("*") if p.is_file())
        pinned = {p: sha(p) for p in sorted(paths)}
    else:
        rows = [dict(id="qa", filing=args.filing, question=args.question)]
        pinned = {metadata.resolve(): sha(metadata.resolve())}
    default = EVIDENCE / "AGENT-V2-05-LIVE" / ("live" if args.pilot else uuid4().hex[:12])
    out = (args.output or default).resolve()
    out.mkdir(parents=True, exist_ok=False)
    print(f"Output: {out}", flush=True)
    cfg = dict(
        commit=git("rev-parse", "HEAD"),
        branch=git("branch", "--show-current"),
        model=settings.model,
        workers=args.workers,
        budget_usd=str(args.budget),
        cases=rows,
        runner=args.runner,
        paired_guide=args.paired_guide,
        formula_guide=not args.no_formula_guide,
        metadata_sha256=sha(metadata),
        source_files={
            (path.relative_to(root).as_posix() if path.is_relative_to(root) else path.name): digest
            for path, digest in pinned.items()
        },
        implementation={
            name: sha(ROOT / name)
            for name in (
                CODE
                + (["src/agents/eo_graph.py"] if args.runner != "classic" else [])
                + (
                    [
                        "src/agents/qa_v2.py",
                        "src/agents/qa_v2_contracts.py",
                        "src/agents/qa_v2_proof.py",
                        "src/evidence/paths.py",
                    ]
                    if args.runner == "hybrid"
                    else []
                )
            )
        },
        v1=runtime(),
    )
    save(out / "batch-lock.json", cfg, settings.api_key)
    rates = OPENAI_PRICING.get(settings.model) if settings.base_url == URL else None
    if rates is None:
        print(
            "WARNING: model/provider chưa có đơn giá; USD và trần USD chưa xác định, vẫn ghi token.",
            flush=True,
        )
    budget = Budget(args.budget, tuple(x / Decimal("1000000") for x in rates) if rates else None)
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        jobs = [
            executor.submit(
                execute_group,
                rows[i :: args.workers],
                resolver,
                out,
                settings,
                budget,
                args.paired_guide,
                not args.no_formula_guide,
                agent_factory,
            )
            for i in range(args.workers)
        ]
        for job in jobs:
            job.result()
    if args.question:
        result = read(out / "qa/result.json")
        print(result.get("answer") or "Chua du bang chung de tra loi.", flush=True)
        for index, citation in enumerate(result.get("citations", []), 1):
            print(f"[{index}] {citation['filing']}, trang {citation['page']}", flush=True)
    outputs = {
        p.relative_to(out).as_posix(): sha(p)
        for p in sorted(out.rglob("*.json"))
        if p.name != "batch-lock.json"
    }
    save(
        out / "completion.json",
        dict(
            stop=budget.stop,
            known_cost_usd=None if budget.unknown_pricing else str(budget.total),
            pricing_status="unknown" if budget.unknown_pricing else "known",
            unknown_usage_upper_usd=str(budget.unknown_usage_bound),
            outputs=outputs,
            v1_preserved=cfg["v1"] == runtime(),
            sources_preserved=all(sha(p) == h for p, h in pinned.items()),
            code_preserved=all(sha(ROOT / p) == h for p, h in cfg["implementation"].items()),
        ),
        settings.api_key,
    )


def select_metadata(root, explicit=None, *, downloaded=False):
    relative = "ViFinBench/benchmark/document_metadata.json"
    if explicit is not None:
        path = explicit
    else:
        path = root / relative
        if not downloaded and not path.is_file():
            path = ROOT / relative
    if not path.is_file():
        raise ValueError(f"Document metadata not found: {path}; provide a valid --metadata file.")
    return path.resolve()


def parse_budget(value):
    try:
        number = Decimal(value)
        if not number.is_finite():
            raise InvalidOperation
        return number
    except InvalidOperation:
        raise argparse.ArgumentTypeError("--budget cần số USD, ví dụ 0.05") from None


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, AssertionError) as error:
        raise SystemExit(f"CLI error: {error}") from None
