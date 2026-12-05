import React, { useEffect, useState } from 'react'
import { X, Sparkles, Camera, Copy, Check, Loader2, Wand2, AlertCircle, RefreshCw } from 'lucide-react'
import { useStore } from '../store'
import { fetchAiStatus, requestAiRender, type AiRenderStatus } from '../api'

export const SnapshotGalleryModal: React.FC = () => {
  const open = useStore((s) => s.galleryOpen)
  const setOpen = useStore((s) => s.setGalleryOpen)
  const snapshots = useStore((s) => s.snapshots)
  const setSnapshots = useStore((s) => s.setSnapshots)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedRenderIdx, setSelectedRenderIdx] = useState<number>(-1)
  const [sliderPct, setSliderPct] = useState(50)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Direct Gemini API rendering state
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
    if (!open) return
    loadModels(false)
  }, [open])

  // Auto-select newest snapshot when list grows (e.g. right after Capture View)
  useEffect(() => {
    if (snapshots.length > 0 && (!selectedId || !snapshots.some((s) => s.id === selectedId))) {
      setSelectedId(snapshots[0].id)
      setSelectedRenderIdx(-1)
    }
  }, [snapshots, selectedId])

  if (!open) return null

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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#1c1e1d] border border-[#323633] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#2e322f] shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#d8a46f]" />
            <h2 className="font-semibold text-sm text-[#f4efe7]">
              AI Concept Render Gallery ({snapshots.length})
            </h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[#2a2e2b] text-[#b4bbb5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="p-10 text-center text-[#a6aea7] text-sm">
            <Camera className="w-8 h-8 mx-auto mb-3 text-[#d8a46f]/70" />
            <p className="font-medium text-[#e5dfd5]">No captured viewpoints yet</p>
            <p className="mt-1 text-xs max-w-md mx-auto">
              Walk to any angle you like in 3D and click <b>Capture View</b> in the top bar to
              generate a photorealistic architectural render with Gemini.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col md:grid md:grid-cols-[240px_1fr] overflow-hidden">
            {/* Snapshot Strip (horizontal on mobile, left sidebar on desktop) */}
            <div className="border-b md:border-b-0 md:border-r border-[#2e322f] overflow-x-auto md:overflow-y-auto p-2.5 flex md:flex-col gap-2 shrink-0 no-scrollbar">
              {snapshots.map((snap) => (
                <button
                  key={snap.id}
                  onClick={() => {
                    setSelectedId(snap.id)
                    setSelectedRenderIdx(-1)
                    setRenderError(null)
                  }}
                  className={`w-36 md:w-full shrink-0 text-left p-1.5 md:p-2 rounded-xl border transition cursor-pointer ${
                    active?.id === snap.id
                      ? 'bg-[#2a2f2c] border-[#c89662]'
                      : 'bg-[#212422] border-transparent hover:border-[#3c413d]'
                  }`}
                >
                  <img
                    src={snap.snapshot_url}
                    alt={snap.label}
                    className="w-full h-16 md:h-24 object-cover rounded-lg mb-1.5"
                  />
                  <div className="text-xs font-medium text-[#f2ece3] truncate">{snap.label}</div>
                  <div className="flex items-center justify-between text-[10px] text-[#98a19a] mt-0.5">
                    <span className="font-mono truncate">{snap.id.slice(-15)}</span>
                    {snap.concept_renders.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#3b4e3f] text-[#bce3c2] shrink-0">
                        {snap.concept_renders.length} AI
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {/* Active Snapshot & Gemini Render Controls */}
            {active && (
              <div className="flex-1 p-4 sm:p-5 overflow-y-auto flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm sm:text-base text-[#f6f1e9]">
                      {active.label}
                    </h3>
                    <p className="text-[11px] text-[#9ca49d] font-mono">{active.id}</p>
                  </div>

                  {/* Render version pills if > 1 */}
                  {renders.length > 1 && (
                    <div className="flex items-center gap-1">
                      {renders.map((r, idx) => {
                        const isSel = chosenRender?.id === r.id
                        return (
                          <button
                            key={r.id}
                            onClick={() => setSelectedRenderIdx(idx)}
                            className={`px-2 py-1 rounded-md text-[11px] cursor-pointer transition ${
                              isSel
                                ? 'bg-[#c89662] text-[#171918] font-semibold'
                                : 'bg-[#282d2a] text-[#c7cfc8] hover:bg-[#333a36]'
                            }`}
                          >
                            Render #{idx + 1}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Before / After Slider OR Raw 3D Snapshot */}
                {chosenRender ? (
                  <div className="space-y-2">
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-[#323633]">
                      <img
                        src={active.snapshot_url}
                        alt="3D Model View"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                      >
                        <img
                          src={chosenRender.image_url}
                          alt="AI Concept Render"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#e5b884] shadow"
                        style={{ left: `${sliderPct}%` }}
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/65 text-[11px] text-[#f3d6b2]">
                        AI Concept Render
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/65 text-[11px] text-[#d5dcd6]">
                        3D Model View
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPct}
                      onChange={(e) => setSliderPct(Number(e.target.value))}
                      className="w-full accent-[#c89662]"
                    />
                    {chosenRender.notes && (
                      <p className="text-xs text-[#b7bfb8]">{chosenRender.notes}</p>
                    )}
                  </div>
                ) : (
                  <img
                    src={active.snapshot_url}
                    alt={active.label}
                    className="w-full aspect-video object-cover rounded-xl border border-[#323633]"
                  />
                )}

                {/* Direct Gemini API Render Panel */}
                <div className="p-3.5 rounded-xl bg-[#222624] border border-[#343a36] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ecd6bc]">
                      <Wand2 className="w-3.5 h-3.5 text-[#d8a46f]" />
                      <span>Render Directly with Gemini API</span>
                    </div>
                    {aiStatus && !aiStatus.configured && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-700/50">
                        Set GEMINI_API_KEY env var to enable
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={styleNotes}
                      onChange={(e) => setStyleNotes(e.target.value)}
                      placeholder="Optional style notes (e.g., golden hour light, autumn maple, warm evening glow…)"
                      className="flex-1 px-3 py-2 rounded-lg bg-[#191c1a] border border-[#373d39] text-xs text-[#f2ece3] placeholder:text-[#7e8780] focus:outline-none focus:border-[#c89662]"
                      disabled={rendering}
                    />
                    <div className="flex items-center gap-1.5">
                      <select
                        value={model}
                        onChange={(e) => {
                          setModel(e.target.value)
                          localStorage.setItem('house_studio_gemini_model', e.target.value)
                        }}
                        className="flex-1 sm:flex-initial px-2.5 py-2 rounded-lg bg-[#191c1a] border border-[#373d39] text-xs text-[#e5dfd5] cursor-pointer focus:outline-none focus:border-[#c89662]"
                        disabled={rendering || loadingModels || !aiStatus?.models.length}
                      >
                        {loadingModels ? (
                          <option value="">Loading available models…</option>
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
                        className="p-2 rounded-lg bg-[#191c1a] hover:bg-[#2a2f2c] border border-[#373d39] text-[#aeb7b0] hover:text-white cursor-pointer disabled:opacity-40"
                        title="Refresh available Gemini models from API"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      onClick={handleRenderWithGemini}
                      disabled={rendering || !aiStatus?.configured || !model}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#c89662] hover:bg-[#d6a674] disabled:opacity-45 disabled:cursor-not-allowed text-[#171918] text-xs font-semibold cursor-pointer transition"
                    >
                      {rendering ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Rendering photorealistic view…
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          {chosenRender ? 'Generate New Variation' : 'Render with Gemini'}
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => copyPrompt(active.id)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2a2f2c] hover:bg-[#353b37] text-[11px] text-[#c7cfc8] border border-[#3f4641] cursor-pointer"
                    >
                      {copiedId === active.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" /> Copied agent prompt
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy MCP prompt
                        </>
                      )}
                    </button>
                  </div>

                  {renderError && (
                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-950/60 border border-red-800/60 text-xs text-red-200">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                      <span>{renderError}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
