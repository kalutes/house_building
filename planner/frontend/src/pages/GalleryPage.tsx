import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  Box,
  Camera,
  Check,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { fetchAiStatus, requestAiRender, type AiRenderStatus } from '../api'
import { useStore } from '../store'

export const GalleryPage: React.FC = () => {
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const snapshots = useStore((s) => s.snapshots)
  const setSnapshots = useStore((s) => s.setSnapshots)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedRenderIdx, setSelectedRenderIdx] = useState<number>(-1)
  const [sliderPct, setSliderPct] = useState(50)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [aiStatus, setAiStatus] = useState<AiRenderStatus | null>(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [model, setModel] = useState<string>(() => localStorage.getItem('house_studio_gemini_model') || '')
  const [styleNotes, setStyleNotes] = useState<string>('')
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)

  const loadModels = (refresh = false) => {
    setLoadingModels(true)
    fetchAiStatus(refresh)
      .then((st) => {
        setAiStatus(st)
        const saved = localStorage.getItem('house_studio_gemini_model')
        if (saved && st.models.some((m) => m.id === saved)) {
          setModel(saved)
        } else if (st.default_model) {
          setModel(st.default_model)
        }
      })
      .catch(() => {})
      .finally(() => setLoadingModels(false))
  }

  useEffect(() => {
    loadModels(false)
  }, [])

  useEffect(() => {
    if (snapshots.length > 0 && (!selectedId || !snapshots.some((s) => s.id === selectedId))) {
      setSelectedId(snapshots[0].id)
      setSelectedRenderIdx(-1)
    }
  }, [snapshots, selectedId])

  const active = snapshots.find((s) => s.id === selectedId) || snapshots[0] || null
  const renders = active?.concept_renders || []
  const chosenRender =
    renders.length > 0
      ? renders[selectedRenderIdx >= 0 && selectedRenderIdx < renders.length ? selectedRenderIdx : renders.length - 1]
      : null

  const handleRenderWithGemini = async () => {
    if (!active || rendering) return
    setRendering(true)
    setRenderError(null)
    try {
      const updated = await requestAiRender(active.id, {
        style_notes: styleNotes,
        model,
      })
      setSnapshots(snapshots.map((s) => (s.id === updated.id ? updated : s)))
      setSelectedRenderIdx(updated.concept_renders.length - 1)
      setSliderPct(65)
    } catch (e) {
      setRenderError(e instanceof Error ? e.message : String(e))
    } finally {
      setRendering(false)
    }
  }

  const copyPrompt = (snapId: string) => {
    navigator.clipboard?.writeText(
      `Turn snapshot ${snapId} into a photorealistic warm Japanese cedar & oak architectural concept render and attach it back to the gallery.`
    )
    setCopiedId(snapId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#f6f0e6] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#d8a46f]" />
            <span>Captured 3D Views &amp; Gemini Concept Renders ({snapshots.length})</span>
          </h1>
          <p className="text-xs text-[#9ea8a1] mt-1">
            Capture angles in the 3D Viewer, then turn them into photorealistic warm timber architectural renders here.
          </p>
        </div>
        <Link
          to={`/layouts/${encodeURIComponent(activeLayoutId)}/3d`}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2d3e34] hover:bg-[#384e41] text-[#e4f0e7] border border-[#455e50] text-xs font-semibold transition shrink-0"
        >
          <Camera className="w-3.5 h-3.5 text-[#d8a46f]" />
          <span>Capture New View in 3D</span>
        </Link>
      </div>

      {snapshots.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#1d211f] border border-[#2f3632] text-center space-y-3">
          <Camera className="w-10 h-10 mx-auto text-[#d8a46f]/70" />
          <p className="font-semibold text-[#ece5da] text-sm">No captured 3D viewpoints for this layout yet</p>
          <p className="text-xs text-[#9ea8a1] max-w-md mx-auto">
            Open the 3D Viewer, fly to any interior or exterior angle you like, and click <b>Capture</b> in the top bar.
          </p>
          <Link
            to={`/layouts/${encodeURIComponent(activeLayoutId)}/3d`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold transition"
          >
            <Box className="w-3.5 h-3.5" />
            <span>Open 3D Viewer</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 items-start">
          {/* Snapshot Sidebar / Horizontal Strip */}
          <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto lg:max-h-[calc(100dvh-210px)] no-scrollbar pb-1">
            {snapshots.map((snap) => (
              <button
                key={snap.id}
                onClick={() => {
                  setSelectedId(snap.id)
                  setSelectedRenderIdx(-1)
                  setRenderError(null)
                }}
                className={`w-44 lg:w-full shrink-0 text-left p-2 rounded-xl border transition cursor-pointer ${
                  active?.id === snap.id
                    ? 'bg-[#262d29] border-[#c89662]'
                    : 'bg-[#1d211f] border-[#2e3430] hover:border-[#47524b]'
                }`}
              >
                <img
                  src={snap.snapshot_url}
                  alt={snap.label}
                  className="w-full h-24 object-cover rounded-lg bg-black"
                />
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#efe8de] truncate">{snap.label}</span>
                  {snap.concept_renders.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#c89662]/20 text-[#e9c192] text-[10px] font-mono shrink-0">
                      {snap.concept_renders.length} AI
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#8d968f] font-mono mt-0.5 truncate">
                  {new Date(snap.created_at).toLocaleString()}
                </div>
              </button>
            ))}
          </div>

          {/* Active Snapshot & Gemini Render Workspace */}
          {active && (
            <div className="space-y-4">
              {/* Main Comparison Viewer */}
              <div className="rounded-2xl overflow-hidden bg-[#111312] border border-[#2f3632] shadow-xl">
                {chosenRender ? (
                  <div className="space-y-0">
                    <div className="relative aspect-[16/10] w-full overflow-hidden select-none bg-black">
                      <img
                        src={active.snapshot_url}
                        alt="3D Massing"
                        className="absolute inset-0 w-full h-full object-contain"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                      >
                        <img
                          src={chosenRender.image_url}
                          alt="Gemini Concept Render"
                          className="absolute inset-0 w-full h-full object-contain"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#e7be8f] shadow-lg pointer-events-none"
                        style={{ left: `${sliderPct}%` }}
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold text-[#f1d3aa]">
                        Gemini Render
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold text-[#d2dad4]">
                        3D Model
                      </span>
                    </div>

                    <div className="px-4 py-2.5 bg-[#1b1f1d] border-t border-[#2b312d] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                        <span className="text-[10px] text-[#98a39b]">Compare</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={sliderPct}
                          onChange={(e) => setSliderPct(Number(e.target.value))}
                          className="flex-1 accent-[#c89662]"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {renders.length > 1 &&
                          renders.map((r, idx) => (
                            <button
                              key={r.id}
                              onClick={() => setSelectedRenderIdx(idx)}
                              className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                                chosenRender.id === r.id
                                  ? 'bg-[#c89662] text-[#171918] font-bold'
                                  : 'bg-[#252a27] text-[#b4beb7]'
                              }`}
                            >
                              v{idx + 1}
                            </button>
                          ))}
                        <a
                          href={chosenRender.image_url}
                          download={`${active.id}_concept.jpg`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#28312c] hover:bg-[#323e38] text-[11px] text-[#e8f0ea]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="aspect-[16/10] w-full flex items-center justify-center bg-black">
                    <img
                      src={active.snapshot_url}
                      alt={active.label}
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Render With Gemini Controls */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#f3ece2]">
                    <Wand2 className="w-4 h-4 text-[#d8a46f]" />
                    <span>Render Photorealistic Concept with Gemini</span>
                  </div>
                  <button
                    onClick={() => copyPrompt(active.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#242926] hover:bg-[#2f3632] text-[11px] text-[#b8c2bb] cursor-pointer"
                  >
                    {copiedId === active.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy ID
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex items-center gap-1.5 flex-1">
                    <select
                      value={model}
                      onChange={(e) => {
                        setModel(e.target.value)
                        localStorage.setItem('house_studio_gemini_model', e.target.value)
                      }}
                      disabled={rendering || loadingModels || !aiStatus?.models.length}
                      className="flex-1 px-2.5 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#ece5da]"
                    >
                      {loadingModels ? (
                        <option value="">Loading image models…</option>
                      ) : aiStatus?.models.length ? (
                        aiStatus.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))
                      ) : (
                        <option value="">No image models available</option>
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => loadModels(true)}
                      disabled={loadingModels || rendering}
                      className="p-2 rounded-lg bg-[#141715] hover:bg-[#2a2f2c] border border-[#343c37] text-[#aeb7b0] cursor-pointer"
                      title="Refresh image models"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  <button
                    onClick={handleRenderWithGemini}
                    disabled={rendering || !aiStatus?.configured || !model}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#c89662] hover:bg-[#d7a774] disabled:opacity-45 text-[#171918] text-xs font-semibold cursor-pointer transition shrink-0"
                  >
                    {rendering ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Rendering…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Render with Gemini</span>
                      </>
                    )}
                  </button>
                </div>

                <input
                  type="text"
                  value={styleNotes}
                  onChange={(e) => setStyleNotes(e.target.value)}
                  disabled={rendering}
                  placeholder="Optional lighting / material notes (e.g., golden hour sunlight, warm cedar soffits, lush maple leaves)…"
                  className="w-full px-3 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#f2ece3] placeholder:text-[#6f7871] focus:outline-none focus:border-[#c89662]"
                />

                {renderError && (
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <span>{renderError}</span>
                  </div>
                )}

                {chosenRender?.notes && (
                  <div className="text-[11px] text-[#98a69d] font-mono">{chosenRender.notes}</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
