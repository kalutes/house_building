import React from 'react'
import { Link } from 'react-router-dom'
import { Box, Compass, Info } from 'lucide-react'
import { useStore } from '../store'
import { Plan2D } from '../components/Plan2D'

const JO_PER_M2 = 1 / 1.6562

export const Plan2DPage: React.FC = () => {
  const compiled = useStore((s) => s.compiled)
  const activePlanLevel = useStore((s) => s.activePlanLevel)
  const selectedRoomId = useStore((s) => s.selectedRoomId)
  const setSelectedRoomId = useStore((s) => s.setSelectedRoomId)

  if (!compiled) return null

  const m = compiled.metrics
  const level =
    compiled.levels.find((l) => l.id === activePlanLevel) || compiled.levels[0]
  const selectedRoom = level.rooms.find((r) => r.id === selectedRoomId) || null

  const room3dUrl = (room: (typeof level.rooms)[number]) => {
    const eyeY = Number(
      (level.elevation + Math.min(1.58, Math.max(0.95, level.height - 0.35))).toFixed(2)
    )
    const cx = room.centroid[0]
    const cz = room.centroid[1]
    // Look toward the center of the house/courtyard from the room centroid
    const targetX = compiled.spec.courtyard_rect
      ? compiled.spec.courtyard_rect.x + compiled.spec.courtyard_rect.w / 2
      : cx + 2.5
    const targetZ = compiled.spec.courtyard_rect
      ? compiled.spec.courtyard_rect.y + compiled.spec.courtyard_rect.d / 2
      : cz + 2.5
    const pos = `${cx.toFixed(2)},${eyeY},${cz.toFixed(2)}`
    const target = `${targetX.toFixed(2)},${(eyeY - 0.1).toFixed(2)},${targetZ.toFixed(2)}`
    return `/layouts/${encodeURIComponent(compiled.spec.id)}/3d?pos=${pos}&target=${target}`
  }

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] grid grid-cols-1 lg:grid-cols-[1.35fr_0.9fr] gap-4 items-start">
      {/* Left: Clean Spacious 2D Floorplan */}
      <div className="rounded-2xl overflow-hidden border border-[#2f3632] shadow-xl bg-[#f5f1e8] flex flex-col h-[58dvh] sm:h-[68dvh] lg:h-[calc(100dvh-140px)] lg:sticky lg:top-[116px]">
        <Plan2D compiled={compiled} standalone2D />
      </div>

      {/* Right: Area Metrics Summary + Interactive Room Schedule */}
      <div className="space-y-4">
        {/* Metrics Cards */}
        <div className="p-4 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#f4eee4]">Floor Area &amp; Zoning Summary</h2>
            <Link
              to={`/layouts/${encodeURIComponent(compiled.spec.id)}/3d`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#c89662]/15 hover:bg-[#c89662]/25 border border-[#c89662]/40 text-[#f1cc9e] text-[11px] font-semibold transition"
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Walkthrough</span>
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs">
            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">Living (1F+2F)</div>
              <div className="text-sm font-bold text-[#f5efe6]">{m.house_total_m2.toFixed(1)} m²</div>
              <div className="text-[10px] text-[#9ea8a1]">
                1F {m.house_1f_m2.toFixed(1)} · 2F {m.house_2f_m2.toFixed(1)}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">Total (延床)</div>
              <div className="text-sm font-bold text-[#e7cfa8]">{m.enclosed_total_m2.toFixed(1)} m²</div>
              <div className="text-[10px] text-[#9ea8a1]">
                {(m.enclosed_total_m2 / 3.305785).toFixed(1)} 坪
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">Garage / Loft</div>
              <div className="text-sm font-bold text-[#dce3de]">{m.garage_m2.toFixed(1)} m²</div>
              <div className="text-[10px] text-[#9ea8a1]">
                {m.loft_m2 && m.loft_m2 > 0 ? `Loft ${m.loft_m2.toFixed(1)} m²` : `Deck ${m.deck_m2.toFixed(1)} m²`}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">Plot</div>
              <div className="text-sm font-bold text-[#dce3de]">{m.plot_m2.toFixed(0)} m²</div>
              <div className="text-[10px] text-[#9ea8a1]">
                {compiled.spec.plot.width} × {compiled.spec.plot.depth} m
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">BCR / FAR</div>
              <div className={`text-sm font-bold ${m.bcr_ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                {m.bcr_pct}% / {m.far_pct}%
              </div>
              <div className="text-[10px] text-[#9ea8a1]">
                Max {m.bcr_limit_pct}% / {m.far_limit_pct}%
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#161917] border border-[#272e2a]">
              <div className="text-[10px] font-sans text-[#8e9891]">Solar PV</div>
              <div className="text-sm font-bold text-amber-300">
                {compiled.solar?.enabled ? `${compiled.solar.total_kw_dc.toFixed(1)} kW` : 'Off'}
              </div>
              <div className="text-[10px] text-[#9ea8a1]">
                {compiled.solar?.enabled
                  ? `${compiled.solar.panel_count} panels`
                  : compiled.spec.roof?.style || 'flat'}
              </div>
            </div>
          </div>

          {compiled.spec.description && (
            <p className="text-xs text-[#aeb8b1] leading-relaxed">{compiled.spec.description}</p>
          )}
        </div>

        {/* Selected Room Highlight Card */}
        {selectedRoom && (
          <div className="p-4 rounded-2xl bg-[#232b26] border border-[#c89662]/70 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#d8a46f] font-semibold">
                  Selected Room · {level.id}
                </div>
                <div className="text-base font-bold text-[#f7f2ea]">{selectedRoom.name}</div>
              </div>
              <Link
                to={room3dUrl(selectedRoom)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold shrink-0 transition"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>View in 3D</span>
              </Link>
            </div>
            <div className="flex flex-wrap gap-3 font-mono text-xs text-[#dfd7cb]">
              <span>{selectedRoom.area_m2.toFixed(2)} m²</span>
              <span>{(selectedRoom.area_m2 * JO_PER_M2).toFixed(1)} 畳</span>
              <span>
                {(selectedRoom.bounds[2] - selectedRoom.bounds[0]).toFixed(2)} ×{' '}
                {(selectedRoom.bounds[3] - selectedRoom.bounds[1]).toFixed(2)} m
              </span>
            </div>
            {selectedRoom.notes && (
              <p className="text-xs text-[#c7d3cb] leading-relaxed">{selectedRoom.notes}</p>
            )}
          </div>
        )}

        {/* Tappable Room Schedule Table for Active Floor */}
        <div className="p-4 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#f4eee4]">
              {level.name} Rooms ({level.rooms.length})
            </h3>
            <span className="text-[11px] text-[#8d9890] flex items-center gap-1">
              <Info className="w-3 h-3" /> Tap room to highlight
            </span>
          </div>

          <div className="divide-y divide-[#282e2a] border border-[#282e2a] rounded-xl overflow-hidden">
            {level.rooms.map((r) => {
              const active = r.id === selectedRoomId
              const w = r.bounds[2] - r.bounds[0]
              const d = r.bounds[3] - r.bounds[1]
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedRoomId(active ? null : r.id)}
                  className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                    active ? 'bg-[#2c3831]' : 'bg-[#171a18] hover:bg-[#202522]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold truncate ${active ? 'text-[#f3cfa0]' : 'text-[#ece6dc]'}`}>
                      {r.name}
                    </div>
                    <div className="text-[10px] font-mono text-[#8b958e]">
                      {w.toFixed(2)} × {d.toFixed(2)} m · {r.kind}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-xs font-semibold text-[#e7dfd3]">{r.area_m2.toFixed(1)} m²</div>
                    <div className="text-[10px] text-[#8f9992]">{(r.area_m2 * JO_PER_M2).toFixed(1)} 畳</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
