import React, { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  FolderKanban,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import {
  deleteLayoutApi,
  fetchAiStatus,
  fetchCompiledLayout,
  fetchLayouts,
  fetchSnapshots,
  requestAiLayoutEdit,
  type AiLayoutEditResponse,
  type AiRenderStatus,
} from '../api'
import { useStore } from '../store'

export const LayoutEditorModal: React.FC = () => {
  const open = useStore((s) => s.layoutModalOpen)
  const setOpen = useStore((s) => s.setLayoutModalOpen)
  const layouts = useStore((s) => s.layouts)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const setLayouts = useStore((s) => s.setLayouts)
  const setActiveLayoutId = useStore((s) => s.setActiveLayoutId)
  const setCompiled = useStore((s) => s.setCompiled)
  const setSnapshots = useStore((s) => s.setSnapshots)
  const requestCamera = useStore((s) => s.requestCamera)
  const showToast = useStore((s) => s.showToast)
  const aiLayoutProgress = useStore((s) => s.aiLayoutProgress)
  const setAiLayoutProgress = useStore((s) => s.setAiLayoutProgress)
  const aiLayoutPasses = useStore((s) => s.aiLayoutPasses)
  const resetAiLayoutStream = useStore((s) => s.resetAiLayoutStream)

  const [aiStatus, setAiStatus] = useState<AiRenderStatus | null>(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [model, setModel] = useState<string>(
    () => localStorage.getItem('house_studio_gemini_text_model') || ''
  )
  const [thinkingLevel, setThinkingLevel] = useState<'LOW' | 'MEDIUM' | 'HIGH'>(() => {
    const saved = localStorage.getItem('house_studio_ai_thinking')
    return saved === 'LOW' || saved === 'MEDIUM' || saved === 'HIGH' ? saved : 'HIGH'
  })
  const [maxRetries, setMaxRetries] = useState<number>(() => {
    const saved = Number(localStorage.getItem('house_studio_ai_retries'))
    return Number.isInteger(saved) && saved >= 0 && saved <= 5 ? saved : 2
  })
  const [baseId, setBaseId] = useState<string>(activeLayoutId)
  const [newTitle, setNewTitle] = useState('')
  const [instruction, setInstruction] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastResult, setLastResult] = useState<AiLayoutEditResponse | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [streamExpanded, setStreamExpanded] = useState(true)
  const [streamTab, setStreamTab] = useState<'thoughts' | 'output'>('thoughts')
  const [manualTab, setManualTab] = useState(false)
  const [selectedPass, setSelectedPass] = useState<number | null>(null)
  const streamBoxRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)

  const loadModels = (refresh = false) => {
    setLoadingModels(true)
    fetchAiStatus(refresh)
      .then((st) => {
        setAiStatus(st)
        const saved = localStorage.getItem('house_studio_gemini_text_model')
        if (saved && st.text_models.some((m) => m.id === saved)) {
          setModel(saved)
        } else if (st.default_text_model) {
          setModel(st.default_text_model)
        }
      })
      .catch(() => {})
      .finally(() => setLoadingModels(false))
  }

  useEffect(() => {
    if (!open) return
    setBaseId(activeLayoutId)
    setError(null)
    setConfirmDeleteId(null)
    loadModels(false)
  }, [open, activeLayoutId])

  const latestPass = aiLayoutPasses[aiLayoutPasses.length - 1]
  const activePassEntry =
    (selectedPass != null ? aiLayoutPasses.find((p) => p.pass === selectedPass) : null) || latestPass

  // Follow the latest pass & auto-switch from Thoughts -> Output when YAML starts streaming
  useEffect(() => {
    if (!latestPass) return
    if (generating) {
      setSelectedPass(latestPass.pass)
      if (!manualTab) {
        if (latestPass.output.length > 0) setStreamTab('output')
        else if (latestPass.thoughts.length > 0) setStreamTab('thoughts')
      }
    }
  }, [latestPass?.pass, latestPass?.thoughts.length, latestPass?.output.length, generating, manualTab])

  // Sticky auto-scroll while streaming
  useEffect(() => {
    const el = streamBoxRef.current
    if (!el || !streamExpanded || !stickToBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [
    activePassEntry?.thoughts.length,
    activePassEntry?.output.length,
    activePassEntry?.events.length,
    streamTab,
    streamExpanded,
  ])

  if (!open) return null

  const activateLayout = async (id: string) => {
    const [c, snaps] = await Promise.all([fetchCompiledLayout(id), fetchSnapshots(id)])
    setActiveLayoutId(id)
    setCompiled(c)
    setSnapshots(snaps)
    if (c.spec.cameras[0]) {
      const bm = c.spec.cameras[0]
      requestCamera({ mode: bm.mode, pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
    }
  }

  const handleGenerate = async () => {
    if (!instruction.trim() || generating) return
    setGenerating(true)
    setError(null)
    setLastResult(null)
    resetAiLayoutStream()
    setStreamExpanded(true)
    setStreamTab('thoughts')
    setManualTab(false)
    setSelectedPass(1)
    stickToBottomRef.current = true
    setAiLayoutProgress({
      pass: 1,
      total_passes: maxRetries + 1,
      phase: 'thinking',
      message: 'Connecting to Gemini stream…',
    })
    try {
      const res = await requestAiLayoutEdit(baseId, {
        instruction: instruction.trim(),
        new_title: newTitle.trim(),
        model,
        thinking_level: thinkingLevel,
        max_retries: maxRetries,
      })
      const list = await fetchLayouts()
      setLayouts(list)
      setActiveLayoutId(res.id)
      setCompiled(res.compiled)
      const snaps = await fetchSnapshots(res.id)
      setSnapshots(snaps)
      if (res.compiled.spec.cameras[0]) {
        const bm = res.compiled.spec.cameras[0]
        requestCamera({ mode: bm.mode, pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
      }
      setLastResult(res)
      setInstruction('')
      setNewTitle('')
      showToast(`Created new layout variant "${res.id}"!`)
      setTimeout(() => showToast(null), 4000)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setGenerating(false)
      setAiLayoutProgress(null)
    }
  }

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    setError(null)
    try {
      await deleteLayoutApi(id)
      const list = await fetchLayouts()
      setLayouts(list)
      setConfirmDeleteId(null)
      if (id === activeLayoutId && list[0]) {
        await activateLayout(list[0].id)
      }
      showToast(`Deleted layout "${id}"`)
      setTimeout(() => showToast(null), 3000)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#1c1e1d] border border-[#323633] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#2e322f] shrink-0">
          <div className="flex items-center gap-2.5">
            <Wand2 className="w-4 h-4 text-[#d8a46f]" />
            <h2 className="font-semibold text-sm text-[#f4efe7]">
              AI Layout Generator &amp; Saved Variants
            </h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[#2a2e2b] text-[#b4bbb5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-[1.25fr_0.95fr] overflow-y-auto md:overflow-hidden">
          {/* Left: Generate New Additive Variant */}
          <div className="p-4 sm:p-5 md:overflow-y-auto space-y-4 border-b md:border-b-0 md:border-r border-[#2e322f]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#24322a] border border-[#3c5947] text-[11px] text-[#bfe3cb]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Additive only — never overwrites existing layouts</span>
              </div>
              {aiStatus && !aiStatus.configured && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-700/50">
                  Set GEMINI_API_KEY
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#a5aea7] mb-1">Base Layout</label>
                <select
                  value={baseId}
                  onChange={(e) => setBaseId(e.target.value)}
                  disabled={generating}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#161817] border border-[#363c38] text-xs text-[#f2ece3] focus:outline-none focus:border-[#c89662]"
                >
                  {layouts.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#a5aea7] mb-1">
                  New Variant Title <span className="opacity-60">(optional)</span>
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  disabled={generating}
                  placeholder="e.g. Compact 155m² U-Courtyard"
                  className="w-full px-3 py-2 rounded-lg bg-[#161817] border border-[#363c38] text-xs text-[#f2ece3] placeholder:text-[#6f7871] focus:outline-none focus:border-[#c89662]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#a5aea7] mb-1">
                Describe the Layout Changes
              </label>
              <textarea
                rows={4}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                disabled={generating}
                placeholder="e.g., Shrink total house area to ~155 m² by narrowing the living wing, making the kids' bedrooms 9.5 m² each, and adjusting the plot to 260 m²..."
                className="w-full px-3 py-2.5 rounded-xl bg-[#161817] border border-[#363c38] text-xs text-[#f2ece3] placeholder:text-[#6f7871] focus:outline-none focus:border-[#c89662] leading-relaxed resize-none"
              />
            </div>

            {/* Dynamic Text Model Picker + Retries + Submit */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex items-center gap-1.5 flex-1">
                  <select
                    value={model}
                    onChange={(e) => {
                      setModel(e.target.value)
                      localStorage.setItem('house_studio_gemini_text_model', e.target.value)
                    }}
                    disabled={generating || loadingModels || !aiStatus?.text_models.length}
                    className="flex-1 px-2.5 py-2 rounded-lg bg-[#161817] border border-[#363c38] text-xs text-[#e5dfd5] focus:outline-none focus:border-[#c89662]"
                  >
                    {loadingModels ? (
                      <option value="">Loading Gemini models…</option>
                    ) : aiStatus?.text_models.length ? (
                      aiStatus.text_models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))
                    ) : (
                      <option value="">No text models available</option>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => loadModels(true)}
                    disabled={loadingModels || generating}
                    className="p-2 rounded-lg bg-[#161817] hover:bg-[#2a2f2c] border border-[#363c38] text-[#aeb7b0] hover:text-white cursor-pointer"
                    title="Refresh Gemini models from API"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] text-[#a5aea7] whitespace-nowrap">Thinking</label>
                    <select
                      value={thinkingLevel}
                      onChange={(e) => {
                        const val = e.target.value as 'LOW' | 'MEDIUM' | 'HIGH'
                        setThinkingLevel(val)
                        localStorage.setItem('house_studio_ai_thinking', val)
                      }}
                      disabled={generating}
                      className="px-2 py-2 rounded-lg bg-[#161817] border border-[#363c38] text-xs text-[#e5dfd5] focus:outline-none focus:border-[#c89662]"
                      title="Gemini reasoning effort (MEDIUM is faster; HIGH thinks deepest)"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] text-[#a5aea7] whitespace-nowrap">Retries</label>
                    <select
                      value={maxRetries}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        setMaxRetries(val)
                        localStorage.setItem('house_studio_ai_retries', String(val))
                      }}
                      disabled={generating}
                      className="px-2 py-2 rounded-lg bg-[#161817] border border-[#363c38] text-xs text-[#e5dfd5] font-mono focus:outline-none focus:border-[#c89662]"
                      title="Maximum automatic geometry/validation self-repair round trips"
                    >
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8d968f]">
                  Thinking: <b className="text-[#c7d1c9]">{thinkingLevel}</b> · Max{' '}
                  {maxRetries + 1} pass{maxRetries > 0 ? 'es' : ''}
                </span>
                <button
                  onClick={handleGenerate}
                  disabled={generating || !instruction.trim() || !aiStatus?.configured || !model}
                  className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#c89662] hover:bg-[#d6a674] disabled:opacity-45 disabled:cursor-not-allowed text-[#171918] text-xs font-semibold cursor-pointer transition shrink-0"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Generating &amp; validating…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate New Variant
                    </>
                  )}
                </button>
              </div>
            </div>

            {(generating || aiLayoutPasses.length > 0) && (
              <div className="rounded-xl bg-[#181e1a] border border-[#34433a] overflow-hidden text-xs">
                {/* Status & Toggle Header */}
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#1f2622] border-b border-[#2f3b34]">
                  <div className="flex items-center gap-2 min-w-0">
                    {generating ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#d8a46f]" />
                    ) : error ? (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-[#f1dec4] text-[11px] truncate">
                        {generating && aiLayoutProgress
                          ? `Pass ${aiLayoutProgress.pass} / ${aiLayoutProgress.total_passes} · ${aiLayoutProgress.message}`
                          : `Model Stream Log (${aiLayoutPasses.length} pass${aiLayoutPasses.length === 1 ? '' : 'es'})`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStreamExpanded((v) => !v)}
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#262f2a] hover:bg-[#313d36] text-[11px] text-[#c7d4cb] shrink-0 cursor-pointer"
                  >
                    <span>{streamExpanded ? 'Hide' : 'Show'}</span>
                    {streamExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {streamExpanded && (
                  <div className="p-2.5 space-y-2">
                    {/* Pass selector + Thoughts / Output tab bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setStreamTab('thoughts')
                            setManualTab(true)
                            stickToBottomRef.current = true
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition ${
                            streamTab === 'thoughts'
                              ? 'bg-[#c89662]/20 text-[#f0cfa6] border border-[#c89662]/50'
                              : 'bg-[#202623] text-[#9aa69e] border border-transparent hover:text-[#d5dfd8]'
                          }`}
                        >
                          <Brain className="w-3 h-3" />
                          <span>Thoughts</span>
                          <span className="font-mono text-[10px] opacity-75">
                            ({(activePassEntry?.thoughts.length ?? 0).toLocaleString()})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStreamTab('output')
                            setManualTab(true)
                            stickToBottomRef.current = true
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition ${
                            streamTab === 'output'
                              ? 'bg-[#c89662]/20 text-[#f0cfa6] border border-[#c89662]/50'
                              : 'bg-[#202623] text-[#9aa69e] border border-transparent hover:text-[#d5dfd8]'
                          }`}
                        >
                          <Code2 className="w-3 h-3" />
                          <span>Output</span>
                          <span className="font-mono text-[10px] opacity-75">
                            ({(activePassEntry?.output.length ?? 0).toLocaleString()})
                          </span>
                        </button>
                      </div>

                      {aiLayoutPasses.length > 1 && (
                        <div className="flex items-center gap-1">
                          {aiLayoutPasses.map((p) => (
                            <button
                              key={p.pass}
                              type="button"
                              onClick={() => {
                                setSelectedPass(p.pass)
                                stickToBottomRef.current = true
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${
                                activePassEntry?.pass === p.pass
                                  ? 'bg-[#344d3e] text-[#eef7f1]'
                                  : 'bg-[#202623] text-[#8f9b93] hover:text-[#d0dad3]'
                              }`}
                            >
                              Pass {p.pass}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Live scrollable text area */}
                    <div
                      ref={streamBoxRef}
                      onScroll={(e) => {
                        const el = e.currentTarget
                        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36
                        stickToBottomRef.current = nearBottom
                      }}
                      className="max-h-60 overflow-y-auto rounded-lg bg-[#121513] border border-[#28312c] p-2.5 text-[11px] leading-relaxed"
                    >
                      {streamTab === 'thoughts' ? (
                        activePassEntry?.thoughts ? (
                          <pre className="whitespace-pre-wrap break-words font-sans text-[#c7d3cb]">
                            {activePassEntry.thoughts}
                          </pre>
                        ) : (
                          <span className="text-[#78857d] italic">
                            {generating
                              ? 'Waiting for model thoughts…'
                              : 'No thought stream recorded for this pass.'}
                          </span>
                        )
                      ) : activePassEntry?.output ? (
                        <pre className="whitespace-pre-wrap break-words font-mono text-[#dfd4c2]">
                          {activePassEntry.output}
                        </pre>
                      ) : (
                        <span className="text-[#78857d] italic">
                          {generating
                            ? 'Model is still thinking — YAML output will stream here as soon as it starts writing…'
                            : 'No output recorded for this pass.'}
                        </span>
                      )}
                    </div>

                    {/* Validation / Repair milestone events */}
                    {activePassEntry && activePassEntry.events.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        {activePassEntry.events.map((ev, i) => (
                          <pre
                            key={i}
                            className={`whitespace-pre-wrap break-words font-mono text-[10px] px-2 py-1 rounded bg-[#141816] border ${
                              ev.startsWith('Geometry warnings') || ev.startsWith('Validation error')
                                ? 'border-amber-800/60 text-amber-300'
                                : 'border-[#252d28] text-[#99a89e]'
                            }`}
                          >
                            {ev}
                          </pre>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {lastResult && (
              <div className="p-3.5 rounded-xl bg-[#202d25] border border-[#3d5c48] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-[#c5ebd0]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Created {lastResult.id}
                  </span>
                  <span className="text-[10px] font-mono text-[#9db6a4]">
                    {lastResult.model} · {lastResult.attempts} pass{lastResult.attempts > 1 ? 'es' : ''}
                  </span>
                </div>
                <p className="text-[#dce5de] leading-relaxed">{lastResult.summary}</p>
                <div className="flex flex-wrap gap-3 font-mono text-[11px] text-[#e7cfa8] pt-1">
                  <span>
                    House: {lastResult.source_metrics.house_total_m2} →{' '}
                    <b>{lastResult.metrics.house_total_m2} m²</b>
                  </span>
                  <span>
                    Plot: {lastResult.source_metrics.plot_m2} → <b>{lastResult.metrics.plot_m2} m²</b>
                  </span>
                  <span>BCR: {lastResult.metrics.bcr_pct}%</span>
                </div>
                {lastResult.metrics.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-300 pt-1">
                    Geometry notes: {lastResult.metrics.warnings.join(' · ')}
                  </div>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-[#344d3e] hover:bg-[#3f5e4b] text-[#eef7f1] text-xs font-medium cursor-pointer"
                >
                  Inspect New Layout in 3D →
                </button>
              </div>
            )}
          </div>

          {/* Right: Saved Layouts Manager (Switch + Safe Delete) */}
          <div className="p-4 sm:p-5 md:overflow-y-auto space-y-3 bg-[#181a19]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#e6dfd4]">
                <FolderKanban className="w-4 h-4 text-[#d8a46f]" />
                <span>Saved Layouts ({layouts.length})</span>
              </div>
              <span className="text-[10px] text-[#8d968f]">Click to load · Trash to delete</span>
            </div>

            <div className="space-y-2">
              {layouts.map((l) => {
                const isActive = l.id === activeLayoutId
                const confirming = confirmDeleteId === l.id
                return (
                  <div
                    key={l.id}
                    className={`p-3 rounded-xl border transition ${
                      isActive
                        ? 'bg-[#262d29] border-[#c89662]'
                        : 'bg-[#202321] border-[#2e332f] hover:border-[#424944]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        onClick={async () => {
                          await activateLayout(l.id)
                          setBaseId(l.id)
                        }}
                        className="flex-1 text-left cursor-pointer min-w-0"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#f3ede4] truncate">
                            {l.title}
                          </span>
                          {isActive && (
                            <span className="px-1.5 py-0.5 rounded bg-[#c89662]/20 text-[#e7be8f] text-[10px] font-medium shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[#9aa39c] mt-1">
                          {l.house_total_m2?.toFixed(1) ?? '—'} m² house ·{' '}
                          {l.garage_m2?.toFixed(1) ?? '—'} m² garage ·{' '}
                          {l.plot_m2?.toFixed(0) ?? '—'} m² plot · BCR {l.bcr_pct ?? '—'}%
                        </div>
                        <div className="text-[10px] font-mono text-[#6e7770] truncate mt-0.5">
                          {l.id}.yaml
                        </div>
                      </button>

                      {/* 2-step safe manual delete */}
                      {layouts.length > 1 && (
                        <div className="shrink-0 flex items-center gap-1">
                          {confirming ? (
                            <>
                              <button
                                onClick={() => handleDelete(l.id)}
                                disabled={deletingId === l.id}
                                className="px-2 py-1 rounded-md bg-red-700 hover:bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                              >
                                {deletingId === l.id ? '…' : 'Confirm'}
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md bg-[#2d322f] text-[#c7cfc8] text-[10px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(l.id)}
                              className="p-1.5 rounded-lg text-[#8c958e] hover:text-red-300 hover:bg-red-950/50 cursor-pointer transition"
                              title={`Delete ${l.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
