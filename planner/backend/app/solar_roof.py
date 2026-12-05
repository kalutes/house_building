"""Sloped roof generation (gable / shed), gable infill walls, and solar PV layout simulator."""

from __future__ import annotations

import math
from typing import Iterable

from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

from .schema import (
    GableWall,
    LayoutSpec,
    RoofSlab,
    SlopedRoofPlane,
    SolarPanel3D,
    SolarPlaneSummary,
    SolarSummary,
)

# Realistic Fujisawa / Shonan (35.3°N) base specific yield for optimal 20-30° due-South PV
# (NEDO METPV-20 / PVGIS Kanagawa benchmark, ~0.81 performance ratio after inverter/thermal losses)
SHONAN_OPTIMAL_KWH_PER_KW = 1220.0


def _shonan_yield_per_kw(azimuth_deg: float, pitch_deg: float) -> float:
    """Estimate annual kWh per kW DC in Fujisawa/Shonan based on roof tilt & azimuth."""
    # Angular distance from due South (180 deg), in radians (0 = South, pi = North)
    az_diff = abs(((azimuth_deg - 180.0 + 180.0) % 360.0) - 180.0)
    cos_az = math.cos(math.radians(az_diff))  # +1 South, 0 E/W, -1 North
    tilt = max(0.0, min(60.0, pitch_deg))
    tilt_rad = math.radians(tilt)

    # Optimal tilt ~26 deg facing South; flat roof ~0.89; north tilt penalizes smoothly
    if cos_az >= 0:
        # South-to-East/West interpolation
        south_eff = 0.89 + 0.11 * math.cos(math.radians((tilt - 26.0) * 1.45))
        ew_eff = 0.89 - 0.0022 * tilt
        eff = ew_eff + (south_eff - ew_eff) * cos_az
    else:
        ew_eff = 0.89 - 0.0022 * tilt
        north_eff = max(0.45, 0.89 - 0.0115 * tilt)
        eff = ew_eff + (north_eff - ew_eff) * (-cos_az)

    return SHONAN_OPTIMAL_KWH_PER_KW * max(0.42, min(1.02, eff))


def _make_plane_basis(azimuth_deg: float, pitch_deg: float) -> tuple[
    tuple[float, float, float],
    tuple[float, float, float],
    tuple[float, float, float],
]:
    """Return right-handed (u_axis, v_axis, normal) in Three.js [X, Y_up, Z] for a sloped plane.

    u_axis: horizontal axis along the eave/ridge
    v_axis: up-slope unit vector (from low eave toward ridge)
    normal: outward normal (u x v) pointing up and toward azimuth_deg
    """
    th = math.radians(pitch_deg)
    c, s = math.cos(th), math.sin(th)
    az = azimuth_deg % 360.0

    if abs(az - 180.0) < 1e-3:  # Faces South (+Z), rises North (-Z)
        return (1.0, 0.0, 0.0), (0.0, s, -c), (0.0, c, s)
    if abs(az - 0.0) < 1e-3:  # Faces North (-Z), rises South (+Z)
        return (-1.0, 0.0, 0.0), (0.0, s, c), (0.0, c, -s)
    if abs(az - 90.0) < 1e-3:  # Faces East (+X), rises West (-X)
        return (0.0, 0.0, -1.0), (-c, s, 0.0), (s, c, 0.0)
    # Faces West (-X, 270 deg), rises East (+X)
    return (0.0, 0.0, 1.0), (c, s, 0.0), (-s, c, 0.0)


def _round3(vec: tuple[float, float, float]) -> tuple[float, float, float]:
    return (round(vec[0], 4), round(vec[1], 4), round(vec[2], 4))


def roof_ceiling_height_at(
    x: float,
    y: float,
    spec: LayoutSpec,
    upper_bounds: tuple[float, float, float, float] | None,
    z_wall: float,
) -> float | None:
    """Compute underside height of a gable/shed roof at 2D point (x, y) for capping loft walls."""
    if upper_bounds is None or spec.roof.style == "flat":
        return None
    sx1, sy1, sx2, sy2 = upper_bounds
    pitch = max(2.0, min(42.0, float(spec.roof.pitch_deg)))
    t = math.tan(math.radians(pitch))

    if spec.roof.style == "gable":
        ratio = max(0.25, min(0.75, float(spec.roof.ridge_ratio)))
        if spec.roof.ridge_axis == "x":
            y_ridge = sy1 + (sy2 - sy1) * ratio
            ref_run = max(sy2 - y_ridge, y_ridge - sy1)
            z_ridge = z_wall + ref_run * t
            if y >= y_ridge:
                frac = max(0.0, (y - y_ridge) / max(sy2 - y_ridge, 0.1))
            else:
                frac = max(0.0, (y_ridge - y) / max(y_ridge - sy1, 0.1))
            return z_ridge - (z_ridge - z_wall) * frac
        else:
            x_ridge = sx1 + (sx2 - sx1) * ratio
            ref_run = max(sx2 - x_ridge, x_ridge - sx1)
            z_ridge = z_wall + ref_run * t
            if x >= x_ridge:
                frac = max(0.0, (x - x_ridge) / max(sx2 - x_ridge, 0.1))
            else:
                frac = max(0.0, (x_ridge - x) / max(x_ridge - sx1, 0.1))
            return z_ridge - (z_ridge - z_wall) * frac

    if spec.roof.style == "shed":
        hs = spec.roof.shed_high_side
        if hs == "north":
            return z_wall + max(0.0, sy2 - y) * t
        if hs == "south":
            return z_wall + max(0.0, y - sy1) * t
        if hs == "west":
            return z_wall + max(0.0, sx2 - x) * t
        return z_wall + max(0.0, x - sx1) * t
    return None


def build_sloped_roofs_and_solar(
    spec: LayoutSpec,
    shells: dict[str, Polygon | None],
    flat_roofs: list[RoofSlab],
    upper_main_idx: int,
) -> tuple[list[RoofSlab], list[SlopedRoofPlane], list[GableWall], SolarSummary]:
    """Generate sloped upper roofs (gable/shed), gable walls, and realistic solar PV panels."""
    roof_cfg = spec.roof
    solar_cfg = spec.solar
    sloped_planes: list[SlopedRoofPlane] = []
    gable_walls: list[GableWall] = []
    remaining_flat_roofs = list(flat_roofs)
    eave = max(0.05, float(spec.eave_overhang))

    # Identify the primary upper-story shell (highest non-loft level, e.g., 2F)
    upper_lvl = spec.levels[upper_main_idx] if 0 <= upper_main_idx < len(spec.levels) else None
    upper_shell = shells.get(upper_lvl.id) if upper_lvl else None
    # Track 2D polygon footprint per plane for strict solar clipping (especially on lower roofs)
    plane_clip_polys: dict[str, Polygon] = {}

    if upper_lvl is not None and upper_shell is not None and not upper_shell.is_empty and roof_cfg.style in ("gable", "shed"):
        # Replace flat upper + loft roofs with the unified sloped roof over the upper shell
        kept_flat: list[RoofSlab] = []
        for rf in remaining_flat_roofs:
            # Keep 1F lower roofs; drop 2F & Loft flat roofs that are replaced by the pitched roof
            if rf.elevation <= upper_lvl.elevation + 0.5:
                kept_flat.append(rf)
        remaining_flat_roofs = kept_flat

        sx1, sy1, sx2, sy2 = upper_shell.bounds
        rx1, ry1, rx2, ry2 = sx1 - eave, sy1 - eave, sx2 + eave, sy2 + eave
        z_wall = upper_lvl.elevation + upper_lvl.height
        pitch = max(2.0, min(42.0, float(roof_cfg.pitch_deg)))
        t_pitch = math.tan(math.radians(pitch))
        ext_mat = spec.exterior_material

        if roof_cfg.style == "gable":
            ratio = max(0.25, min(0.75, float(roof_cfg.ridge_ratio)))
            if roof_cfg.ridge_axis == "x":
                y_ridge = sy1 + (sy2 - sy1) * ratio
                south_wall_run = max(0.4, sy2 - y_ridge)
                north_wall_run = max(0.4, y_ridge - sy1)
                ref_run = max(south_wall_run, north_wall_run)
                z_ridge = z_wall + ref_run * t_pitch

                # South slope (faces 180 deg)
                pitch_s = math.degrees(math.atan2(z_ridge - z_wall, south_wall_run))
                z_eave_s = z_wall - eave * math.tan(math.radians(pitch_s))
                run_s = ry2 - y_ridge
                len_s = math.hypot(run_s, z_ridge - z_eave_s)
                u_s, v_s, n_s = _make_plane_basis(180.0, pitch_s)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_south",
                        label="Upper South Slope",
                        center=_round3(((rx1 + rx2) / 2.0, (z_eave_s + z_ridge) / 2.0, (y_ridge + ry2) / 2.0)),
                        width=round(rx2 - rx1, 4),
                        slope_length=round(len_s, 4),
                        thickness=0.24,
                        azimuth_deg=180.0,
                        pitch_deg=round(pitch_s, 1),
                        u_axis=_round3(u_s),
                        v_axis=_round3(v_s),
                        normal=_round3(n_s),
                        is_lower=False,
                        area_m2=round((rx2 - rx1) * len_s, 2),
                    )
                )

                # North slope (faces 0 deg)
                pitch_n = math.degrees(math.atan2(z_ridge - z_wall, north_wall_run))
                z_eave_n = z_wall - eave * math.tan(math.radians(pitch_n))
                run_n = y_ridge - ry1
                len_n = math.hypot(run_n, z_ridge - z_eave_n)
                u_n, v_n, n_n = _make_plane_basis(0.0, pitch_n)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_north",
                        label="Upper North Slope",
                        center=_round3(((rx1 + rx2) / 2.0, (z_eave_n + z_ridge) / 2.0, (ry1 + y_ridge) / 2.0)),
                        width=round(rx2 - rx1, 4),
                        slope_length=round(len_n, 4),
                        thickness=0.24,
                        azimuth_deg=0.0,
                        pitch_deg=round(pitch_n, 1),
                        u_axis=_round3(u_n),
                        v_axis=_round3(v_n),
                        normal=_round3(n_n),
                        is_lower=False,
                        area_m2=round((rx2 - rx1) * len_n, 2),
                    )
                )

                # Watertight West & East gable triangles
                gable_walls.append(
                    GableWall(
                        id="gable_west",
                        points_3d=[
                            _round3((sx1, z_wall, sy1)),
                            _round3((sx1, z_wall, sy2)),
                            _round3((sx1, z_ridge, y_ridge)),
                        ],
                        normal=(-1.0, 0.0, 0.0),
                        exterior_material=ext_mat,
                    )
                )
                gable_walls.append(
                    GableWall(
                        id="gable_east",
                        points_3d=[
                            _round3((sx2, z_wall, sy1)),
                            _round3((sx2, z_wall, sy2)),
                            _round3((sx2, z_ridge, y_ridge)),
                        ],
                        normal=(1.0, 0.0, 0.0),
                        exterior_material=ext_mat,
                    )
                )
            else:
                # North-South ridge -> East (90 deg) and West (270 deg) slopes
                x_ridge = sx1 + (sx2 - sx1) * ratio
                east_wall_run = max(0.4, sx2 - x_ridge)
                west_wall_run = max(0.4, x_ridge - sx1)
                ref_run = max(east_wall_run, west_wall_run)
                z_ridge = z_wall + ref_run * t_pitch

                pitch_e = math.degrees(math.atan2(z_ridge - z_wall, east_wall_run))
                z_eave_e = z_wall - eave * math.tan(math.radians(pitch_e))
                len_e = math.hypot(rx2 - x_ridge, z_ridge - z_eave_e)
                u_e, v_e, n_e = _make_plane_basis(90.0, pitch_e)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_east",
                        label="Upper East Slope",
                        center=_round3(((x_ridge + rx2) / 2.0, (z_eave_e + z_ridge) / 2.0, (ry1 + ry2) / 2.0)),
                        width=round(ry2 - ry1, 4),
                        slope_length=round(len_e, 4),
                        thickness=0.24,
                        azimuth_deg=90.0,
                        pitch_deg=round(pitch_e, 1),
                        u_axis=_round3(u_e),
                        v_axis=_round3(v_e),
                        normal=_round3(n_e),
                        is_lower=False,
                        area_m2=round((ry2 - ry1) * len_e, 2),
                    )
                )

                pitch_w = math.degrees(math.atan2(z_ridge - z_wall, west_wall_run))
                z_eave_w = z_wall - eave * math.tan(math.radians(pitch_w))
                len_w = math.hypot(x_ridge - rx1, z_ridge - z_eave_w)
                u_w, v_w, n_w = _make_plane_basis(270.0, pitch_w)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_west",
                        label="Upper West Slope",
                        center=_round3(((rx1 + x_ridge) / 2.0, (z_eave_w + z_ridge) / 2.0, (ry1 + ry2) / 2.0)),
                        width=round(ry2 - ry1, 4),
                        slope_length=round(len_w, 4),
                        thickness=0.24,
                        azimuth_deg=270.0,
                        pitch_deg=round(pitch_w, 1),
                        u_axis=_round3(u_w),
                        v_axis=_round3(v_w),
                        normal=_round3(n_w),
                        is_lower=False,
                        area_m2=round((ry2 - ry1) * len_w, 2),
                    )
                )

                gable_walls.append(
                    GableWall(
                        id="gable_north",
                        points_3d=[
                            _round3((sx1, z_wall, sy1)),
                            _round3((sx2, z_wall, sy1)),
                            _round3((x_ridge, z_ridge, sy1)),
                        ],
                        normal=(0.0, 0.0, -1.0),
                        exterior_material=ext_mat,
                    )
                )
                gable_walls.append(
                    GableWall(
                        id="gable_south",
                        points_3d=[
                            _round3((sx1, z_wall, sy2)),
                            _round3((sx2, z_wall, sy2)),
                            _round3((x_ridge, z_ridge, sy2)),
                        ],
                        normal=(0.0, 0.0, 1.0),
                        exterior_material=ext_mat,
                    )
                )

        elif roof_cfg.style == "shed":
            hs = roof_cfg.shed_high_side
            az_map = {"north": 180.0, "south": 0.0, "west": 90.0, "east": 270.0}
            lbl_map = {
                "north": "Upper South Shed Roof",
                "south": "Upper North Shed Roof",
                "west": "Upper East Shed Roof",
                "east": "Upper West Shed Roof",
            }
            az = az_map[hs]
            u_a, v_a, n_a = _make_plane_basis(az, pitch)
            if hs in ("north", "south"):
                wall_span = sy2 - sy1
                z_high = z_wall + wall_span * t_pitch
                z_low_eave = z_wall - eave * t_pitch
                z_high_eave = z_high + eave * t_pitch
                slope_len = math.hypot(ry2 - ry1, z_high_eave - z_low_eave)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_shed",
                        label=lbl_map[hs],
                        center=_round3(((rx1 + rx2) / 2.0, (z_low_eave + z_high_eave) / 2.0, (ry1 + ry2) / 2.0)),
                        width=round(rx2 - rx1, 4),
                        slope_length=round(slope_len, 4),
                        thickness=0.24,
                        azimuth_deg=az,
                        pitch_deg=round(pitch, 1),
                        u_axis=_round3(u_a),
                        v_axis=_round3(v_a),
                        normal=_round3(n_a),
                        is_lower=False,
                        area_m2=round((rx2 - rx1) * slope_len, 2),
                    )
                )
                y_hi = sy1 if hs == "north" else sy2
                y_lo = sy2 if hs == "north" else sy1
                hi_norm = (0.0, 0.0, -1.0) if hs == "north" else (0.0, 0.0, 1.0)
                gable_walls.extend(
                    [
                        GableWall(
                            id="shed_west",
                            points_3d=[
                                _round3((sx1, z_wall, y_lo)),
                                _round3((sx1, z_wall, y_hi)),
                                _round3((sx1, z_high, y_hi)),
                            ],
                            normal=(-1.0, 0.0, 0.0),
                            exterior_material=ext_mat,
                        ),
                        GableWall(
                            id="shed_east",
                            points_3d=[
                                _round3((sx2, z_wall, y_lo)),
                                _round3((sx2, z_wall, y_hi)),
                                _round3((sx2, z_high, y_hi)),
                            ],
                            normal=(1.0, 0.0, 0.0),
                            exterior_material=ext_mat,
                        ),
                        GableWall(
                            id="shed_back",
                            points_3d=[
                                _round3((sx1, z_wall, y_hi)),
                                _round3((sx2, z_wall, y_hi)),
                                _round3((sx2, z_high, y_hi)),
                                _round3((sx1, z_high, y_hi)),
                            ],
                            normal=hi_norm,
                            exterior_material=ext_mat,
                        ),
                    ]
                )
            else:
                wall_span = sx2 - sx1
                z_high = z_wall + wall_span * t_pitch
                z_low_eave = z_wall - eave * t_pitch
                z_high_eave = z_high + eave * t_pitch
                slope_len = math.hypot(rx2 - rx1, z_high_eave - z_low_eave)
                sloped_planes.append(
                    SlopedRoofPlane(
                        id="upper_shed",
                        label=lbl_map[hs],
                        center=_round3(((rx1 + rx2) / 2.0, (z_low_eave + z_high_eave) / 2.0, (ry1 + ry2) / 2.0)),
                        width=round(ry2 - ry1, 4),
                        slope_length=round(slope_len, 4),
                        thickness=0.24,
                        azimuth_deg=az,
                        pitch_deg=round(pitch, 1),
                        u_axis=_round3(u_a),
                        v_axis=_round3(v_a),
                        normal=_round3(n_a),
                        is_lower=False,
                        area_m2=round((ry2 - ry1) * slope_len, 2),
                    )
                )
                x_hi = sx1 if hs == "west" else sx2
                x_lo = sx2 if hs == "west" else sx1
                hi_norm = (-1.0, 0.0, 0.0) if hs == "west" else (1.0, 0.0, 0.0)
                gable_walls.extend(
                    [
                        GableWall(
                            id="shed_north",
                            points_3d=[
                                _round3((x_lo, z_wall, sy1)),
                                _round3((x_hi, z_wall, sy1)),
                                _round3((x_hi, z_high, sy1)),
                            ],
                            normal=(0.0, 0.0, -1.0),
                            exterior_material=ext_mat,
                        ),
                        GableWall(
                            id="shed_south",
                            points_3d=[
                                _round3((x_lo, z_wall, sy2)),
                                _round3((x_hi, z_wall, sy2)),
                                _round3((x_hi, z_high, sy2)),
                            ],
                            normal=(0.0, 0.0, 1.0),
                            exterior_material=ext_mat,
                        ),
                        GableWall(
                            id="shed_back",
                            points_3d=[
                                _round3((x_hi, z_wall, sy1)),
                                _round3((x_hi, z_wall, sy2)),
                                _round3((x_hi, z_high, sy2)),
                                _round3((x_hi, z_high, sy1)),
                            ],
                            normal=hi_norm,
                            exterior_material=ext_mat,
                        ),
                    ]
                )

    # --- Solar PV Array Simulation ---
    if not solar_cfg.enabled:
        return (
            remaining_flat_roofs,
            sloped_planes,
            gable_walls,
            SolarSummary(
                enabled=False,
                panel_watts=solar_cfg.panel_watts,
                panel_w=solar_cfg.panel_w,
                panel_h=solar_cfg.panel_h,
                edge_setback=solar_cfg.edge_setback,
            ),
        )

    # Collect candidate solar planes: sloped upper planes + optional flat roofs / lower roofs
    candidate_planes: list[tuple[SlopedRoofPlane, Polygon | None]] = []

    if sloped_planes:
        for sp in sloped_planes:
            if abs(sp.azimuth_deg - 0.0) < 1e-3 and not solar_cfg.include_north_slope:
                continue
            candidate_planes.append((sp, None))
    else:
        # Flat roof layout: build virtual horizontal/low-tilt solar plane from top flat roof slabs
        max_elev = max((r.elevation for r in remaining_flat_roofs), default=0.0)
        for rf in remaining_flat_roofs:
            is_low = rf.elevation < max_elev - 0.5
            if is_low and not solar_cfg.include_lower_roofs:
                continue
            poly = Polygon(rf.polygon, rf.holes)
            if not poly.is_valid:
                poly = poly.buffer(0)
            if poly.area < 4.0:
                continue
            bx1, by1, bx2, by2 = poly.bounds
            u_f, v_f, n_f = _make_plane_basis(180.0, 0.0)
            vp = SlopedRoofPlane(
                id=rf.id,
                label="Lower Flat Roof" if is_low else "Upper Flat Roof",
                center=_round3(((bx1 + bx2) / 2.0, rf.elevation, (by1 + by2) / 2.0)),
                width=round(bx2 - bx1, 4),
                slope_length=round(by2 - by1, 4),
                thickness=rf.thickness,
                azimuth_deg=180.0,
                pitch_deg=5.0,  # minimal tilt rack on flat roof
                u_axis=_round3(u_f),
                v_axis=_round3(v_f),
                normal=_round3(n_f),
                is_lower=is_low,
                area_m2=round(poly.area, 2),
            )
            candidate_planes.append((vp, poly))

    # Also allow adding 1F lower flat/garage roofs when sloped upper roof is active
    if sloped_planes and solar_cfg.include_lower_roofs:
        upper_shade = upper_shell.buffer(0.45, join_style=2) if upper_shell is not None else None
        for rf in remaining_flat_roofs:
            poly = Polygon(rf.polygon, rf.holes)
            if not poly.is_valid:
                poly = poly.buffer(0)
            # Exclude narrow shaded strips tucked directly against the 2F wall
            usable = poly.difference(upper_shade) if upper_shade is not None else poly
            if usable.is_empty or usable.area < 4.0:
                continue
            # Use largest contiguous chunk (e.g. garage roof) or union bounds with polygon clip
            bx1, by1, bx2, by2 = usable.bounds
            u_f, v_f, n_f = _make_plane_basis(180.0, 0.0)
            vp = SlopedRoofPlane(
                id=rf.id,
                label="Lower Garage / 1F Roof",
                center=_round3(((bx1 + bx2) / 2.0, rf.elevation, (by1 + by2) / 2.0)),
                width=round(bx2 - bx1, 4),
                slope_length=round(by2 - by1, 4),
                thickness=rf.thickness,
                azimuth_deg=180.0,
                pitch_deg=max(5.0, float(roof_cfg.lower_pitch_deg)),
                u_axis=_round3(u_f),
                v_axis=_round3(v_f),
                normal=_round3(n_f),
                is_lower=True,
                area_m2=round(usable.area, 2),
            )
            candidate_planes.append((vp, usable))

    all_panels: list[SolarPanel3D] = []
    plane_summaries: list[SolarPlaneSummary] = []
    usable_roof_m2 = 0.0

    setback = max(0.15, min(1.0, float(solar_cfg.edge_setback)))
    gap = max(0.01, float(solar_cfg.panel_gap))
    pw_port = float(solar_cfg.panel_w)
    ph_port = float(solar_cfg.panel_h)

    def _pack_on_plane(
        plane: SlopedRoofPlane, clip_poly: Polygon | None, mod_w: float, mod_h: float
    ) -> list[SolarPanel3D]:
        avail_w = plane.width - 2.0 * setback
        avail_h = plane.slope_length - 2.0 * setback
        if avail_w < mod_w or avail_h < mod_h:
            return []
        cols = int(math.floor((avail_w + gap) / (mod_w + gap)))
        rows = int(math.floor((avail_h + gap) / (mod_h + gap)))
        if cols <= 0 or rows <= 0:
            return []

        grid_w = cols * mod_w + (cols - 1) * gap
        grid_h = rows * mod_h + (rows - 1) * gap
        start_u = -grid_w / 2.0 + mod_w / 2.0
        start_v = -grid_h / 2.0 + mod_h / 2.0

        cx, cy, cz = plane.center
        ux, uy, uz = plane.u_axis
        vx, vy, vz = plane.v_axis
        nx, ny, nz = plane.normal
        # Sit panels 7 cm above the top of the roof surface on mounting rails
        lift = plane.thickness + 0.07

        clip_safe = clip_poly.buffer(-setback * 0.75, join_style=2) if clip_poly is not None else None
        out: list[SolarPanel3D] = []
        idx = 0
        for r in range(rows):
            lv = start_v + r * (mod_h + gap)
            for c_i in range(cols):
                lu = start_u + c_i * (mod_w + gap)
                px = cx + ux * lu + vx * lv + nx * lift
                py = cy + uy * lu + vy * lv + ny * lift
                pz = cz + uz * lu + vz * lv + nz * lift

                if clip_safe is not None:
                    # Check all 4 projected 2D corners lie inside the lower roof usable polygon
                    hw, hh = mod_w / 2.0, mod_h / 2.0
                    ok = True
                    for su in (-1.0, 1.0):
                        for sv in (-1.0, 1.0):
                            qx = px + ux * (su * hw) + vx * (sv * hh)
                            qz = pz + uz * (su * hw) + vz * (sv * hh)
                            if not clip_safe.contains(Point(qx, qz)):
                                ok = False
                                break
                        if not ok:
                            break
                    if not ok:
                        continue

                idx += 1
                out.append(
                    SolarPanel3D(
                        id=f"pv_{plane.id}_{idx}",
                        plane_id=plane.id,
                        center=_round3((px, py, pz)),
                        width=round(mod_w, 4),
                        height=round(mod_h, 4),
                        u_axis=plane.u_axis,
                        v_axis=plane.v_axis,
                        normal=plane.normal,
                    )
                )
        return out

    for plane, clip_poly in candidate_planes:
        usable_w = max(0.0, plane.width - 2.0 * setback)
        usable_h = max(0.0, plane.slope_length - 2.0 * setback)
        if clip_poly is not None:
            shrunk = clip_poly.buffer(-setback * 0.75, join_style=2)
            usable_roof_m2 += max(0.0, float(shrunk.area)) if not shrunk.is_empty else 0.0
        else:
            usable_roof_m2 += usable_w * usable_h

        if solar_cfg.orientation == "portrait":
            chosen = _pack_on_plane(plane, clip_poly, pw_port, ph_port)
            chosen_ori = "portrait"
        elif solar_cfg.orientation == "landscape":
            chosen = _pack_on_plane(plane, clip_poly, ph_port, pw_port)
            chosen_ori = "landscape"
        else:
            port = _pack_on_plane(plane, clip_poly, pw_port, ph_port)
            land = _pack_on_plane(plane, clip_poly, ph_port, pw_port)
            if len(land) > len(port):
                chosen, chosen_ori = land, "landscape"
            else:
                chosen, chosen_ori = port, "portrait"

        if not chosen:
            continue

        kw_dc = round(len(chosen) * solar_cfg.panel_watts / 1000.0, 2)
        annual_kwh = int(round(kw_dc * _shonan_yield_per_kw(plane.azimuth_deg, plane.pitch_deg)))
        all_panels.extend(chosen)
        plane_summaries.append(
            SolarPlaneSummary(
                plane_id=plane.id,
                label=plane.label,
                azimuth_deg=plane.azimuth_deg,
                pitch_deg=plane.pitch_deg,
                orientation=chosen_ori,
                panel_count=len(chosen),
                kw_dc=kw_dc,
                annual_kwh=annual_kwh,
                roof_area_m2=plane.area_m2,
            )
        )

    total_kw = round(len(all_panels) * solar_cfg.panel_watts / 1000.0, 2)
    total_kwh = sum(p.annual_kwh for p in plane_summaries)

    summary = SolarSummary(
        enabled=True,
        panel_count=len(all_panels),
        total_kw_dc=total_kw,
        estimated_annual_kwh=total_kwh,
        panel_watts=solar_cfg.panel_watts,
        panel_w=solar_cfg.panel_w,
        panel_h=solar_cfg.panel_h,
        edge_setback=setback,
        usable_roof_m2=round(usable_roof_m2, 1),
        planes=plane_summaries,
        panels=all_panels,
    )
    return remaining_flat_roofs, sloped_planes, gable_walls, summary
