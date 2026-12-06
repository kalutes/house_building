import React, { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Canvas } from '@react-three/fiber'
import {
  ArrowLeft,
  Camera,
  Crosshair,
  Gamepad2,
  Layers,
  Sparkles,
} from 'lucide-react'
import { fetchCompiledLayout, fetchSnapshots } from '../api'
import { useStore, type CutawayMode } from '../store'
import { Scene3D } from '../components/Scene3D'
import { Controls3D } from '../components/Controls3D'
import { DualStickControls } from '../components/DualStickControls'

function parseTriple(val: string | null): [number, number, number] | null {
  if (!val) return null
  const parts = val.split(',').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  return [parts[0], parts[1], parts[2]]
}

export const Viewer3DPage: React.FC = () => {
  const { layoutId } = useParams<{ layoutId: string }>()
  const [searchParams] = useSearchParams()

  const compiled = useStore((s) => s.compiled)
  const setCompiled = useStore((s) => s.setCompiled)
  const setActiveLayoutId = useStore((s) => s.setActiveLayoutId)
  const snapshots = useStore((s) => s.snapshots)
  const setSnapshots = useStore((s) => s.setSnapshots)
  const cutaway = useStore((s) => s.cutaway)
  const setCutaway = useStore((s) => s.setCutaway)
  const pointerLocked = useStore((s) => s.pointerLocked)
  const togglePointerLock = useStore((s) => s.togglePointerLock)
  const requestCamera = useStore((s) => s.requestCamera)
  const triggerCapture = useStore((s) => s.triggerCapture)
  const toast = useStore((s) => s.toast)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isTouchDevice = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0),
    []
  )
  const [showSticks, setShowSticks] = useState(isTouchDevice)

  // Load layout if navigating directly to /layouts/:id/3d
  useEffect(() => {
    if (!layoutId) return
    let cancelled = false
    setActiveLayoutId(layoutId)

    async function load() {
      const alreadyLoaded = compiled && compiled.spec.id === layoutId
      if (!alreadyLoaded) setLoading(true)
      try {
        const [c, snaps] = await Promise.all([
          alreadyLoaded ? Promise.resolve(compiled) : fetchCompiledLayout(layoutId!),
          fetchSnapshots(layoutId!),
        ])
        if (cancelled) return
        setCompiled(c)
        setSnapshots(snaps)

        // Apply URL camera override (e.g. "Jump to Room in 3D" or "Inspect Solar Roof in 3D")
        const pos = parseTriple(searchParams.get('pos'))
        const target = parseTriple(searchParams.get('target'))
        const camId = searchParams.get('camera')
        const urlCutaway = searchParams.get('cutaway')
        if (urlCutaway) setCutaway(urlCutaway)

        if (pos && target) {
          requestCamera({ pos, target, fov: Number(searchParams.get('fov')) || 68, instant: true })
        } else if (camId) {
          const bm = c.spec.cameras.find((b) => b.id === camId || b.name === camId)
          if (bm) requestCamera({ pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
        } else if (c.spec.cameras[0]) {
          const bm = c.spec.cameras[0]
          requestCamera({ pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
        }
        setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
      // Reset sticks when leaving 3D viewer
      useStore.getState().setVirtualMove({ fwd: 0, strafe: 0, vert: 0 })
      useStore.getState().setVirtualLook({ yaw: 0, pitch: 0 })
    }
  }, [layoutId])

  if (loading || !compiled || compiled.spec.id !== layoutId) {
    return (
      <div className="fixed inset-0 h-[100dvh] flex items-center justify-center bg-[#161716] text-[#e8e3d9] text-sm">
        {error ? (
          <div className="p-5 rounded-xl bg-red-950/60 border border-red-800/60 text-red-200 max-w-md space-y-3">
            <div>{error}</div>
            <Link
              to="/"
              className="inline-block px-3 py-1.5 rounded-lg bg-[#2a2f2c] text-[#f3efe8] text-xs"
            >
              ← Back to Layouts
            </Link>
          </div>
        ) : (
          'Loading 3D Architectural Viewer…'
        )}
      </div>
    )
  }

  const cutawayOrder: [CutawayMode, string][] = [
    ['full', 'Full'],
    ['no_roof', 'No Roof'],
    ...compiled.levels.map((l) => [l.id, l.id] as [CutawayMode, string]),
  ]

  return (
    <div className="fixed inset-0 w-full h-[100dvh] flex flex-col overflow-hidden bg-[#161716] text-[#f3efe8]">
      {/* Minimal Dedicated 3D Top Bar */}
      <header className="min-h-12 py-1 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] flex items-center justify-between gap-2 bg-[#1a1d1c]/95 border-b border-[#2c312e] shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to={`/layouts/${encodeURIComponent(compiled.spec.id)}`}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#252927] hover:bg-[#313734] border border-[#38403c] text-xs font-medium text-[#f2ece3] shrink-0 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span>2D Plan</span>
          </Link>
          <span className="hidden sm:inline text-xs font-semibold text-[#e6dfd4] truncate">
            {compiled.spec.title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Desktop cutaway pills */}
          <div className="hidden md:flex items-center bg-[#232725] rounded-lg p-0.5 border border-[#343a36] text-[11px]">
            <Layers className="w-3.5 h-3.5 mx-1.5 text-[#9ca49d]" />
            {cutawayOrder.map(([val, lbl]) => (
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

          {/* Mobile compact cutaway cycle button */}
          <button
            onClick={() => {
              const ids = cutawayOrder.map(([v]) => v)
              const next = ids[(ids.indexOf(cutaway) + 1) % ids.length]
              setCutaway(next)
            }}
            className="md:hidden flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#252927] border border-[#38403c] text-xs text-[#e8e1d7]"
            title="Cycle cutaway floor"
          >
            <Layers className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span>{cutaway === 'full' ? 'Full' : cutaway === 'no_roof' ? 'No Roof' : cutaway}</span>
          </button>

          {/* Toggle Dual Analog Sticks (auto-on for touchscreens, toggleable anywhere) */}
          <button
            onClick={() => setShowSticks((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
              showSticks
                ? 'bg-[#c89662]/20 text-[#f1cfa4] border-[#c89662]/50'
                : 'bg-[#252927] text-[#a7b0a9] border-[#38403c] hover:text-white'
            }`}
            title="Toggle dual analog touch sticks"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
          </button>

          {/* Lock Mouse (desktop pointer devices) */}
          {!isTouchDevice && (
            <button
              onClick={togglePointerLock}
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
                pointerLocked
                  ? 'bg-[#c89662] text-[#171918] border-[#d8a976] font-semibold'
                  : 'bg-[#252927] text-[#c4cbc5] hover:text-white border-[#38403c]'
              }`}
              title="Lock cursor for captive look (F / ESC)"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{pointerLocked ? 'Locked' : 'Lock Mouse'}</span>
            </button>
          )}

          {/* Capture Snapshot for Gemini Concept Render */}
          <button
            onClick={() => triggerCapture()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2d3e34] hover:bg-[#384e41] text-xs font-medium text-[#e4f0e7] border border-[#455e50] cursor-pointer transition"
            title="Capture 3D angle for Gemini photorealistic render"
          >
            <Camera className="w-3.5 h-3.5 text-[#d8a46f]" />
            <span className="hidden sm:inline">Capture</span>
          </button>

          <Link
            to={`/layouts/${encodeURIComponent(compiled.spec.id)}/gallery`}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#252927] hover:bg-[#313734] text-xs text-[#ecd6bc] border border-[#38403c] transition"
            title="Open Snapshots & Concept Renders"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d8a46f]" />
            {snapshots.length > 0 && (
              <span className="px-1.5 rounded-full bg-[#c89662] text-[#171918] text-[10px] font-bold">
                {snapshots.length}
              </span>
            )}
          </Link>
        </div>
      </header>

      {/* Fullscreen 3D Canvas */}
      <div className="flex-1 relative touch-none overflow-hidden">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          camera={{ position: [3.2, 1.58, 8.8], fov: 65, near: 0.08, far: 180 }}
        >
          <Scene3D compiled={compiled} cutaway={cutaway} selectedRoomId={null} />
          <Controls3D />
        </Canvas>

        {/* Dual Analog Sticks + Dedicated Up/Down Height Controls */}
        {showSticks && <DualStickControls levels={compiled.levels} />}

        {/* Bottom Camera Bookmarks + Desktop Key Hint */}
        {compiled.spec.cameras.length > 0 && (
          <div className="absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] right-[max(0.5rem,env(safe-area-inset-right))] flex items-center justify-between gap-2 pointer-events-none z-20">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pointer-events-auto pb-0.5">
              {compiled.spec.cameras.map((cam) => (
                <button
                  key={cam.id}
                  onClick={() =>
                    requestCamera({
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

            {!isTouchDevice && (
              <div className="hidden lg:block px-2.5 py-1 rounded-full bg-[#191c1a]/75 text-[11px] text-[#c8cfc9] border border-[#343a36] backdrop-blur-sm shrink-0">
                {pointerLocked
                  ? 'Mouse Locked (ESC release) · WASD move · Space up · Shift down'
                  : 'WASD move · Space up · Shift down · Hold mouse to look · F lock'}
              </div>
            )}
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="fixed top-14 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#24322a] border border-[#4c6b58] text-xs text-[#e8f5ec] shadow-xl flex items-center gap-3">
            <span>{toast}</span>
            <Link
              to={`/layouts/${encodeURIComponent(compiled.spec.id)}/gallery`}
              className="underline font-semibold text-[#e7c496] shrink-0"
            >
              Gallery →
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

export default Viewer3DPage
