import { create } from 'zustand'
import type { CompiledLayout, LayoutSummary, SnapshotMeta } from './types'

export type NavMode = 'walk' | 'orbit'
export type CutawayMode = 'full' | 'no_roof' | '1F' | '2F'
export type PaneLayout = 'split' | '3d' | '2d'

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
  navMode: NavMode
  cutaway: CutawayMode
  paneLayout: PaneLayout
  activePlanLevel: string
  selectedRoomId: string | null
  hoveredRoomId: string | null
  pointerLocked: boolean

  // Live camera telemetry & teleport requests
  cameraPose: CameraPose
  cameraRequest: {
    seq: number
    mode?: NavMode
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
  aiLayoutProgress: { pass: number; total_passes: number; phase: string; message: string } | null

  // Virtual mobile D-pad movement vector (-1..1 for forward/strafe)
  virtualMove: { fwd: number; strafe: number }
  setVirtualMove: (v: { fwd: number; strafe: number }) => void

  setLayouts: (layouts: LayoutSummary[]) => void
  setActiveLayoutId: (id: string) => void
  setCompiled: (c: CompiledLayout | null) => void
  setLoading: (v: boolean) => void
  setError: (e: string | null) => void
  setNavMode: (m: NavMode) => void
  setCutaway: (c: CutawayMode) => void
  setPaneLayout: (p: PaneLayout) => void
  setActivePlanLevel: (lvl: string) => void
  setSelectedRoomId: (id: string | null) => void
  setHoveredRoomId: (id: string | null) => void
  setPointerLocked: (v: boolean) => void
  setCameraPose: (pose: CameraPose) => void
  requestCamera: (req: {
    mode?: NavMode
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
  setAiLayoutProgress: (
    p: { pass: number; total_passes: number; phase: string; message: string } | null
  ) => void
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

  navMode: 'walk',
  cutaway: 'full',
  paneLayout: typeof window !== 'undefined' && window.innerWidth < 768 ? '3d' : 'split',
  activePlanLevel: '1F',
  selectedRoomId: null,
  hoveredRoomId: null,
  pointerLocked: false,
  virtualMove: { fwd: 0, strafe: 0 },

  cameraPose: poseFromPosTarget([3.2, 1.58, 8.8], [6.8, 1.4, 8.2], 68),
  cameraRequest: null,

  snapshots: [],
  galleryOpen: false,
  layoutModalOpen: false,
  captureTriggerSeq: 0,
  capturePendingLabel: null,
  toast: null,
  aiLayoutProgress: null,

  setLayouts: (layouts) => set({ layouts }),
  setActiveLayoutId: (activeLayoutId) => set({ activeLayoutId }),
  setCompiled: (compiled) => set({ compiled }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  setNavMode: (navMode) => set({ navMode }),
  setCutaway: (cutaway) => set({ cutaway }),
  setPaneLayout: (paneLayout) => set({ paneLayout }),
  setActivePlanLevel: (activePlanLevel) => set({ activePlanLevel }),
  setSelectedRoomId: (selectedRoomId) => set({ selectedRoomId }),
  setHoveredRoomId: (hoveredRoomId) => set({ hoveredRoomId }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setVirtualMove: (virtualMove) => set({ virtualMove }),
  setCameraPose: (cameraPose) => set({ cameraPose }),
  requestCamera: (req) =>
    set((s) => ({
      navMode: req.mode ?? s.navMode,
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
}))
