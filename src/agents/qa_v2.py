"""Requested-output QA on a request-local evidence workspace and verified ledger."""

from __future__ import annotations

import json
from decimal import DecimalException
from types import SimpleNamespace
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from ..core.llm_contracts import GenerationParameters, LLMRequest, Message, OutputSpec
from ..evidence.paths import follow
from ..tools.eo_v2_evidence import calculate, citation_key, dump, result_unit
from . import qa_v2_contracts as contracts
from .eo_v2 import EvidenceObligationAgent, display_value
from .qa_v2_proof import statement


class QAState(TypedDict, total=False):
    active: list[str]
    bound: dict[str, dict]
    round: int
    attempted: list[str]


def source_citations(sources: list[dict]) -> list[dict]:
    """Flatten source lineage without reducing a derived proof to its first operand."""
    return list(
        {citation_key(c): c for s in sources for c in s.get("citations", [s["citation"]])}.values()
    )


def citation_covers(parent: dict, child: dict) -> bool:
    """Only an identical source or its actual row/table ancestor covers a cell."""
    return all(parent[k] == child[k] for k in ["document_id", "snapshot_id", "page"]) and (
        parent["pointer"] == child["pointer"]
        or child["pointer"].startswith(parent["pointer"] + "/")
    )


class OutputExecutor:
    def __init__(self, agent: EvidenceObligationAgent):
        self.gateway, self.workspace = agent.gateway, agent.workspace
        self.question, self.request_id = agent.question, agent.request_id
        self.model = (
            agent.model
            if isinstance(agent.model, dict)
            else dict(provider="openai", model=agent.model)
        )
        self.formula_guide = agent.formula_guide
        self.resolution = agent.resolution
        self.route = ""
        self.obligations: dict[str, dict] = {}
        self.outputs: dict[str, dict] = {}
        self.requirements: dict[str, dict] = {}
        self.context: list[str] = []
        self.visible: set[str] = set()
        self.choices: dict[str, dict] = {}
        self.bindings: list[dict] = []
        self.paths: list[dict] = []
        self.proofs: dict[str, dict] = {}
        self.candidates: list[dict] = []
        self.events: list[dict] = []
        self.handoffs: list[dict] = []
        self.calls = self.recovery_rounds = self.evidence_rounds = 0
        self.complete = False
        self.evidence_before_answer: dict = {}

    def call(self, role: str, prompt: str, payload: dict, schema: dict) -> dict:
        self.calls += 1
        if role != "coordinator":
            # IDs are a tool contract, not a semantic choice made by Python.
            schema = json.loads(dump(schema))
            shown = self.reference_choices()
            refs = sorted(set(shown) | self.visible | set(self.choices))
            lookups = set(self.choices)
            for ref, view in shown.items():
                if "row" in view:
                    lookups.update(
                        f"{ref}C{i}"
                        for i in range(1, len(view["row"]) + 1)
                        if self.workspace.was_shown(f"{ref}C{i}", self.visible)
                    )
                elif "text" in view:
                    lookups.add(ref)
            identifiers = {
                "requirement": ["", *self.requirements],
                "output": list(self.outputs),
            }
            # Large source pools remain runtime-validated; avoid huge repeated enums.
            if len(refs) <= 120:
                identifiers.update(source=["", *refs], code=["", *self.choices])
            if len(lookups) <= (200 if len(refs) <= 120 else 512):
                identifiers["lookup"] = ["", *sorted(lookups)]
            if role in {"reasoning", "verification"} and payload.get("outputs"):
                identifiers["output"] = list(payload["outputs"])
                if role == "reasoning" and not any(
                    output["kind"] == "lookup" for output in payload["outputs"].values()
                ):
                    identifiers["lookup"] = [""]
            if role == "verification":
                identifiers["code"] = [
                    "",
                    *dict.fromkeys(
                        code
                        for candidate in payload.get("candidates", {}).values()
                        for code in (candidate.get("proof") or {}).get("operands", {})
                    ),
                ]

            def constrain(node):
                for key, field in node.get("properties", {}).items():
                    if key in identifiers:
                        field["enum"] = identifiers[key]
                    elif key == "sources" and len(refs) <= 120:
                        field["items"]["enum"] = refs or [""]
                    constrain(field)
                if "items" in node:
                    constrain(node["items"])

            constrain(schema)
        messages = [
            Message(role="system", content=prompt),
            Message(role="user", content=dump(payload)),
        ]
        response = self.gateway.generate(
            LLMRequest(
                contract_version="llm_gateway_v1",
                request_id=f"{self.request_id}-{self.calls}-{role}",
                model=self.model,
                messages=messages,
                generation=GenerationParameters(temperature=0, max_output_tokens=2200),
                output_spec=OutputSpec(format="json", json_schema=schema),
            )
        )
        self.events.append(
            dict(
                event="model",
                role=role,
                status=response.status,
                issue=response.error.code if response.error else None,
                model=self.model["model"],
            )
        )
        if response.status != "success":
            return {}
        result = response.output.payload
        return result

    def load_plan(self, plan: dict) -> None:
        """Preserve EO membership and requested-output identity, without semantic rewriting."""
        self.route = plan["route"]
        aliases = self.resolution["selected"] or plan["filings"]
        if not aliases or any(a not in self.resolution["options"] for a in aliases):
            raise ValueError("plan_filing_not_available")
        obligations, outputs, requirements = {}, {}, {}
        for eo in plan["obligations"]:
            if eo["id"] in obligations:
                raise ValueError("duplicate_obligation")
            obligations[eo["id"]] = eo
            for req in eo["requirements"]:
                if req["id"] in requirements and req != requirements[req["id"]]:
                    raise ValueError("duplicate_requirement")
                if any(a not in aliases for a in req["filings"]):
                    raise ValueError("requirement_filing_outside_plan")
                requirements[req["id"]] = req
            for output in eo["outputs"]:
                if output["id"] in outputs or not output["requires"]:
                    raise ValueError("duplicate_or_unconstrained_output")
                outputs[output["id"]] = dict(
                    output, eo=eo["id"], status="open", reason="", verified=None
                )
        if not 1 <= len(outputs) <= 8 or len(requirements) > 12:
            raise ValueError("plan_output_bounds")
        for eo in obligations.values():
            if any(dep not in obligations and dep not in outputs for dep in eo["depends_on"]):
                raise ValueError("unknown_obligation_dependency")
        ancestors = {}
        while len(ancestors) < len(obligations):
            ready_eos = [
                k
                for k, eo in obligations.items()
                if k not in ancestors
                and {d for d in eo["depends_on"] if d in obligations} <= ancestors.keys()
            ]
            if not ready_eos:
                raise ValueError("obligation_dependency_cycle")
            for key in ready_eos:
                deps = {d for d in obligations[key]["depends_on"] if d in obligations}
                ancestors[key] = deps | {a for dep in deps for a in ancestors[dep]}
        for eo in obligations.values():
            prior = [o for o, spec in outputs.items() if spec["eo"] in ancestors[eo["id"]]]
            # An EO may name an exact output rather than its entire owning EO.
            # Relay that reference through evidence-only ancestors as well.
            prior.extend(
                dep
                for key, ancestor in obligations.items()
                if key == eo["id"] or key in ancestors[eo["id"]]
                for dep in ancestor["depends_on"]
                if dep in outputs and dep not in obligations
            )
            for output in eo["outputs"]:
                spec = outputs[output["id"]]
                if any(r not in requirements and r not in outputs for r in spec["requires"]):
                    raise ValueError("unknown_output_requirement")
                required_outputs = [r for r in spec["requires"] if r not in requirements]
                spec["depends_on"] = list(
                    dict.fromkeys([*spec["depends_on"], *prior, *required_outputs])
                )
                if any(dep not in outputs for dep in spec["depends_on"]):
                    raise ValueError("unknown_output_dependency")
        completed: set[str] = set()
        while len(completed) < len(outputs):
            ready = {
                k
                for k, o in outputs.items()
                if k not in completed and set(o["depends_on"]) <= completed
            }
            if not ready:
                raise ValueError("output_dependency_cycle")
            for key in ready:
                spec = outputs[key]
                if any(r not in requirements for r in spec["requires"]):
                    # A prior output carries its already declared evidence roles.
                    # Resolve IDs only; never infer a formula, role or source.
                    spec["requires"] = list(
                        dict.fromkeys(
                            r
                            for ref in spec["requires"]
                            for r in ([ref] if ref in requirements else outputs[ref]["requires"])
                        )
                    )
            completed.update(ready)
        self.workspace.select(aliases)
        self.resolution["selected"] = list(aliases)
        self.obligations, self.outputs, self.requirements = obligations, outputs, requirements
        self.events.append(
            dict(event="plan", raw=plan, outputs=list(outputs), requirements=list(requirements))
        )

    def source(self, ref: str) -> dict:
        prior = next(
            (
                o["verified"]["proof"]
                for output_id, o in self.outputs.items()
                if o["status"] == "verified"
                and o["verified"].get("proof")
                and (
                    o["verified"]["proof"]["id"] == ref
                    or (
                        output_id == ref
                        and self.choices.get(ref, {}).get("derived_from", {}).get("id")
                        == o["verified"]["proof"]["id"]
                    )
                )
            ),
            None,
        )
        if prior:
            return dict(
                citation=prior["citations"][0], citations=prior["citations"], derived_proof=prior
            )
        if not self.workspace.was_shown(ref, self.visible):
            raise ValueError("source_not_shown")
        citation = self.workspace.citation(ref, self.workspace.entries)
        result = dict(citation=citation)
        base = self.workspace.base_id(ref) if hasattr(self.workspace, "base_id") else ref
        if base in self.workspace.entries:
            view = self.workspace.entries[base]["view"]
            result.update({k: view.get(k) for k in ["title", "columns", "preceding_text"]})
        if ref in self.choices:
            result["operand"] = self.choices[ref]
        return result

    def _render(self, refs: list[str], query: str, budget: int) -> bool:
        remaining = min(budget, 36_000 - sum(len(c) + 2 for c in self.context))
        changed = False
        for source in refs[:4]:
            if remaining < 450:
                break
            body, shown = self.workspace.render(source, query, min(remaining, 8000), self.visible)
            new = set(shown) - self.visible
            if not new or len(body) > remaining:
                continue
            self.context.append(body)
            self.visible.update(new)
            remaining -= len(body) + 2
            changed = True
            self.events.append(
                dict(event="context", query=query, evidence=sorted(new), chars=len(body))
            )
        return changed

    def acquire(self, actions: list[dict], budget: int) -> bool:
        changed = False
        before = sum(len(c) + 2 for c in self.context)
        for action in actions[:6]:
            query = action["query"].strip()
            if not query:
                continue
            available = budget - (sum(len(c) + 2 for c in self.context) - before)
            if available < 450:
                break
            source, entity = action.get("source", ""), action.get("entity", "")
            if source or entity:
                try:
                    bundle = follow(
                        self.workspace,
                        source,
                        entity,
                        query,
                        question=self.question,
                        visible=self.visible,
                        method="graph",
                        limit=4,
                    )
                except (ValueError, KeyError) as error:
                    self.events.append(
                        dict(event="handoff_rejected", action=action, issue=str(error))
                    )
                    continue
                refs = bundle["targets"]
                self.paths.extend(
                    dict(path, target_requirement=action.get("requirement", ""))
                    for path in bundle["paths"]
                )
                self.handoffs.append(dict(action=action, **bundle))
            else:
                alias = action.get("filing", "")
                if alias and alias not in self.workspace.active:
                    self.events.append(
                        dict(event="retrieval_rejected", action=action, issue="filing_not_selected")
                    )
                    continue
                refs = self.workspace.search(query, **(dict(alias=alias) if alias else {}))
            render_query = entity + " " + query if entity else query
            changed = self._render(list(refs), render_query, available) or changed
        return changed

    def reference_choices(self) -> dict[str, Any]:
        refs = {}
        for base, entry in self.workspace.entries.items():
            view = entry["view"]
            if "rows" in view:
                for row, values in view["rows"].items():
                    ref = base + row
                    if self.workspace.was_shown(ref, self.visible):
                        refs[ref] = dict(
                            filing=view["filing"],
                            page=view["page"],
                            row=values,
                            columns=view["columns"],
                        )
            elif base in self.visible:
                refs[base] = view
        return refs

    def path_context(self) -> list[dict]:
        return [
            p
            for p in self.paths
            if all(
                self.workspace.was_shown(ref["id"], self.visible)
                for ref in [
                    p["source"],
                    p["target"],
                    *p.get("source_context", []),
                    *p.get("target_context", []),
                ]
            )
        ]

    def evidence_step(self) -> bool:
        decision = self.call(
            "evidence",
            contracts.EVIDENCE_PROMPT,
            dict(
                question=self.question,
                requirements=self.requirements,
                filings=self.workspace.filings_context(),
                context=self.context,
                sources=self.reference_choices(),
                prior_bindings=self.bindings,
                tool_feedback=[e for e in self.events if e["event"].endswith("rejected")][-4:],
            ),
            contracts.EVIDENCE,
        )
        self.evidence_rounds += 1
        for binding in decision.get("bindings", []):
            if binding["requirement"] not in self.requirements:
                continue
            if binding["sources"] and all(
                self.workspace.was_shown(s, self.visible) for s in binding["sources"]
            ):
                self.bindings.append(binding)
        self.evidence_before_answer.setdefault("checks", []).append(decision)
        before = len(self.events)
        changed = self.acquire(decision.get("actions", [])[:4], 8500)
        return changed or any(e["event"].endswith("rejected") for e in self.events[before:])

    def ready(self) -> list[str]:
        verified = {k for k, o in self.outputs.items() if o["status"] == "verified"}
        return [
            k
            for k, o in self.outputs.items()
            if k not in verified and set(o["depends_on"]) <= verified
        ]

    def reason(self, active: list[str]) -> dict:
        self.choices = self.workspace.direct_operand_choices(self.visible)
        # Only verified proof values are usable dependencies; their source lineage remains explicit.
        for output_id, output in self.outputs.items():
            if output["status"] == "verified" and (proof := output["verified"].get("proof")):
                self.choices[proof["id"]] = dict(
                    id=proof["id"],
                    value=proof["exact"],
                    scale="1",
                    unit=proof["unit"],
                    period="",
                    column="derived",
                    raw=proof["exact"],
                    filing="derived",
                    label=output["label"],
                    citation=proof["citations"][0],
                    derived_from=proof,
                )
                self.choices.setdefault(output_id, dict(self.choices[proof["id"]], id=output_id))
        payload = dict(
            question=self.question,
            outputs={k: self.outputs[k] for k in active},
            requirements=self.requirements,
            filings=self.workspace.filings_context(),
            context=self.context,
            operands={
                code: {
                    k: op.get(k)
                    for k in [
                        "label",
                        "filing",
                        "page",
                        "column",
                        "period",
                        "raw",
                        "unit",
                        "scale",
                        "scale_basis",
                    ]
                }
                for code, op in self.choices.items()
            },
            verified={
                k: o["verified"] for k, o in self.outputs.items() if o["status"] == "verified"
            },
            feedback=[
                dict(
                    verdict=c.get("assessment", {}),
                    binding={
                        k: {f: v.get(f) for f in ["issue", "support_issues"]}
                        for k, v in c.get("bound", {}).items()
                    },
                )
                for c in self.candidates[-1:]
            ],
        )
        payload.update(evidence_bindings=self.bindings, evidence_paths=self.path_context())
        calculations = {
            k: self.outputs[k] for k in active if self.outputs[k]["kind"] == "calculation"
        }
        if self.formula_guide and calculations:
            view = SimpleNamespace(question=self.question, obligations=calculations)
            payload["formula_guide"] = EvidenceObligationAgent.guide_excerpt(view, calculations)
        self.evidence_before_answer.update(
            answer_context=list(self.context), answer_visible=sorted(self.visible)
        )
        proposal = self.call("reasoning", contracts.REASONING, payload, contracts.PROPOSAL)
        self.candidates.append(
            dict(active=active, proposal=proposal, operand_choices=dict(self.choices))
        )
        return proposal

    def bind_claim(self, claim: dict) -> dict:
        bound = dict(
            claim=claim,
            answer="",
            citations=[],
            sources=[],
            support=[],
            support_issues=[],
            proof=None,
            issue="",
        )
        try:
            output = self.outputs[claim["output"]]
            label = claim.get("label", "").strip() or output["label"]
            if claim.get("kind", output["kind"]) != output["kind"]:
                raise ValueError("candidate_output_kind_mismatch")
            required = set(output["requires"])
            supports = claim["support"]
            if {s["requirement"] for s in supports} != required:
                bound["support_issues"].append("candidate_missing_evidence_role")
            sources = []
            for support in supports:
                if support["requirement"] not in required:
                    bound["support_issues"].append("unexpected_evidence_role")
                    continue
                pinned = []
                for ref in dict.fromkeys(support["sources"]):
                    try:
                        pinned.append(self.source(ref))
                    except (ValueError, KeyError) as error:
                        bound["support_issues"].append(str(error))
                allowed = self.requirements[support["requirement"]]["filings"]
                if allowed and any(c["filing"] not in allowed for c in source_citations(pinned)):
                    bound["support_issues"].append("candidate_role_filing_mismatch")
                sources.extend(pinned)
                bound["support"].append(dict(support, pinned=pinned))
            kind = output["kind"]
            code = claim.get("lookup", "")
            if kind == "calculation" or (kind == "lookup" and code in self.choices):
                expression = claim["expression"] if kind == "calculation" else code

                def operand(ref):
                    if ref not in self.choices:
                        raise ValueError("operand_not_shown")
                    return self.choices[ref]

                proof = calculate(expression, operand, self.question, claim["decimals"])
                proposed = claim["unit"] or (self.choices[code]["unit"] if kind == "lookup" else "")
                unit = result_unit(expression, proof["operands"], proposed, output["unit"])
                citations = []
                for op in proof["operands"].values():
                    citations.extend(op.get("derived_from", {}).get("citations", [op["citation"]]))
                proof.update(
                    id=f"P{len(self.proofs) + 1}",
                    output=output["id"],
                    eo=output["eo"],
                    unit=unit,
                    display=display_value(proof["value"], unit),
                    citations=citations,
                )
                self.proofs[proof["id"]] = proof
                bound.update(
                    proof=proof,
                    answer=statement(proof, label)
                    if kind == "calculation"
                    else label + ": " + proof["display"],
                    # Preserve raw prose in proposal; M6 judges the executed statement.
                    claim=dict(
                        claim, answer="", **({"label": ""} if kind == "calculation" else {})
                    ),
                )
                sources.extend(dict(citation=c) for c in citations)
            elif kind == "lookup":
                pinned = self.source(code)
                value = pinned["citation"]["source_value"]
                if not isinstance(value, str) or not value.strip():
                    raise ValueError("lookup_requires_scalar_cell")
                span = claim.get("answer", "").strip()
                if span and span not in value:
                    raise ValueError("lookup_span_not_in_source")
                bound["answer"] = label + ": " + (span or value.strip())
                bound["lookup_citation"] = pinned["citation"]
                sources.append(pinned)
            elif kind == "answer" and claim["answer"].strip():
                bound["answer"] = claim["answer"].strip()
            else:
                raise ValueError("candidate_missing_result")
            bound["sources"] = sources
            bound["citations"] = source_citations(sources)
        except (ValueError, KeyError, IndexError, SyntaxError, DecimalException) as error:
            bound["issue"] = str(error)
        return bound

    def record_verdict(self, bound: dict[str, dict], assessment: dict) -> None:
        # A previously accepted result explicitly withdrawn by M6 invalidates
        # consumers, including actual proof references absent from the plan.
        revoked = {
            k
            for k in assessment.get("missing_outputs", [])
            if k in self.outputs and self.outputs[k]["status"] == "verified"
        }
        checks = {}
        duplicate = set()
        for check in assessment.get("checks", []):
            if check["output"] in checks:
                duplicate.add(check["output"])
            checks[check["output"]] = check
        for key, item in bound.items():
            output = self.outputs[key]
            if output["status"] == "verified":
                continue
            check = checks.get(key, {})
            issue = item["issue"] or ("duplicate_output_verdict" if key in duplicate else "")
            roles = check.get("requirements", [])
            if {r["requirement"] for r in roles} != set(output["requires"]) or len(roles) != len(
                output["requires"]
            ):
                issue = issue or "verdict_missing_evidence_role"
            verified_sources = []
            role_sources = {}
            for role in roles:
                if not role["supported"] or not role["sources"]:
                    issue = issue or "evidence_role_not_supported"
                try:
                    pinned = [self.source(s) for s in role["sources"]]
                    allowed = self.requirements[role["requirement"]]["filings"]
                    if allowed and any(
                        c["filing"] not in allowed for c in source_citations(pinned)
                    ):
                        issue = issue or "verdict_role_filing_mismatch"
                    verified_sources.extend(pinned)
                    role_sources[role["requirement"]] = source_citations(pinned)
                except (ValueError, KeyError) as error:
                    issue = issue or str(error)
            operands = (item.get("proof") or {}).get("operands", {})
            if item.get("lookup_citation") and not any(
                citation_covers(c, item["lookup_citation"])
                for c in source_citations(verified_sources)
            ):
                issue = issue or "verdict_lookup_role_coverage"
            echoes = {o["code"]: o for o in check.get("operands", [])}
            if set(echoes) != set(operands) or len(echoes) != len(check.get("operands", [])):
                issue = issue or "verdict_operand_coverage"
            for code, op in operands.items():
                echo = echoes.get(code, {})
                witnesses = role_sources.get(echo.get("requirement", ""), [])
                lineage = op.get("derived_from", {}).get("citations", [op["citation"]])
                if not witnesses or any(
                    not any(citation_covers(p, c) for p in witnesses) for c in lineage
                ):
                    issue = issue or "verdict_operand_role_coverage"
                # A derived operand is identified by its verified proof and full lineage above.
                if not echo.get("matches") or (
                    not op.get("derived_from")
                    and any(
                        str(echo.get(k, "")).split() != str(op[k]).split()
                        for k in ["filing", "column", "raw"]
                    )
                ):
                    issue = issue or "verdict_operand_identity_mismatch"
            accepted = (
                check.get("status") == "supported"
                and bool(check.get("basis", "").strip())
                and not issue
            )
            if accepted:
                citations = source_citations(verified_sources)
                if item.get("lookup_citation"):
                    citations.append(item["lookup_citation"])
                if item.get("proof"):
                    citations.extend(item["proof"]["citations"])
                item = dict(
                    item,
                    citations=list({citation_key(c): c for c in citations}.values()),
                    verdict=check,
                )
                output.update(status="verified", verified=item, reason="")
            else:
                output.update(
                    status=check.get("status", "missing")
                    if check.get("status") != "supported"
                    else "missing",
                    reason=issue or check.get("basis", "Chưa có verdict đủ căn cứ."),
                )
            self.events.append(
                dict(
                    event="verification",
                    output=key,
                    accepted=accepted,
                    verdict=check,
                    issue=issue,
                    proof=(item.get("proof") or {}).get("id"),
                )
            )
        if revoked:
            while True:
                before = len(revoked)
                for key, output in self.outputs.items():
                    if output["status"] != "verified":
                        continue
                    proof = output["verified"].get("proof") or {}
                    parents = set(output["depends_on"])
                    for operand in proof.get("operands", {}).values():
                        if prior := operand.get("derived_from"):
                            parents.add(prior["output"])
                    if parents & revoked:
                        revoked.add(key)
                if len(revoked) == before:
                    break
            for key in revoked:
                self.outputs[key].update(
                    status="open", verified=None, reason="verification_withdrawn"
                )
            self.events.append(dict(event="reopen", outputs=sorted(revoked)))
        self.complete = (
            bool(assessment.get("complete"))
            and not assessment.get("missing_outputs")
            and bool(self.outputs)
            and all(o["status"] == "verified" for o in self.outputs.values())
        )

    def verify(self, active: list[str], bound: dict[str, dict], proposal: dict) -> dict:
        payload = dict(
            question=self.question,
            outputs={k: self.outputs[k] for k in active},
            requirements=self.requirements,
            candidates=bound,
            context=self.context,
            filings=self.workspace.filings_context(),
            verified={
                k: o["verified"] for k, o in self.outputs.items() if o["status"] == "verified"
            },
        )
        payload.update(evidence_bindings=self.bindings, evidence_paths=self.path_context())
        assessment = self.call("verification", contracts.VERIFICATION, payload, contracts.VERDICT)
        self.candidates[-1].update(bound=bound, assessment=assessment)
        self.record_verdict(bound, assessment)
        return assessment

    def recover(self) -> None:
        self.recovery_rounds += 1
        candidate = self.candidates[-1]
        actions = []
        for check in candidate.get("assessment", {}).get("checks", []):
            if (
                check["output"] in self.outputs
                and self.outputs[check["output"]]["status"] != "verified"
                and check["action"] == "evidence"
                and check.get("requirement") in self.outputs[check["output"]]["requires"]
            ):
                actions.append(
                    dict(
                        requirement=check.get("requirement", ""),
                        query=check["query"],
                        source=check["source"],
                        entity=check["entity"],
                        filing="",
                    )
                )
        for missing in candidate.get("proposal", {}).get("missing", []):
            if (
                missing["output"] in self.outputs
                and self.outputs[missing["output"]]["status"] != "verified"
                and missing["action"] == "evidence"
                and missing.get("requirement") in self.outputs[missing["output"]]["requires"]
            ):
                actions.append(
                    dict(
                        requirement=missing.get("requirement", ""),
                        query=missing["query"],
                        source=missing["source"],
                        entity=missing["entity"],
                        filing="",
                    )
                )
        allowed = {
            r for o in self.outputs.values() if o["status"] != "verified" for r in o["requires"]
        }
        valid = [a for a in actions if a["requirement"] in allowed]
        self.acquire(valid, 8500)
        self.events.append(
            dict(
                event="recovery",
                targets=self.ready(),
                actions=actions,
                retained=[k for k, o in self.outputs.items() if o["status"] == "verified"],
            )
        )

    def run(self) -> dict:
        graph = StateGraph(QAState)

        def plan(_state):
            return {"round": 0, "attempted": []}

        def evidence(_state):
            actions = [q for eo in self.obligations.values() for q in eo["queries"]]
            if not actions:
                actions = [dict(requirement="", query=self.question, filing="")]
            self.acquire(actions, 36_000)
            self.evidence_before_answer = dict(
                initial_context=list(self.context), initial_visible=sorted(self.visible), checks=[]
            )
            for _ in range(2):
                if not self.outputs or not self.evidence_step():
                    break
            self.evidence_before_answer.update(
                answer_context=list(self.context), answer_visible=sorted(self.visible)
            )
            return {"active": self.ready()}

        def reason(state):
            active = state["active"]
            proposal = self.reason(active)
            bound = {}
            for claim in proposal.get("claims", []):
                key = claim["output"]
                if key in active:
                    if key in bound:
                        bound[key]["issue"] = "multiple_terminal_claims_for_output"
                    else:
                        bound[key] = self.bind_claim(claim)
            # Missing outputs remain open, so they cannot disappear from the denominator.
            self.verify(active, bound, proposal)
            return {
                "bound": bound,
                "round": state["round"] + 1,
                "attempted": list(dict.fromkeys([*state["attempted"], *active])),
            }

        def recover(_state):
            self.recover()
            return {"active": self.ready()}

        def advance(state):
            return {"active": [k for k in self.ready() if k not in state["attempted"]]}

        def after_verdict(state):
            if any(k not in state["attempted"] for k in self.ready()):
                return "advance"
            if self.ready() and self.recovery_rounds < 1:
                return "recover"
            return END

        graph.add_node("plan", plan)
        graph.add_node("evidence", evidence)
        graph.add_node("reason_verify", reason)
        graph.add_node("recover", recover)
        graph.add_node("advance", advance)
        graph.add_edge(START, "plan")
        graph.add_conditional_edges("plan", lambda _: "evidence" if self.outputs else END)
        graph.add_conditional_edges("evidence", lambda s: "reason_verify" if s["active"] else END)
        graph.add_conditional_edges("reason_verify", after_verdict)
        graph.add_edge("advance", "reason_verify")
        graph.add_conditional_edges("recover", lambda s: "reason_verify" if s["active"] else END)
        path = []
        for update in graph.compile().stream({"round": 0}, stream_mode="updates"):
            path.extend(update)
        result = self.snapshot()
        result["graph_path"] = path
        return result

    def snapshot(self) -> dict:
        released = [(k, o) for k, o in self.outputs.items() if o["status"] == "verified"]
        citations = list(
            {citation_key(c): c for _, o in released for c in o["verified"]["citations"]}.values()
        )
        indices = {citation_key(c): i for i, c in enumerate(citations, 1)}
        lines = []
        for _, output in released:
            item = output["verified"]
            tags = "".join(
                f"[{i}]" for i in dict.fromkeys(indices[citation_key(c)] for c in item["citations"])
            )
            lines.append(f"{item['answer']} {tags}")
        pending = any(o["status"] != "verified" for o in self.outputs.values())
        if lines and pending:
            lines.append("Trạng thái xác minh: một phần.")
        obligations = []
        for eo in self.obligations.values():
            items = [o for o in self.outputs.values() if o["eo"] == eo["id"]]
            verified = [o["verified"] for o in items if o["status"] == "verified"]
            obligations.append(
                dict(
                    eo,
                    status="verified" if items and len(verified) == len(items) else "open",
                    verified_claims=verified,
                    reason=" ".join(o["reason"] for o in items if o.get("reason")),
                )
            )
        return dict(
            route=self.route,
            status=("complete" if self.complete else "partial") if released else "blocked",
            answer="\n".join(lines),
            citations=citations,
            published_proofs=[
                o["verified"]["proof"]["id"] for _, o in released if o["verified"].get("proof")
            ],
            calculator_proofs=list(self.proofs.values()),
            obligations=obligations,
            outputs=list(self.outputs.values()),
            candidates=self.candidates,
            events=self.events,
            tool_traces=self.workspace.traces,
            handoffs=self.handoffs,
            evidence_paths=self.paths,
            evidence_before_answer=self.evidence_before_answer,
            recovery_rounds=self.recovery_rounds,
            evidence_index={
                k: dict(origin=e.get("origin"), **e["view"])
                for k, e in self.workspace.entries.items()
            },
            document_resolution=dict(self.resolution, documents=self.workspace.filings_context()),
        )
