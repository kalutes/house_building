"""Direct Gemini API image-to-image architectural concept rendering."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Any

DEFAULT_MODEL = os.environ.get("GEMINI_IMAGE_MODEL", "gemini-3.1-flash-image-preview")

AVAILABLE_MODELS = [
    {"id": "gemini-3.1-flash-image-preview", "label": "Gemini 3.1 Flash Image (Fast & Sharp)"},
    {"id": "gemini-3-pro-image-preview", "label": "Gemini 3 Pro Image (Highest Fidelity)"},
    {"id": "gemini-2.5-flash-image", "label": "Gemini 2.5 Flash Image (GA)"},
]


def ai_render_status() -> dict[str, Any]:
    return {
        "configured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        "default_model": os.environ.get("GEMINI_IMAGE_MODEL", DEFAULT_MODEL),
        "models": AVAILABLE_MODELS,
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
    chosen_model = (model or os.environ.get("GEMINI_IMAGE_MODEL") or DEFAULT_MODEL).strip()
    prompt = build_architectural_prompt(camera=camera, style_notes=style_notes)
    img_bytes, ext = await asyncio.to_thread(_generate_sync, image_path, prompt, chosen_model)
    return img_bytes, ext, prompt, chosen_model
