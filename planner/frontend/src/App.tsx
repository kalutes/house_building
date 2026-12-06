import React, { useEffect, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookOpen,
  Box,
  Camera,
  Crosshair,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Sparkles,
  Square,
  Sun,
  Wand2,
} from 'lucide-react'
import { fetchCompiledLayout, fetchLayouts, fetchSnapshots } from './api'
import { useStore, type CutawayMode } from './store'
import { Scene3D } from './components/Scene3D'
import { Controls3D } from './components/Controls3D'
import { Plan2D } from './components/Plan2D'
import { SnapshotGalleryModal } from './components/SnapshotBar'
import { LayoutEditorModal } from './components/LayoutEditorModal'
import { RoofSolarPanel } from './components/RoofSolarPanel'
import { DocsView } from './components/DocsView'

function parseTriple(val: string | null): [number, number, number] | null {
  if (!val) return null
  const parts = val.split(',').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  return [parts[0], parts[1], parts[2]]
}

export const App: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const isHeadless = params.get('render') === '1'
  const headlessMode = (params.get('mode') || '3d') as '3d' | '2d'
  const headlessLevel = params.get('level') || '1F'
  const [activeTab, setActiveTab] = React.useState<'studio' | 'docs'>(
    params.get('tab') === 'docs' ? 'docs' : 'studio'
  )
  const [mobileStatsOpen, setMobileStatsOpen] = React.useState(false)
  const [solarPanelOpen, setSolarPanelOpen] = React.useState(false)
  const setVirtualMove = useStore((s) => s.setVirtualMove)
  const cameraPose = useStore((s) => s.cameraPose)

  const layouts = useStore((s) => s.layouts)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const compiled = useStore((s) => s.compiled)
  const loading = useStore((s) => s.loading)
  const error = useStore((s) => s.error)
  const cutaway = useStore((s) => s.cutaway)
  const paneLayout = useStore((s) => s.paneLayout)
  const selectedRoomId = useStore((s) => s.selectedRoomId)
  const pointerLocked = useStore((s) => s.pointerLocked)
  const togglePointerLock = useStore((s) => s.togglePointerLock)
  const snapshots = useStore((s) => s.snapshots)
  const toast = useStore((s) => s.toast)

  const setLayouts = useStore((s) => s.setLayouts)
  const setActiveLayoutId = useStore((s) => s.setActiveLayoutId)
  const setCompiled = useStore((s) => s.setCompiled)
  const setLoading = useStore((s) => s.setLoading)
  const setError = useStore((s) => s.setError)
  const setCutaway = useStore((s) => s.setCutaway)
  const setPaneLayout = useStore((s) => s.setPaneLayout)
  const requestCamera = useStore((s) => s.requestCamera)
  const setSnapshots = useStore((s) => s.setSnapshots)
  const setGalleryOpen = useStore((s) => s.setGalleryOpen)
  const setLayoutModalOpen = useStore((s) => s.setLayoutModalOpen)
  const triggerCapture = useStore((s) => s.triggerCapture)

  // Initial load & URL param handling
  useEffect(() => {
    let cancelled = false
    const urlLayout = params.get('layout')
    const urlCutaway = params.get('cutaway') as CutawayMode | null
    if (urlCutaway) setCutaway(urlCutaway)

    async function boot() {
      try {
        setLoading(true)
        const list = await fetchLayouts()
        if (cancelled) return
        setLayouts(list)
        const targetId =
          urlLayout && list.some((l) => l.id === urlLayout)
            ? urlLayout
            : list[0]?.id || 'u_courtyard_188m2'
        setActiveLayoutId(targetId)
        const c = await fetchCompiledLayout(targetId)
        if (cancelled) return
        setCompiled(c)
        if (!isHeadless) {
          const snaps = await fetchSnapshots(targetId)
          if (!cancelled) setSnapshots(snaps)
        } else {
          // Configure exact headless camera pose if provided
          const camName = params.get('camera')
          const pos = parseTriple(params.get('pos'))
          const target = parseTriple(params.get('target'))
          const fov = Number(params.get('fov')) || 62
          if (pos && target) {
            requestCamera({ mode: 'walk', pos, target, fov, instant: true })
          } else if (camName) {
            const bm = c.spec.cameras.find((b) => b.id === camName || b.name === camName)
            if (bm) {
              requestCamera({ mode: bm.mode, pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
            }
          } else if (c.spec.cameras[0]) {
            const bm = c.spec.cameras[0]
            requestCamera({ mode: bm.mode, pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
          }
          if (headlessMode === '2d') {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                window.__RENDER_READY__ = true
              })
            })
          }
        }
        setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    boot()
    return () => {
      cancelled = true
    }
  }, [])

  // Reload layout when user picks another option
  const switchLayout = async (id: string) => {
    setActiveLayoutId(id)
    setLoading(true)
    try {
      const [c, snaps] = await Promise.all([fetchCompiledLayout(id), fetchSnapshots(id)])
      setCompiled(c)
      setSnapshots(snaps)
      if (c.spec.cameras[0]) {
        const bm = c.spec.cameras[0]
        requestCamera({ mode: bm.mode, pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  // Live WebSocket sync for instant MCP edits & concept render attachments
  useEffect(() => {
    if (isHeadless) return
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${proto}//${window.location.host}/ws`
    let ws: WebSocket | null = null
    let reconnectTimer: number | null = null

    const connect = () => {
      ws = new WebSocket(wsUrl)
      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(ev.data)
          const curId = useStore.getState().activeLayoutId
          if (msg.type === 'layout_updated') {
            const list = await fetchLayouts()
            setLayouts(list)
            if (msg.deleted_layout_id && msg.deleted_layout_id === curId && list[0]) {
              setActiveLayoutId(list[0].id)
              const c = await fetchCompiledLayout(list[0].id)
              setCompiled(c)
            } else if (!msg.layout_id || msg.layout_id === curId) {
              const target = list.some((l) => l.id === curId) ? curId : list[0]?.id
              if (target) {
                const c = await fetchCompiledLayout(target)
                setCompiled(c)
              }
            }
          } else if (msg.type === 'snapshot_updated') {
            const snaps = await fetchSnapshots(curId)
            setSnapshots(snaps)
          } else if (msg.type === 'ai_layout_progress') {
            useStore.getState().appendAiLayoutProgress({
              pass: msg.pass,
              total_passes: msg.total_passes,
              phase: msg.phase,
              message: msg.message,
              thought_delta: msg.thought_delta,
              output_delta: msg.output_delta,
              event_log: msg.event_log,
            })
          }
        } catch {
          // ignore malformed messages
        }
      }
      ws.onclose = () => {
        reconnectTimer = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [isHeadless])

  if (error) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#161716] text-red-300 p-6">
        <div className="max-w-md text-center space-y-2">
          <div className="font-semibold">Could not load layout</div>
          <div className="text-xs opacity-80">{error}</div>
        </div>
      </div>
    )
  }

  if (!compiled) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#161716] text-[#c7c0b4] text-sm">
        {loading ? 'Loading architectural studio…' : 'No layouts found'}
      </div>
    )
  }

  // Headless Chromium screenshot mode (pure 2D or 3D viewport, zero chrome)
  if (isHeadless) {
    if (headlessMode === '2d') {
      return (
        <div className="w-screen h-screen bg-[#f5f1e8]">
          <Plan2D compiled={compiled} headless forcedLevel={headlessLevel} />
        </div>
      )
    }
    return (
      <div className="w-screen h-screen">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          camera={{ position: [7, 11, 19], fov: 55, near: 0.1, far: 200 }}
        >
          <Scene3D compiled={compiled} cutaway={cutaway} selectedRoomId={null} />
          <Controls3D isHeadlessRender />
        </Canvas>
      </div>
    )
  }

  const m = compiled.metrics

  return (
    <div className="fixed inset-0 w-full h-[100dvh] flex flex-col overflow-hidden bg-[#161716] text-[#f3efe8] print-full">
      {/* Top Studio Bar */}
      <header className="no-print min-h-12 py-1 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] lg:px-3 flex items-center justify-between gap-1.5 lg:gap-2 bg-[#1c1e1d] border-b border-[#2c302d] shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 lg:gap-2 min-w-0 flex-1 lg:flex-initial">
          <span className="hidden xl:inline text-xs font-semibold tracking-wider uppercase text-[#d8a46f] shrink-0">
            House Studio
          </span>

          {/* Primary Tab Switcher: 3D Studio vs Specs & Docs */}
          <div className="flex items-center bg-[#252826] rounded-lg p-0.5 border border-[#343935] text-xs shrink-0">
            <button
              onClick={() => setActiveTab('studio')}
              className={`flex items-center gap-1 px-2 lg:px-2.5 py-1 rounded-md cursor-pointer transition ${
                activeTab === 'studio'
                  ? 'bg-[#36443c] text-[#f7f3eb] font-semibold'
                  : 'text-[#b7bfb8] hover:text-white'
              }`}
              title="3D/2D Studio"
            >
              <Box className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Studio</span>
            </button>
            <button
              onClick={() => setActiveTab('docs')}
              className={`flex items-center gap-1 px-2 lg:px-2.5 py-1 rounded-md cursor-pointer transition ${
                activeTab === 'docs'
                  ? 'bg-[#36443c] text-[#f7f3eb] font-semibold'
                  : 'text-[#b7bfb8] hover:text-white'
              }`}
              title="Specs & Docs"
            >
              <BookOpen className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Specs</span>
            </button>
          </div>

          {activeTab === 'studio' && (
            <>
              {layouts.length > 1 && (
                <select
                  value={activeLayoutId}
                  onChange={(e) => switchLayout(e.target.value)}
                  aria-label="Select layout"
                  className="bg-[#252826] text-[#f3efe8] text-xs px-2 py-1.5 rounded-lg border border-[#363b37] min-w-[96px] flex-1 sm:flex-initial sm:max-w-[220px] truncate cursor-pointer focus:outline-none focus:border-[#c89662]"
                >
                  {layouts.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              )}

              {/* Compact Live Metrics (desktop) */}
              <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono bg-[#222523] px-2.5 py-1 rounded-lg border border-[#2f3430] shrink-0">
                <span className="text-[#e7cfa8]">
                  House <b>{m.house_total_m2.toFixed(1)}</b> m²
                </span>
                <span className="text-[#69716b]">·</span>
                <span className="text-[#c7cec8]">
                  1F {m.house_1f_m2.toFixed(0)} + 2F {m.house_2f_m2.toFixed(0)}
                  {m.loft_m2 && m.loft_m2 > 0 ? ` (+Loft ${m.loft_m2.toFixed(1)})` : ''}
                </span>
                <span className="text-[#69716b]">·</span>
                <span className="text-[#c7cec8]">Garage {m.garage_m2.toFixed(1)} m²</span>
                <span className="text-[#69716b]">·</span>
                <span className="text-[#c7cec8]">Plot {m.plot_m2.toFixed(0)} m²</span>
                <span className="text-[#69716b]">·</span>
                <span className={m.bcr_ok ? 'text-emerald-400' : 'text-amber-400'}>
                  BCR {m.bcr_pct}%
                </span>
              </div>
            </>
          )}
        </div>

        {/* Center / Right Controls (shown in 3D Studio mode) */}
        {activeTab === 'studio' && (
        <div className="flex items-center gap-1 lg:gap-2 shrink-0">
          {/* Solar & Roof Simulator toggle */}
          <button
            onClick={() => setSolarPanelOpen((v) => !v)}
            className={`flex items-center gap-1 px-2 lg:px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
              solarPanelOpen || compiled.solar?.enabled
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50 font-semibold'
                : 'bg-[#252826] text-[#c4cbc5] hover:text-white border-[#343935]'
            }`}
            title="Configure sloped roof & simulate solar PV array capacity"
          >
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden lg:inline">
              {compiled.solar?.enabled ? `${compiled.solar.total_kw_dc.toFixed(1)} kW` : 'Solar'}
            </span>
          </button>

          {/* Lock Mouse toggle for captive free-float look (desktop only) */}
          <button
            onClick={togglePointerLock}
            className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
              pointerLocked
                ? 'bg-[#c89662] text-[#171918] border-[#d8a976] font-semibold'
                : 'bg-[#252826] text-[#c4cbc5] hover:text-white border-[#343935]'
            }`}
            title="Lock cursor for captive mouse look (or press F / ESC to release)"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{pointerLocked ? 'Mouse Locked' : 'Lock Mouse'}</span>
          </button>

          {/* Cutaway selector (desktop) */}
          <div className="hidden lg:flex items-center bg-[#252826] rounded-lg p-0.5 border border-[#343935] text-[11px]">
            <Layers className="w-3.5 h-3.5 mx-1.5 text-[#9ca49d]" />
            {(
              [
                ['full', 'Full'],
                ['no_roof', 'No Roof'],
                ...compiled.levels.map((l) => [l.id, l.id] as [CutawayMode, string]),
              ] as [CutawayMode, string][]
            ).map(([val, lbl]) => (
              <button
                key={val}
                onClick={() => setCutaway(val)}
                className={`px-2 py-1 rounded-md cursor-pointer transition ${
                  cutaway === val ? 'bg-[#36443c] text-[#f2eadf] font-medium' : 'text-[#a8b0a9] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Split / 3D / 2D Pane toggle (desktop) */}
          <div className="hidden lg:flex items-center bg-[#252826] rounded-lg p-0.5 border border-[#343935] text-[11px]">
            <button
              onClick={() => setPaneLayout('split')}
              className={`p-1.5 rounded-md cursor-pointer ${
                paneLayout === 'split' ? 'bg-[#36443c] text-white' : 'text-[#9ca49d] hover:text-white'
              }`}
              title="Split 2D + 3D view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPaneLayout('3d')}
              className={`p-1.5 rounded-md cursor-pointer ${
                paneLayout === '3d' ? 'bg-[#36443c] text-white' : 'text-[#9ca49d] hover:text-white'
              }`}
              title="Full 3D view"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPaneLayout('2d')}
              className={`p-1.5 rounded-md cursor-pointer ${
                paneLayout === '2d' ? 'bg-[#36443c] text-white' : 'text-[#9ca49d] hover:text-white'
              }`}
              title="Full 2D plan"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* AI Layout Editor & Saved Variants */}
          <button
            onClick={() => setLayoutModalOpen(true)}
            className="flex items-center gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-lg bg-[#252826] hover:bg-[#313633] text-xs font-medium text-[#ecd6bc] border border-[#3a3f3b] cursor-pointer transition"
            title="Edit layout with Gemini AI or manage saved layout variants"
          >
            <Wand2 className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span className="hidden lg:inline">AI Edit</span>
          </button>

          {/* AI Concept Render Bridge Actions */}
          <button
            onClick={() => triggerCapture()}
            className="flex items-center gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-lg bg-[#2d3e34] hover:bg-[#384e41] text-xs font-medium text-[#e4f0e7] border border-[#455e50] cursor-pointer transition"
            title="Save current 3D angle for AI photorealistic concept rendering"
          >
            <Camera className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span className="hidden lg:inline">Capture View</span>
          </button>

          <button
            onClick={() => setGalleryOpen(true)}
            className="flex items-center gap-1 px-2 lg:px-2.5 py-1.5 rounded-lg bg-[#252826] hover:bg-[#313633] text-xs text-[#ecd6bc] border border-[#3a3f3b] cursor-pointer transition"
            title="Snapshots & AI Concept Render Gallery"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span className="hidden lg:inline">Gallery</span>
            {snapshots.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#c89662] text-[#171918] text-[10px] font-bold">
                {snapshots.length}
              </span>
            )}
          </button>
        </div>
        )}
      </header>

      {/* Main Content: Either Specs & Docs Portal OR 2D/3D Studio */}
      {activeTab === 'docs' ? (
        <DocsView />
      ) : (
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left 2D Plan Panel */}
        {paneLayout !== '3d' && (
          <section
            className={`h-full border-r border-[#2c302d] ${
              paneLayout === '2d' ? 'w-full' : 'w-full lg:w-[38%] lg:min-w-[320px] lg:max-w-[540px]'
            }`}
          >
            <Plan2D compiled={compiled} />
          </section>
        )}

        {/* Right 3D Architectural Viewport */}
        {paneLayout !== '2d' && (
          <section className="flex-1 h-full relative touch-none">
            <Canvas
              shadows
              dpr={[1, 2]}
              gl={{ preserveDrawingBuffer: true, antialias: true }}
              camera={{ position: [3.2, 1.58, 8.8], fov: 65, near: 0.08, far: 180 }}
            >
              <Scene3D
                compiled={compiled}
                cutaway={cutaway}
                selectedRoomId={selectedRoomId}
              />
              <Controls3D />
            </Canvas>

            {/* Mobile Touch Fly Pad (visible on phones in both portrait & landscape) */}
            <div className="lg:hidden absolute bottom-12 right-[max(0.75rem,env(safe-area-inset-right))] flex flex-col items-center gap-1 pointer-events-auto">
                <div className="flex items-center gap-1 mb-0.5">
                  {compiled.levels.map((lvl) => (
                    <button
                      key={lvl.id}
                      onClick={() => {
                        const eyeOff = Math.min(1.58, Math.max(0.95, lvl.height - 0.35))
                        requestCamera({
                          mode: 'walk',
                          pos: [cameraPose.pos[0], lvl.elevation + eyeOff, cameraPose.pos[2]],
                          target: [cameraPose.target[0], lvl.elevation + eyeOff - 0.1, cameraPose.target[2]],
                          fov: cameraPose.fov,
                        })
                      }}
                      className="px-2 py-0.5 rounded bg-[#191c1a]/82 text-[10px] font-semibold text-[#e8d2b4] border border-[#3f4641] backdrop-blur-sm"
                    >
                      {lvl.id}
                    </button>
                  ))}
                </div>
                <button
                  onPointerDown={() => setVirtualMove({ fwd: 1, strafe: 0 })}
                  onPointerUp={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                  onPointerLeave={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                  onPointerCancel={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                  className="w-9 h-9 rounded-xl bg-[#191c1a]/75 active:bg-[#c89662] active:text-[#171918] text-[#f0eae0] border border-[#3f4641] flex items-center justify-center backdrop-blur-sm touch-none"
                  aria-label="Move forward"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1">
                  <button
                    onPointerDown={() => setVirtualMove({ fwd: 0, strafe: -1 })}
                    onPointerUp={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerLeave={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerCancel={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    className="w-9 h-9 rounded-xl bg-[#191c1a]/75 active:bg-[#c89662] active:text-[#171918] text-[#f0eae0] border border-[#3f4641] flex items-center justify-center backdrop-blur-sm touch-none"
                    aria-label="Strafe left"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    onPointerDown={() => setVirtualMove({ fwd: -1, strafe: 0 })}
                    onPointerUp={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerLeave={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerCancel={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    className="w-9 h-9 rounded-xl bg-[#191c1a]/75 active:bg-[#c89662] active:text-[#171918] text-[#f0eae0] border border-[#3f4641] flex items-center justify-center backdrop-blur-sm touch-none"
                    aria-label="Move backward"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    onPointerDown={() => setVirtualMove({ fwd: 0, strafe: 1 })}
                    onPointerUp={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerLeave={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    onPointerCancel={() => setVirtualMove({ fwd: 0, strafe: 0 })}
                    className="w-9 h-9 rounded-xl bg-[#191c1a]/75 active:bg-[#c89662] active:text-[#171918] text-[#f0eae0] border border-[#3f4641] flex items-center justify-center backdrop-blur-sm touch-none"
                    aria-label="Strafe right"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

            {/* Camera Bookmarks Pill Bar (horizontal scroll on mobile) */}
            {compiled.spec.cameras.length > 0 && (
              <div className="absolute bottom-2 left-[max(0.5rem,env(safe-area-inset-left))] right-[max(0.5rem,env(safe-area-inset-right))] flex items-center justify-between gap-2 pointer-events-none">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pointer-events-auto pb-0.5">
                  {compiled.spec.cameras.map((cam) => (
                    <button
                      key={cam.id}
                      onClick={() =>
                        requestCamera({
                          mode: cam.mode,
                          pos: cam.pos,
                          target: cam.target,
                          fov: cam.fov,
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-[#191c1a]/82 hover:bg-[#2a312d] text-[11px] text-[#efe9df] border border-[#3b423e] backdrop-blur-sm cursor-pointer transition shadow whitespace-nowrap shrink-0"
                    >
                      {cam.name}
                    </button>
                  ))}
                </div>

                <div className="hidden lg:block px-2.5 py-1 rounded-full bg-[#191c1a]/75 text-[11px] text-[#c8cfc9] border border-[#343a36] backdrop-blur-sm shrink-0">
                  {pointerLocked
                    ? 'Mouse Locked (ESC to release) · WASD move · Space up · Shift down'
                    : 'WASD move · Space up · Shift down · Hold mouse to look · F lock cursor'}
                </div>
              </div>
            )}
          </section>
        )}
        </div>

        {/* Mobile Area Stats Drawer */}
        {mobileStatsOpen && (
          <div className="lg:hidden absolute bottom-16 left-3 right-3 z-30 p-3.5 rounded-xl bg-[#1c1f1d]/95 border border-[#383e3a] backdrop-blur-md shadow-2xl text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#e6c499]">{compiled.spec.title}</span>
              <button
                onClick={() => setMobileStatsOpen(false)}
                className="text-[#9fa7a0] px-1.5 py-0.5"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="p-2 rounded-lg bg-[#242826]">
                <div className="text-[#9aa39c]">House Total</div>
                <div className="text-sm font-bold text-[#f3efe8]">{m.house_total_m2.toFixed(1)} m²</div>
                <div className="text-[10px] text-[#a7b0a9]">
                  1F {m.house_1f_m2.toFixed(1)} · 2F {m.house_2f_m2.toFixed(1)}
                  {m.loft_m2 && m.loft_m2 > 0 ? ` · Loft ${m.loft_m2.toFixed(1)}` : ''}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#242826]">
                <div className="text-[#9aa39c]">Garage / Deck</div>
                <div className="text-sm font-bold text-[#f3efe8]">{m.garage_m2.toFixed(1)} m²</div>
                <div className="text-[10px] text-[#a7b0a9]">Deck {m.deck_m2.toFixed(1)} · Balc {m.balcony_m2.toFixed(1)}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#242826]">
                <div className="text-[#9aa39c]">Example Plot</div>
                <div className="text-sm font-bold text-[#f3efe8]">{m.plot_m2.toFixed(0)} m²</div>
                <div className="text-[10px] text-[#a7b0a9]">{compiled.spec.plot.width} × {compiled.spec.plot.depth} m</div>
              </div>
              <div className="p-2 rounded-lg bg-[#242826]">
                <div className="text-[#9aa39c]">BCR / FAR</div>
                <div className={`text-sm font-bold ${m.bcr_ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {m.bcr_pct}% / {m.far_pct}%
                </div>
                <div className="text-[10px] text-[#a7b0a9]">Limit {m.bcr_limit_pct}% / {m.far_limit_pct}%</div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Bottom Navigation Bar (safe-area aware for iPhone portrait & landscape) */}
        <nav className="lg:hidden pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] bg-[#1c1e1d] border-t border-[#2c302d] grid grid-cols-4 gap-1 items-center shrink-0 text-[11px]">
          <button
            onClick={() => setPaneLayout('3d')}
            className={`flex flex-col items-center justify-center py-1 rounded-lg ${
              paneLayout === '3d' ? 'text-[#e3b581] font-semibold bg-[#272c29]' : 'text-[#a5aea7]'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>3D View</span>
          </button>
          <button
            onClick={() => setPaneLayout('2d')}
            className={`flex flex-col items-center justify-center py-1 rounded-lg ${
              paneLayout === '2d' ? 'text-[#e3b581] font-semibold bg-[#272c29]' : 'text-[#a5aea7]'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            <span>2D Plan</span>
          </button>
          <button
            onClick={() => {
              const order: CutawayMode[] = [
                'full',
                'no_roof',
                ...compiled.levels.map((l) => l.id),
              ]
              const next = order[(order.indexOf(cutaway) + 1) % order.length]
              setCutaway(next)
            }}
            className="flex flex-col items-center justify-center py-1 rounded-lg text-[#c7cfc8] active:bg-[#272c29]"
          >
            <Layers className="w-4 h-4" />
            <span>{cutaway === 'full' ? 'Full' : cutaway === 'no_roof' ? 'No Roof' : cutaway}</span>
          </button>
          <button
            onClick={() => setMobileStatsOpen((v) => !v)}
            className={`flex flex-col items-center justify-center py-1 rounded-lg ${
              mobileStatsOpen ? 'text-[#e3b581] font-semibold bg-[#272c29]' : 'text-[#a5aea7]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{m.house_total_m2.toFixed(0)} m²</span>
          </button>
        </nav>

        {/* Toast Notification */}
        {toast && (
          <div className="fixed top-14 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#24322a] border border-[#4c6b58] text-xs text-[#e8f5ec] shadow-xl">
            {toast}
          </div>
        )}
      </main>
      )}

      <SnapshotGalleryModal />
      <LayoutEditorModal />
      <RoofSolarPanel open={solarPanelOpen} onClose={() => setSolarPanelOpen(false)} />
    </div>
  )
}
