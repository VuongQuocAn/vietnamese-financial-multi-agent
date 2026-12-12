from copy import deepcopy
from types import SimpleNamespace

from vietnamese_financial_multi_agent.web_demo import ObservedOutputs, observed


def test_output_observation_does_not_mutate_results():
    subject = ObservedOutputs(
        SimpleNamespace(
            gateway=None,
            workspace=None,
            question="q",
            request_id="r",
            model="local",
            formula_guide=True,
            resolution={},
        )
    )
    subject.outputs = {
        "A": dict(eo="E1", status="verified", depends_on=[], verified={"answer": "private"}),
        "B": dict(eo="E2", status="open", depends_on=["A"]),
    }
    events = []
    subject.observer = lambda e: events.append(deepcopy(e))
    before = deepcopy(subject.outputs)

    def reason(self, active):
        return active

    active = ["B"]
    assert observed("reasoning")(reason)(subject, active) is active
    assert events[-1]["active_outputs"] == ["B"]
    assert events[0]["outputs"][1] == dict(id="B", eo="E2", status="open", depends_on=["A"])
    assert "private" not in str(events)
    assert subject.outputs == before
    subject.observer = lambda _: 1 / 0
    assert observed("reasoning")(reason)(subject, active) is active
