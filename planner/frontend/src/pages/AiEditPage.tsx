import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Box,
  Brain,
  CheckCircle2,
  Code2,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react'
import {
  fetchAiStatus,
  fetchLayouts,
  requestAiLayoutEdit,
  type AiLayoutEditResponse,
  type AiRenderStatus,
} from '../api'
import { useStore } from '../store'

export const AiEditPage: React.FC = () => {
  const navigate = useNavigate()
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const layouts = useStore((s) => s.layouts)
  const setLayouts = useStore((s) => s.setLayouts)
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
    setBaseId(activeLayoutId)
    loadModels(false)
  }, [activeLayoutId])

  const latestPass = aiLayoutPasses[aiLayoutPasses.length - 1]
  const activePassEntry =
    (selectedPass != null ? aiLayoutPasses.find((p) => p.pass === selectedPass) : null) || latestPass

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

  useEffect(() => {
    const el = streamBoxRef.current
    if (!el || !stickToBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [
    activePassEntry?.thoughts.length,
    activePassEntry?.output.length,
    activePassEntry?.events.length,
    streamTab,
  ])

  const handleGenerate = async () => {
    if (!instruction.trim() || generating) return
    setGenerating(true)
    setError(null)
    setLastResult(null)
    resetAiLayoutStream()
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

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-6 items-start">
      {/* Left: Prompt & Generation Controls */}
      <div className="p-5 rounded-2xl bg-[#1d211f] border border-[#2f3632] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[#d8a46f]" />
            <h1 className="text-base font-bold text-[#f6f0e6]">Generate New Layout Variant</h1>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#24322a] border border-[#3c5947] text-[11px] text-[#bfe3cb]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Additive only — never overwrites</span>
          </div>
        </div>

        {aiStatus && !aiStatus.configured && (
          <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/50 text-xs text-amber-200">
            GEMINI_API_KEY is not configured on the server.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-[#a5aea7] mb-1">Base Layout</label>
            <select
              value={baseId}
              onChange={(e) => setBaseId(e.target.value)}
              disabled={generating}
              className="w-full px-2.5 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#f2ece3] focus:outline-none focus:border-[#c89662]"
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
              placeholder="e.g. Suzukage + 2nd Kids Room"
              className="w-full px-3 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#f2ece3] placeholder:text-[#6f7871] focus:outline-none focus:border-[#c89662]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-[#a5aea7] mb-1">
            Describe the Layout Changes
          </label>
          <textarea
            rows={6}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            disabled={generating}
            placeholder="Describe the exact rooms, dimensions, swaps, or exterior changes you want Gemini to generate..."
            className="w-full px-3 py-2.5 rounded-xl bg-[#141715] border border-[#343c37] text-xs text-[#f2ece3] placeholder:text-[#6f7871] focus:outline-none focus:border-[#c89662] leading-relaxed"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex items-center gap-1.5 flex-1">
            <select
              value={model}
              onChange={(e) => {
                setModel(e.target.value)
                localStorage.setItem('house_studio_gemini_text_model', e.target.value)
              }}
              disabled={generating || loadingModels || !aiStatus?.text_models.length}
              className="flex-1 px-2.5 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#e5dfd5] focus:outline-none focus:border-[#c89662]"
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
              className="p-2 rounded-lg bg-[#141715] hover:bg-[#2a2f2c] border border-[#343c37] text-[#aeb7b0] hover:text-white cursor-pointer"
              title="Refresh Gemini models from API"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-[#a5aea7]">Thinking</label>
              <select
                value={thinkingLevel}
                onChange={(e) => {
                  const val = e.target.value as 'LOW' | 'MEDIUM' | 'HIGH'
                  setThinkingLevel(val)
                  localStorage.setItem('house_studio_ai_thinking', val)
                }}
                disabled={generating}
                className="px-2 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#e5dfd5]"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-[#a5aea7]">Retries</label>
              <select
                value={maxRetries}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  setMaxRetries(val)
                  localStorage.setItem('house_studio_ai_retries', String(val))
                }}
                disabled={generating}
                className="px-2 py-2 rounded-lg bg-[#141715] border border-[#343c37] text-xs text-[#e5dfd5] font-mono"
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

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-[#8d968f]">
            Thinking: <b className="text-[#c7d1c9]">{thinkingLevel}</b> · Max {maxRetries + 1} pass
            {maxRetries > 0 ? 'es' : ''}
          </span>
          <button
            onClick={handleGenerate}
            disabled={generating || !instruction.trim() || !aiStatus?.configured || !model}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c89662] hover:bg-[#d6a674] disabled:opacity-45 disabled:cursor-not-allowed text-[#171918] text-xs font-semibold cursor-pointer transition"
          >
            {generating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate New Variant</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {lastResult && (
          <div className="p-4 rounded-xl bg-[#202d25] border border-[#3d5c48] space-y-2.5 text-xs">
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
            <div className="flex flex-wrap gap-3 font-mono text-[11px] text-[#e7cfa8]">
              <span>
                Living: {lastResult.source_metrics.house_total_m2} →{' '}
                <b>{lastResult.metrics.house_total_m2} m²</b>
              </span>
              <span>
                Total: {lastResult.source_metrics.enclosed_total_m2} →{' '}
                <b>{lastResult.metrics.enclosed_total_m2} m²</b>
              </span>
              <span>BCR: {lastResult.metrics.bcr_pct}%</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => navigate(`/layouts/${encodeURIComponent(lastResult.id)}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#344d3e] hover:bg-[#3f5e4b] text-[#eef7f1] text-xs font-semibold cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Open 2D Plan →</span>
              </button>
              <Link
                to={`/layouts/${encodeURIComponent(lastResult.id)}/3d`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold"
              >
                <Box className="w-3.5 h-3.5" />
                <span>Open in 3D →</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Right: Roomy Live Model Thoughts & Output Stream */}
      <div className="rounded-2xl bg-[#181d1a] border border-[#2f3b34] overflow-hidden flex flex-col min-h-[380px] lg:h-[calc(100dvh-160px)] lg:sticky lg:top-[116px]">
        <div className="px-4 py-3 bg-[#1f2622] border-b border-[#2f3b34] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {generating ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[#d8a46f]" />
            ) : error ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            ) : aiLayoutPasses.length > 0 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <Brain className="w-4 h-4 shrink-0 text-[#9aa89f]" />
            )}
            <span className="text-xs font-semibold text-[#f1dec4] truncate">
              {generating && aiLayoutProgress
                ? `Pass ${aiLayoutProgress.pass}/${aiLayoutProgress.total_passes} · ${aiLayoutProgress.message}`
                : aiLayoutPasses.length > 0
                  ? `Model Stream (${aiLayoutPasses.length} pass${aiLayoutPasses.length === 1 ? '' : 'es'})`
                  : 'Live Model Thoughts & YAML Stream'}
            </span>
          </div>
        </div>

        <div className="px-3 py-2 bg-[#1a201d] border-b border-[#27312b] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setStreamTab('thoughts')
                setManualTab(true)
                stickToBottomRef.current = true
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition ${
                streamTab === 'thoughts'
                  ? 'bg-[#c89662]/20 text-[#f0cfa6] border border-[#c89662]/50'
                  : 'bg-[#212724] text-[#9aa69e] border border-transparent hover:text-[#d5dfd8]'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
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
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition ${
                streamTab === 'output'
                  ? 'bg-[#c89662]/20 text-[#f0cfa6] border border-[#c89662]/50'
                  : 'bg-[#212724] text-[#9aa69e] border border-transparent hover:text-[#d5dfd8]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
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
                  className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition ${
                    activePassEntry?.pass === p.pass
                      ? 'bg-[#344d3e] text-[#eef7f1]'
                      : 'bg-[#212724] text-[#8f9b93] hover:text-[#d0dad3]'
                  }`}
                >
                  Pass {p.pass}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          ref={streamBoxRef}
          onScroll={(e) => {
            const el = e.currentTarget
            stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          className="flex-1 overflow-y-auto p-3.5 bg-[#121513] text-xs leading-relaxed"
        >
          {streamTab === 'thoughts' ? (
            activePassEntry?.thoughts ? (
              <pre className="whitespace-pre-wrap break-words font-sans text-[#c7d3cb]">
                {activePassEntry.thoughts}
              </pre>
            ) : (
              <div className="text-[#78857d] italic py-6 text-center">
                {generating
                  ? 'Waiting for Gemini reasoning stream…'
                  : 'Submit a layout edit on the left to watch Gemini’s live architectural reasoning and YAML generation here.'}
              </div>
            )
          ) : activePassEntry?.output ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-[#dfd4c2]">
              {activePassEntry.output}
            </pre>
          ) : (
            <div className="text-[#78857d] italic py-6 text-center">
              {generating
                ? 'Model is still thinking — YAML output will appear here as soon as it starts writing…'
                : 'No YAML output recorded yet.'}
            </div>
          )}
        </div>

        {activePassEntry && activePassEntry.events.length > 0 && (
          <div className="p-2.5 bg-[#161b18] border-t border-[#26302a] space-y-1 max-h-36 overflow-y-auto">
            {activePassEntry.events.map((ev, i) => (
              <pre
                key={i}
                className={`whitespace-pre-wrap break-words font-mono text-[10px] px-2 py-1 rounded bg-[#121614] border ${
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
    </div>
  )
}
