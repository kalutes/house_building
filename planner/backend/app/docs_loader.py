"""Load structured bilingual JSON specification documents from docs/."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
DOCS_DIR = Path(os.environ.get("HOUSE_DOCS_DIR", str(REPO_ROOT / "docs")))


def _compute_counts(doc: dict[str, Any]) -> dict[str, int]:
    counts = {"total": 0, "required": 0, "preferred": 0, "target": 0, "optional": 0}
    for sec in doc.get("sections", []):
        for req in sec.get("requirements", []):
            counts["total"] += 1
            p = req.get("priority", "")
            if p in counts:
                counts[p] += 1
    return counts


def load_all_docs(docs_dir: Path = DOCS_DIR) -> list[dict[str, Any]]:
    if not docs_dir.exists():
        return []
    docs: list[dict[str, Any]] = []
    for p in sorted(docs_dir.rglob("*.json")):
        data = json.loads(p.read_text(encoding="utf-8"))
        data["file_path"] = f"docs/{p.relative_to(docs_dir).as_posix()}"
        data["counts"] = _compute_counts(data)
        docs.append(data)
    docs.sort(key=lambda d: (d.get("order", 999), d.get("slug", "")))
    return docs
