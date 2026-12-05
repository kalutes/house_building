# House Studio — 2D/3D Layout Walkthrough & Bilingual Specs

A self-hosted 2D/3D architectural walkthrough studio and bilingual (EN/JP) home-specification viewer built with FastAPI, React, Three.js (R3F), Shapely, and MCP.

Personal house specs (`docs/`), floor plans (`layouts/`), and rendered snapshots (`layouts/snapshots/`) are kept **out of git** and mounted cleanly into the container from a private host directory or TrueNAS dataset.

## Features
- **3D Studio (Desktop & Mobile):** Warm Japanese timber 3D architectural model with First-Person WASD / touch-drag walkthrough, mobile walk D-pad, 2D floor plan with tap-to-teleport & live camera cone, dollhouse cutaways (`Full`, `No Roof`, `1F`, `2F`), and an AI Concept Render Before/After gallery.
- **Specs & Docs Portal:** Structured bilingual JSON specification viewer (`EN + 日本語`, `日本語` Builder Mode, or `English`), priority filters (`Required / 必須`, `Preferred / 希望`, `Target / 目標`, `Optional / 任意`), cross-doc search, appliance shortlist cards, and Print/PDF export.
- **MCP Integration:** Streamable HTTP MCP server mounted at `/mcp` for live layout iteration, area/zoning validation (BCR/FAR), snapshot capture, and headless Playwright visual rendering.

---

## Deploying on TrueNAS Scale (Docker Compose + Private Dataset)

Every push to `main` runs CI tests and publishes the app-only image to GitHub Container Registry (`ghcr.io/kalutes/japan_custom_house:latest`).

### 1. Create a private dataset on TrueNAS
Create a dataset (e.g. `/mnt/tank/house-studio`) containing your private `docs/` and `layouts/` folders. Sync them from your workstation anytime:

```bash
rsync -avz --delete docs layouts <truenas-user>@<truenas-ip>:/mnt/tank/house-studio/
```

### 2. Deploy via TrueNAS Scale Custom App (Install via YAML)
Paste into **Apps → Discover Apps → Custom App → Install via YAML** (replacing `/mnt/tank/house-studio` with your dataset path):

```yaml
services:
  house-studio:
    image: ghcr.io/kalutes/japan_custom_house:latest
    container_name: house-studio
    restart: unless-stopped
    ports:
      - "8420:8420"
    environment:
      - GEMINI_API_KEY=your-gemini-api-key # Enables one-click AI concept renders in Gallery
      - GEMINI_IMAGE_MODEL=gemini-3.1-flash-image-preview
    volumes:
      - /mnt/tank/house-studio/docs:/data/docs:ro
      - /mnt/tank/house-studio/layouts:/data/layouts
```

Because `docs/` and `layouts/` are read live from the mounted dataset, syncing new layouts, specs, or AI concept renders updates the running app immediately—no container rebuild required.

---

## Local Development

### Run with Docker Compose
```bash
# Uses local ./docs and ./layouts (or set DATA_DOCS_PATH=./examples/docs DATA_LAYOUTS_PATH=./examples/layouts)
docker compose up --build
```
Open **http://127.0.0.1:8420**.

### Run natively (with live MCP + headless Playwright renders)
```bash
# 1. Build frontend
cd planner/frontend && npm ci && npm run build

# 2. Install backend + Playwright Chromium (for MCP render_view)
cd ../backend && uv sync && uv run playwright install chromium

# 3. Start server (Webapp + MCP at http://127.0.0.1:8420/mcp)
cd ../.. && ./planner/run.sh
```

---

## Repository Structure
- `planner/backend/` — FastAPI + Shapely geometry engine + Streamable HTTP MCP server
- `planner/frontend/` — Vite + React + TypeScript + Three.js (R3F) responsive web studio
- `examples/` — Minimal generic fixture layout & spec JSON for CI tests and quick demos
- `Dockerfile` & `docker-compose.yml` — Container runtime mounting external data at `/data`
- `.github/workflows/ci-publish.yml` — Automated backend pytest, frontend build, and GHCR publish
