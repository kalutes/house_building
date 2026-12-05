"""FastAPI server combining REST API, WebSocket live-sync, static frontend, and Streamable HTTP MCP."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect

# Load optional local .env from repo root (ignored in git; TrueNAS passes env vars directly)
load_dotenv(Path(__file__).resolve().parents[3] / ".env")
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .ai_layout import generate_layout_variant_with_gemini
from .ai_render import ai_render_status, render_snapshot_with_gemini
from .docs_loader import load_all_docs
from .geometry import compile_layout
from .mcp_server import build_mcp_server
from .renderer import HeadlessRenderer
from .schema import RoofConfig, SolarConfig
from .store import LayoutStore

PLANNER_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIST = Path(os.environ.get("HOUSE_FRONTEND_DIST", str(PLANNER_ROOT / "frontend" / "dist")))


class ConnectionHub:
    def __init__(self) -> None:
        self._sockets: set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self._sockets.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self._sockets.discard(ws)

    async def broadcast(self, message: dict) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._sockets):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._sockets.discard(ws)


store = LayoutStore()
renderer = HeadlessRenderer(base_url="http://127.0.0.1:8420")
hub = ConnectionHub()
mcp = build_mcp_server(store=store, renderer=renderer, broadcast=hub.broadcast)
mcp_starlette_app = mcp.streamable_http_app(streamable_http_path="/mcp", json_response=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    async with mcp.session_manager.run():
        yield
    await renderer.close()


app = FastAPI(title="House Studio CAD & MCP Server", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register Streamable HTTP MCP route directly at /mcp (no 307 redirect!)
for route in mcp_starlette_app.routes:
    app.router.routes.insert(0, route)


# --- REST API ---

@app.get("/api/health")
def health():
    return {"status": "ok", "layouts": len(store.list_layouts())}


@app.get("/api/layouts")
def api_list_layouts():
    return store.list_layouts()


@app.get("/api/layouts/{layout_id}")
def api_get_layout(layout_id: str):
    try:
        return store.load_compiled(layout_id).model_dump()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


class SimulateRoofSolarRequest(BaseModel):
    roof: RoofConfig
    solar: SolarConfig
    eave_overhang: Optional[float] = None
    save: bool = False


@app.post("/api/layouts/{layout_id}/simulate")
async def api_simulate_roof_solar(layout_id: str, payload: SimulateRoofSolarRequest):
    """Instantly simulate sloped roof geometry & solar PV array size (optionally saving to YAML)."""
    try:
        spec = store.load_spec(layout_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Layout '{layout_id}' not found")
    updated = spec.model_copy(deep=True)
    updated.roof = payload.roof
    updated.solar = payload.solar
    if payload.eave_overhang is not None:
        updated.eave_overhang = max(0.05, min(1.5, float(payload.eave_overhang)))
    if payload.save:
        compiled = store.save_spec(updated)
        await hub.broadcast({"type": "layout_updated", "layout_id": layout_id})
    else:
        compiled = compile_layout(updated)
    return compiled.model_dump()


@app.delete("/api/layouts/{layout_id}")
async def api_delete_layout(layout_id: str):
    existing = store.list_layouts()
    if len(existing) <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last remaining layout.")
    try:
        store.delete_layout(layout_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    await hub.broadcast({"type": "layout_updated", "deleted_layout_id": layout_id})
    return {"status": "deleted", "id": layout_id}


class AiLayoutEditRequest(BaseModel):
    instruction: str
    new_title: str = ""
    model: Optional[str] = None
    thinking_level: str = "HIGH"
    max_retries: int = Field(default=2, ge=0, le=5)


@app.post("/api/layouts/{layout_id}/ai-edit")
async def api_ai_edit_layout(layout_id: str, payload: AiLayoutEditRequest):
    try:
        result = await generate_layout_variant_with_gemini(
            store=store,
            source_layout_id=layout_id,
            instruction=payload.instruction,
            new_title=payload.new_title,
            model=payload.model,
            thinking_level=payload.thinking_level,
            max_repair_attempts=payload.max_retries,
            broadcast=hub.broadcast,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI layout generation failed: {exc}")

    await hub.broadcast({"type": "layout_updated", "layout_id": result["id"]})
    return result


@app.get("/api/docs")
def api_list_docs():
    return load_all_docs()


@app.get("/api/docs/{slug:path}")
def api_get_doc(slug: str):
    for d in load_all_docs():
        if d["slug"] == slug:
            return d
    raise HTTPException(status_code=404, detail=f"Document '{slug}' not found")


@app.get("/api/snapshots")
def api_list_snapshots(layout_id: Optional[str] = None):
    return store.list_snapshots(layout_id=layout_id)


class SnapshotCreatePayload(BaseModel):
    layout_id: str
    label: str = "3D Viewpoint"
    image_data_url: str
    camera: dict = {}


@app.post("/api/snapshots")
async def api_create_snapshot(payload: SnapshotCreatePayload):
    snap = store.create_snapshot(
        layout_id=payload.layout_id,
        label=payload.label,
        image_data_url=payload.image_data_url,
        camera=payload.camera,
    )
    await hub.broadcast({"type": "snapshot_updated", "snapshot_id": snap.id})
    return snap.model_dump()


@app.get("/api/ai/status")
async def api_ai_status(refresh: bool = False):
    return await ai_render_status(refresh=refresh)


class ConceptRenderRequest(BaseModel):
    style_notes: str = ""
    model: Optional[str] = None


@app.post("/api/snapshots/{snapshot_id}/render")
async def api_render_snapshot_ai(snapshot_id: str, payload: ConceptRenderRequest):
    try:
        meta = store.get_snapshot(snapshot_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    img_name = Path(meta["snapshot_url"]).name
    img_path = store.snapshots_dir / img_name
    if not img_path.exists():
        raise HTTPException(status_code=404, detail="Snapshot image file missing on disk")

    try:
        img_bytes, ext, prompt, used_model = await render_snapshot_with_gemini(
            image_path=img_path,
            camera=meta.get("camera", {}),
            style_notes=payload.style_notes,
            model=payload.model,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini render failed: {exc}")

    notes = f"Rendered in-app with {used_model}"
    if payload.style_notes.strip():
        notes += f" — {payload.style_notes.strip()}"

    updated = store.attach_concept_render_bytes(
        snapshot_id=snapshot_id,
        image_bytes=img_bytes,
        ext=ext,
        prompt=prompt,
        notes=notes,
    )
    await hub.broadcast({"type": "snapshot_updated", "snapshot_id": snapshot_id})
    return updated


@app.get("/api/render")
async def api_render(
    layout_id: str = "u_courtyard_188m2",
    mode: str = "3d",
    level: str = "1F",
    cutaway: str = "full",
    camera: Optional[str] = None,
    width: int = 1200,
    height: int = 800,
):
    png = await renderer.render_view(
        layout_id=layout_id,
        mode=mode,
        level=level,
        cutaway=cutaway,
        camera=camera,
        width=width,
        height=height,
    )
    return Response(content=png, media_type="image/png")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await hub.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        hub.disconnect(ws)


# Serve captured snapshots & concept renders
app.mount("/snapshots", StaticFiles(directory=str(store.snapshots_dir)), name="snapshots")

# Serve built Vite frontend
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
