import React, { useMemo } from 'react'
import * as THREE from 'three'
import type {
  CompiledLayout,
  DerivedRoom,
  DerivedWall,
  GableWall,
  LevelGeometry,
  RoofSlab,
  SlopedRoofPlane,
  SolarPanel3D,
} from '../types'
import type { CutawayMode } from '../store'
import { getMaterialPalette, type MaterialPalette } from './Materials'
import { Furniture3D } from './Furniture3D'

interface Props {
  compiled: CompiledLayout
  cutaway: CutawayMode
  selectedRoomId: string | null
}

function makeShape(polygon: [number, number][], holes: [number, number][][] = []): THREE.Shape {
  const shape = new THREE.Shape()
  polygon.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  for (const h of holes) {
    if (h.length < 3) continue
    const path = new THREE.Path()
    h.forEach(([x, y], i) => {
      if (i === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
    })
    path.closePath()
    shape.holes.push(path)
  }
  return shape
}

function RoomFloor({
  room,
  elevation,
  slabThickness,
  palette,
  highlighted,
}: {
  room: DerivedRoom
  elevation: number
  slabThickness: number
  palette: MaterialPalette
  highlighted: boolean
}) {
  const floorElev = room.floor_elevation ?? 0
  const geom = useMemo(() => {
    const shape = makeShape(room.polygon)
    const baseDepth = room.kind === 'deck' || room.kind === 'balcony' ? 0.14 : slabThickness
    const depth = baseDepth + Math.max(0, floorElev)
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  }, [room.polygon, room.kind, slabThickness, floorElev])

  const showFloor = !room.open_to_below && room.floor_material !== 'none'
  if (!showFloor && room.railing_edges.length === 0) return null

  const mat =
    room.floor_material === 'cherry'
      ? palette.cherry
      : room.floor_material === 'hinoki'
        ? palette.hinoki
        : room.floor_material === 'tatami'
          ? palette.tatami
          : room.floor_material === 'cedar_deck'
            ? palette.cedarDeck
            : room.floor_material === 'tile'
              ? palette.tile
              : room.floor_material === 'stone'
                ? palette.stone
                : room.floor_material === 'concrete'
                  ? palette.concrete
                  : room.floor_material === 'grass'
                    ? palette.grass
                    : palette.oak

  const topY =
    (room.kind === 'deck' ? elevation + 0.08 : elevation + 0.005) + floorElev

  // Raised platforms (小上がり) use the floor texture on top and warm timber fascia along the step riser
  const meshMaterial = useMemo(
    () => (floorElev > 0.01 ? [mat, palette.oak] : mat),
    [floorElev, mat, palette.oak]
  )

  return (
    <group>
      {showFloor && (
        <mesh
          geometry={geom}
          material={meshMaterial}
          position={[0, topY, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          receiveShadow
          castShadow={room.kind === 'balcony' || room.kind === 'deck' || floorElev > 0.01}
        />
      )}
      {showFloor && highlighted && (
        <mesh
          geometry={geom}
          position={[0, topY + 0.015, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <meshBasicMaterial color="#e09f5a" transparent opacity={0.28} depthWrite={false} />
        </mesh>
      )}
      {/* Balcony & Double-Height Void Railings (glass or Japanese vertical timber lattice slats) */}
      {room.railing_edges.length > 0 && (() => {
        const [minx, miny, maxx, maxy] = room.bounds
        const isWoodSlats = room.railing_style === 'wood_slats'
        const rh = isWoodSlats ? 1.08 : 1.05
        const edges: Array<{ key: string; pos: [number, number, number]; len: number; rotY: number }> = []
        if (room.railing_edges.includes('north'))
          edges.push({ key: 'n', pos: [(minx + maxx) / 2, topY, miny + 0.04], len: maxx - minx, rotY: 0 })
        if (room.railing_edges.includes('south'))
          edges.push({ key: 's', pos: [(minx + maxx) / 2, topY, maxy - 0.04], len: maxx - minx, rotY: 0 })
        if (room.railing_edges.includes('west'))
          edges.push({ key: 'w', pos: [minx + 0.04, topY, (miny + maxy) / 2], len: maxy - miny, rotY: Math.PI / 2 })
        if (room.railing_edges.includes('east'))
          edges.push({ key: 'e', pos: [maxx - 0.04, topY, (miny + maxy) / 2], len: maxy - miny, rotY: Math.PI / 2 })

        return edges.map((e) => {
          if (isWoodSlats) {
            const slatCount = Math.max(3, Math.floor(e.len / 0.12))
            const pitch = e.len / slatCount
            return (
              <group key={e.key} position={e.pos} rotation={[0, e.rotY, 0]}>
                {/* Top timber handrail */}
                <mesh position={[0, rh, 0]} castShadow receiveShadow>
                  <boxGeometry args={[e.len, 0.055, 0.08]} />
                  <meshStandardMaterial color="#b38252" roughness={0.68} />
                </mesh>
                {/* Bottom timber curb */}
                <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
                  <boxGeometry args={[e.len, 0.06, 0.065]} />
                  <meshStandardMaterial color="#b38252" roughness={0.68} />
                </mesh>
                {/* Vertical wooden lattice slats (縦格子) */}
                {Array.from({ length: slatCount + 1 }).map((_, idx) => {
                  const px = -e.len / 2 + idx * pitch
                  return (
                    <mesh key={idx} position={[px, rh / 2, 0]} castShadow>
                      <boxGeometry args={[0.032, rh - 0.04, 0.042]} />
                      <meshStandardMaterial color="#c29362" roughness={0.7} />
                    </mesh>
                  )
                })}
              </group>
            )
          }
          return (
            <group key={e.key} position={e.pos} rotation={[0, e.rotY, 0]}>
              {/* Top timber rail */}
              <mesh position={[0, rh, 0]} castShadow>
                <boxGeometry args={[e.len, 0.055, 0.07]} />
                <meshStandardMaterial color="#a97b50" roughness={0.7} />
              </mesh>
              {/* Mid bar */}
              <mesh position={[0, rh * 0.52, 0]}>
                <boxGeometry args={[e.len, 0.025, 0.025]} />
                <meshStandardMaterial color="#2f3330" roughness={0.45} metalness={0.35} />
              </mesh>
              {/* Subtle glass balustrade */}
              <mesh position={[0, rh * 0.5, 0]} material={palette.glass}>
                <boxGeometry args={[e.len - 0.06, rh - 0.08, 0.015]} />
              </mesh>
              {/* Vertical posts */}
              {[-e.len / 2 + 0.04, 0, e.len / 2 - 0.04].map((px, idx) => (
                <mesh key={idx} position={[px, rh / 2, 0]} castShadow>
                  <boxGeometry args={[0.045, rh, 0.045]} />
                  <meshStandardMaterial color="#2f3330" roughness={0.45} metalness={0.35} />
                </mesh>
              ))}
            </group>
          )
        })
      })()}
    </group>
  )
}

function WallMesh({
  wall,
  elevation,
  slabThickness,
  isTopLevel,
  palette,
}: {
  wall: DerivedWall
  elevation: number
  slabThickness: number
  isTopLevel: boolean
  palette: MaterialPalette
}) {
  const dx = wall.x2 - wall.x1
  const dz = wall.y2 - wall.y1
  const angle = Math.atan2(-dz, dx)
  const L = wall.length
  const extendBelow = wall.kind === 'exterior' && elevation > 0.01 ? slabThickness : 0
  const H =
    (wall.kind === 'exterior' && !isTopLevel ? wall.height + slabThickness - 0.02 : wall.height) +
    extendBelow
  const baseElevation = elevation - extendBelow
  const T = wall.thickness

  // Determine which BoxGeometry side (+Z index 4 vs -Z index 5) faces exterior
  const localPlusZ_x = -dz / L
  const localPlusZ_z = dx / L
  const plusZIsExterior = localPlusZ_x * wall.nx + localPlusZ_z * wall.ny >= 0

  const extMat =
    wall.kind === 'exterior'
      ? wall.exterior_material === 'cedar'
        ? palette.cedar
        : wall.exterior_material === 'plaster'
          ? palette.exteriorPlaster
          : palette.charcoal
      : palette.plaster

  // BoxGeometry material groups: [+X, -X, +Y, -Y, +Z, -Z]
  const boxMaterials = useMemo(() => {
    const posZ = plusZIsExterior ? extMat : palette.plaster
    const negZ = plusZIsExterior ? palette.plaster : extMat
    const edgeMat = wall.kind === 'exterior' ? extMat : palette.plaster
    return [edgeMat, edgeMat, palette.plaster, palette.plaster, posZ, negZ]
  }, [extMat, palette.plaster, plusZIsExterior, wall.kind])

  // Build rectangular solid wall segments around openings (shifted up by extendBelow so sill stays relative to floor!)
  const segments: Array<{ key: string; x: number; y: number; w: number; h: number }> = []
  let cursor = 0
  for (const op of wall.openings) {
    if (op.t_start > cursor + 0.01) {
      const w = op.t_start - cursor
      segments.push({ key: `pier_${cursor}`, x: cursor + w / 2, y: H / 2, w, h: H })
    }
    const ow = op.t_end - op.t_start
    const ox = op.t_start + ow / 2
    const sillH = op.sill + extendBelow
    if (sillH > 0.02) {
      segments.push({ key: `sill_${op.id}`, x: ox, y: sillH / 2, w: ow, h: sillH })
    }
    const topY = sillH + op.height
    if (H - topY > 0.02) {
      const hh = H - topY
      segments.push({ key: `head_${op.id}`, x: ox, y: topY + hh / 2, w: ow, h: hh })
    }
    cursor = Math.max(cursor, op.t_end)
  }
  if (L - cursor > 0.01) {
    const w = L - cursor
    segments.push({ key: `pier_end`, x: cursor + w / 2, y: H / 2, w, h: H })
  }

  return (
    <group position={[wall.x1, baseElevation, wall.y1]} rotation={[0, angle, 0]}>
      {segments.map((s) => (
        <mesh
          key={s.key}
          position={[s.x, s.y, 0]}
          material={boxMaterials}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[s.w, s.h, T]} />
        </mesh>
      ))}

      {/* Render windows, sliding glass doors, timber doors, garage doors */}
      {wall.openings.map((op) => {
        const ow = op.t_end - op.t_start
        const ox = op.t_start + ow / 2
        const oy = op.sill + extendBelow + op.height / 2
        const f = 0.045

        if (op.kind === 'window' || op.kind === 'sliding_glass') {
          const isWide = ow > 1.3
          return (
            <group key={op.id} position={[ox, oy, 0]}>
              {/* Outer dark architectural frame */}
              <mesh position={[0, op.height / 2 - f / 2, 0]} material={palette.frameDark}>
                <boxGeometry args={[ow, f, T * 0.72]} />
              </mesh>
              <mesh position={[0, -op.height / 2 + f / 2, 0]} material={palette.frameDark}>
                <boxGeometry args={[ow, f, T * 0.72]} />
              </mesh>
              <mesh position={[-ow / 2 + f / 2, 0, 0]} material={palette.frameDark}>
                <boxGeometry args={[f, op.height, T * 0.72]} />
              </mesh>
              <mesh position={[ow / 2 - f / 2, 0, 0]} material={palette.frameDark}>
                <boxGeometry args={[f, op.height, T * 0.72]} />
              </mesh>
              {/* Center mullion for wide sliders/windows */}
              {isWide && (
                <mesh position={[0, 0, 0]} material={palette.frameDark}>
                  <boxGeometry args={[0.04, op.height - f * 2, 0.06]} />
                </mesh>
              )}
              {/* Translucent glass pane */}
              <mesh material={palette.glass}>
                <boxGeometry args={[ow - f * 2, op.height - f * 2, 0.018]} />
              </mesh>
            </group>
          )
        }

        if (op.kind === 'garage_door') {
          return (
            <group key={op.id} position={[ox, oy, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[ow - 0.04, op.height - 0.04, 0.08]} />
                <meshStandardMaterial color="#494f4b" roughness={0.62} metalness={0.22} />
              </mesh>
              {/* Subtle horizontal panel lines */}
              {[-0.6, -0.15, 0.3, 0.75].map((dy, idx) => (
                <mesh key={idx} position={[0, dy, 0.042]}>
                  <boxGeometry args={[ow - 0.08, 0.018, 0.01]} />
                  <meshStandardMaterial color="#2a2d2b" roughness={0.7} />
                </mesh>
              ))}
            </group>
          )
        }

        if (op.kind === 'door' || op.kind === 'sliding_door') {
          const isExteriorDoor = wall.kind === 'exterior'
          return (
            <group key={op.id} position={[ox, oy, 0]}>
              {/* Clean timber door jamb */}
              <mesh position={[-ow / 2 + 0.025, 0, 0]} material={palette.woodDoor}>
                <boxGeometry args={[0.05, op.height, T + 0.02]} />
              </mesh>
              <mesh position={[ow / 2 - 0.025, 0, 0]} material={palette.woodDoor}>
                <boxGeometry args={[0.05, op.height, T + 0.02]} />
              </mesh>
              <mesh position={[0, op.height / 2 - 0.025, 0]} material={palette.woodDoor}>
                <boxGeometry args={[ow, 0.05, T + 0.02]} />
              </mesh>
              {/* Exterior front door is closed; interior doors are slid/swung open so WASD walkthrough glides right through */}
              {isExteriorDoor ? (
                <mesh castShadow receiveShadow material={palette.woodDoor}>
                  <boxGeometry args={[ow - 0.08, op.height - 0.04, 0.06]} />
                </mesh>
              ) : op.kind === 'sliding_door' ? (
                <mesh position={[ow * 0.38, 0, T * 0.36]} castShadow material={palette.woodDoor}>
                  <boxGeometry args={[ow * 0.55, op.height - 0.05, 0.038]} />
                </mesh>
              ) : (
                <group position={[-ow / 2 + 0.04, 0, T / 2]} rotation={[0, -Math.PI * 0.42, 0]}>
                  <mesh position={[(ow - 0.08) / 2, 0, 0]} castShadow material={palette.woodDoor}>
                    <boxGeometry args={[ow - 0.08, op.height - 0.05, 0.038]} />
                  </mesh>
                </group>
              )}
            </group>
          )
        }

        if (op.kind === 'opening') {
          return (
            <group key={op.id} position={[ox, oy, 0]}>
              <mesh position={[-ow / 2 + 0.03, 0, 0]} material={palette.woodDoor}>
                <boxGeometry args={[0.06, op.height, T + 0.02]} />
              </mesh>
              <mesh position={[ow / 2 - 0.03, 0, 0]} material={palette.woodDoor}>
                <boxGeometry args={[0.06, op.height, T + 0.02]} />
              </mesh>
              <mesh position={[0, op.height / 2 - 0.03, 0]} material={palette.woodDoor}>
                <boxGeometry args={[ow, 0.06, T + 0.02]} />
              </mesh>
            </group>
          )
        }

        return null
      })}
    </group>
  )
}

function basisQuaternion(
  uAxis: [number, number, number],
  vAxis: [number, number, number],
  normal: [number, number, number]
): THREE.Quaternion {
  const u = new THREE.Vector3(...uAxis).normalize()
  const n = new THREE.Vector3(...normal).normalize()
  const negV = new THREE.Vector3(...vAxis).normalize().negate()
  const m = new THREE.Matrix4().makeBasis(u, n, negV)
  return new THREE.Quaternion().setFromRotationMatrix(m)
}

function SlopedRoofMesh({ plane, palette }: { plane: SlopedRoofPlane; palette: MaterialPalette }) {
  const { pos, quat, mats } = useMemo(() => {
    const q = basisQuaternion(plane.u_axis, plane.v_axis, plane.normal)
    const c = new THREE.Vector3(...plane.center)
    const n = new THREE.Vector3(...plane.normal).normalize()
    c.addScaledVector(n, plane.thickness / 2)
    // BoxGeometry faces: [+X, -X, +Y (top slate), -Y (warm cedar soffit), +Z, -Z]
    const materials = [
      palette.slateRoof,
      palette.slateRoof,
      palette.slateRoof,
      palette.soffitWood,
      palette.slateRoof,
      palette.slateRoof,
    ]
    return { pos: [c.x, c.y, c.z] as [number, number, number], quat: q, mats: materials }
  }, [plane, palette.slateRoof, palette.soffitWood])

  return (
    <mesh position={pos} quaternion={quat} material={mats} castShadow receiveShadow>
      <boxGeometry args={[plane.width, plane.thickness, plane.slope_length]} />
    </mesh>
  )
}

function GableWallMesh({ wall, palette }: { wall: GableWall; palette: MaterialPalette }) {
  const { geom, pos, quat, mats } = useMemo(() => {
    const pts = wall.points_3d.map((p) => new THREE.Vector3(...p))
    const origin = pts[0].clone()
    const n = new THREE.Vector3(...wall.normal).normalize()
    const up = new THREE.Vector3(0, 1, 0)
    // Orthonormal 2D frame (u along wall horizontal, v = up, z = outward normal)
    const u = new THREE.Vector3().crossVectors(up, n).normalize()
    const v = up.clone()

    const shape = new THREE.Shape()
    pts.forEach((p, idx) => {
      const rel = p.clone().sub(origin)
      const lx = rel.dot(u)
      const ly = rel.dot(v)
      if (idx === 0) shape.moveTo(lx, ly)
      else shape.lineTo(lx, ly)
    })
    shape.closePath()

    const extrude = new THREE.ExtrudeGeometry(shape, { depth: wall.thickness, bevelEnabled: false })
    // Shift so wall is centered on its structural centerline
    extrude.translate(0, 0, -wall.thickness / 2)

    const m = new THREE.Matrix4().makeBasis(u, v, n)
    const q = new THREE.Quaternion().setFromRotationMatrix(m)

    const extMat =
      wall.exterior_material === 'cedar'
        ? palette.cedar
        : wall.exterior_material === 'plaster'
          ? palette.exteriorPlaster
          : palette.charcoal

    // ExtrudeGeometry uses group 0 for front/back faces, group 1 for sides
    return {
      geom: extrude,
      pos: [origin.x, origin.y, origin.z] as [number, number, number],
      quat: q,
      mats: [extMat, extMat],
    }
  }, [wall, palette.cedar, palette.exteriorPlaster, palette.charcoal])

  return <mesh geometry={geom} position={pos} quaternion={quat} material={mats} castShadow receiveShadow />
}

function SolarArrayMesh({ panels, palette }: { panels: SolarPanel3D[]; palette: MaterialPalette }) {
  const prepared = useMemo(
    () =>
      panels.map((p) => {
        const quat = basisQuaternion(p.u_axis, p.v_axis, p.normal)
        return { p, quat }
      }),
    [panels]
  )

  return (
    <group>
      {prepared.map(({ p, quat }) => (
        <group key={p.id} position={p.center} quaternion={quat}>
          {/* Monocrystalline PV glass module */}
          <mesh material={palette.solarPanel} castShadow receiveShadow>
            <boxGeometry args={[p.width, 0.038, p.height]} />
          </mesh>
          {/* Low-profile aluminum mounting rails */}
          <mesh position={[0, -0.035, -p.height * 0.28]} material={palette.frameDark}>
            <boxGeometry args={[p.width * 0.94, 0.032, 0.035]} />
          </mesh>
          <mesh position={[0, -0.035, p.height * 0.28]} material={palette.frameDark}>
            <boxGeometry args={[p.width * 0.94, 0.032, 0.035]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function RoofMesh({ roof, palette }: { roof: RoofSlab; palette: MaterialPalette }) {
  const geom = useMemo(() => {
    const shape = makeShape(roof.polygon, roof.holes)
    return new THREE.ExtrudeGeometry(shape, { depth: roof.thickness, bevelEnabled: false })
  }, [roof.polygon, roof.holes, roof.thickness])

  return (
    <group>
      {/* Top standing-seam slate roof */}
      <mesh
        geometry={geom}
        material={palette.slateRoof}
        position={[0, roof.elevation + roof.thickness, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
        receiveShadow
      />
      {/* Warm cedar soffit underside */}
      <mesh
        geometry={geom}
        material={palette.soffitWood}
        position={[0, roof.elevation + 0.03, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        receiveShadow
      />
    </group>
  )
}

function LevelGroup({
  level,
  isTopLevel,
  palette,
  selectedRoomId,
}: {
  level: LevelGeometry
  isTopLevel: boolean
  palette: MaterialPalette
  selectedRoomId: string | null
}) {
  return (
    <group>
      {level.rooms.map((r) => (
        <RoomFloor
          key={r.id}
          room={r}
          elevation={level.elevation}
          slabThickness={level.slab_thickness}
          palette={palette}
          highlighted={selectedRoomId === r.id}
        />
      ))}
      {level.walls.map((w) => (
        <WallMesh
          key={w.id}
          wall={w}
          elevation={level.elevation}
          slabThickness={level.slab_thickness}
          isTopLevel={isTopLevel}
          palette={palette}
        />
      ))}
      <Furniture3D
        items={level.furniture}
        levelElevation={level.elevation}
        levelHeight={level.height}
      />
    </group>
  )
}

export const Scene3D: React.FC<Props> = ({ compiled, cutaway, selectedRoomId }) => {
  const palette = useMemo(() => getMaterialPalette(), [])
  const { plot } = compiled.spec

  const showLevel = (lvl: LevelGeometry) => {
    if (cutaway === 'full' || cutaway === 'no_roof') return true
    return cutaway === lvl.id
  }

  const showRoofs = cutaway === 'full'

  const centerX = plot.x_min + plot.width / 2
  const centerZ = plot.y_min + plot.depth / 2

  return (
    <group>
      {/* Warm daylight sky & architectural lighting */}
      <color attach="background" args={['#dbe6ef']} />
      <fog attach="fog" args={['#dbe6ef', 42, 95]} />

      <hemisphereLight args={['#f6f9ff', '#b9a88c', 0.85]} />
      <directionalLight
        position={[centerX + 12, 20, centerZ + 14]}
        intensity={1.75}
        color="#fff6e6"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={2}
        shadow-camera-far={60}
        shadow-bias={-0.0005}
      />
      {/* Gentle cool sky fill from north/opposite side */}
      <directionalLight position={[centerX - 10, 12, centerZ - 12]} intensity={0.42} color="#d6e6f7" />
      {/* Warm interior ambient glow inside LDK & courtyard */}
      <pointLight position={[2.6, 2.2, 6.2]} intensity={0.45} distance={14} color="#ffe8c4" />
      <pointLight position={[6.5, 2.4, 8.2]} intensity={0.35} distance={14} color="#fff1d8" />

      {/* Surrounding ground plane */}
      <mesh position={[centerX, -0.06, centerZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <meshStandardMaterial color="#cfd6c8" roughness={0.96} />
      </mesh>

      {/* Plot lawn */}
      <mesh
        position={[centerX, -0.015, centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={palette.grass}
        receiveShadow
      >
        <planeGeometry args={[plot.width, plot.depth]} />
      </mesh>

      {/* Road strip along road_side */}
      {plot.road_side === 'north' && (
        <mesh position={[centerX, -0.01, plot.y_min - 2.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[plot.width + 16, 4.4]} />
          <meshStandardMaterial color="#676b6a" roughness={0.92} />
        </mesh>
      )}
      {plot.road_side === 'south' && (
        <mesh position={[centerX, -0.01, plot.y_min + plot.depth + 2.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[plot.width + 16, 4.4]} />
          <meshStandardMaterial color="#676b6a" roughness={0.92} />
        </mesh>
      )}
      {plot.road_side === 'west' && (
        <mesh position={[plot.x_min - 2.2, -0.01, centerZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[4.4, plot.depth + 16]} />
          <meshStandardMaterial color="#676b6a" roughness={0.92} />
        </mesh>
      )}
      {plot.road_side === 'east' && (
        <mesh position={[plot.x_min + plot.width + 2.2, -0.01, centerZ]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[4.4, plot.depth + 16]} />
          <meshStandardMaterial color="#676b6a" roughness={0.92} />
        </mesh>
      )}

      {/* Driveway & Entry Walk */}
      {plot.driveway && (
        <mesh
          position={[plot.driveway.x + plot.driveway.w / 2, 0.002, plot.driveway.y + plot.driveway.d / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={palette.concrete}
          receiveShadow
        >
          <planeGeometry args={[plot.driveway.w, plot.driveway.d]} />
        </mesh>
      )}
      {plot.entry_walk && (
        <mesh
          position={[plot.entry_walk.x + plot.entry_walk.w / 2, 0.005, plot.entry_walk.y + plot.entry_walk.d / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={palette.stone}
          receiveShadow
        >
          <planeGeometry args={[plot.entry_walk.w, plot.entry_walk.d]} />
        </mesh>
      )}

      {/* Warm timber privacy fence around non-road sides of plot */}
      {plot.fence_height > 0 && (
        <group>
          {plot.road_side !== 'west' && (
            <mesh
              position={[plot.x_min, plot.fence_height / 2, plot.y_min + plot.depth * (plot.road_side === 'north' ? 0.62 : 0.5)]}
              material={palette.cedar}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.08, plot.fence_height, plot.depth * (plot.road_side === 'north' ? 0.76 : 1.0)]} />
            </mesh>
          )}
          {plot.road_side !== 'east' && (
            <mesh
              position={[plot.x_min + plot.width, plot.fence_height / 2, plot.y_min + plot.depth * (plot.road_side === 'north' ? 0.62 : 0.5)]}
              material={palette.cedar}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.08, plot.fence_height, plot.depth * (plot.road_side === 'north' ? 0.76 : 1.0)]} />
            </mesh>
          )}
          {plot.road_side !== 'south' && (
            <mesh
              position={[centerX, plot.fence_height / 2, plot.y_min + plot.depth]}
              material={palette.cedar}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[plot.width, plot.fence_height, 0.08]} />
            </mesh>
          )}
          {plot.road_side !== 'north' && (
            <mesh
              position={[centerX, plot.fence_height / 2, plot.y_min]}
              material={palette.cedar}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[plot.width, plot.fence_height, 0.08]} />
            </mesh>
          )}
        </group>
      )}

      {/* Building levels */}
      {compiled.levels.map((lvl, idx) =>
        showLevel(lvl) ? (
          <LevelGroup
            key={lvl.id}
            level={lvl}
            isTopLevel={idx === compiled.levels.length - 1 || cutaway === lvl.id}
            palette={palette}
            selectedRoomId={selectedRoomId}
          />
        ) : null
      )}

      {/* Roofs (flat slabs + sloped gable/shed planes + gable walls + solar PV panels) */}
      {showRoofs && (
        <group>
          {compiled.roofs.map((roof) => (
            <RoofMesh key={roof.id} roof={roof} palette={palette} />
          ))}
          {compiled.sloped_roofs?.map((plane) => (
            <SlopedRoofMesh key={plane.id} plane={plane} palette={palette} />
          ))}
          {compiled.gable_walls?.map((gw) => (
            <GableWallMesh key={gw.id} wall={gw} palette={palette} />
          ))}
          {compiled.solar?.enabled && compiled.solar.panels.length > 0 && (
            <SolarArrayMesh panels={compiled.solar.panels} palette={palette} />
          )}
        </group>
      )}
    </group>
  )
}
