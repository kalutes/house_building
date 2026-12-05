"""Streamable HTTP MCP server exposing semantic layout editing, metrics, rendering & concept bridge."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Awaitable, Callable, Literal, Optional

import yaml
from mcp.server.mcpserver import Image, MCPServer

from .renderer import HeadlessRenderer
from .schema import CameraBookmark, FurnitureSpec, LayoutSpec, OpeningSpec, RoomSpec
from .store import LayoutStore


def build_mcp_server(
    store: LayoutStore,
    renderer: HeadlessRenderer,
    broadcast: Callable[[dict], Awaitable[None]],
) -> MCPServer:
    mcp = MCPServer("house-planner")

    def _find_level(spec: LayoutSpec, level_id: str):
        for lvl in spec.levels:
            if lvl.id == level_id:
                return lvl
        raise ValueError(f"Level '{level_id}' not found in layout '{spec.id}'")

    @mcp.tool()
    def list_layouts() -> str:
        """List all saved YAML house layouts with their summary areas and plot coverage."""
        return json.dumps(store.list_layouts(), indent=2)

    @mcp.tool()
    def get_layout(layout_id: str) -> str:
        """Return the full YAML specification and computed metrics for a layout."""
        spec = store.load_spec(layout_id)
        compiled = store.load_compiled(layout_id)
        yaml_txt = yaml.safe_dump(spec.model_dump(mode="json", exclude_none=True), sort_keys=False, allow_unicode=True)
        return json.dumps({"metrics": compiled.metrics.model_dump(), "yaml": yaml_txt}, indent=2)

    @mcp.tool()
    def get_metrics(layout_id: str) -> str:
        """Return area totals (1F/2F/garage/deck/courtyard/plot), Japanese BCR/FAR compliance, and geometry warnings."""
        compiled = store.load_compiled(layout_id)
        room_list = [
            {"level": lvl.id, "id": r.id, "name": r.name, "kind": r.kind, "area_m2": r.area_m2}
            for lvl in compiled.levels
            for r in lvl.rooms
        ]
        return json.dumps({"metrics": compiled.metrics.model_dump(), "rooms": room_list}, indent=2)

    @mcp.tool()
    async def clone_layout(source_layout_id: str, new_layout_id: str, title: str = "") -> str:
        """Duplicate an existing layout under a new ID for brainstorming variants."""
        spec = store.load_spec(source_layout_id)
        spec.id = new_layout_id
        if title:
            spec.title = title
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": new_layout_id})
        return json.dumps({"id": new_layout_id, "metrics": compiled.metrics.model_dump()}, indent=2)

    @mcp.tool()
    async def apply_layout_yaml(yaml_content: str) -> str:
        """Create or replace a complete layout from YAML, validate geometry, save it, and live-refresh the browser."""
        raw = yaml.safe_load(yaml_content)
        spec = LayoutSpec.model_validate(raw)
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": spec.id})
        return json.dumps({"id": spec.id, "metrics": compiled.metrics.model_dump()}, indent=2)

    @mcp.tool()
    async def set_plot(
        layout_id: str,
        width: Optional[float] = None,
        depth: Optional[float] = None,
        x_min: Optional[float] = None,
        y_min: Optional[float] = None,
        bcr_limit_pct: Optional[float] = None,
        far_limit_pct: Optional[float] = None,
    ) -> str:
        """Update plot dimensions or Japanese zoning limits (BCR/FAR %) and live-refresh the browser."""
        spec = store.load_spec(layout_id)
        if width is not None:
            spec.plot.width = width
        if depth is not None:
            spec.plot.depth = depth
        if x_min is not None:
            spec.plot.x_min = x_min
        if y_min is not None:
            spec.plot.y_min = y_min
        if bcr_limit_pct is not None:
            spec.plot.bcr_limit_pct = bcr_limit_pct
        if far_limit_pct is not None:
            spec.plot.far_limit_pct = far_limit_pct
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps(compiled.metrics.model_dump(), indent=2)

    @mcp.tool()
    async def upsert_room(
        layout_id: str,
        level_id: str,
        room_id: str,
        name: str,
        kind: str = "living",
        rect: Optional[list[float]] = None,
        polygon: Optional[list[list[float]]] = None,
        open_to: Optional[list[str]] = None,
        floor_material: Optional[str] = None,
        notes: str = "",
    ) -> str:
        """Add or update a room on a level (provide rect=[x,y,w,d] or polygon=[[x,y],...]); auto-derives walls and refreshes browser."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        room = RoomSpec(
            id=room_id,
            name=name,
            kind=kind,  # type: ignore[arg-type]
            rect=tuple(rect) if rect is not None else None,  # type: ignore[arg-type]
            polygon=[tuple(p) for p in polygon] if polygon is not None else None,  # type: ignore[arg-type]
            open_to=open_to or [],
            floor_material=floor_material,
            notes=notes,
        )
        lvl.rooms = [r for r in lvl.rooms if r.id != room_id] + [room]
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps(compiled.metrics.model_dump(), indent=2)

    @mcp.tool()
    async def delete_room(layout_id: str, level_id: str, room_id: str) -> str:
        """Remove a room from a level and live-refresh the browser."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        lvl.rooms = [r for r in lvl.rooms if r.id != room_id]
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps(compiled.metrics.model_dump(), indent=2)

    @mcp.tool()
    async def upsert_opening(
        layout_id: str,
        level_id: str,
        opening_id: str,
        kind: Literal["door", "sliding_door", "sliding_glass", "window", "garage_door", "opening"],
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        sill: float = 0.0,
        height: float = 2.1,
    ) -> str:
        """Add or update a door, sliding glass door, or window along a wall segment and live-refresh the browser."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        op = OpeningSpec(
            id=opening_id, kind=kind, x1=x1, y1=y1, x2=x2, y2=y2, sill=sill, height=height
        )
        lvl.openings = [o for o in lvl.openings if o.id != opening_id] + [op]
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps(compiled.metrics.model_dump(), indent=2)

    @mcp.tool()
    async def delete_opening(layout_id: str, level_id: str, opening_id: str) -> str:
        """Delete a door or window from a level."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        lvl.openings = [o for o in lvl.openings if o.id != opening_id]
        compiled = store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps(compiled.metrics.model_dump(), indent=2)

    @mcp.tool()
    async def upsert_furniture(
        layout_id: str,
        level_id: str,
        furniture_id: str,
        preset: str,
        x: float,
        y: float,
        w: float,
        d: float,
        rot: float = 0.0,
        h: Optional[float] = None,
        label: Optional[str] = None,
    ) -> str:
        """Add or update a piece of architectural furniture on a level and live-refresh the browser."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        f = FurnitureSpec(id=furniture_id, preset=preset, x=x, y=y, w=w, d=d, h=h, rot=rot, label=label)
        lvl.furniture = [it for it in lvl.furniture if it.id != furniture_id] + [f]
        store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps({"status": "ok", "furniture_id": furniture_id})

    @mcp.tool()
    async def delete_furniture(layout_id: str, level_id: str, furniture_id: str) -> str:
        """Delete a furniture item from a level."""
        spec = store.load_spec(layout_id)
        lvl = _find_level(spec, level_id)
        lvl.furniture = [it for it in lvl.furniture if it.id != furniture_id]
        store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps({"status": "ok", "deleted": furniture_id})

    @mcp.tool()
    async def set_camera(
        layout_id: str,
        camera_id: str,
        name: str,
        pos: list[float],
        target: list[float],
        mode: Literal["walk", "orbit"] = "walk",
        fov: float = 65.0,
    ) -> str:
        """Add or update a named 3D camera bookmark (world coordinates [x, y_up, z] in meters)."""
        spec = store.load_spec(layout_id)
        cam = CameraBookmark(
            id=camera_id,
            name=name,
            mode=mode,
            pos=(pos[0], pos[1], pos[2]),
            target=(target[0], target[1], target[2]),
            fov=fov,
        )
        spec.cameras = [c for c in spec.cameras if c.id != camera_id] + [cam]
        store.save_spec(spec)
        await broadcast({"type": "layout_updated", "layout_id": layout_id})
        return json.dumps({"status": "ok", "camera_id": camera_id})

    @mcp.tool()
    async def render_view(
        layout_id: str,
        mode: Literal["3d", "2d"] = "3d",
        level: str = "1F",
        cutaway: Literal["full", "no_roof", "1F", "2F"] = "full",
        camera: Optional[str] = None,
        pos: Optional[list[float]] = None,
        target: Optional[list[float]] = None,
        fov: Optional[float] = None,
        width: int = 1200,
        height: int = 800,
        save_path: Optional[str] = None,
    ) -> Image:
        """Render a crisp 2D floor plan or 3D perspective PNG of a layout using headless Chromium WebGL."""
        png_bytes = await renderer.render_view(
            layout_id=layout_id,
            mode=mode,
            level=level,
            cutaway=cutaway,
            camera=camera,
            pos=pos,
            target=target,
            fov=fov,
            width=width,
            height=height,
            save_path=save_path,
        )
        return Image(data=png_bytes, format="png")

    @mcp.tool()
    def list_snapshots(layout_id: Optional[str] = None) -> str:
        """List user-captured 3D viewpoint snapshots and any attached AI concept renders."""
        return json.dumps(store.list_snapshots(layout_id=layout_id), indent=2)

    @mcp.tool()
    def get_snapshot(snapshot_id: str) -> list:
        """Fetch a captured snapshot's metadata (including file path & camera pose) plus its PNG image."""
        meta = store.get_snapshot(snapshot_id)
        img_name = Path(meta["snapshot_url"]).name
        img_path = store.snapshots_dir / img_name
        meta_with_path = {**meta, "local_image_path": str(img_path)}
        return [json.dumps(meta_with_path, indent=2), Image(path=img_path)]

    @mcp.tool()
    async def attach_concept_render(
        snapshot_id: str,
        image_path: str,
        prompt: str = "",
        notes: str = "",
    ) -> str:
        """Attach an AI-generated photorealistic concept render to a captured 3D snapshot and update the gallery live."""
        updated = store.attach_concept_render(
            snapshot_id=snapshot_id,
            source_image_path=image_path,
            prompt=prompt,
            notes=notes,
        )
        await broadcast({"type": "snapshot_updated", "snapshot_id": snapshot_id})
        return json.dumps(updated, indent=2)

    return mcp
