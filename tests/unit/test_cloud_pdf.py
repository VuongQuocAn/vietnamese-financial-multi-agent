"""Only a requested, verified official source may reach the Cloud viewer."""

import hashlib

import httpx
from fastapi import HTTPException
from starlette.testclient import TestClient
from vietnamese_financial_multi_agent.api import cloud_auth


def test_verified_source_range_and_no_credentials(monkeypatch):
    source = b"%PDF-1.7"
    item = {
        "url": "https://owa.hnx.vn/ftp/test.pdf",
        "bytes": len(source),
        "sha256": hashlib.sha256(source).hexdigest(),
    }
    calls = []

    def upstream(request):
        calls.append(str(request.url))
        assert not {"authorization", "cookie", "range"}.intersection(request.headers)
        return httpx.Response(200, stream=httpx.ByteStream(source))

    client = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(upstream), **kw)
    )

    async def serve(scope, receive, send):
        try:
            await cloud_auth.source_pdf(item, scope, receive, send)
        except HTTPException as exc:
            await cloud_auth.JSONResponse({}, status_code=exc.status_code)(scope, receive, send)

    api = TestClient(serve)
    assert api.get("/file", follow_redirects=False).headers["location"] == item["url"]
    assert not calls
    r = api.get(
        "/file?viewer=true",
        headers={"range": "bytes=0-3", "authorization": "Bearer fixture", "cookie": "test=1"},
    )
    assert r.status_code == 206 and r.content == b"%PDF"
    assert r.headers["content-range"] == "bytes 0-3/8"
    assert calls == [item["url"]]
    item["sha256"] = "0" * 64
    assert api.get("/file?viewer=true").status_code == 409
