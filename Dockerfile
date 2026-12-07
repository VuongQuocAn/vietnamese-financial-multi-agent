FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.lock.txt .
RUN pip install --no-cache-dir -r requirements.lock.txt
COPY pyproject.toml README.md ./
COPY src ./src
COPY schemas ./schemas
COPY configs ./configs
COPY scripts ./scripts
RUN pip install --no-cache-dir --no-deps -e .
CMD ["python", "scripts/docker_demo.py"]
