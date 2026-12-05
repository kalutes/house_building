# Stage 1: Build React + Three.js frontend
FROM node:22-alpine AS frontend-build
WORKDIR /frontend
COPY planner/frontend/package.json planner/frontend/package-lock.json ./
RUN npm ci
COPY planner/frontend/ ./
RUN npm run build

# Stage 2: Python FastAPI + MCP runtime (data mounted externally at /data)
FROM python:3.12-slim AS runtime
ARG INSTALL_PLAYWRIGHT=false

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOUSE_LAYOUTS_DIR=/data/layouts \
    HOUSE_DOCS_DIR=/data/docs \
    HOUSE_FRONTEND_DIST=/app/frontend/dist

WORKDIR /app

# Install uv for fast, reproducible Python installs
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY planner/backend/pyproject.toml planner/backend/uv.lock* /app/backend/
WORKDIR /app/backend
RUN uv sync --frozen --no-dev || uv sync --no-dev
RUN if [ "$INSTALL_PLAYWRIGHT" = "true" ]; then uv run playwright install --with-deps chromium; fi

# Copy backend code and built frontend (private docs & layouts are mounted at /data)
COPY planner/backend/app /app/backend/app
COPY --from=frontend-build /frontend/dist /app/frontend/dist

RUN mkdir -p /data/docs /data/layouts/snapshots /data/layouts/.history

EXPOSE 8420

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8420/api/health', timeout=3)" || exit 1

CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8420"]
