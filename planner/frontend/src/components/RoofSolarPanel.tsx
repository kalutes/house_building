import React, { useEffect, useState } from 'react'
import { Check, Save, Sun, X } from 'lucide-react'
import { simulateRoofSolar } from '../api'
import { useStore } from '../store'
import type { RoofConfig, SolarConfig } from '../types'

interface Props {
  open: boolean
  onClose: () => void
}

const DEFAULT_ROOF: RoofConfig = {
  style: 'flat',
  pitch_deg: 18,
  ridge_axis: 'x',
  ridge_ratio: 0.44,
  shed_high_side: 'north',
  lower_pitch_deg: 7,
}

const DEFAULT_SOLAR: SolarConfig = {
  enabled: false,
  panel_w: 1.134,
  panel_h: 1.722,
  panel_watts: 435,
  panel_gap: 0.025,
  edge_setback: 0.35,
  orientation: 'auto',
  include_lower_roofs: false,
  include_north_slope: false,
}

const PANEL_PRESETS = [
  { label: '400W Compact (1.65×1.00m)', watts: 400, w: 1.0, h: 1.65 },
  { label: '435W Standard (1.72×1.13m)', watts: 435, w: 1.134, h: 1.722 },
  { label: '460W High-Eff (1.76×1.13m)', watts: 460, w: 1.134, h: 1.762 },
]

export const RoofSolarPanel: React.FC<Props> = ({ open, onClose }) => {
  const compiled = useStore((s) => s.compiled)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const setCompiled = useStore((s) => s.setCompiled)
  const setCutaway = useStore((s) => s.setCutaway)
  const showToast = useStore((s) => s.showToast)

  const [roof, setRoof] = useState<RoofConfig>(DEFAULT_ROOF)
  const [solar, setSolar] = useState<SolarConfig>(DEFAULT_SOLAR)
  const [saving, setSaving] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)

  // Sync local controls whenever user switches layouts or opens panel
  useEffect(() => {
    if (!compiled) return
    setRoof({ ...DEFAULT_ROOF, ...(compiled.spec.roof || {}) })
    setSolar({ ...DEFAULT_SOLAR, ...(compiled.spec.solar || {}) })
    setSavedFlag(false)
  }, [compiled?.spec.id, open])

  if (!open || !compiled) return null

  const applySim = async (nextRoof: RoofConfig, nextSolar: SolarConfig, save = false) => {
    setRoof(nextRoof)
    setSolar(nextSolar)
    setSavedFlag(false)
    if (save) setSaving(true)
    try {
      const updated = await simulateRoofSolar(activeLayoutId, {
        roof: nextRoof,
        solar: nextSolar,
        save,
      })
      setCompiled(updated)
      setCutaway('full')
      if (save) {
        setSavedFlag(true)
        showToast('Saved roof & solar configuration to layout YAML')
        setTimeout(() => showToast(null), 3000)
      }
    } catch (e) {
      showToast(`Simulation error: ${e instanceof Error ? e.message : String(e)}`)
      setTimeout(() => showToast(null), 3500)
    } finally {
      if (save) setSaving(false)
    }
  }

  const sunSlope = (deg: number) => (Math.tan((deg * Math.PI) / 180) * 10).toFixed(1)
  const s = compiled.solar

  return (
    <div className="fixed top-14 right-3 z-40 w-[330px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl bg-[#1a1e1c]/95 border border-[#36403a] shadow-2xl backdrop-blur-md text-xs text-[#ece6dc]">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#2d3430]">
        <div className="flex items-center gap-2 font-semibold text-[#f3d499]">
          <Sun className="w-4 h-4 text-amber-400" />
          <span>Roof &amp; Solar Simulator</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-[#2a302d] text-[#a7b0a9] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-3.5">
        {/* Live Capacity Headline */}
        <div className="p-3 rounded-xl bg-[#222925] border border-[#35463c] space-y-1.5">
          {s?.enabled ? (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-bold font-mono text-amber-300">
                  {s.total_kw_dc.toFixed(2)} kW
                </span>
                <span className="text-[11px] font-mono text-[#c5d1c8]">
                  {s.panel_count} × {s.panel_watts}W panels
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#a9b8ae]">
                <span>Est. Shonan output</span>
                <span className="font-mono font-semibold text-emerald-300">
                  ~{s.estimated_annual_kwh.toLocaleString()} kWh / yr
                </span>
              </div>
              {s.planes.length > 0 && (
                <div className="pt-1.5 mt-1 border-t border-[#313e36] space-y-1">
                  {s.planes.map((p) => (
                    <div
                      key={p.plane_id}
                      className="flex items-center justify-between text-[10px] text-[#bfc9c2]"
                    >
                      <span className="truncate pr-2">
                        {p.label} ({p.pitch_deg.toFixed(0)}° · {p.orientation})
                      </span>
                      <span className="font-mono shrink-0 text-[#e8d2a9]">
                        {p.panel_count}p · {p.kw_dc.toFixed(2)} kW
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-[#aeb7b0]">
              <span>Solar overlay is currently off</span>
              <button
                onClick={() => applySim(roof, { ...solar, enabled: true })}
                className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-semibold cursor-pointer"
              >
                Enable Solar
              </button>
            </div>
          )}
        </div>

        {/* Roof Geometry */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-[#c9d2cb] uppercase tracking-wider">
            Roof Geometry
          </div>
          <div className="grid grid-cols-3 gap-1 bg-[#141715] p-1 rounded-lg border border-[#2c332f]">
            {(
              [
                ['gable', 'Gable (切妻)'],
                ['shed', 'Shed (片流れ)'],
                ['flat', 'Flat'],
              ] as [RoofConfig['style'], string][]
            ).map(([val, lbl]) => (
              <button
                key={val}
                onClick={() => applySim({ ...roof, style: val }, solar)}
                className={`py-1.5 px-1 rounded-md text-[11px] cursor-pointer transition ${
                  roof.style === val
                    ? 'bg-[#c89662] text-[#171918] font-semibold'
                    : 'text-[#aeb7b0] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {roof.style !== 'flat' && (
            <>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#a5aea7]">Roof Pitch</span>
                  <span className="font-mono text-[#e7cfa8]">
                    {roof.pitch_deg.toFixed(0)}° ({sunSlope(roof.pitch_deg)}寸)
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={32}
                  step={1}
                  value={roof.pitch_deg}
                  onChange={(e) => applySim({ ...roof, pitch_deg: Number(e.target.value) }, solar)}
                  className="w-full accent-[#c89662]"
                />
              </div>

              {roof.style === 'gable' && (
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#a5aea7]">Ridge Position (N ↔ Center)</span>
                    <span className="font-mono text-[#e7cfa8]">
                      {Math.round(roof.ridge_ratio * 100)}% / {Math.round((1 - roof.ridge_ratio) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={0.65}
                    step={0.02}
                    value={roof.ridge_ratio}
                    onChange={(e) => applySim({ ...roof, ridge_ratio: Number(e.target.value) }, solar)}
                    className="w-full accent-[#c89662]"
                  />
                </div>
              )}

              {roof.style === 'shed' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#a5aea7]">Slope Facing</span>
                  <select
                    value={roof.shed_high_side}
                    onChange={(e) =>
                      applySim({ ...roof, shed_high_side: e.target.value as RoofConfig['shed_high_side'] }, solar)
                    }
                    className="px-2 py-1 rounded-md bg-[#141715] border border-[#343b37] text-[11px] text-[#efe8de]"
                  >
                    <option value="north">South-facing (best solar)</option>
                    <option value="west">East-facing</option>
                    <option value="east">West-facing</option>
                    <option value="south">North-facing</option>
                  </select>
                </div>
              )}
            </>
          )}
        </div>

        {/* Solar Array Parameters */}
        <div className="space-y-2.5 pt-2 border-t border-[#2d3430]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#c9d2cb] uppercase tracking-wider">
              Solar Array
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={solar.enabled}
                onChange={(e) => applySim(roof, { ...solar, enabled: e.target.checked })}
                className="accent-amber-400"
              />
              <span>Show panels</span>
            </label>
          </div>

          {solar.enabled && (
            <>
              <div>
                <label className="block text-[11px] text-[#a5aea7] mb-1">Panel Spec</label>
                <select
                  value={solar.panel_watts}
                  onChange={(e) => {
                    const p = PANEL_PRESETS.find((x) => x.watts === Number(e.target.value))
                    if (p) {
                      applySim(roof, { ...solar, panel_watts: p.watts, panel_w: p.w, panel_h: p.h })
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#141715] border border-[#343b37] text-[11px] text-[#efe8de]"
                >
                  {PANEL_PRESETS.map((p) => (
                    <option key={p.watts} value={p.watts}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#a5aea7]">Layout Orientation</span>
                <div className="flex items-center gap-1">
                  {(['auto', 'portrait', 'landscape'] as const).map((ori) => (
                    <button
                      key={ori}
                      onClick={() => applySim(roof, { ...solar, orientation: ori })}
                      className={`px-2 py-1 rounded text-[10px] capitalize cursor-pointer ${
                        solar.orientation === ori
                          ? 'bg-[#36443c] text-[#f4ede2] font-semibold'
                          : 'bg-[#141715] text-[#9aa49d] hover:text-white'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#a5aea7]">Edge Setback (wind zone)</span>
                  <span className="font-mono text-[#e7cfa8]">{Math.round(solar.edge_setback * 100)} cm</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.55}
                  step={0.05}
                  value={solar.edge_setback}
                  onChange={(e) => applySim(roof, { ...solar, edge_setback: Number(e.target.value) })}
                  className="w-full accent-[#c89662]"
                />
              </div>

              <div className="space-y-1.5 pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#cfd7d1]">
                  <input
                    type="checkbox"
                    checked={solar.include_lower_roofs}
                    onChange={(e) => applySim(roof, { ...solar, include_lower_roofs: e.target.checked })}
                    className="accent-amber-400"
                  />
                  <span>Include 1F garage / lower roof</span>
                </label>
                {roof.style === 'gable' && roof.ridge_axis === 'x' && (
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[#cfd7d1]">
                    <input
                      type="checkbox"
                      checked={solar.include_north_slope}
                      onChange={(e) => applySim(roof, { ...solar, include_north_slope: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span>Include North slope (lower yield)</span>
                  </label>
                )}
              </div>
            </>
          )}
        </div>

        {/* Persist to YAML */}
        <div className="pt-2 border-t border-[#2d3430] flex items-center justify-between gap-2">
          <span className="text-[10px] text-[#8d968f]">Live preview until saved</span>
          <button
            onClick={() => applySim(roof, solar, true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2f4538] hover:bg-[#3a5545] text-[#eef7f1] text-[11px] font-semibold cursor-pointer"
          >
            {savedFlag ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedFlag ? 'Saved' : 'Save to Layout'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
