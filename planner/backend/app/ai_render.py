"""Direct Gemini API image-to-image architectural concept rendering & dynamic model discovery."""

from __future__ import annotations

import asyncio
import os
import re
import time
from pathlib import Path
from typing import Any

_MODEL_CACHE_TTL_SEC = 300.0
_model_cache: dict[str, Any] = {
    "ts": 0.0,
    "image_models": [],
    "text_models": [],
    "error": None,
}


def _image_model_sort_key(model_id: str, display_name: str = "") -> tuple[int, float, int, str]:
    """Sort newest image models first (e.g., Nano Banana 2.1, then Gemini 3.1/3 Pro/2.5)."""
    low = model_id.lower()
    m_nb = re.search(r"nano-banana-(\d+(?:\.\d+)?)", low)
    if m_nb:
        return (0, -float(m_nb.group(1)), 0, model_id)
    m_gem = re.search(r"gemini-(\d+(?:\.\d+)?)", low)
    ver = float(m_gem.group(1)) if m_gem else 0.0
    tier = 2 if "pro" in low else (1 if "lite" not in low else 0)
    return (1, -ver, -tier, model_id)


def _text_model_sort_key(model_id: str) -> tuple[int, float, int, str]:
    """Sort strongest Gemini reasoning/coding models first for YAML spatial editing."""
    low = model_id.lower()
    # Prefer Gemini 4 flagship models, then newer Gemini 3.x / 2.5 Pro / Flash
    m_gem = re.search(r"gemini-(\d+(?:\.\d+)?)", low)
    ver = float(m_gem.group(1)) if m_gem else 0.0
    if "neon" in low:
        tier = 4
    elif "pro" in low or "argon" in low:
        tier = 3
    elif "carbon" in low or ("flash" in low and "lite" not in low):
        tier = 2
    else:
        tier = 1
    is_gemini = 0 if low.startswith("gemini-") else 1
    return (is_gemini, -ver, -tier, model_id)


def _is_image_gen_model(model_id: str, display_name: str, actions: list[str]) -> bool:
    if "generateContent" not in actions:
        return False
    combined = f"{model_id} {display_name}".lower()
    return ("image" in combined) or ("banana" in combined)


def _is_text_edit_model(model_id: str, display_name: str, actions: list[str]) -> bool:
    if "generateContent" not in actions:
        return False
    low = f"{model_id} {display_name}".lower()
    if any(skip in low for skip in ("image", "banana", "embedding", "deep-research", "antigravity", "omni")):
        return False
    return model_id.lower().startswith("gemini-")


def _fetch_models_sync() -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return [], []

    from google import genai

    client = genai.Client(api_key=api_key)
    image_models: list[dict[str, str]] = []
    text_models: list[dict[str, str]] = []

    for m in client.models.list():
        raw_name = getattr(m, "name", "") or ""
        model_id = raw_name.removeprefix("models/")
        disp = (getattr(m, "display_name", "") or "").strip()
        actions = list(getattr(m, "supported_actions", None) or [])
        label = f"{disp} ({model_id})" if disp and disp.lower() != model_id.lower() else model_id
        entry = {"id": model_id, "label": label, "display_name": disp or model_id}

        if _is_image_gen_model(model_id, disp, actions):
            image_models.append(entry)
        elif _is_text_edit_model(model_id, disp, actions):
            text_models.append(entry)

    image_models.sort(key=lambda item: _image_model_sort_key(item["id"], item["display_name"]))
    text_models.sort(key=lambda item: _text_model_sort_key(item["id"]))
    return image_models, text_models


async def ai_render_status(refresh: bool = False) -> dict[str, Any]:
    configured = bool(os.environ.get("GEMINI_API_KEY", "").strip())
    if not configured:
        return {
            "configured": False,
            "default_model": None,
            "models": [],
            "default_text_model": None,
            "text_models": [],
            "error": None,
        }

    now = time.monotonic()
    if refresh or not _model_cache["image_models"] or (now - _model_cache["ts"] > _MODEL_CACHE_TTL_SEC):
        try:
            img_models, txt_models = await asyncio.to_thread(_fetch_models_sync)
            _model_cache["image_models"] = img_models
            _model_cache["text_models"] = txt_models
            _model_cache["ts"] = now
            _model_cache["error"] = None
        except Exception as exc:
            _model_cache["error"] = str(exc)

    img_models = _model_cache["image_models"]
    txt_models = _model_cache["text_models"]
    return {
        "configured": True,
        "default_model": img_models[0]["id"] if img_models else None,
        "models": img_models,
        "default_text_model": txt_models[0]["id"] if txt_models else None,
        "text_models": txt_models,
        "error": _model_cache["error"],
    }


def build_architectural_prompt(camera: dict[str, Any], style_notes: str = "") -> str:
    mode = (camera or {}).get("mode", "walk")
    is_exterior = mode == "orbit" or ((camera or {}).get("pos", [0, 1.6, 0])[1] > 3.5)

    view_guidance = (
        "This is an exterior/elevated architectural drone photograph of a custom Japanese timber house. "
        "Replace any empty gray background outside the plot with an understated, realistic Japanese coastal residential neighborhood (quiet paved road, neighboring low-rise homes, soft late-afternoon coastal daylight, natural sky). "
        "Keep dark standing-seam galvalume steel outer cladding, rich vertical Japanese cedar siding (板張り) facing the courtyard, warm cedar wood soffits under the dark metal roofs, natural hardwood deck, delicate Japanese maple and evergreen courtyard trees, stepping stones, and clean vertical cedar privacy fencing."
        if is_exterior
        else "This is an eye-level interior architectural photograph of a custom Japanese timber home. "
        "Upgrade the surfaces to authentic handcrafted materials: natural wide-plank oiled Japanese oak flooring, matte lime plaster interior walls, bespoke warm timber cabinetry and joinery, slim black aluminum window/sliding-door frames, natural stone/quartz countertops, and warm sunlit courtyard greenery with vertical cedar siding visible through the glass windows and sliding doors."
    )

    custom_block = f"\n\nADDITIONAL STYLE DIRECTION FROM HOMEOWNER:\n{style_notes.strip()}" if style_notes.strip() else ""

    return (
        "Transform the provided 3D architectural model screenshot into a photorealistic architectural photograph.\n\n"
        "CRITICAL GEOMETRY & ALIGNMENT RULES (for an interactive Before/After comparison slider):\n"
        "- Preserve the EXACT camera angle, focal length, framing, perspective, wall/roof geometry, window/door positions, furniture placement, and proportions 1:1 from the reference image.\n"
        "- Do NOT move, zoom, crop, rotate, or add/remove architectural volumes or major openings.\n\n"
        f"MATERIAL & ATMOSPHERE:\n{view_guidance}\n"
        "- Editorial Japanese architectural magazine photography style (natural global illumination, soft realistic shadows, inviting daylight, zero text, zero watermarks, no people)."
        f"{custom_block}"
    )


def _generate_sync(image_path: Path, prompt: str, model: str) -> tuple[bytes, str]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment variable on the server to enable direct AI rendering."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    raw_bytes = image_path.read_bytes()
    mime = "image/jpeg" if image_path.suffix.lower() in (".jpg", ".jpeg") else "image/png"

    response = client.models.generate_content(
        model=model,
        contents=[
            prompt,
            types.Part.from_bytes(data=raw_bytes, mime_type=mime),
        ],
        config=types.GenerateContentConfig(
            response_modalities=["IMAGE"],
        ),
    )

    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline = getattr(part, "inline_data", None)
            if inline is not None and getattr(inline, "data", None):
                out_mime = getattr(inline, "mime_type", None) or "image/png"
                ext = ".jpg" if "jpeg" in out_mime or "jpg" in out_mime else ".png"
                return bytes(inline.data), ext

    raise RuntimeError("Gemini did not return an image in the response. Try another model or prompt.")


async def render_snapshot_with_gemini(
    image_path: Path,
    camera: dict[str, Any],
    style_notes: str = "",
    model: str | None = None,
) -> tuple[bytes, str, str, str]:
    chosen_model = (model or "").strip()
    if not chosen_model:
        status = await ai_render_status()
        chosen_model = status.get("default_model") or ""
    if not chosen_model:
        raise RuntimeError("No Gemini image-generation models were found for this API key.")
    prompt = build_architectural_prompt(camera=camera, style_notes=style_notes)
    img_bytes, ext = await asyncio.to_thread(_generate_sync, image_path, prompt, chosen_model)
    return img_bytes, ext, prompt, chosen_model
