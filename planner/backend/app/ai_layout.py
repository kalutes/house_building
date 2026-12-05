"""AI-assisted additive YAML layout generation via Gemini API with streaming progress & Shapely self-repair."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
from typing import Any, Awaitable, Callable

import yaml

from .ai_render import ai_render_status
from .geometry import compile_layout
from .schema import CompiledLayout, LayoutSpec
from .store import LayoutStore

logger = logging.getLogger("house_studio.ai_layout")

SCHEMA_GUIDE = """
COORDINATE & SCHEMA RULES (ALL UNITS IN METERS):
- 2D plan coordinates: X increases East (right), Y increases South (down). Road is typically on North (Y <= 0), courtyard opens South (+Y).
- 3D camera coordinates: [x, y_up, z] where x = 2D X, z = 2D Y, y_up = height above ground (1F eye height = 1.58, 2F eye height = 4.40).
- Walls are AUTOMATICALLY derived from adjacent enclosed room boundaries! Never define a walls list.
  - Adjacent enclosed rooms MUST share exact edge coordinates (no overlaps and no accidental gaps!).
  - To omit an interior partition wall between two adjacent rooms (open-plan connection), add the neighbor's room id to `open_to: [neighbor_id]`.
  - Outdoor spaces (`kind: deck`, `balcony`, `courtyard`) are NOT enclosed; walls are only generated around enclosed rooms (`living`, `kitchen`, `bed`, `work`, `wet`, `circulation`, `storage`, `garage`).
- Room kinds: living | kitchen | bed | work | wet | circulation | storage | garage | deck | balcony | courtyard | void.
- Floor materials: oak | cherry | hinoki | tatami | tile | stone | concrete | cedar_deck | grass | none.
- Optional top-level style fields: `exterior_material: charcoal | plaster | cedar`, `eave_overhang: 0.28..0.90`, `roof: {style: flat | gable | shed, pitch_deg: 18, ridge_axis: x | y, ridge_ratio: 0.44, shed_high_side: north}`, `solar: {enabled: true, panel_watts: 435, edge_setback: 0.35, orientation: auto | portrait | landscape, include_lower_roofs: false, include_north_slope: false}`.
- Optional level field: `is_loft: true` for low-ceiling attic storage lofts (excluded from house floor area & FAR).
- Optional room fields: `floor_elevation: 0.22` (for raised koagari tatami platforms/steps), `open_to_below: true` (for stairs & double-height `void` 吹抜), `covered: true` (for covered porches/engawa under lower eaves), `railing_edges: [north, south, east, west]`, `railing_style: glass | wood_slats`.
- Each room defines EITHER `rect: [x, y, width, depth]` OR `polygon: [[x1, y1], [x2, y2], ...]`.
- `openings` MUST lie directly on a derived wall segment (exact collinear x1,y1 -> x2,y2 along a room edge!).
  - Opening kinds: door | sliding_door | sliding_glass | window | garage_door | opening.
  - Doors/sliders have `sill: 0.0`, `height: 2.1..2.3`. Windows typically have `sill: 0.75..1.15`, `height: 0.85..1.55`.
- `furniture` items use `preset`: sofa | coffee_table | tv_console | dining_table | round_dining_table | desk | window_bench | bed_single | bed_queen | bed_king | wardrobe | kitchen_counter | island | cooktop | sink | dishwasher | fridge | toilet | shower | bathtub | vanity | washer | stairs | car | deck_table | tree | shrub | bookshelf | attic_hatch | ac_unit.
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


def _stream_gemini_text_sync(
    model: str,
    messages: list[dict[str, Any]],
    thinking_level: str = "HIGH",
    on_progress: Callable[[str, int, int, float, str, str], None] | None = None,
) -> str:
    """Stream Gemini response with configurable ThinkingLevel so TCP stays alive & live progress flows."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment variable to enable AI layout editing."
        )

    from google import genai
    from google.genai import types

    # 15-minute HTTP timeout (900,000 ms) so deep thinking passes never time out prematurely
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=900_000),
    )
    contents = [
        types.Content(role=m["role"], parts=[types.Part.from_text(text=m["text"])])
        for m in messages
    ]
    sys_instruction = (
        "You are an expert Japanese residential architect editing declarative house-layout YAML files. "
        "Plan the updated coordinates decisively and concisely—do NOT loop endlessly re-checking arithmetic in thoughts, "
        "because our backend Shapely validator will automatically catch and report any overlap or wall-snap mismatch on the next pass. "
        "Always output a brief 1–2 sentence summary of what you changed, followed by the COMPLETE, valid updated YAML "
        "inside a single ```yaml ... ``` code block. Do not omit untouched rooms, openings, furniture, or cameras unless asked."
    )

    def _consume(cfg: types.GenerateContentConfig) -> tuple[str, str]:
        t0 = time.monotonic()
        thought_chars = 0
        out_parts: list[str] = []
        out_chars = 0
        pending_thought: list[str] = []
        pending_out: list[str] = []
        last_emit = 0.0
        finish_reason = ""

        for chunk in client.models.generate_content_stream(
            model=model,
            contents=contents,
            config=cfg,
        ):
            candidates = getattr(chunk, "candidates", None) or []
            for cand in candidates:
                fr = getattr(cand, "finish_reason", None)
                if fr:
                    finish_reason = str(fr)
                content = getattr(cand, "content", None)
                parts = getattr(content, "parts", None) or []
                for part in parts:
                    txt = getattr(part, "text", None) or ""
                    if not txt:
                        continue
                    if getattr(part, "thought", False):
                        thought_chars += len(txt)
                        pending_thought.append(txt)
                    else:
                        out_parts.append(txt)
                        out_chars += len(txt)
                        pending_out.append(txt)

            now = time.monotonic()
            if on_progress and (pending_thought or pending_out) and (now - last_emit >= 0.35):
                last_emit = now
                phase = "writing" if out_chars > 0 else "thinking"
                t_delta = "".join(pending_thought)
                o_delta = "".join(pending_out)
                pending_thought.clear()
                pending_out.clear()
                on_progress(phase, thought_chars, out_chars, now - t0, t_delta, o_delta)

        full_text = "".join(out_parts).strip()
        print(
            f"[ai_layout] Stream finished in {time.monotonic() - t0:.1f}s "
            f"(thoughts={thought_chars:,} chars, output={len(full_text):,} chars, finish_reason={finish_reason})",
            flush=True,
        )
        if on_progress:
            t_delta = "".join(pending_thought)
            o_delta = "".join(pending_out)
            on_progress("received", thought_chars, len(full_text), time.monotonic() - t0, t_delta, o_delta)
        return full_text, finish_reason

    level_map = {
        "LOW": types.ThinkingLevel.LOW,
        "MEDIUM": types.ThinkingLevel.MEDIUM,
        "HIGH": types.ThinkingLevel.HIGH,
    }
    chosen_level = level_map.get(thinking_level.upper(), types.ThinkingLevel.HIGH)

    # Note: Keep default temperature (1.0) for Gemini thinking models to avoid repetitive thinking loops.
    primary_cfg = types.GenerateContentConfig(
        system_instruction=sys_instruction,
        max_output_tokens=65536,
        thinking_config=types.ThinkingConfig(
            thinking_level=chosen_level,
            include_thoughts=True,
        ),
    )
    try:
        full_text, finish_reason = _consume(primary_cfg)
    except Exception as exc:
        err_low = str(exc).lower()
        if "thinking_level" in err_low or "thinkinglevel" in err_low:
            budget_map = {"LOW": 2048, "MEDIUM": 6144, "HIGH": 12288}
            fallback_cfg = types.GenerateContentConfig(
                system_instruction=sys_instruction,
                max_output_tokens=65536,
                thinking_config=types.ThinkingConfig(
                    thinking_budget=budget_map.get(thinking_level.upper(), 8192),
                    include_thoughts=True,
                ),
            )
            full_text, finish_reason = _consume(fallback_cfg)
        else:
            raise

    if not full_text:
        raise RuntimeError(
            f"Gemini returned no YAML output (finish_reason={finish_reason or 'unknown'}). "
            "Try lowering Thinking Level to MEDIUM or choosing another model."
        )
    return full_text


async def generate_layout_variant_with_gemini(
    store: LayoutStore,
    source_layout_id: str,
    instruction: str,
    new_title: str = "",
    model: str | None = None,
    thinking_level: str = "HIGH",
    max_repair_attempts: int = 2,
    broadcast: Callable[[dict], Awaitable[None]] | None = None,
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

    loop = asyncio.get_running_loop()
    total_passes = max_repair_attempts + 1

    last_log_t = 0.0

    def emit(
        message: str,
        pass_num: int,
        phase: str,
        *,
        thought_delta: str = "",
        output_delta: str = "",
        event_log: str = "",
        log_console: bool = True,
    ) -> None:
        if log_console:
            print(f"[ai_layout] Pass {pass_num}/{total_passes} ({chosen_model}): {message}", flush=True)
        if broadcast is not None:
            payload: dict[str, Any] = {
                "type": "ai_layout_progress",
                "pass": pass_num,
                "total_passes": total_passes,
                "phase": phase,
                "message": message,
            }
            if thought_delta:
                payload["thought_delta"] = thought_delta
            if output_delta:
                payload["output_delta"] = output_delta
            if event_log:
                payload["event_log"] = event_log
            asyncio.run_coroutine_threadsafe(broadcast(payload), loop)

    messages: list[dict[str, Any]] = [{"role": "user", "text": initial_prompt}]
    last_compiled: CompiledLayout | None = None
    last_spec: LayoutSpec | None = None
    last_summary = ""
    attempts = 0
    t_total = time.monotonic()

    for attempt in range(total_passes):
        attempts = attempt + 1
        start_msg = (
            f"Thinking through spatial layout changes ({thinking_level.upper()} thinking)…"
            if attempt == 0
            else "Repairing geometry / validation warnings…"
        )
        emit(start_msg, attempts, "thinking", event_log=start_msg)

        def on_stream_progress(
            phase: str,
            thought_chars: int,
            out_chars: int,
            elapsed: float,
            thought_delta: str,
            output_delta: str,
        ) -> None:
            nonlocal last_log_t
            now = time.monotonic()
            should_log = (now - last_log_t >= 2.0) or phase == "received"
            if should_log:
                last_log_t = now
            if phase == "thinking":
                emit(
                    f"Thinking deeply… ({elapsed:.0f}s · {thought_chars:,} thought chars)",
                    attempts,
                    "thinking",
                    thought_delta=thought_delta,
                    output_delta=output_delta,
                    log_console=should_log,
                )
            elif phase == "writing":
                emit(
                    f"Writing updated YAML… ({elapsed:.0f}s · {out_chars:,} chars)",
                    attempts,
                    "writing",
                    thought_delta=thought_delta,
                    output_delta=output_delta,
                    log_console=should_log,
                )
            elif phase == "received" and (thought_delta or output_delta):
                emit(
                    f"Received response ({elapsed:.0f}s · {out_chars:,} chars)",
                    attempts,
                    "writing",
                    thought_delta=thought_delta,
                    output_delta=output_delta,
                    log_console=False,
                )

        raw_reply = await asyncio.to_thread(
            _stream_gemini_text_sync, chosen_model, messages, thinking_level, on_stream_progress
        )
        messages.append({"role": "model", "text": raw_reply})
        yaml_str, summary = _extract_yaml_and_summary(raw_reply)
        if summary:
            last_summary = summary

        emit(
            "Validating YAML & Shapely room/wall geometry…",
            attempts,
            "validating",
            event_log="Validating YAML & Shapely room/wall geometry…",
        )

        # 1. Validate YAML & Pydantic schema
        try:
            raw_obj = yaml.safe_load(yaml_str)
            if not isinstance(raw_obj, dict):
                raise ValueError("Top-level YAML must be a mapping.")
            raw_obj["id"] = new_id
            spec = LayoutSpec.model_validate(raw_obj)
            compiled = compile_layout(spec)
        except Exception as exc:
            err_snippet = f"Validation error: {str(exc)[:240]}"
            emit(err_snippet, attempts, "repairing", event_log=err_snippet)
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

        # 2. Check Shapely geometry warnings
        if compiled.metrics.warnings and attempt < max_repair_attempts:
            warn_txt = "\n".join(f"- {w}" for w in compiled.metrics.warnings)
            emit(
                f"Found {len(compiled.metrics.warnings)} geometry warning(s); starting self-repair pass…",
                attempts,
                "repairing",
                event_log=f"Geometry warnings ({len(compiled.metrics.warnings)}):\n{warn_txt}",
            )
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

    if store._path(new_id).exists():
        new_id = _make_unique_layout_id(store, source_layout_id, new_title)
        last_spec.id = new_id

    saved_compiled = store.save_spec(last_spec)
    done_msg = f"Saved '{new_id}' cleanly in {time.monotonic() - t_total:.1f}s!"
    emit(done_msg, attempts, "done", event_log=done_msg)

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
