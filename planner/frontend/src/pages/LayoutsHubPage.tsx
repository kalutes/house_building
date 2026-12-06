import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Box,
  Map as MapIcon,
  Sun,
  Trash2,
  Wand2,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { deleteLayoutApi, fetchLayouts } from '../api'
import { useStore } from '../store'
import { TopNav } from '../components/TopNav'

export const LayoutsHubPage: React.FC = () => {
  const layouts = useStore((s) => s.layouts)
  const setLayouts = useStore((s) => s.setLayouts)
  const showToast = useStore((s) => s.showToast)

  const [loading, setLoading] = useState(layouts.length === 0)
  const [error, setError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchLayouts()
      .then((list) => {
        if (!cancelled) {
          setLayouts(list)
          setError(null)
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [setLayouts])

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      await deleteLayoutApi(id)
      const list = await fetchLayouts()
      setLayouts(list)
      setConfirmDeleteId(null)
      showToast(`Deleted layout "${id}"`)
      setTimeout(() => showToast(null), 3000)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#161817] text-[#f3efe8]">
      <TopNav />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#f6f1e8]">Saved House Layouts</h1>
            <p className="text-xs sm:text-sm text-[#9ea8a0] mt-1">
              Open any layout to inspect the 2D floorplan, room areas, solar potential, AI edits, or launch the 3D viewer.
            </p>
          </div>
          {layouts[0] && (
            <Link
              to={`/layouts/${encodeURIComponent(layouts[0].id)}/ai-edit`}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold transition shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>New Variant with Gemini</span>
            </Link>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3.5 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-[#9da8a0] gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#d8a46f]" />
            <span>Loading layouts…</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {layouts.map((l) => {
              const confirming = confirmDeleteId === l.id
              return (
                <div
                  key={l.id}
                  className="rounded-2xl bg-[#1d211f] border border-[#2f3632] hover:border-[#4b5750] p-4 sm:p-5 flex flex-col justify-between gap-4 transition shadow-lg"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/layouts/${encodeURIComponent(l.id)}`}
                        className="min-w-0 flex-1 group"
                      >
                        <h2 className="text-base font-bold text-[#f6f0e6] group-hover:text-[#e6bc8b] transition truncate">
                          {l.title}
                        </h2>
                        <div className="text-[11px] font-mono text-[#7c867f] mt-0.5">{l.id}.yaml</div>
                      </Link>

                      {layouts.length > 1 && (
                        <div className="shrink-0 flex items-center gap-1">
                          {confirming ? (
                            <>
                              <button
                                onClick={() => handleDelete(l.id)}
                                disabled={deletingId === l.id}
                                className="px-2 py-1 rounded-md bg-red-700 hover:bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {deletingId === l.id ? '…' : 'Confirm'}
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md bg-[#2c312e] text-[#c7cfc8] text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(l.id)}
                              className="p-1.5 rounded-lg text-[#7d8780] hover:text-red-300 hover:bg-red-950/50 cursor-pointer transition"
                              title={`Delete ${l.id}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {l.description && (
                      <p className="text-xs text-[#aeb8b1] leading-relaxed line-clamp-2">
                        {l.description}
                      </p>
                    )}

                    {/* Clean Architectural Metrics Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                      <div className="p-2 rounded-lg bg-[#161917] border border-[#272d29]">
                        <div className="text-[10px] text-[#8d9790] font-sans">Living</div>
                        <div className="font-bold text-[#f3ede3]">
                          {l.house_total_m2 != null ? `${l.house_total_m2.toFixed(1)} m²` : '—'}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#161917] border border-[#272d29]">
                        <div className="text-[10px] text-[#8d9790] font-sans">Total (延床)</div>
                        <div className="font-bold text-[#e7cfa8]">
                          {l.enclosed_total_m2 != null ? `${l.enclosed_total_m2.toFixed(1)} m²` : '—'}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#161917] border border-[#272d29]">
                        <div className="text-[10px] text-[#8d9790] font-sans">Garage / Loft</div>
                        <div className="font-semibold text-[#cfd7d1]">
                          {l.garage_m2 != null ? `${l.garage_m2.toFixed(1)}` : '—'}
                          {l.loft_m2 && l.loft_m2 > 0 ? ` / ${l.loft_m2.toFixed(1)}` : ''} m²
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[#161917] border border-[#272d29]">
                        <div className="text-[10px] text-[#8d9790] font-sans">Plot · BCR</div>
                        <div className={l.bcr_ok === false ? 'font-bold text-amber-400' : 'font-bold text-emerald-400'}>
                          {l.plot_m2 != null ? `${l.plot_m2.toFixed(0)}m²` : '—'} · {l.bcr_pct ?? '—'}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2a312d]">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/layouts/${encodeURIComponent(l.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2e3d35] hover:bg-[#3a4d43] text-[#f3f8f4] text-xs font-semibold transition"
                      >
                        <MapIcon className="w-3.5 h-3.5 text-[#d8a46f]" />
                        <span>Open 2D Plan</span>
                      </Link>
                      <Link
                        to={`/layouts/${encodeURIComponent(l.id)}/3d`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252a27] hover:bg-[#313834] border border-[#3a433e] text-[#e7e1d7] text-xs font-medium transition"
                      >
                        <Box className="w-3.5 h-3.5 text-[#d8a46f]" />
                        <span>3D Viewer</span>
                      </Link>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {l.solar_kw_dc != null && l.solar_kw_dc > 0 && (
                        <Link
                          to={`/layouts/${encodeURIComponent(l.id)}/solar`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-mono font-semibold"
                        >
                          <Sun className="w-3 h-3 text-amber-400" />
                          <span>{l.solar_kw_dc.toFixed(1)} kW</span>
                        </Link>
                      )}
                      <Link
                        to={`/layouts/${encodeURIComponent(l.id)}/ai-edit`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#232725] hover:bg-[#2e3431] border border-[#353d38] text-[#d6c9b8] text-[11px] transition"
                        title="Create a new AI variant from this layout"
                      >
                        <Wand2 className="w-3 h-3 text-[#d8a46f]" />
                        <span>AI Edit</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
