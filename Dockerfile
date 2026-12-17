# syntax=docker/dockerfile:1
FROM python:3.12-slim-bookworm AS base
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.lock.txt .
RUN ln -s src vietnamese_financial_multi_agent

# Only the private Cloud target embeds the pinned release. No host cache is copied.
FROM base AS seed
COPY src/core/runtime_assets.py src/core/runtime-assets.json src/core/
COPY scripts/docker_demo.py scripts/run_web_demo.py ./scripts/
COPY configs/web-library.json configs/
RUN python scripts/docker_demo.py --bundle

FROM base AS web-deps
# The web adapter uses OpenAI. Exclude only the Gemini SDK and its exclusive dependencies.
RUN grep -Ev '^(google-auth|google-genai|cryptography|cffi|pycparser|pyasn1|pyasn1_modules)==' requirements.lock.txt > /tmp/web.lock \
    && pip install --no-cache-dir --no-compile --no-deps -r /tmp/web.lock && pip check \
    && rm /tmp/web.lock && mkdir /assets && chown 10001:10001 /assets

FROM web-deps AS cloud
ENV FINTRACE_MODE=cloud FINTRACE_AI_ENABLED=0 FINTRACE_JOBS_ENABLED=0 \
    DACNTT_CACHE_DIR=/assets FINTRACE_PUBLIC_LIBRARY=/state/library HOME=/tmp
COPY --from=seed /bundle/query.zip /bundle/query.zip
COPY --from=seed --chown=10001:10001 /state/library /state/library
COPY src ./src
COPY schemas ./schemas
COPY configs ./configs
COPY scripts/docker_demo.py scripts/run_web_demo.py scripts/run_agent_v2.py ./scripts/
USER 10001:10001
EXPOSE 8000
CMD ["python", "scripts/docker_demo.py", "--cloud"]

# Compose defaults to this target. Existing Local volumes and the full CLI stay compatible.
FROM base AS local
RUN pip install --no-cache-dir --no-compile -r requirements.lock.txt
COPY src ./src
COPY schemas ./schemas
COPY configs ./configs
COPY scripts/docker_demo.py scripts/run_web_demo.py scripts/run_agent_v2.py ./scripts/
CMD ["python", "scripts/docker_demo.py"]
