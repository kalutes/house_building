import type {
  CompiledLayout,
  LayoutSummary,
  RoofConfig,
  SnapshotMeta,
  SolarConfig,
  SpecDoc,
} from './types'

export async function fetchDocs(): Promise<SpecDoc[]> {
  const res = await fetch('/api/docs')
  if (!res.ok) throw new Error('Failed to load docs')
  return res.json()
}

export async function fetchLayouts(): Promise<LayoutSummary[]> {
  const res = await fetch('/api/layouts')
  if (!res.ok) throw new Error('Failed to load layouts')
  return res.json()
}

export async function fetchCompiledLayout(id: string): Promise<CompiledLayout> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(id)}`)
  if (!res.ok) throw new Error(`Failed to load layout ${id}`)
  return res.json()
}

export async function fetchSnapshots(layoutId?: string): Promise<SnapshotMeta[]> {
  const q = layoutId ? `?layout_id=${encodeURIComponent(layoutId)}` : ''
  const res = await fetch(`/api/snapshots${q}`)
  if (!res.ok) throw new Error('Failed to load snapshots')
  return res.json()
}

export async function postSnapshot(payload: {
  layout_id: string
  label: string
  image_data_url: string
  camera: Record<string, unknown>
}): Promise<SnapshotMeta> {
  const res = await fetch('/api/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error('Failed to save snapshot')
  return res.json()
}

export interface AiRenderStatus {
  configured: boolean
  default_model: string | null
  models: Array<{ id: string; label: string; display_name?: string }>
  default_text_model: string | null
  text_models: Array<{ id: string; label: string; display_name?: string }>
  error?: string | null
}

export async function fetchAiStatus(refresh = false): Promise<AiRenderStatus> {
  const res = await fetch(`/api/ai/status${refresh ? '?refresh=true' : ''}`)
  if (!res.ok) throw new Error('Failed to check AI render status')
  return res.json()
}

export interface AiLayoutEditResponse {
  id: string
  source_layout_id: string
  model: string
  attempts: number
  summary: string
  source_metrics: CompiledLayout['metrics']
  metrics: CompiledLayout['metrics']
  compiled: CompiledLayout
}

export async function requestAiLayoutEdit(
  sourceLayoutId: string,
  payload: {
    instruction: string
    new_title?: string
    model?: string
    thinking_level?: 'LOW' | 'MEDIUM' | 'HIGH'
    max_retries?: number
  }
): Promise<AiLayoutEditResponse> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(sourceLayoutId)}/ai-edit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    let detail = 'AI layout generation failed'
    try {
      const err = await res.json()
      if (err?.detail) detail = String(err.detail)
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail)
  }
  return res.json()
}

export async function simulateRoofSolar(
  layoutId: string,
  payload: {
    roof: RoofConfig
    solar: SolarConfig
    eave_overhang?: number
    save?: boolean
  }
): Promise<CompiledLayout> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(layoutId)}/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `Simulation failed (${res.status})` }))
    throw new Error(err.detail || `Simulation failed (${res.status})`)
  }
  return res.json()
}

export async function deleteLayoutApi(layoutId: string): Promise<void> {
  const res = await fetch(`/api/layouts/${encodeURIComponent(layoutId)}`, {
    method: 'DELETE',
  })
  if (!res.ok) {
    let detail = 'Failed to delete layout'
    try {
      const err = await res.json()
      if (err?.detail) detail = String(err.detail)
    } catch {
      // ignore
    }
    throw new Error(detail)
  }
}

export async function requestAiRender(
  snapshotId: string,
  payload: { style_notes?: string; model?: string }
): Promise<SnapshotMeta> {
  const res = await fetch(`/api/snapshots/${encodeURIComponent(snapshotId)}/render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    let detail = 'AI render failed'
    try {
      const err = await res.json()
      if (err?.detail) detail = String(err.detail)
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail)
  }
  return res.json()
}
