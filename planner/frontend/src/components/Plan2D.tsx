import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import type { CompiledLayout, DerivedRoom, LevelGeometry } from '../types'
import { useStore } from '../store'

interface Props {
  compiled: CompiledLayout
  headless?: boolean
  forcedLevel?: string
  standalone2D?: boolean
}

const ROOM_FILL: Record<string, string> = {
  living: '#efe3cd',
  kitchen: '#ebd9be',
  bed: '#eee0d8',
  work: '#dde7d5',
  wet: '#d6e5e8',
  circulation: '#f0ede6',
  storage: '#e4d4be',
  garage: '#e2e0da',
  deck: '#dfc49f',
  balcony: '#e3d8c3',
  courtyard: '#dce6d2',
  void: '#f5f2eb',
}

export const Plan2D: React.FC<Props> = ({
  compiled,
  headless = false,
  forcedLevel,
  standalone2D = false,
}) => {
  const activePlanLevel = useStore((s) => s.activePlanLevel)
  const setActivePlanLevel = useStore((s) => s.setActivePlanLevel)
  const selectedRoomId = useStore((s) => s.selectedRoomId)
  const setSelectedRoomId = useStore((s) => s.setSelectedRoomId)
  const hoveredRoomId = useStore((s) => s.hoveredRoomId)
  const setHoveredRoomId = useStore((s) => s.setHoveredRoomId)
  const cameraPose = useStore((s) => s.cameraPose)
  const requestCamera = useStore((s) => s.requestCamera)
  const setPaneLayout = useStore((s) => s.setPaneLayout)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [dragOrigin, setDragOrigin] = useState<[number, number] | null>(null)
  const [dragCurrent, setDragCurrent] = useState<[number, number] | null>(null)

  const levelId = forcedLevel || activePlanLevel
  const level: LevelGeometry =
    compiled.levels.find((l) => l.id === levelId) || compiled.levels[0]

  const { plot } = compiled.spec
  const pad = 1.6
  const baseW = plot.width + pad * 2
  const baseH = plot.depth + pad * 2
  const baseCx = plot.x_min + plot.width / 2
  const baseCy = plot.y_min + plot.depth / 2

  // Smooth vector pan & zoom state (zoom=1 fits full plot)
  const [view, setView] = useState<{ zoom: number; cx: number; cy: number }>({
    zoom: 1,
    cx: baseCx,
    cy: baseCy,
  })
  const [isPanning, setIsPanning] = useState(false)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const lastPinchRef = useRef<{ dist: number; mx: number; my: number } | null>(null)
  const movedPxRef = useRef(0)
  const suppressClickRef = useRef(false)

  // Reset zoom/pan when switching layouts
  useEffect(() => {
    setView({ zoom: 1, cx: baseCx, cy: baseCy })
  }, [compiled.spec.id, baseCx, baseCy])

  const vbW = baseW / view.zoom
  const vbH = baseH / view.zoom
  const vbX = view.cx - vbW / 2
  const vbY = view.cy - vbH / 2

  const clampZoom = (z: number) => Math.max(0.75, Math.min(6.5, z))

  const resetView = useCallback(() => {
    setView({ zoom: 1, cx: baseCx, cy: baseCy })
  }, [baseCx, baseCy])

  const stepZoom = useCallback((factor: number) => {
    setView((v) => ({ ...v, zoom: clampZoom(v.zoom * factor) }))
  }, [])

  const clientToWorld = useCallback((clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current
    if (!svg) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const world = pt.matrixTransform(ctm.inverse())
    return [world.x, world.y]
  }, [])

  // Cursor-anchored scroll-wheel zoom (non-passive so wheel doesn't scroll page)
  useEffect(() => {
    if (headless || !standalone2D) return
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const anchor = clientToWorld(e.clientX, e.clientY)
      setView((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor)
        if (!anchor || Math.abs(nextZoom - prev.zoom) < 1e-4) {
          return { ...prev, zoom: nextZoom }
        }
        const ratio = prev.zoom / nextZoom
        return {
          zoom: nextZoom,
          cx: anchor[0] + (prev.cx - anchor[0]) * ratio,
          cy: anchor[1] + (prev.cy - anchor[1]) * ratio,
        }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [headless, standalone2D, clientToWorld])

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (headless) return
    if (standalone2D) {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
      e.currentTarget.setPointerCapture(e.pointerId)
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointersRef.current.size === 1) {
        movedPxRef.current = 0
        suppressClickRef.current = false
        setIsPanning(true)
        lastPinchRef.current = null
      } else if (pointersRef.current.size === 2) {
        const [p1, p2] = Array.from(pointersRef.current.values())
        lastPinchRef.current = {
          dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
          mx: (p1.x + p2.x) / 2,
          my: (p1.y + p2.y) / 2,
        }
        suppressClickRef.current = true
      }
      return
    }
    if (e.button !== 0) return
    const p = clientToWorld(e.clientX, e.clientY)
    if (!p) return
    setDragOrigin(p)
    setDragCurrent(p)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (standalone2D) {
      const prevPt = pointersRef.current.get(e.pointerId)
      if (!prevPt) return
      const dx = e.clientX - prevPt.x
      const dy = e.clientY - prevPt.y
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      movedPxRef.current += Math.hypot(dx, dy)
      if (movedPxRef.current > 6) suppressClickRef.current = true

      const svg = svgRef.current
      const ctm = svg?.getScreenCTM()
      const scaleX = ctm && Math.abs(ctm.a) > 1e-6 ? 1 / ctm.a : 0.02
      const scaleY = ctm && Math.abs(ctm.d) > 1e-6 ? 1 / ctm.d : 0.02

      if (pointersRef.current.size === 2) {
        const [p1, p2] = Array.from(pointersRef.current.values())
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
        const mx = (p1.x + p2.x) / 2
        const my = (p1.y + p2.y) / 2
        const last = lastPinchRef.current
        if (last && last.dist > 10) {
          const factor = dist / last.dist
          const panDx = mx - last.mx
          const panDy = my - last.my
          const anchor = clientToWorld(mx, my)
          setView((prev) => {
            const nextZoom = clampZoom(prev.zoom * factor)
            const ratio = prev.zoom / nextZoom
            const baseX = prev.cx - panDx * scaleX
            const baseY = prev.cy - panDy * scaleY
            if (!anchor) return { zoom: nextZoom, cx: baseX, cy: baseY }
            return {
              zoom: nextZoom,
              cx: anchor[0] + (baseX - anchor[0]) * ratio,
              cy: anchor[1] + (baseY - anchor[1]) * ratio,
            }
          })
        }
        lastPinchRef.current = { dist, mx, my }
      } else if (pointersRef.current.size === 1) {
        setView((prev) => ({
          ...prev,
          cx: prev.cx - dx * scaleX,
          cy: prev.cy - dy * scaleY,
        }))
      }
      return
    }
    if (!dragOrigin) return
    const p = clientToWorld(e.clientX, e.clientY)
    if (p) setDragCurrent(p)
  }

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (standalone2D) {
      pointersRef.current.delete(e.pointerId)
      if (pointersRef.current.size < 2) {
        lastPinchRef.current = null
      }
      if (pointersRef.current.size === 0) {
        setIsPanning(false)
      }
      return
    }
    if (!dragOrigin) return
    const end = clientToWorld(e.clientX, e.clientY) || dragOrigin
    const [ox, oy] = dragOrigin
    const dx = end[0] - ox
    const dy = end[1] - oy
    const dist = Math.hypot(dx, dy)

    const eyeY = level.elevation + Math.min(1.58, Math.max(0.95, level.height - 0.35))
    let tx: number
    let tz: number
    if (dist > 0.35) {
      // User dragged to aim their gaze direction
      tx = ox + (dx / dist) * 5
      tz = oy + (dy / dist) * 5
    } else {
      // Simple click: aim toward courtyard center (or keep forward direction)
      const cy = compiled.spec.courtyard_rect
      if (cy) {
        tx = cy.x + cy.w / 2
        tz = cy.y + cy.d / 2
      } else {
        tx = ox - Math.sin(cameraPose.yaw) * 4
        tz = oy - Math.cos(cameraPose.yaw) * 4
      }
    }

    requestCamera({
      mode: 'walk',
      pos: [ox, eyeY, oy],
      target: [tx, eyeY - 0.1, tz],
      fov: 68,
    })

    // On mobile screens (portrait or landscape phones), automatically jump into 3D POV after tapping the 2D plan
    if (window.innerWidth < 1024) {
      setPaneLayout('3d')
    }

    setDragOrigin(null)
    setDragCurrent(null)
  }

  // Camera cone geometry on 2D plan
  const camCone = useMemo(() => {
    const cx = cameraPose.pos[0]
    const cy = cameraPose.pos[2]
    const fx = -Math.sin(cameraPose.yaw)
    const fy = -Math.cos(cameraPose.yaw)
    const len = 2.6
    const halfAngle = ((cameraPose.fov || 65) * Math.PI) / 360
    const cosA = Math.cos(halfAngle)
    const sinA = Math.sin(halfAngle)
    const lx = cx + (fx * cosA - fy * sinA) * len
    const ly = cy + (fx * sinA + fy * cosA) * len
    const rx = cx + (fx * cosA + fy * sinA) * len
    const ry = cy + (-fx * sinA + fy * cosA) * len
    return { cx, cy, path: `M ${cx} ${cy} L ${lx} ${ly} A ${len} ${len} 0 0 1 ${rx} ${ry} Z` }
  }, [cameraPose])

  const inspectedRoom: DerivedRoom | undefined = level.rooms.find(
    (r) => r.id === (hoveredRoomId || selectedRoomId)
  )

  return (
    <div className="relative flex flex-col w-full h-full bg-[#f5f1e8] text-[#232b27]">
      {!headless && (
        <div className="flex items-center justify-between px-3 py-2 bg-[#ebe5d9] border-b border-[#d6cebf] text-xs">
          <div className="flex items-center gap-1.5">
            {compiled.levels.map((l) => (
              <button
                key={l.id}
                onClick={() => setActivePlanLevel(l.id)}
                className={`px-2.5 py-1 rounded font-medium transition cursor-pointer ${
                  l.id === level.id
                    ? 'bg-[#2b3c34] text-[#f7f3eb]'
                    : 'bg-[#f6f2ea] text-[#3a4740] hover:bg-[#e1d9ca]'
                }`}
              >
                {l.id}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#5e6862] hidden sm:inline">
            {standalone2D ? (
              <span>Drag to pan · Scroll / pinch to zoom · Click room to inspect</span>
            ) : (
              <span>Click or drag anywhere on plan to teleport 3D POV</span>
            )}
          </span>
        </div>
      )}

      <div ref={containerRef} className="relative flex-1 overflow-hidden touch-none">
        <svg
          ref={svgRef}
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          className={`w-full h-full select-none ${
            headless
              ? ''
              : standalone2D
                ? isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-crosshair'
          }`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={() => standalone2D && resetView()}
        >
          {/* Plot lawn */}
          <rect
            x={plot.x_min}
            y={plot.y_min}
            width={plot.width}
            height={plot.depth}
            fill="#e2ebd9"
            stroke="#5b7561"
            strokeWidth={0.07}
          />
          {/* Road hint */}
          {plot.road_side === 'north' && (
            <g>
              <rect x={plot.x_min} y={plot.y_min - 1.3} width={plot.width} height={1.3} fill="#d8d7d0" />
              <text
                x={plot.x_min + plot.width / 2}
                y={plot.y_min - 0.55}
                textAnchor="middle"
                fontSize={0.34}
                fill="#5e6460"
                fontWeight={600}
              >
                ROAD / APPROACH
              </text>
            </g>
          )}
          {plot.road_side === 'south' && (
            <g>
              <rect x={plot.x_min} y={plot.y_min + plot.depth} width={plot.width} height={1.3} fill="#d8d7d0" />
              <text
                x={plot.x_min + plot.width / 2}
                y={plot.y_min + plot.depth + 0.78}
                textAnchor="middle"
                fontSize={0.34}
                fill="#5e6460"
                fontWeight={600}
              >
                ROAD / APPROACH
              </text>
            </g>
          )}
          {plot.road_side === 'west' && (
            <g>
              <rect x={plot.x_min - 1.3} y={plot.y_min} width={1.3} height={plot.depth} fill="#d8d7d0" />
              <text
                x={plot.x_min - 0.65}
                y={plot.y_min + plot.depth / 2}
                textAnchor="middle"
                fontSize={0.34}
                fill="#5e6460"
                fontWeight={600}
                transform={`rotate(-90 ${plot.x_min - 0.65} ${plot.y_min + plot.depth / 2})`}
              >
                ROAD / APPROACH
              </text>
            </g>
          )}
          {plot.road_side === 'east' && (
            <g>
              <rect x={plot.x_min + plot.width} y={plot.y_min} width={1.3} height={plot.depth} fill="#d8d7d0" />
              <text
                x={plot.x_min + plot.width + 0.65}
                y={plot.y_min + plot.depth / 2}
                textAnchor="middle"
                fontSize={0.34}
                fill="#5e6460"
                fontWeight={600}
                transform={`rotate(90 ${plot.x_min + plot.width + 0.65} ${plot.y_min + plot.depth / 2})`}
              >
                ROAD / APPROACH
              </text>
            </g>
          )}
          {/* Driveway & entry walk */}
          {plot.driveway && (
            <rect
              x={plot.driveway.x}
              y={plot.driveway.y}
              width={plot.driveway.w}
              height={plot.driveway.d}
              fill="#e6e2d8"
              stroke="#c7c1b3"
              strokeWidth={0.04}
            />
          )}
          {plot.entry_walk && (
            <rect
              x={plot.entry_walk.x}
              y={plot.entry_walk.y}
              width={plot.entry_walk.w}
              height={plot.entry_walk.d}
              fill="#ded9cd"
              stroke="#c7c1b3"
              strokeWidth={0.04}
            />
          )}

          {/* Ground-floor outline ghost when viewing 2F */}
          {level.id !== compiled.levels[0].id &&
            compiled.levels[0].rooms
              .filter((r) => r.enclosed)
              .map((r) => (
                <polygon
                  key={`ghost_${r.id}`}
                  points={r.polygon.map((p) => p.join(',')).join(' ')}
                  fill="#eae7df"
                  stroke="#c6c2b8"
                  strokeWidth={0.04}
                  strokeDasharray="0.16 0.1"
                />
              ))}

          {/* Rooms */}
          {level.rooms.map((r) => {
            const isSel = r.id === selectedRoomId || r.id === hoveredRoomId
            return (
              <g
                key={r.id}
                onMouseEnter={() => !headless && setHoveredRoomId(r.id)}
                onMouseLeave={() => !headless && setHoveredRoomId(null)}
                onClick={() => {
                  if (headless || suppressClickRef.current) return
                  setSelectedRoomId(r.id)
                }}
              >
                <polygon
                  points={r.polygon.map((p) => p.join(',')).join(' ')}
                  fill={r.floor_material === 'tatami' ? '#dfe0c3' : ROOM_FILL[r.kind] || '#efe8dc'}
                  stroke={isSel ? '#b86c36' : 'none'}
                  strokeWidth={isSel ? 0.09 : 0}
                />
                {r.kind === 'void' && (
                  <g stroke="#9a988e" strokeWidth={0.04} strokeDasharray="0.14 0.08">
                    <line x1={r.bounds[0]} y1={r.bounds[1]} x2={r.bounds[2]} y2={r.bounds[3]} />
                    <line x1={r.bounds[2]} y1={r.bounds[1]} x2={r.bounds[0]} y2={r.bounds[3]} />
                  </g>
                )}
                {r.floor_material === 'tatami' && (
                  <g stroke="#a7aa84" strokeWidth={0.025}>
                    <line
                      x1={(r.bounds[0] + r.bounds[2]) / 2}
                      y1={r.bounds[1]}
                      x2={(r.bounds[0] + r.bounds[2]) / 2}
                      y2={r.bounds[3]}
                    />
                    <line
                      x1={r.bounds[0]}
                      y1={(r.bounds[1] + r.bounds[3]) / 2}
                      x2={r.bounds[2]}
                      y2={(r.bounds[1] + r.bounds[3]) / 2}
                    />
                  </g>
                )}
                {r.kind === 'deck' &&
                  Array.from({ length: Math.floor((r.bounds[3] - r.bounds[1]) / 0.25) }).map((_, i) => (
                    <line
                      key={i}
                      x1={r.bounds[0]}
                      y1={r.bounds[1] + (i + 1) * 0.25}
                      x2={r.bounds[2]}
                      y2={r.bounds[1] + (i + 1) * 0.25}
                      stroke="#c5a47d"
                      strokeWidth={0.02}
                    />
                  ))}
              </g>
            )
          })}

          {/* Furniture silhouettes */}
          {level.furniture.map((f) => {
            const fill =
              f.preset === 'tree' || f.preset === 'shrub'
                ? '#95b383'
                : f.preset === 'car'
                  ? '#cfd7d8'
                  : f.preset.startsWith('bed')
                    ? '#fbf9f5'
                    : f.preset === 'sofa'
                      ? '#b4c2ae'
                      : '#d6b68c'
            return (
              <g key={f.id} transform={`translate(${f.x} ${f.y}) rotate(${f.rot})`}>
                {f.preset === 'tree' || f.preset === 'shrub' ? (
                  <circle
                    cx={0}
                    cy={0}
                    r={Math.min(f.w, f.d) * 0.45}
                    fill={fill}
                    fillOpacity={0.68}
                    stroke="#5f7c50"
                    strokeWidth={0.03}
                  />
                ) : f.preset === 'round_dining_table' ? (
                  <circle
                    cx={0}
                    cy={0}
                    r={Math.min(f.w, f.d) / 2}
                    fill={fill}
                    stroke="#6b6e68"
                    strokeWidth={0.03}
                  />
                ) : (
                  <rect
                    x={-f.w / 2}
                    y={-f.d / 2}
                    width={f.w}
                    height={f.d}
                    rx={0.06}
                    fill={fill}
                    stroke="#6b6e68"
                    strokeWidth={0.03}
                  />
                )}
              </g>
            )
          })}

          {/* Derived walls & openings */}
          {level.walls.map((w) => {
            const dx = (w.x2 - w.x1) / w.length
            const dy = (w.y2 - w.y1) / w.length
            return (
              <g key={w.id}>
                <line
                  x1={w.x1}
                  y1={w.y1}
                  x2={w.x2}
                  y2={w.y2}
                  stroke={w.kind === 'exterior' ? '#2c3832' : '#58635d'}
                  strokeWidth={w.thickness}
                  strokeLinecap="square"
                />
                {w.openings.map((op) => {
                  const ox1 = w.x1 + dx * op.t_start
                  const oy1 = w.y1 + dy * op.t_start
                  const ox2 = w.x1 + dx * op.t_end
                  const oy2 = w.y1 + dy * op.t_end
                  const color =
                    op.kind === 'window' || op.kind === 'sliding_glass'
                      ? '#2f8e8c'
                      : op.kind === 'garage_door'
                        ? '#7b807d'
                        : '#b67d4a'
                  return (
                    <g key={op.id}>
                      <line
                        x1={ox1}
                        y1={oy1}
                        x2={ox2}
                        y2={oy2}
                        stroke="#f5f1e8"
                        strokeWidth={w.thickness + 0.04}
                      />
                      <line
                        x1={ox1}
                        y1={oy1}
                        x2={ox2}
                        y2={oy2}
                        stroke={color}
                        strokeWidth={0.08}
                        strokeDasharray={op.kind === 'sliding_glass' || op.kind === 'sliding_door' ? '0.35 0.06' : undefined}
                      />
                    </g>
                  )
                })}
              </g>
            )
          })}

          {/* Room labels + m² */}
          {level.rooms.map((r) => {
            const small = r.area_m2 < 3.5
            return (
              <g key={`lbl_${r.id}`} pointerEvents="none">
                <text
                  x={r.centroid[0]}
                  y={r.centroid[1] - 0.05}
                  textAnchor="middle"
                  fontSize={small ? 0.22 : 0.28}
                  fontWeight={650}
                  fill="#1f2e28"
                  paintOrder="stroke"
                  stroke="#f5f1e8"
                  strokeWidth={0.08}
                >
                  {r.name}
                </text>
                <text
                  x={r.centroid[0]}
                  y={r.centroid[1] + (small ? 0.22 : 0.28)}
                  textAnchor="middle"
                  fontSize={small ? 0.19 : 0.23}
                  fill="#4c5c55"
                  paintOrder="stroke"
                  stroke="#f5f1e8"
                  strokeWidth={0.07}
                >
                  {r.area_m2.toFixed(1)} m²
                </text>
              </g>
            )
          })}

          {/* Plot outer dimensions */}
          <text
            x={plot.x_min + plot.width / 2}
            y={plot.y_min + plot.depth + 0.72}
            textAnchor="middle"
            fontSize={0.42}
            fontWeight={600}
            fill="#34463d"
          >
            {plot.width.toFixed(1)} m × {plot.depth.toFixed(1)} m ({(plot.width * plot.depth).toFixed(0)} m²)
          </text>

          {/* Drag aim arrow when teleporting */}
          {dragOrigin && dragCurrent && (
            <line
              x1={dragOrigin[0]}
              y1={dragOrigin[1]}
              x2={dragCurrent[0]}
              y2={dragCurrent[1]}
              stroke="#c96b2c"
              strokeWidth={0.12}
              strokeDasharray="0.2 0.1"
            />
          )}

          {/* Live 3D Camera Position & FOV Cone (only in paired 3D mode) */}
          {!headless && !standalone2D && (
            <g pointerEvents="none">
              <path d={camCone.path} fill="#d97736" fillOpacity={0.22} />
              <circle
                cx={camCone.cx}
                cy={camCone.cy}
                r={0.22}
                fill="#d97736"
                stroke="#ffffff"
                strokeWidth={0.07}
              />
            </g>
          )}
        </svg>

        {/* Zoom & Reset Controls (2D pan/zoom mode) */}
        {!headless && standalone2D && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[#1e2320]/85 text-[#f2ece3] p-1 rounded-lg border border-[#3a423d] shadow-md backdrop-blur-sm text-[11px]">
            <button
              type="button"
              onClick={() => stepZoom(1 / 1.35)}
              className="p-1.5 rounded hover:bg-[#313834] cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="px-2 py-1 rounded hover:bg-[#313834] font-mono text-[10px] cursor-pointer"
              title="Reset zoom and center plan"
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(1.35)}
              className="p-1.5 rounded hover:bg-[#313834] cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {Math.abs(view.zoom - 1) > 0.02 ||
            Math.abs(view.cx - baseCx) > 0.05 ||
            Math.abs(view.cy - baseCy) > 0.05 ? (
              <button
                type="button"
                onClick={resetView}
                className="p-1.5 rounded hover:bg-[#313834] text-[#e4b986] cursor-pointer"
                title="Reset view"
                aria-label="Reset view"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        )}

        {/* Bottom-left room hover inspector */}
        {!headless && inspectedRoom && (
          <div className="absolute bottom-2 left-2 right-2 px-3 py-2 rounded-lg bg-[#1d221f]/90 text-[#f3efe8] text-xs backdrop-blur-sm shadow-lg pointer-events-none">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#e6c499]">{inspectedRoom.name}</span>
              <span className="font-mono text-[11px]">
                {inspectedRoom.area_m2.toFixed(2)} m² ·{' '}
                {(inspectedRoom.bounds[2] - inspectedRoom.bounds[0]).toFixed(2)} ×{' '}
                {(inspectedRoom.bounds[3] - inspectedRoom.bounds[1]).toFixed(2)} m
              </span>
            </div>
            {inspectedRoom.notes && (
              <p className="mt-1 text-[11px] text-[#cfd5cf] leading-snug">{inspectedRoom.notes}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
