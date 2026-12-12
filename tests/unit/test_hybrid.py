from types import SimpleNamespace

import pytest


@pytest.mark.parametrize("runner", ["cli", "hybrid", "langgraph"])
@pytest.mark.parametrize("count", [1, 2])
def test_ambiguous_operands_do_not_force_multiple_results(monkeypatch, count, runner):
    from vietnamese_financial_multi_agent.agents.eo_graph import HybridAgent
    from vietnamese_financial_multi_agent.agents.qa_v2 import OutputExecutor

    ws = SimpleNamespace(
        resolver=SimpleNamespace(
            shortlist=lambda *_: dict(
                options={"F": {}}, selected=["F"], scope_hints=[], override=None
            )
        ),
        active=["F"],
        select=lambda _: None,
        filings_context=lambda: {"F": {}},
    )
    from vietnamese_financial_multi_agent.web_demo import WEB_RUNNERS

    args = (None, ws, "Tính riêng từng tỷ lệ", "test")
    agent = (
        HybridAgent(*args)
        if runner == "cli"
        else WEB_RUNNERS[runner](*args, observer=lambda _: None)
    )
    req = dict(description="cost", filings=["F"], section="")
    goals = [dict(goal="ratios", requirements=[req, req], needs=[], result="calculation")]
    agent.call = lambda *_: dict(route="NR", filings=["F"], obligations=goals)

    def project(self, role, prompt, payload, schema):
        assert payload["original_obligations"] == goals
        return dict(
            route="NR",
            filings=["F"],
            obligations=[
                dict(
                    id="E",
                    depends_on=[],
                    requirements=[dict(req, id="R")],
                    outputs=[dict(id=str(i), requires=["R"], depends_on=[]) for i in range(count)],
                    queries=[],
                )
            ],
        )

    monkeypatch.setattr(OutputExecutor, "call", project)
    monkeypatch.setattr(agent, "run_graph", lambda **_: {"path": "scalar"})
    monkeypatch.setattr(
        OutputExecutor, "run", lambda self: {"status": "blocked", "path": list(self.outputs)}
    )
    result = agent.run()
    if count == 1 or runner == "langgraph":
        assert result == {"path": "scalar"}
    else:
        assert result == {"status": "blocked", "path": ["0", "1"]}


def test_withdrawn_proof_reopens_dependents_but_keeps_independent_output():
    from vietnamese_financial_multi_agent.agents.qa_v2 import OutputExecutor

    agent = SimpleNamespace(
        gateway=None,
        workspace=None,
        question="q",
        request_id="r",
        model="model",
        formula_guide=True,
        resolution={},
    )
    executor = OutputExecutor(agent)
    executor.outputs = {
        key: dict(status="verified", verified={"proof": {}}, depends_on=[])
        for key in ["one", "two", "three", "other"]
    }
    executor.outputs["two"]["depends_on"] = ["one"]
    executor.outputs["three"]["verified"]["proof"] = {
        "operands": {"prior": {"derived_from": {"output": "two"}}}
    }
    executor.record_verdict({}, {"missing_outputs": ["one"], "checks": []})
    assert executor.outputs["other"]["status"] == "verified"
    assert all(executor.outputs[k]["verified"] is None for k in ("one", "two", "three"))
