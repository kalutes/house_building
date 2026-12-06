import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Box, Check, Save, Sun } from 'lucide-react'
import { simulateRoofSolar } from '../api'
import { useStore } from '../store'
import type { RoofConfig, SolarConfig } from '../types'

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
  { label: '400W Compact (1.65 × 1.00 m)', watts: 400, w: 1.0, h: 1.65 },
  { label: '435W Standard (1.72 × 1.13 m)', watts: 435, w: 1.134, h: 1.722 },
  { label: '460W High-Eff (1.76 × 1.13 m)', watts: 460, w: 1.134, h: 1.762 },
]

export const SolarPage: React.FC = () => {
  const compiled = useStore((s) => s.compiled)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const setCompiled = useStore((s) => s.setCompiled)
  const showToast = useStore((s) => s.showToast)

  const [roof, setRoof] = useState<RoofConfig>(DEFAULT_ROOF)
  const [solar, setSolar] = useState<SolarConfig>(DEFAULT_SOLAR)
  const [saving, setSaving] = useState(false)
  const [savedFlag, setSavedFlag] = useState(false)

  useEffect(() => {
    if (!compiled) return
    setRoof({ ...DEFAULT_ROOF, ...(compiled.spec.roof || {}) })
    setSolar({ ...DEFAULT_SOLAR, ...(compiled.spec.solar || {}) })
    setSavedFlag(false)
  }, [compiled?.spec.id])

  if (!compiled) return null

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
  const exteriorCam =
    compiled.spec.cameras.find((c) => c.id.includes('exterior') || c.mode === 'orbit')?.id || ''

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#f6f0e6] flex items-center gap-2">
            <Sun className="w-5 h-5 text-amber-400" />
            <span>Roof Geometry &amp; Solar PV Simulator</span>
          </h1>
          <p className="text-xs text-[#9ea8a1] mt-1">
            Simulate sloped roof profiles, module packing, wind-zone setbacks, and estimated Fujisawa / Shonan annual generation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => applySim(roof, solar, true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2f4538] hover:bg-[#3a5545] text-[#eef7f1] text-xs font-semibold cursor-pointer transition"
          >
            {savedFlag ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedFlag ? 'Saved to Layout' : 'Save to Layout'}</span>
          </button>
          <Link
            to={`/layouts/${encodeURIComponent(compiled.spec.id)}/3d${exteriorCam ? `?camera=${encodeURIComponent(exteriorCam)}` : ''}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold transition"
          >
            <Box className="w-3.5 h-3.5" />
            <span>Inspect Roof in 3D</span>
          </Link>
        </div>
      </div>

      {/* Headline Output Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-[#1f2622] border border-[#35463c]">
          <div className="text-[11px] text-[#9eb0a4]">Array Capacity (DC)</div>
          <div className="text-2xl font-bold font-mono text-amber-300 mt-1">
            {s?.enabled ? `${s.total_kw_dc.toFixed(2)} kW` : 'Off'}
          </div>
          <div className="text-xs font-mono text-[#b7c5bc] mt-0.5">
            {s?.enabled ? `${s.panel_count} × ${s.panel_watts} W panels` : 'Enable solar below to simulate'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#1f2622] border border-[#35463c]">
          <div className="text-[11px] text-[#9eb0a4]">Est. Annual Shonan Yield</div>
          <div className="text-2xl font-bold font-mono text-emerald-300 mt-1">
            {s?.enabled ? `${s.estimated_annual_kwh.toLocaleString()} kWh` : '—'}
          </div>
          <div className="text-xs text-[#b7c5bc] mt-0.5">
            {s?.enabled && s.total_kw_dc > 0
              ? `~${Math.round(s.estimated_annual_kwh / s.total_kw_dc).toLocaleString()} kWh / kW / yr`
              : 'Fujisawa 35.3°N benchmark'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#1f2622] border border-[#35463c]">
          <div className="text-[11px] text-[#9eb0a4]">Usable Solar Roof Area</div>
          <div className="text-2xl font-bold font-mono text-[#e7cfa8] mt-1">
            {s?.enabled ? `${s.usable_roof_m2.toFixed(1)} m²` : '—'}
          </div>
          <div className="text-xs text-[#b7c5bc] mt-0.5">
            {roof.style === 'flat'
              ? 'Flat roof'
              : `${roof.style === 'gable' ? 'Gable (切妻)' : 'Shed (片流れ)'} · ${roof.pitch_deg.toFixed(0)}° (${sunSlope(roof.pitch_deg)}寸)`}
          </div>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Left: Roof Geometry */}
        <div className="p-5 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-4">
          <h2 className="text-sm font-bold text-[#f3ede3]">Roof Profile</h2>

          <div className="grid grid-cols-3 gap-1.5 bg-[#141715] p-1 rounded-xl border border-[#2c332f]">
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
                className={`py-2 px-2 rounded-lg text-xs cursor-pointer transition ${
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
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#aeb8b1]">Roof Pitch</span>
                  <span className="font-mono text-[#e7cfa8]">
                    {roof.pitch_deg.toFixed(0)}° ({sunSlope(roof.pitch_deg)}寸勾配)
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
                <>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#aeb8b1]">Ridge Position (North ↔ South)</span>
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
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#aeb8b1]">Ridge Axis</span>
                    <div className="flex gap-1.5">
                      {(
                        [
                          ['x', 'East–West (N/S slopes)'],
                          ['y', 'North–South (E/W slopes)'],
                        ] as const
                      ).map(([ax, lbl]) => (
                        <button
                          key={ax}
                          onClick={() => applySim({ ...roof, ridge_axis: ax }, solar)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer ${
                            roof.ridge_axis === ax
                              ? 'bg-[#36443c] text-white font-semibold'
                              : 'bg-[#141715] text-[#9aa49d] hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {roof.style === 'shed' && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#aeb8b1]">Slope Facing</span>
                  <select
                    value={roof.shed_high_side}
                    onChange={(e) =>
                      applySim(
                        { ...roof, shed_high_side: e.target.value as RoofConfig['shed_high_side'] },
                        solar
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#141715] border border-[#343b37] text-xs text-[#efe8de]"
                  >
                    <option value="north">South-facing (best solar)</option>
                    <option value="west">East-facing</option>
                    <option value="east">West-facing</option>
                    <option value="south">North-facing</option>
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Solar Module Parameters */}
        <div className="p-5 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#f3ede3]">Solar PV Parameters</h2>
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={solar.enabled}
                onChange={(e) => applySim(roof, { ...solar, enabled: e.target.checked })}
                className="accent-amber-400 w-4 h-4"
              />
              <span>Enable Solar Array</span>
            </label>
          </div>

          <div className={`space-y-4 ${solar.enabled ? '' : 'opacity-45 pointer-events-none'}`}>
            <div>
              <label className="block text-xs text-[#aeb8b1] mb-1.5">Panel Module Spec</label>
              <select
                value={solar.panel_watts}
                onChange={(e) => {
                  const p = PANEL_PRESETS.find((x) => x.watts === Number(e.target.value))
                  if (p) applySim(roof, { ...solar, panel_watts: p.watts, panel_w: p.w, panel_h: p.h })
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#141715] border border-[#343b37] text-xs text-[#efe8de]"
              >
                {PANEL_PRESETS.map((p) => (
                  <option key={p.watts} value={p.watts}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#aeb8b1]">Packing Orientation</span>
              <div className="flex gap-1.5">
                {(['auto', 'portrait', 'landscape'] as const).map((ori) => (
                  <button
                    key={ori}
                    onClick={() => applySim(roof, { ...solar, orientation: ori })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] capitalize cursor-pointer ${
                      solar.orientation === ori
                        ? 'bg-[#36443c] text-white font-semibold'
                        : 'bg-[#141715] text-[#9aa49d] hover:text-white'
                    }`}
                  >
                    {ori}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#aeb8b1]">Edge Setback (wind-load zone)</span>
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

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#d6ded8]">
                <input
                  type="checkbox"
                  checked={solar.include_lower_roofs}
                  onChange={(e) => applySim(roof, { ...solar, include_lower_roofs: e.target.checked })}
                  className="accent-amber-400"
                />
                <span>Include 1F garage / lower roof (excludes shaded wall strip)</span>
              </label>
              {roof.style === 'gable' && roof.ridge_axis === 'x' && (
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[#d6ded8]">
                  <input
                    type="checkbox"
                    checked={solar.include_north_slope}
                    onChange={(e) => applySim(roof, { ...solar, include_north_slope: e.target.checked })}
                    className="accent-amber-400"
                  />
                  <span>Include North slope (lower winter yield)</span>
                </label>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Per-Slope Breakdown Table */}
      {s?.enabled && s.planes.length > 0 && (
        <div className="p-5 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-3">
          <h2 className="text-sm font-bold text-[#f3ede3]">Per-Slope Breakdown</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-[#95a098] border-b border-[#2c332f]">
                <tr>
                  <th className="py-2 pr-3">Roof Plane</th>
                  <th className="py-2 px-3">Tilt / Azimuth</th>
                  <th className="py-2 px-3">Layout</th>
                  <th className="py-2 px-3 text-right">Panels</th>
                  <th className="py-2 px-3 text-right">Capacity</th>
                  <th className="py-2 pl-3 text-right">Est. Annual Yield</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#272d29] font-mono">
                {s.planes.map((p) => (
                  <tr key={p.plane_id} className="text-[#e6e0d6]">
                    <td className="py-2.5 pr-3 font-sans font-medium">{p.label}</td>
                    <td className="py-2.5 px-3 text-[#b4beb7]">
                      {p.pitch_deg.toFixed(0)}° / {p.azimuth_deg.toFixed(0)}°
                    </td>
                    <td className="py-2.5 px-3 font-sans capitalize text-[#b4beb7]">{p.orientation}</td>
                    <td className="py-2.5 px-3 text-right">{p.panel_count}</td>
                    <td className="py-2.5 px-3 text-right text-amber-300 font-semibold">
                      {p.kw_dc.toFixed(2)} kW
                    </td>
                    <td className="py-2.5 pl-3 text-right text-emerald-300">
                      {p.annual_kwh.toLocaleString()} kWh/yr
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
