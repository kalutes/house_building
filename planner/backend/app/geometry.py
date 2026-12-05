"""Shapely-based wall-graph derivation, opening snapping, roof generation, and zoning math."""

from __future__ import annotations

import math
from typing import Iterable

from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon
from shapely.ops import linemerge, unary_union

from .schema import (
    CompiledLayout,
    DerivedRoom,
    DerivedWall,
    LayoutMetrics,
    LayoutSpec,
    LevelGeometry,
    LevelSpec,
    OpeningSpec,
    RectBox,
    RoofSlab,
    WallOpeningCut,
)
from .solar_roof import build_sloped_roofs_and_solar, roof_ceiling_height_at

EPS = 1e-4


def _clean_coords(coords: Iterable[tuple[float, float]]) -> list[tuple[float, float]]:
    pts = [(round(float(x), 4), round(float(y), 4)) for x, y in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if len(pts) < 3:
        return pts
    # Remove redundant collinear vertices
    out: list[tuple[float, float]] = []
    n = len(pts)
    for i in range(n):
        p0 = pts[(i - 1) % n]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        v1 = (p1[0] - p0[0], p1[1] - p0[1])
        v2 = (p2[0] - p1[0], p2[1] - p1[1])
        cross = abs(v1[0] * v2[1] - v1[1] * v2[0])
        dot = v1[0] * v2[0] + v1[1] * v2[1]
        if cross > 1e-4 or dot <= 0:
            out.append(p1)
    return out


def _extract_segments_from_geom(geom) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """Extract straight 2-point segments from LineString/MultiLineString/GeometryCollection."""
    if geom is None or geom.is_empty:
        return []
    gtype = geom.geom_type
    segs: list[tuple[tuple[float, float], tuple[float, float]]] = []
    if gtype == "LineString":
        coords = list(geom.coords)
        for a, b in zip(coords, coords[1:]):
            if math.hypot(b[0] - a[0], b[1] - a[1]) > 0.03:
                segs.append(((round(a[0], 4), round(a[1], 4)), (round(b[0], 4), round(b[1], 4))))
    elif gtype in ("MultiLineString", "GeometryCollection"):
        for sub in geom.geoms:
            segs.extend(_extract_segments_from_geom(sub))
    elif gtype == "LinearRing":
        coords = list(geom.coords)
        for a, b in zip(coords, coords[1:]):
            if math.hypot(b[0] - a[0], b[1] - a[1]) > 0.03:
                segs.append(((round(a[0], 4), round(a[1], 4)), (round(b[0], 4), round(b[1], 4))))
    return segs


def _merge_collinear_segments(
    segs: list[tuple[tuple[float, float], tuple[float, float]]]
) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """Merge collinear touching segments into clean maximal straight wall spans."""
    if not segs:
        return []
    merged = linemerge([LineString([a, b]) for a, b in segs])
    lines = [merged] if merged.geom_type == "LineString" else list(merged.geoms)
    result: list[tuple[tuple[float, float], tuple[float, float]]] = []
    for line in lines:
        coords = list(line.coords)
        if len(coords) < 2:
            continue
        cur_start = coords[0]
        cur_prev = coords[1]
        for nxt in coords[2:]:
            v1 = (cur_prev[0] - cur_start[0], cur_prev[1] - cur_start[1])
            v2 = (nxt[0] - cur_prev[0], nxt[1] - cur_prev[1])
            l1 = math.hypot(*v1)
            l2 = math.hypot(*v2)
            if l1 > EPS and l2 > EPS:
                cross = abs(v1[0] * v2[1] - v1[1] * v2[0]) / (l1 * l2)
                dot = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)
                if cross < 1e-3 and dot > 0.999:
                    cur_prev = nxt
                    continue
            if math.hypot(cur_prev[0] - cur_start[0], cur_prev[1] - cur_start[1]) > 0.03:
                result.append(
                    (
                        (round(cur_start[0], 4), round(cur_start[1], 4)),
                        (round(cur_prev[0], 4), round(cur_prev[1], 4)),
                    )
                )
            cur_start = cur_prev
            cur_prev = nxt
        if math.hypot(cur_prev[0] - cur_start[0], cur_prev[1] - cur_start[1]) > 0.03:
            result.append(
                (
                    (round(cur_start[0], 4), round(cur_start[1], 4)),
                    (round(cur_prev[0], 4), round(cur_prev[1], 4)),
                )
            )
    return result


def _is_facing_courtyard(
    mid_x: float, mid_y: float, nx: float, ny: float, courtyard: RectBox | None
) -> bool:
    if courtyard is None:
        return False
    # Check if moving slightly along outward normal enters the courtyard rect
    px = mid_x + nx * 0.35
    py = mid_y + ny * 0.35
    return (
        courtyard.x - 0.15 <= px <= courtyard.x + courtyard.w + 0.15
        and courtyard.y - 0.15 <= py <= courtyard.y + courtyard.d + 0.15
    )


def _snap_openings(
    walls: list[DerivedWall], openings: list[OpeningSpec], warnings: list[str], level_id: str
) -> None:
    """Attach each OpeningSpec to its closest collinear wall segment."""
    for op in openings:
        ox1, oy1, ox2, oy2 = op.x1, op.y1, op.x2, op.y2
        olen = math.hypot(ox2 - ox1, oy2 - oy1)
        if olen < 0.05:
            continue
        odx, ody = (ox2 - ox1) / olen, (oy2 - oy1) / olen
        omx, omy = (ox1 + ox2) / 2.0, (oy1 + oy2) / 2.0

        best_wall: DerivedWall | None = None
        best_dist = 0.28  # max snap tolerance in meters
        best_span: tuple[float, float] | None = None

        for w in walls:
            wdx = (w.x2 - w.x1) / w.length
            wdy = (w.y2 - w.y1) / w.length
            # Must be nearly parallel
            if abs(odx * wdx + ody * wdy) < 0.96:
                continue
            # Perpendicular distance from opening midpoint to wall line
            perp = abs((omx - w.x1) * (-wdy) + (omy - w.y1) * wdx)
            if perp > best_dist:
                continue
            t1 = (ox1 - w.x1) * wdx + (oy1 - w.y1) * wdy
            t2 = (ox2 - w.x1) * wdx + (oy2 - w.y1) * wdy
            ts, te = min(t1, t2), max(t1, t2)
            # Check overlap with wall interval
            overlap = min(te, w.length) - max(ts, 0.0)
            if overlap < min(0.25, olen * 0.5):
                continue
            if perp < best_dist:
                best_dist = perp
                best_wall = w
                best_span = (max(0.02, ts), min(w.length - 0.02, te))

        if best_wall is not None and best_span is not None and best_span[1] > best_span[0] + 0.05:
            best_wall.openings.append(
                WallOpeningCut(
                    id=op.id,
                    kind=op.kind,
                    t_start=round(best_span[0], 4),
                    t_end=round(best_span[1], 4),
                    sill=op.sill,
                    height=min(op.height, best_wall.height - op.sill - 0.05),
                    swing=op.swing,
                )
            )
        else:
            warnings.append(f"[{level_id}] Opening '{op.id}' could not snap cleanly to a derived wall.")

    # Sort openings along each wall for deterministic 3D mesh splitting
    for w in walls:
        w.openings.sort(key=lambda o: o.t_start)


def _derive_level(
    level: LevelSpec,
    courtyard: RectBox | None,
    warnings: list[str],
    default_exterior_material: str = "charcoal",
) -> tuple[LevelGeometry, Polygon | MultiPolygon | None, Polygon | MultiPolygon | None]:
    derived_rooms: list[DerivedRoom] = []
    enclosed_polys: dict[str, tuple[Polygon, str, set[str]]] = {}
    covered_outdoor_polys: list[Polygon] = []

    for r in level.rooms:
        raw_pts = r.get_polygon()
        poly = Polygon(raw_pts)
        if not poly.is_valid:
            poly = poly.buffer(0)
        area = round(float(poly.area), 3)
        rep = poly.representative_point()
        minx, miny, maxx, maxy = poly.bounds
        derived_rooms.append(
            DerivedRoom(
                id=r.id,
                level_id=level.id,
                name=r.name,
                kind=r.kind,
                polygon=raw_pts,
                area_m2=area,
                centroid=(round(float(rep.x), 3), round(float(rep.y), 3)),
                bounds=(round(minx, 3), round(miny, 3), round(maxx, 3), round(maxy, 3)),
                enclosed=bool(r.enclosed),
                floor_material=r.floor_material or "oak",
                floor_elevation=float(r.floor_elevation),
                open_to_below=r.open_to_below,
                railing_edges=list(r.railing_edges),
                railing_style=r.railing_style,
                notes=r.notes,
            )
        )
        if r.enclosed:
            enclosed_polys[r.id] = (poly, r.kind, set(r.open_to))
        elif r.covered:
            covered_outdoor_polys.append(poly)

    # Overlap check among enclosed rooms
    room_ids = list(enclosed_polys.keys())
    for i in range(len(room_ids)):
        for j in range(i + 1, len(room_ids)):
            a_id, b_id = room_ids[i], room_ids[j]
            inter = enclosed_polys[a_id][0].intersection(enclosed_polys[b_id][0])
            if inter.area > 0.02:
                warnings.append(
                    f"[{level.id}] Rooms '{a_id}' and '{b_id}' overlap by {inter.area:.2f} m²."
                )

    walls: list[DerivedWall] = []
    shell_geom = None

    if enclosed_polys:
        # Slight buffer-debuffer snaps micro floating gaps so union shell is watertight
        shell_geom = unary_union([p.buffer(0.002, join_style=2) for p, _, _ in enclosed_polys.values()]).buffer(
            -0.002, join_style=2
        )
        # 1. Exterior walls from shell boundary
        ext_segs = _merge_collinear_segments(_extract_segments_from_geom(shell_geom.boundary))
        for idx, (a, b) in enumerate(ext_segs):
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            if length < 0.05:
                continue
            dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            mx, my = (a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0
            # Pick outward normal by probing which side lies outside shell_geom
            n1 = (-dy, dx)
            n2 = (dy, -dx)
            probe1 = Point(mx + n1[0] * 0.08, my + n1[1] * 0.08)
            nx, ny = n1 if not shell_geom.contains(probe1) else n2
            ext_mat = (
                "cedar"
                if _is_facing_courtyard(mx, my, nx, ny, courtyard)
                else default_exterior_material
            )
            walls.append(
                DerivedWall(
                    id=f"{level.id}_ext_{idx}",
                    level_id=level.id,
                    x1=a[0],
                    y1=a[1],
                    x2=b[0],
                    y2=b[1],
                    length=round(length, 4),
                    thickness=0.20,
                    height=level.height,
                    kind="exterior",
                    exterior_material=ext_mat,
                    nx=round(nx, 4),
                    ny=round(ny, 4),
                )
            )

        # 2. Interior & garage fire walls from shared room edges
        int_segs_normal: list[tuple[tuple[float, float], tuple[float, float]]] = []
        int_segs_fire: list[tuple[tuple[float, float], tuple[float, float]]] = []
        for i in range(len(room_ids)):
            for j in range(i + 1, len(room_ids)):
                a_id, b_id = room_ids[i], room_ids[j]
                pa, ka, oa = enclosed_polys[a_id]
                pb, kb, ob = enclosed_polys[b_id]
                if b_id in oa or a_id in ob:
                    continue
                shared = pa.boundary.intersection(pb.boundary)
                segs = _extract_segments_from_geom(shared)
                if not segs:
                    continue
                if ka == "garage" or kb == "garage":
                    int_segs_fire.extend(segs)
                else:
                    int_segs_normal.extend(segs)

        for idx, (a, b) in enumerate(_merge_collinear_segments(int_segs_fire)):
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            if length < 0.05:
                continue
            dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            walls.append(
                DerivedWall(
                    id=f"{level.id}_fire_{idx}",
                    level_id=level.id,
                    x1=a[0],
                    y1=a[1],
                    x2=b[0],
                    y2=b[1],
                    length=round(length, 4),
                    thickness=0.16,
                    height=level.height,
                    kind="fire",
                    exterior_material="plaster",
                    nx=round(-dy, 4),
                    ny=round(dx, 4),
                )
            )

        for idx, (a, b) in enumerate(_merge_collinear_segments(int_segs_normal)):
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            if length < 0.05:
                continue
            dx, dy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            walls.append(
                DerivedWall(
                    id=f"{level.id}_int_{idx}",
                    level_id=level.id,
                    x1=a[0],
                    y1=a[1],
                    x2=b[0],
                    y2=b[1],
                    length=round(length, 4),
                    thickness=0.12,
                    height=level.height,
                    kind="interior",
                    exterior_material="plaster",
                    nx=round(-dy, 4),
                    ny=round(dx, 4),
                )
            )

    _snap_openings(walls, level.openings, warnings, level.id)

    roof_cover_geom = shell_geom
    if covered_outdoor_polys:
        parts = ([shell_geom] if shell_geom is not None else []) + covered_outdoor_polys
        roof_cover_geom = unary_union([p.buffer(0.002, join_style=2) for p in parts]).buffer(-0.002, join_style=2)

    return (
        LevelGeometry(
            id=level.id,
            name=level.name,
            elevation=level.elevation,
            height=level.height,
            slab_thickness=level.slab_thickness,
            is_loft=level.is_loft,
            rooms=derived_rooms,
            walls=walls,
            furniture=list(level.furniture),
        ),
        shell_geom,
        roof_cover_geom,
    )


def _geom_to_roof_slabs(
    geom, prefix: str, elevation: float, thickness: float = 0.24
) -> list[RoofSlab]:
    if geom is None or geom.is_empty:
        return []
    polys = [geom] if geom.geom_type == "Polygon" else [g for g in geom.geoms if g.geom_type == "Polygon"]
    slabs: list[RoofSlab] = []
    for idx, p in enumerate(polys):
        if p.area < 0.2:
            continue
        ext = _clean_coords(p.exterior.coords)
        holes = [_clean_coords(ring.coords) for ring in p.interiors]
        if len(ext) >= 3:
            slabs.append(
                RoofSlab(
                    id=f"{prefix}_{idx}",
                    elevation=round(elevation, 3),
                    thickness=thickness,
                    polygon=ext,
                    holes=holes,
                )
            )
    return slabs


def compile_layout(spec: LayoutSpec) -> CompiledLayout:
    warnings: list[str] = []
    compiled_levels: list[LevelGeometry] = []
    shells: dict[str, Polygon | MultiPolygon | None] = {}
    roof_covers: dict[str, Polygon | MultiPolygon | None] = {}

    for lvl in spec.levels:
        lg, shell, roof_cover = _derive_level(lvl, spec.courtyard_rect, warnings, spec.exterior_material)
        compiled_levels.append(lg)
        shells[lvl.id] = shell
        roof_covers[lvl.id] = roof_cover

    # Derive crisp architectural roofs across arbitrary N levels (including 3rd-level lofts, covered porches/engawa & deep eaves)
    roofs: list[RoofSlab] = []
    eave = max(0.05, float(spec.eave_overhang))
    n_levels = len(spec.levels)
    for i, lvl in enumerate(spec.levels):
        s_cur = roof_covers.get(lvl.id)
        if s_cur is None or s_cur.is_empty:
            continue
        above_geoms = [
            shells[spec.levels[j].id]
            for j in range(i + 1, n_levels)
            if shells.get(spec.levels[j].id) is not None and not shells[spec.levels[j].id].is_empty
        ]
        if above_geoms:
            above_union = unary_union(above_geoms)
            exposed = s_cur.difference(above_union)
            if not exposed.is_empty and exposed.area > 0.15:
                overhang_amt = min(eave, 0.35) if i == 0 else eave
                lower_roof = exposed.buffer(overhang_amt, join_style=2).difference(above_union.buffer(-0.02, join_style=2))
                roofs.extend(
                    _geom_to_roof_slabs(
                        lower_roof,
                        f"roof_{lvl.id.lower()}",
                        lvl.elevation + lvl.height,
                        max(0.28, lvl.slab_thickness + 0.05),
                    )
                )
        else:
            top_roof = s_cur.buffer(eave, join_style=2)
            roofs.extend(
                _geom_to_roof_slabs(
                    top_roof,
                    f"roof_{lvl.id.lower()}",
                    lvl.elevation + lvl.height,
                    0.26,
                )
            )

    # Plot bounds check for 1F shell
    plot_poly = Polygon([
        (spec.plot.x_min, spec.plot.y_min),
        (spec.plot.x_min + spec.plot.width, spec.plot.y_min),
        (spec.plot.x_min + spec.plot.width, spec.plot.y_min + spec.plot.depth),
        (spec.plot.x_min, spec.plot.y_min + spec.plot.depth),
    ])
    if spec.levels and shells.get(spec.levels[0].id) is not None:
        s0 = shells[spec.levels[0].id]
        if not plot_poly.contains(s0):
            outside = s0.difference(plot_poly).area
            if outside > 0.05:
                warnings.append(f"Ground floor footprint extends {outside:.2f} m² outside plot bounds.")

    # Compute area & Japanese BCR / FAR metrics
    house_1f = 0.0
    house_2f = 0.0
    loft_m2 = 0.0
    garage_m2 = 0.0
    deck_m2 = 0.0
    balcony_m2 = 0.0
    courtyard_m2 = 0.0

    for idx, lg in enumerate(compiled_levels):
        for r in lg.rooms:
            if r.kind == "void":
                # Double-height voids (吹抜) are enclosed by the outer shell but excluded from floor area
                continue
            elif r.kind == "garage":
                garage_m2 += r.area_m2
            elif r.kind == "deck":
                deck_m2 += r.area_m2
            elif r.kind == "balcony":
                balcony_m2 += r.area_m2
            elif r.kind == "courtyard":
                courtyard_m2 += r.area_m2
            elif r.enclosed:
                if lg.is_loft:
                    loft_m2 += r.area_m2
                elif idx == 0:
                    house_1f += r.area_m2
                else:
                    house_2f += r.area_m2

    if courtyard_m2 == 0.0 and spec.courtyard_rect is not None:
        courtyard_m2 = spec.courtyard_rect.w * spec.courtyard_rect.d

    house_total = house_1f + house_2f
    enclosed_total = house_total + garage_m2
    plot_m2 = spec.plot.width * spec.plot.depth

    # Footprint = union of enclosed ground shell + upper projection (simplified screening)
    fp_geoms = [g for g in shells.values() if g is not None]
    footprint_m2 = float(unary_union(fp_geoms).area) if fp_geoms else (house_1f + garage_m2)

    bcr_pct = (footprint_m2 / plot_m2 * 100.0) if plot_m2 > 0 else 0.0
    # Japanese Building Standards Act: attached garage exempt from FAR up to 1/5 of total enclosed floor area
    garage_exempt = min(garage_m2, enclosed_total / 5.0)
    far_countable = enclosed_total - garage_exempt
    far_pct = (far_countable / plot_m2 * 100.0) if plot_m2 > 0 else 0.0

    metrics = LayoutMetrics(
        house_1f_m2=round(house_1f, 2),
        house_2f_m2=round(house_2f, 2),
        house_total_m2=round(house_total, 2),
        loft_m2=round(loft_m2, 2),
        garage_m2=round(garage_m2, 2),
        enclosed_total_m2=round(enclosed_total, 2),
        deck_m2=round(deck_m2, 2),
        balcony_m2=round(balcony_m2, 2),
        courtyard_m2=round(courtyard_m2, 2),
        plot_m2=round(plot_m2, 2),
        footprint_m2=round(footprint_m2, 2),
        bcr_pct=round(bcr_pct, 1),
        bcr_limit_pct=spec.plot.bcr_limit_pct,
        bcr_ok=bcr_pct <= spec.plot.bcr_limit_pct + 0.05,
        far_countable_m2=round(far_countable, 2),
        far_pct=round(far_pct, 1),
        far_limit_pct=spec.plot.far_limit_pct,
        far_ok=far_pct <= spec.plot.far_limit_pct + 0.05,
        garage_far_exempt_m2=round(garage_exempt, 2),
        warnings=warnings,
    )

    # Identify highest non-loft level (e.g., 2F) for sloped roof & loft wall capping
    upper_main_idx = 0
    for idx, lvl in enumerate(spec.levels):
        if not lvl.is_loft:
            upper_main_idx = idx

    # When a gable/shed roof encloses the attic loft, skip void exterior walls & cap loft knee walls under the roof slope
    if spec.roof.style in ("gable", "shed") and upper_main_idx < len(spec.levels):
        upper_lvl = spec.levels[upper_main_idx]
        upper_shell = shells.get(upper_lvl.id)
        if upper_shell is not None and not upper_shell.is_empty:
            upper_bounds = upper_shell.bounds
            z_wall = upper_lvl.elevation + upper_lvl.height
            for lg, lvl in zip(compiled_levels, spec.levels):
                if not lg.is_loft:
                    continue
                # Build union of non-void rooms (actual loft floor) so void_loft walls don't box out the sloped ceiling
                non_void_polys = [
                    Polygon(r.polygon) for r in lg.rooms if r.enclosed and r.kind != "void"
                ]
                loft_solid = unary_union(non_void_polys).buffer(0.06) if non_void_polys else None
                filtered_walls: list[DerivedWall] = []
                for w in lg.walls:
                    mx, my = (w.x1 + w.x2) / 2.0, (w.y1 + w.y2) / 2.0
                    # Drop exterior walls belonging purely to void_loft
                    if loft_solid is not None and not loft_solid.contains(Point(mx, my)):
                        continue
                    # Cap knee wall height cleanly under the sloped roof underside (checking both endpoints & midpoint)
                    h_caps = []
                    for px, py in ((w.x1, w.y1), (mx, my), (w.x2, w.y2)):
                        rc = roof_ceiling_height_at(px, py, spec, upper_bounds, z_wall)
                        if rc is not None:
                            h_caps.append(rc - lg.elevation - 0.03)
                    if h_caps:
                        capped_h = max(0.35, min(w.height, min(h_caps)))
                        w.height = round(capped_h, 3)
                        w.kind = "interior"
                        w.thickness = 0.12
                        w.exterior_material = "plaster"
                    filtered_walls.append(w)
                lg.walls = filtered_walls

    roofs, sloped_roofs, gable_walls, solar_summary = build_sloped_roofs_and_solar(
        spec=spec,
        shells=shells,
        flat_roofs=roofs,
        upper_main_idx=upper_main_idx,
    )

    return CompiledLayout(
        spec=spec,
        levels=compiled_levels,
        roofs=roofs,
        sloped_roofs=sloped_roofs,
        gable_walls=gable_walls,
        solar=solar_summary,
        metrics=metrics,
    )
