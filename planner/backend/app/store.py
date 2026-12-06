"""YAML persistence for layouts, undo checkpoints, and AI Concept Render snapshots."""

from __future__ import annotations

import base64
import json
import os
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

import yaml

from .geometry import compile_layout
from .schema import CompiledLayout, LayoutSpec, SnapshotMeta

REPO_ROOT = Path(__file__).resolve().parents[3]
LAYOUTS_DIR = Path(os.environ.get("HOUSE_LAYOUTS_DIR", str(REPO_ROOT / "layouts")))
SNAPSHOTS_DIR = LAYOUTS_DIR / "snapshots"
HISTORY_DIR = LAYOUTS_DIR / ".history"


def _safe_id(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip()).strip("_")
    if not cleaned:
        raise ValueError("Invalid layout identifier")
    return cleaned


class LayoutStore:
    def __init__(self, layouts_dir: Path = LAYOUTS_DIR):
        self.layouts_dir = layouts_dir
        self.snapshots_dir = layouts_dir / "snapshots"
        self.history_dir = layouts_dir / ".history"
        self.layouts_dir.mkdir(parents=True, exist_ok=True)
        self.snapshots_dir.mkdir(parents=True, exist_ok=True)
        self.history_dir.mkdir(parents=True, exist_ok=True)

    def _path(self, layout_id: str) -> Path:
        return self.layouts_dir / f"{_safe_id(layout_id)}.yaml"

    def list_layouts(self) -> list[dict]:
        items: list[dict] = []
        for p in sorted(self.layouts_dir.glob("*.yaml")):
            try:
                spec = self.load_spec(p.stem)
                compiled = compile_layout(spec)
                items.append(
                    {
                        "id": spec.id,
                        "title": spec.title,
                        "description": spec.description,
                        "house_1f_m2": compiled.metrics.house_1f_m2,
                        "house_2f_m2": compiled.metrics.house_2f_m2,
                        "house_total_m2": compiled.metrics.house_total_m2,
                        "loft_m2": compiled.metrics.loft_m2,
                        "garage_m2": compiled.metrics.garage_m2,
                        "enclosed_total_m2": compiled.metrics.enclosed_total_m2,
                        "plot_m2": compiled.metrics.plot_m2,
                        "bcr_pct": compiled.metrics.bcr_pct,
                        "bcr_limit_pct": compiled.metrics.bcr_limit_pct,
                        "bcr_ok": compiled.metrics.bcr_ok,
                        "roof_style": spec.roof.style,
                        "solar_kw_dc": compiled.solar.total_kw_dc if compiled.solar.enabled else 0.0,
                    }
                )
            except Exception as exc:
                items.append({"id": p.stem, "title": p.stem, "error": str(exc)})
        return items

    def load_spec(self, layout_id: str) -> LayoutSpec:
        p = self._path(layout_id)
        if not p.exists():
            raise FileNotFoundError(f"Layout '{layout_id}' not found at {p}")
        data = yaml.safe_load(p.read_text(encoding="utf-8"))
        return LayoutSpec.model_validate(data)

    def load_compiled(self, layout_id: str) -> CompiledLayout:
        return compile_layout(self.load_spec(layout_id))

    def save_spec(self, spec: LayoutSpec, checkpoint_note: str = "") -> CompiledLayout:
        p = self._path(spec.id)
        if p.exists():
            ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            backup = self.history_dir / f"{spec.id}_{ts}.yaml"
            shutil.copy2(p, backup)
        compiled = compile_layout(spec)
        payload = spec.model_dump(mode="json", exclude_none=True)
        p.write_text(yaml.safe_dump(payload, sort_keys=False, allow_unicode=True), encoding="utf-8")
        return compiled

    def delete_layout(self, layout_id: str) -> None:
        p = self._path(layout_id)
        if not p.exists():
            raise FileNotFoundError(f"Layout '{layout_id}' not found")
        p.unlink()

    # --- Snapshots & AI Concept Render Bridge ---

    def _snapshots_index_path(self) -> Path:
        return self.snapshots_dir / "index.json"

    def _load_snapshots_index(self) -> list[dict]:
        p = self._snapshots_index_path()
        if not p.exists():
            return []
        return json.loads(p.read_text(encoding="utf-8"))

    def _save_snapshots_index(self, entries: list[dict]) -> None:
        self._snapshots_index_path().write_text(json.dumps(entries, indent=2), encoding="utf-8")

    def list_snapshots(self, layout_id: str | None = None) -> list[dict]:
        entries = self._load_snapshots_index()
        if layout_id:
            entries = [e for e in entries if e.get("layout_id") == layout_id]
        return list(reversed(entries))

    def get_snapshot(self, snapshot_id: str) -> dict:
        for e in self._load_snapshots_index():
            if e["id"] == snapshot_id:
                return e
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' not found")

    def create_snapshot(
        self, layout_id: str, label: str, image_data_url: str, camera: dict
    ) -> SnapshotMeta:
        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        snap_id = f"{_safe_id(layout_id)}_{ts}"
        img_name = f"{snap_id}.png"
        img_path = self.snapshots_dir / img_name

        # Decode base64 PNG from data URL or raw base64
        b64 = image_data_url.split(",", 1)[1] if "," in image_data_url else image_data_url
        img_path.write_bytes(base64.b64decode(b64))

        entry = SnapshotMeta(
            id=snap_id,
            layout_id=layout_id,
            created_at=datetime.now(timezone.utc).isoformat(),
            label=label or "3D Viewpoint",
            camera=camera,
            snapshot_url=f"/snapshots/{img_name}",
            concept_renders=[],
        )
        entries = self._load_snapshots_index()
        entries.append(entry.model_dump())
        self._save_snapshots_index(entries)
        return entry

    def attach_concept_render(
        self, snapshot_id: str, source_image_path: str, prompt: str = "", notes: str = ""
    ) -> dict:
        src = Path(source_image_path)
        if not src.exists():
            raise FileNotFoundError(f"Concept render image not found: {source_image_path}")
        entries = self._load_snapshots_index()
        for e in entries:
            if e["id"] == snapshot_id:
                idx = len(e.get("concept_renders", [])) + 1
                ext = src.suffix.lower() or ".png"
                dst_name = f"{snapshot_id}_concept_{idx}{ext}"
                dst = self.snapshots_dir / dst_name
                if src.resolve() != dst.resolve():
                    shutil.copy2(src, dst)
                render_rec = {
                    "id": f"concept_{idx}",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "image_url": f"/snapshots/{dst_name}",
                    "prompt": prompt,
                    "notes": notes,
                }
                e.setdefault("concept_renders", []).append(render_rec)
                self._save_snapshots_index(entries)
                return e
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' not found")

    def attach_concept_render_bytes(
        self,
        snapshot_id: str,
        image_bytes: bytes,
        ext: str = ".png",
        prompt: str = "",
        notes: str = "",
    ) -> dict:
        entries = self._load_snapshots_index()
        for e in entries:
            if e["id"] == snapshot_id:
                idx = len(e.get("concept_renders", [])) + 1
                clean_ext = ext if ext.startswith(".") else f".{ext}"
                dst_name = f"{snapshot_id}_concept_{idx}{clean_ext}"
                dst = self.snapshots_dir / dst_name
                dst.write_bytes(image_bytes)
                render_rec = {
                    "id": f"concept_{idx}",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "image_url": f"/snapshots/{dst_name}",
                    "prompt": prompt,
                    "notes": notes,
                }
                e.setdefault("concept_renders", []).append(render_rec)
                self._save_snapshots_index(entries)
                return e
        raise FileNotFoundError(f"Snapshot '{snapshot_id}' not found")
