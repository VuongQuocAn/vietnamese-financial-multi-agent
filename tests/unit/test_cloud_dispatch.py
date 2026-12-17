"""Replay the real Cloud gateway with a local transport, no provider or database."""

from decimal import Decimal
from unittest.mock import Mock, call

import httpx
import pytest
from scripts import run_agent_v2 as cli
from vietnamese_financial_multi_agent.core.llm_contracts import LLMRequest
from vietnamese_financial_multi_agent.web_demo import Demo


@pytest.mark.parametrize("outcome", ["revoked", "offline", "timeout", 429, 503, "invalid_usage"])
def test_personal_qa_guard_and_settlement(tmp_path, monkeypatch, outcome):
    demo = Demo.__new__(Demo)
    demo.cli = cli
    demo.settings = cli.OpenAISettings(cli.URL, "fake-secret", "gpt-4o-mini")
    demo.store = Mock(root=tmp_path)
    demo.budget = cli.Budget()
    demo.resolver, demo.hybrid, demo.runner = Mock(), Mock(), "hybrid"
    workspace = demo.store.personal
    workspace.enabled, workspace.qa_cap = True, Decimal("0.05")
    if outcome == "revoked":
        workspace.data.authorize.side_effect = [None, PermissionError()]
    if outcome == "offline":
        workspace.data.authorize.side_effect = ConnectionError()

    sent = []

    def response(transport, request):
        sent.append(request.url.path)
        if outcome == "timeout":
            raise httpx.ReadTimeout("fixture")
        if isinstance(outcome, int):
            return httpx.Response(outcome, json={})
        usage = dict(prompt_tokens=10, completion_tokens=5, total_tokens=15)
        if outcome == "invalid_usage":
            usage["prompt_tokens"] = -3
        return httpx.Response(
            200,
            json=dict(
                model=demo.settings.model,
                choices=[dict(message=dict(content="ok"), finish_reason="stop")],
                usage=usage,
            ),
        )

    def replay(resolver, row, out, settings, hybrid, budget, **kwargs):
        wire = []
        with cli.recorded_gateway(settings, budget, wire, lambda: out) as gateway:
            for stage in ("coordinator", "reasoning", "recovery"):
                gateway.generate(
                    LLMRequest(
                        contract_version="llm_gateway_v1",
                        request_id=stage,
                        model=dict(provider="openai", model=settings.model),
                        messages=[dict(role="user", content="fixture")],
                        generation=dict(max_output_tokens=100),
                    )
                )
        return dict(status="ok", api=wire)

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", response)
    monkeypatch.setattr(cli, "execute_case", replay)
    demo.execute(dict(id="run", question="fixture"))
    workspace.finish.assert_called_once()
    key, budget = workspace.finish.call_args.args
    assert key == "run" and budget.reserved == 0
    assert workspace.data.authorize.call_args_list == [call("qa", key)] * (
        2 if outcome == "revoked" else 1
    )
    assert len(sent) == (0 if outcome == "offline" else 1)
    assert demo.store.update.call_args.kwargs["state"] == "technical_failure"
    if outcome in ("offline", "revoked"):
        assert budget.stop == "authorization_failed"
        assert budget.total == (Decimal("0.0000045") if outcome == "revoked" else 0)
        assert budget.unknown_usage_bound == 0
    else:
        assert demo.store.update.call_args.kwargs["result"]["billing_unknown"] is True
        assert budget.unknown_usage_bound > 0 and budget.stop and not budget.total
