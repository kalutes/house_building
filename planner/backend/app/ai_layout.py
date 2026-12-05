"""AI-assisted additive YAML layout generation via Gemini API with Shapely self-repair loop."""

from __future__ import annotations

import asyncio
import json
import os
import re
from typing import Any

import yaml

from .ai_render import ai_render_status
from .geometry import compile_layout
from .schema import CompiledLayout, LayoutSpec
from .store import LayoutStore

SCHEMA_GUIDE = """
COORDINATE & SCHEMA RULES (ALL UNITS IN METERS):
- 2D plan coordinates: X increases East (right), Y increases South (down). Road is typically on North (Y <= 0), courtyard opens South (+Y).
- 3D camera coordinates: [x, y_up, z] where x = 2D X, z = 2D Y, y_up = height above ground (1F eye height = 1.58, 2F eye height = 4.40).
- Walls are AUTOMATICALLY derived from adjacent enclosed room boundaries! Never define a walls list.
  - Adjacent enclosed rooms MUST share exact edge coordinates (no overlaps and no accidental gaps!).
  - To omit an interior partition wall between two adjacent rooms (open-plan connection), add the neighbor's room id to `open_to: [neighbor_id]`.
  - Outdoor spaces (`kind: deck`, `balcony`, `courtyard`) are NOT enclosed; walls are only generated around enclosed rooms (`living`, `kitchen`, `bed`, `work`, `wet`, `circulation`, `storage`, `garage`).
- Room kinds: living | kitchen | bed | work | wet | circulation | storage | garage | deck | balcony | courtyard | void.
- Each room defines EITHER `rect: [x, y, width, depth]` OR `polygon: [[x1, y1], [x2, y2], ...]`.
- `openings` MUST lie directly on a derived wall segment (exact collinear x1,y1 -> x2,y2 along a room edge!).
  - Opening kinds: door | sliding_door | sliding_glass | window | garage_door | opening.
  - Doors/sliders have `sill: 0.0`, `height: 2.1..2.3`. Windows typically have `sill: 0.75..1.15`, `height: 0.85..1.55`.
- `furniture` items use `preset`: sofa | coffee_table | tv_console | dining_table | desk | bed_single | bed_queen | bed_king | wardrobe | kitchen_counter | island | cooktop | sink | dishwasher | fridge | toilet | shower | bathtub | vanity | washer | stairs | car | deck_table | tree | shrub | bookshelf.
  - `x, y` is the CENTER of the furniture piece in meters; keep furniture cleanly inside its room bounds!
- Keep `courtyard_rect` updated if the courtyard changes so courtyard-facing walls automatically get vertical cedar siding.
- Keep `plot` (`x_min, y_min, width, depth, driveway, entry_walk`) containing the entire 1F footprint with comfortable setbacks.
- Keep `1F` stairs (`gstairs`) and `2F` stairs (`ustairs` with `open_to_below: true`) aligned directly on top of each other.
"""


def _extract_yaml_and_summary(raw_text: str) -> tuple[str, str]:
    """Extract YAML block and concise explanation from Gemini response."""
    text = raw_text.strip()
    summary = ""
    yaml_str = text

    # Prefer fenced ```yaml ... ``` block
    m = re.search(r"```(?:ya?ml)?\s*\n(.*?)```", text, flags=re.DOTALL | re.IGNORECASE)
    if m:
        yaml_str = m.group(1).strip()
        before = text[: m.start()].strip()
        after = text[m.end() :].strip()
        summary = (before or after).strip()
    return yaml_str, summary[:500]


def _slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "_", text.lower()).strip("_")
    return s[:40] or "variant"


def _make_unique_layout_id(store: LayoutStore, base_id: str, requested_name: str = "") -> str:
    """Guarantee additive-only layout IDs—never overwrite an existing layout file."""
    if requested_name.strip():
        candidate = _slugify(requested_name)
    else:
        # Strip trailing _vN if present so we increment cleanly: foo_v2 -> foo_v3
        stem = re.sub(r"_v\d+$", "", base_id)
        candidate = f"{stem}_v2"

    existing = {item["id"] for item in store.list_layouts()}
    if candidate not in existing:
        return candidate

    n = 2
    stem = re.sub(r"(_v?\d+)$", "", candidate)
    while f"{stem}_v{n}" in existing:
        n += 1
    return f"{stem}_v{n}"


def _call_gemini_text_sync(model: str, messages: list[dict[str, Any]]) -> str:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment variable to enable AI layout editing."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    contents = [
        types.Content(role=m["role"], parts=[types.Part.from_text(text=m["text"])])
        for m in messages
    ]
    sys_instruction = (
        "You are an expert Japanese residential architect editing declarative house-layout YAML files. "
        "Always output a brief 1–2 sentence summary of what you changed, followed by the COMPLETE, valid updated YAML "
        "inside a single ```yaml ... ``` code block. Do not omit untouched rooms, openings, furniture, or cameras unless asked."
    )

    try:
        response = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=sys_instruction,
                temperature=0.25,
                thinking_config=types.ThinkingConfig(
                    thinking_level=types.ThinkingLevel.HIGH,
                ),
            ),
        )
    except Exception as exc:
        # Older models (e.g., Gemini 2.5) may expect thinking_budget instead of thinking_level
        if "thinking_level" in str(exc).lower() or "thinkinglevel" in str(exc).lower():
            response = client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=sys_instruction,
                    temperature=0.25,
                    thinking_config=types.ThinkingConfig(thinking_budget=8192),
                ),
            )
        else:
            raise

    txt = getattr(response, "text", None)
    if not txt:
        raise RuntimeError("Gemini returned an empty response.")
    return txt


async def generate_layout_variant_with_gemini(
    store: LayoutStore,
    source_layout_id: str,
    instruction: str,
    new_title: str = "",
    model: str | None = None,
    max_repair_attempts: int = 2,
) -> dict[str, Any]:
    if not instruction.strip():
        raise ValueError("Please describe the layout change you want.")

    chosen_model = (model or "").strip()
    if not chosen_model:
        status = await ai_render_status()
        chosen_model = status.get("default_text_model") or ""
    if not chosen_model:
        raise RuntimeError("No Gemini reasoning/text models are available for this API key.")

    source_spec = store.load_spec(source_layout_id)
    source_compiled = compile_layout(source_spec)
    source_yaml = yaml.safe_dump(
        source_spec.model_dump(mode="json", exclude_none=True),
        sort_keys=False,
        allow_unicode=True,
    )

    new_id = _make_unique_layout_id(store, source_layout_id, new_title)
    suggested_title = new_title.strip() or f"{source_spec.title} (Variant)"

    initial_prompt = (
        f"{SCHEMA_GUIDE}\n\n"
        f"CURRENT LAYOUT METRICS:\n{json.dumps(source_compiled.metrics.model_dump(), indent=2)}\n\n"
        f"CURRENT LAYOUT YAML (`{source_layout_id}`):\n```yaml\n{source_yaml}```\n\n"
        f"HOMEOWNER EDIT REQUEST:\n{instruction.strip()}\n\n"
        f"Set `id: {new_id}` and update `title` accurately (e.g., reflecting the new floor area or concept; suggested title: `{suggested_title}`). "
        f"Ensure ZERO overlapping rooms, ZERO un-snapped openings, and that every wall/room/furniture coordinate is geometrically consistent."
    )

    messages: list[dict[str, Any]] = [{"role": "user", "text": initial_prompt}]
    last_compiled: CompiledLayout | None = None
    last_spec: LayoutSpec | None = None
    last_summary = ""
    attempts = 0

    for attempt in range(max_repair_attempts + 1):
        attempts = attempt + 1
        raw_reply = await asyncio.to_thread(_call_gemini_text_sync, chosen_model, messages)
        messages.append({"role": "model", "text": raw_reply})
        yaml_str, summary = _extract_yaml_and_summary(raw_reply)
        if summary:
            last_summary = summary

        # 1. Validate YAML & Pydantic schema
        try:
            raw_obj = yaml.safe_load(yaml_str)
            if not isinstance(raw_obj, dict):
                raise ValueError("Top-level YAML must be a mapping.")
            # Enforce additive-only ID (never allow model to overwrite an existing layout)
            raw_obj["id"] = new_id
            spec = LayoutSpec.model_validate(raw_obj)
            compiled = compile_layout(spec)
        except Exception as exc:
            if attempt < max_repair_attempts:
                messages.append(
                    {
                        "role": "user",
                        "text": (
                            f"Your YAML failed validation with this error:\n{exc}\n\n"
                            "Please fix the error and return the complete corrected ```yaml ... ``` block."
                        ),
                    }
                )
                continue
            raise RuntimeError(f"Generated layout failed validation after {attempts} attempts: {exc}") from exc

        last_spec = spec
        last_compiled = compiled

        # 2. Check Shapely geometry warnings (overlaps, un-snapped openings, plot overflow)
        if compiled.metrics.warnings and attempt < max_repair_attempts:
            warn_txt = "\n".join(f"- {w}" for w in compiled.metrics.warnings)
            messages.append(
                {
                    "role": "user",
                    "text": (
                        f"Your layout parsed, but our geometry engine flagged these spatial issues:\n{warn_txt}\n\n"
                        "Please adjust the room polygons, openings, or plot bounds to eliminate all warnings, "
                        "and return the complete corrected ```yaml ... ``` block."
                    ),
                }
            )
            continue
        break

    assert last_spec is not None and last_compiled is not None

    # Double-check additive guarantee right before saving
    if store._path(new_id).exists():
        new_id = _make_unique_layout_id(store, source_layout_id, new_title)
        last_spec.id = new_id

    saved_compiled = store.save_spec(last_spec)
    return {
        "id": new_id,
        "source_layout_id": source_layout_id,
        "model": chosen_model,
        "attempts": attempts,
        "summary": last_summary or f"Created new layout variant '{last_spec.title}'.",
        "source_metrics": source_compiled.metrics.model_dump(),
        "metrics": saved_compiled.metrics.model_dump(),
        "compiled": saved_compiled.model_dump(),
    }
