"""Pydantic v2 schema for declarative YAML house layouts and derived geometry."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field, model_validator

RoomKind = Literal[
    "living",
    "kitchen",
    "bed",
    "work",
    "wet",
    "circulation",
    "storage",
    "garage",
    "deck",
    "balcony",
    "courtyard",
    "void",
]

OpeningKind = Literal[
    "door",
    "sliding_door",
    "sliding_glass",
    "window",
    "garage_door",
    "opening",
]

RoadSide = Literal["north", "south", "east", "west"]

OUTDOOR_KINDS = {"deck", "balcony", "courtyard"}


class RectBox(BaseModel):
    x: float
    y: float
    w: float
    d: float


class PlotSpec(BaseModel):
    x_min: float = -1.2
    y_min: float = -5.0
    width: float = 16.0
    depth: float = 18.5
    road_side: RoadSide = "north"
    bcr_limit_pct: float = 50.0
    far_limit_pct: float = 100.0
    driveway: Optional[RectBox] = None
    entry_walk: Optional[RectBox] = None
    fence_height: float = 1.65


class RoomSpec(BaseModel):
    id: str
    name: str
    kind: RoomKind = "living"
    rect: Optional[tuple[float, float, float, float]] = None
    polygon: Optional[list[tuple[float, float]]] = None
    enclosed: Optional[bool] = None
    floor_material: Optional[str] = None
    floor_elevation: float = 0.0
    open_to: list[str] = Field(default_factory=list)
    open_to_below: bool = False
    covered: bool = False
    railing_edges: list[Literal["north", "south", "east", "west"]] = Field(default_factory=list)
    railing_style: Literal["glass", "wood_slats"] = "glass"
    notes: str = ""

    @model_validator(mode="after")
    def validate_shape(self) -> "RoomSpec":
        if self.rect is None and (not self.polygon or len(self.polygon) < 3):
            raise ValueError(f"Room '{self.id}' must define either rect or polygon (>= 3 pts)")
        if self.enclosed is None:
            self.enclosed = self.kind not in OUTDOOR_KINDS
        if self.floor_material is None:
            self.floor_material = {
                "living": "oak",
                "kitchen": "oak",
                "bed": "oak",
                "work": "oak",
                "circulation": "oak",
                "storage": "oak",
                "wet": "tile",
                "garage": "concrete",
                "deck": "cedar_deck",
                "balcony": "cedar_deck",
                "courtyard": "grass",
                "void": "none",
            }.get(self.kind, "oak")
        return self

    def get_polygon(self) -> list[tuple[float, float]]:
        if self.polygon:
            return [(round(float(p[0]), 4), round(float(p[1]), 4)) for p in self.polygon]
        assert self.rect is not None
        x, y, w, d = self.rect
        x1, y1 = round(float(x), 4), round(float(y), 4)
        x2, y2 = round(float(x + w), 4), round(float(y + d), 4)
        return [(x1, y1), (x2, y1), (x2, y2), (x1, y2)]


class OpeningSpec(BaseModel):
    id: str
    kind: OpeningKind = "door"
    x1: float
    y1: float
    x2: float
    y2: float
    sill: float = 0.0
    height: float = 2.1
    swing: Literal["left", "right", "none"] = "left"


class FurnitureSpec(BaseModel):
    id: str
    preset: str
    x: float
    y: float
    w: float
    d: float
    h: Optional[float] = None
    rot: float = 0.0
    elevation: float = 0.0
    label: Optional[str] = None
    color: Optional[str] = None


class LevelSpec(BaseModel):
    id: str
    name: str
    elevation: float = 0.0
    height: float = 2.6
    slab_thickness: float = 0.22
    is_loft: bool = False
    rooms: list[RoomSpec] = Field(default_factory=list)
    openings: list[OpeningSpec] = Field(default_factory=list)
    furniture: list[FurnitureSpec] = Field(default_factory=list)


class CameraBookmark(BaseModel):
    id: str
    name: str
    mode: Literal["walk", "orbit"] = "walk"
    pos: tuple[float, float, float]
    target: tuple[float, float, float]
    level: str = "all"
    fov: float = 65.0


class SunConfig(BaseModel):
    month: int = 12
    hour: float = 13.5


class LayoutSpec(BaseModel):
    id: str
    title: str
    description: str = ""
    courtyard_rect: Optional[RectBox] = None
    exterior_material: Literal["charcoal", "plaster", "cedar"] = "charcoal"
    eave_overhang: float = 0.28
    plot: PlotSpec = Field(default_factory=PlotSpec)
    levels: list[LevelSpec] = Field(default_factory=list)
    cameras: list[CameraBookmark] = Field(default_factory=list)
    sun: SunConfig = Field(default_factory=SunConfig)


# --- Derived geometry models sent to frontend & MCP metrics ---

class WallOpeningCut(BaseModel):
    id: str
    kind: OpeningKind
    t_start: float  # distance in meters along wall from (x1, y1)
    t_end: float
    sill: float
    height: float
    swing: Literal["left", "right", "none"] = "left"


class DerivedWall(BaseModel):
    id: str
    level_id: str
    x1: float
    y1: float
    x2: float
    y2: float
    length: float
    thickness: float
    height: float
    kind: Literal["exterior", "interior", "fire"]
    exterior_material: Literal["cedar", "charcoal", "plaster"] = "plaster"
    nx: float  # unit normal pointing toward exterior (for exterior walls)
    ny: float
    openings: list[WallOpeningCut] = Field(default_factory=list)


class DerivedRoom(BaseModel):
    id: str
    level_id: str
    name: str
    kind: RoomKind
    polygon: list[tuple[float, float]]
    area_m2: float
    centroid: tuple[float, float]
    bounds: tuple[float, float, float, float]  # minx, miny, maxx, maxy
    enclosed: bool
    floor_material: str
    floor_elevation: float = 0.0
    open_to_below: bool
    railing_edges: list[str]
    railing_style: Literal["glass", "wood_slats"] = "glass"
    notes: str


class RoofSlab(BaseModel):
    id: str
    elevation: float
    thickness: float
    polygon: list[tuple[float, float]]
    holes: list[list[tuple[float, float]]] = Field(default_factory=list)
    material: str = "slate_roof"


class LevelGeometry(BaseModel):
    id: str
    name: str
    elevation: float
    height: float
    slab_thickness: float
    is_loft: bool = False
    rooms: list[DerivedRoom]
    walls: list[DerivedWall]
    furniture: list[FurnitureSpec]


class LayoutMetrics(BaseModel):
    house_1f_m2: float
    house_2f_m2: float
    house_total_m2: float
    loft_m2: float = 0.0
    garage_m2: float
    enclosed_total_m2: float
    deck_m2: float
    balcony_m2: float
    courtyard_m2: float
    plot_m2: float
    footprint_m2: float
    bcr_pct: float
    bcr_limit_pct: float
    bcr_ok: bool
    far_countable_m2: float
    far_pct: float
    far_limit_pct: float
    far_ok: bool
    garage_far_exempt_m2: float
    warnings: list[str] = Field(default_factory=list)


class CompiledLayout(BaseModel):
    spec: LayoutSpec
    levels: list[LevelGeometry]
    roofs: list[RoofSlab]
    metrics: LayoutMetrics


class SnapshotMeta(BaseModel):
    id: str
    layout_id: str
    created_at: str
    label: str
    camera: dict
    snapshot_url: str
    concept_renders: list[dict] = Field(default_factory=list)
