"""Unit tests for layout compilation, wall derivation, zoning math, and JSON docs loader."""

from pathlib import Path

from app.docs_loader import load_all_docs
from app.store import LayoutStore

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLES_DIR = REPO_ROOT / "examples"


def test_sample_layout_compiles_cleanly():
    store = LayoutStore(layouts_dir=EXAMPLES_DIR / "layouts")
    compiled = store.load_compiled("sample_house")
    m = compiled.metrics
    assert m.warnings == [], f"Unexpected geometry warnings: {m.warnings}"
    assert abs(m.house_1f_m2 - 48.0) < 0.05
    assert abs(m.house_2f_m2 - 32.0) < 0.05
    assert abs(m.garage_m2 - 24.0) < 0.05
    assert abs(m.plot_m2 - 196.0) < 0.1
    assert m.bcr_ok is True
    assert m.far_ok is True
    # Courtyard-facing exterior walls should receive cedar cladding
    cedar_walls = [w for w in compiled.levels[0].walls if w.exterior_material == "cedar"]
    assert len(cedar_walls) >= 1
    assert len(compiled.roofs) >= 2


def test_docs_loader_loads_bilingual_json_specs():
    docs = load_all_docs(docs_dir=EXAMPLES_DIR / "docs")
    assert len(docs) >= 1
    doc = docs[0]
    assert doc["slug"] == "overview"
    assert doc["counts"]["required"] == 1
    req = doc["sections"][0]["requirements"][0]
    assert req["name"]["en"] and req["name"]["ja"]
    assert req["spec"]["en"] and req["spec"]["ja"]


def test_local_private_layouts_when_present():
    """Also validate local private layouts & docs when running on the developer machine."""
    private_layouts = REPO_ROOT / "layouts"
    if (private_layouts / "u_courtyard_188m2.yaml").exists():
        store = LayoutStore(layouts_dir=private_layouts)
        compiled = store.load_compiled("u_courtyard_188m2")
        assert compiled.metrics.warnings == []
        assert abs(compiled.metrics.house_total_m2 - 188.0) < 0.5
    private_docs = REPO_ROOT / "docs"
    if (private_docs / "overview.json").exists():
        docs = load_all_docs(docs_dir=private_docs)
        assert len(docs) >= 6


def test_ai_render_prompt_and_model_sort():
    from app.ai_layout import _extract_yaml_and_summary, _make_unique_layout_id
    from app.ai_render import _image_model_sort_key, _text_model_sort_key, build_architectural_prompt

    ext_prompt = build_architectural_prompt({"mode": "orbit", "pos": [1, 10, 20]}, "golden hour")
    assert "drone photograph" in ext_prompt and "golden hour" in ext_prompt
    int_prompt = build_architectural_prompt({"mode": "walk", "pos": [3, 1.58, 8]})
    assert "eye-level interior" in int_prompt

    ordered_img = sorted(
        [
            "gemini-2.5-flash-image",
            "gemini-3.1-flash-lite-image",
            "gemini-3.1-flash-image",
            "gemini-3-pro-image",
            "gemini-nano-banana-2.1",
        ],
        key=_image_model_sort_key,
    )
    assert ordered_img[0] == "gemini-nano-banana-2.1"
    assert ordered_img[1] == "gemini-3.1-flash-image"

    ordered_txt = sorted(
        ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-3.8-flash", "gemini-4-neon"],
        key=_text_model_sort_key,
    )
    assert ordered_txt[0] == "gemini-4-neon"

    # Verify YAML extraction & additive-only unique ID generation
    y, s = _extract_yaml_and_summary("Trimmed living wing.\n```yaml\nid: test\n```")
    assert y == "id: test"
    assert "Trimmed" in s
    store = LayoutStore(layouts_dir=EXAMPLES_DIR / "layouts")
    assert _make_unique_layout_id(store, "sample_house", "sample_house") == "sample_house_v2"
    assert _make_unique_layout_id(store, "sample_house", "") == "sample_house_v2"

