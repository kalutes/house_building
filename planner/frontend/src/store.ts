import { create } from 'zustand'
import type { CompiledLayout, LayoutSummary, SnapshotMeta } from './types'

export type CutawayMode = 'full' | 'no_roof' | (string & {})
export type PaneLayout = 'split' | '3d' | '2d'

export interface AiLayoutProgress {
  pass: number
  total_passes: number
  phase: string
  message: string
}

export interface AiLayoutPassLog {
  pass: number
  total_passes: number
  thoughts: string
  output: string
  events: string[]
}

export interface AiLayoutProgressEvent extends AiLayoutProgress {
  thought_delta?: string
  output_delta?: string
  event_log?: string
}

export interface CameraPose {
  pos: [number, number, number]
  target: [number, number, number]
  yaw: number
  pitch: number
  fov: number
}

interface AppState {
  layouts: LayoutSummary[]
  activeLayoutId: string
  compiled: CompiledLayout | null
  loading: boolean
  error: string | null

  // View controls
  cutaway: CutawayMode
  paneLayout: PaneLayout
  activePlanLevel: string
  selectedRoomId: string | null
  hoveredRoomId: string | null
  pointerLocked: boolean
  pointerLockToggleSeq: number
  fov: number

  // Live camera telemetry & teleport requests
  cameraPose: CameraPose
  cameraRequest: {
    seq: number
    mode?: string
    pos: [number, number, number]
    target: [number, number, number]
    fov?: number
    instant?: boolean
  } | null

  // Snapshots & AI Concept Renders + AI Layout Editor
  snapshots: SnapshotMeta[]
  galleryOpen: boolean
  layoutModalOpen: boolean
  captureTriggerSeq: number
  capturePendingLabel: string | null
  toast: string | null
  aiLayoutProgress: AiLayoutProgress | null
  aiLayoutPasses: AiLayoutPassLog[]

  // Mobile dual analog stick & vertical height controls (-1..1)
  virtualMove: { fwd: number; strafe: number; vert: number }
  virtualLook: { yaw: number; pitch: number }
  setVirtualMove: (v: Partial<{ fwd: number; strafe: number; vert: number }>) => void
  setVirtualLook: (v: { yaw: number; pitch: number }) => void

  setLayouts: (layouts: LayoutSummary[]) => void
  setActiveLayoutId: (id: string) => void
  setCompiled: (c: CompiledLayout | null) => void
  setLoading: (v: boolean) => void
  setError: (e: string | null) => void
  setCutaway: (c: CutawayMode) => void
  setPaneLayout: (p: PaneLayout) => void
  setActivePlanLevel: (lvl: string) => void
  setSelectedRoomId: (id: string | null) => void
  setHoveredRoomId: (id: string | null) => void
  setPointerLocked: (v: boolean) => void
  togglePointerLock: () => void
  setFov: (fov: number) => void
  setCameraPose: (pose: CameraPose) => void
  requestCamera: (req: {
    mode?: string
    pos: [number, number, number]
    target: [number, number, number]
    fov?: number
    instant?: boolean
  }) => void
  setSnapshots: (snaps: SnapshotMeta[]) => void
  setGalleryOpen: (v: boolean) => void
  setLayoutModalOpen: (v: boolean) => void
  triggerCapture: (label?: string) => void
  showToast: (msg: string | null) => void
  setAiLayoutProgress: (p: AiLayoutProgress | null) => void
  appendAiLayoutProgress: (ev: AiLayoutProgressEvent) => void
  resetAiLayoutStream: () => void
}

export function poseFromPosTarget(
  pos: [number, number, number],
  target: [number, number, number],
  fov = 65
): CameraPose {
  const dx = target[0] - pos[0]
  const dy = target[1] - pos[1]
  const dz = target[2] - pos[2]
  const horiz = Math.hypot(dx, dz)
  const yaw = Math.atan2(-dx, -dz)
  const pitch = Math.max(-1.25, Math.min(1.25, Math.atan2(dy, Math.max(horiz, 1e-4))))
  return { pos, target, yaw, pitch, fov }
}

export const useStore = create<AppState>((set) => ({
  layouts: [],
  activeLayoutId: 'u_courtyard_188m2',
  compiled: null,
  loading: true,
  error: null,

  cutaway: 'full',
  paneLayout: typeof window !== 'undefined' && window.innerWidth < 1024 ? '3d' : 'split',
  activePlanLevel: '1F',
  selectedRoomId: null,
  hoveredRoomId: null,
  pointerLocked: false,
  pointerLockToggleSeq: 0,
  fov: (() => {
    if (typeof window === 'undefined') return 82
    const saved = Number(localStorage.getItem('house_studio_fov'))
    return Number.isFinite(saved) && saved >= 50 && saved <= 115 ? saved : 82
  })(),
  virtualMove: { fwd: 0, strafe: 0, vert: 0 },
  virtualLook: { yaw: 0, pitch: 0 },

  cameraPose: poseFromPosTarget([3.2, 1.58, 8.8], [6.8, 1.4, 8.2], 68),
  cameraRequest: null,

  snapshots: [],
  galleryOpen: false,
  layoutModalOpen: false,
  captureTriggerSeq: 0,
  capturePendingLabel: null,
  toast: null,
  aiLayoutProgress: null,
  aiLayoutPasses: [],

  setLayouts: (layouts) => set({ layouts }),
  setActiveLayoutId: (activeLayoutId) => set({ activeLayoutId }),
  setCompiled: (compiled) => set({ compiled }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  setCutaway: (cutaway) => set({ cutaway }),
  setPaneLayout: (paneLayout) => set({ paneLayout }),
  setActivePlanLevel: (activePlanLevel) => set({ activePlanLevel }),
  setSelectedRoomId: (selectedRoomId) => set({ selectedRoomId }),
  setHoveredRoomId: (hoveredRoomId) => set({ hoveredRoomId }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  togglePointerLock: () => set((s) => ({ pointerLockToggleSeq: s.pointerLockToggleSeq + 1 })),
  setFov: (fov) => {
    const clamped = Math.max(50, Math.min(115, Math.round(fov)))
    if (typeof window !== 'undefined') {
      localStorage.setItem('house_studio_fov', String(clamped))
    }
    set({ fov: clamped })
  },
  setVirtualMove: (partial) =>
    set((s) => ({ virtualMove: { ...s.virtualMove, ...partial } })),
  setVirtualLook: (virtualLook) => set({ virtualLook }),
  setCameraPose: (cameraPose) => set({ cameraPose }),
  requestCamera: (req) =>
    set((s) => ({
      cameraRequest: { ...req, seq: (s.cameraRequest?.seq ?? 0) + 1 },
    })),
  setSnapshots: (snapshots) => set({ snapshots }),
  setGalleryOpen: (galleryOpen) => set({ galleryOpen }),
  setLayoutModalOpen: (layoutModalOpen) => set({ layoutModalOpen }),
  triggerCapture: (label) =>
    set((s) => ({
      captureTriggerSeq: s.captureTriggerSeq + 1,
      capturePendingLabel: label ?? null,
    })),
  showToast: (toast) => set({ toast }),
  setAiLayoutProgress: (aiLayoutProgress) => set({ aiLayoutProgress }),
  appendAiLayoutProgress: (ev) =>
    set((s) => {
      const progress: AiLayoutProgress = {
        pass: ev.pass,
        total_passes: ev.total_passes,
        phase: ev.phase,
        message: ev.message,
      }
      const hasContent = Boolean(ev.thought_delta || ev.output_delta || ev.event_log)
      if (!hasContent) {
        return { aiLayoutProgress: progress }
      }
      const next = [...s.aiLayoutPasses]
      const idx = next.findIndex((entry) => entry.pass === ev.pass)
      if (idx === -1) {
        next.push({
          pass: ev.pass,
          total_passes: ev.total_passes,
          thoughts: ev.thought_delta || '',
          output: ev.output_delta || '',
          events: ev.event_log ? [ev.event_log] : [],
        })
      } else {
        const cur = next[idx]
        next[idx] = {
          ...cur,
          total_passes: ev.total_passes,
          thoughts: ev.thought_delta ? cur.thoughts + ev.thought_delta : cur.thoughts,
          output: ev.output_delta ? cur.output + ev.output_delta : cur.output,
          events: ev.event_log ? [...cur.events, ev.event_log] : cur.events,
        }
      }
      return { aiLayoutProgress: progress, aiLayoutPasses: next }
    }),
  resetAiLayoutStream: () => set({ aiLayoutPasses: [] }),
}))
