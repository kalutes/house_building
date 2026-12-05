export interface RectBox {
  x: number
  y: number
  w: number
  d: number
}

export interface PlotSpec {
  x_min: number
  y_min: number
  width: number
  depth: number
  road_side: 'north' | 'south' | 'east' | 'west'
  bcr_limit_pct: number
  far_limit_pct: number
  driveway?: RectBox | null
  entry_walk?: RectBox | null
  fence_height: number
}

export interface WallOpeningCut {
  id: string
  kind: 'door' | 'sliding_door' | 'sliding_glass' | 'window' | 'garage_door' | 'opening'
  t_start: number
  t_end: number
  sill: number
  height: number
  swing: 'left' | 'right' | 'none'
}

export interface DerivedWall {
  id: string
  level_id: string
  x1: number
  y1: number
  x2: number
  y2: number
  length: number
  thickness: number
  height: number
  kind: 'exterior' | 'interior' | 'fire'
  exterior_material: 'cedar' | 'charcoal' | 'plaster'
  nx: number
  ny: number
  openings: WallOpeningCut[]
}

export interface DerivedRoom {
  id: string
  level_id: string
  name: string
  kind: string
  polygon: [number, number][]
  area_m2: number
  centroid: [number, number]
  bounds: [number, number, number, number]
  enclosed: boolean
  floor_material: string
  floor_elevation?: number
  open_to_below: boolean
  railing_edges: string[]
  railing_style?: 'glass' | 'wood_slats'
  notes: string
}

export interface FurnitureSpec {
  id: string
  preset: string
  x: number
  y: number
  w: number
  d: number
  h?: number | null
  rot: number
  elevation: number
  label?: string | null
  color?: string | null
}

export interface LevelGeometry {
  id: string
  name: string
  elevation: number
  height: number
  slab_thickness: number
  is_loft?: boolean
  rooms: DerivedRoom[]
  walls: DerivedWall[]
  furniture: FurnitureSpec[]
}

export interface RoofSlab {
  id: string
  elevation: number
  thickness: number
  polygon: [number, number][]
  holes: [number, number][][]
  material: string
}

export interface CameraBookmark {
  id: string
  name: string
  mode: 'walk' | 'orbit'
  pos: [number, number, number]
  target: [number, number, number]
  level: string
  fov: number
}

export interface LayoutMetrics {
  house_1f_m2: number
  house_2f_m2: number
  house_total_m2: number
  loft_m2?: number
  garage_m2: number
  enclosed_total_m2: number
  deck_m2: number
  balcony_m2: number
  courtyard_m2: number
  plot_m2: number
  footprint_m2: number
  bcr_pct: number
  bcr_limit_pct: number
  bcr_ok: boolean
  far_countable_m2: number
  far_pct: number
  far_limit_pct: number
  far_ok: boolean
  garage_far_exempt_m2: number
  warnings: string[]
}

export interface LayoutSpec {
  id: string
  title: string
  description: string
  courtyard_rect?: RectBox | null
  plot: PlotSpec
  cameras: CameraBookmark[]
  sun: { month: number; hour: number }
}

export interface CompiledLayout {
  spec: LayoutSpec
  levels: LevelGeometry[]
  roofs: RoofSlab[]
  metrics: LayoutMetrics
}

export interface LayoutSummary {
  id: string
  title: string
  description?: string
  house_total_m2?: number
  garage_m2?: number
  plot_m2?: number
  bcr_pct?: number
  bcr_limit_pct?: number
}

export interface ConceptRender {
  id: string
  created_at: string
  image_url: string
  prompt: string
  notes: string
}

export interface SnapshotMeta {
  id: string
  layout_id: string
  created_at: string
  label: string
  camera: {
    mode: string
    pos: [number, number, number]
    target: [number, number, number]
    yaw?: number
    pitch?: number
    fov?: number
    cutaway?: string
  }
  snapshot_url: string
  concept_renders: ConceptRender[]
}

export interface BilingualText {
  en: string
  ja: string
}

export type PriorityKey = 'required' | 'preferred' | 'target' | 'optional'

export interface SpecRequirement {
  id: string
  name: BilingualText
  spec: BilingualText
  priority: PriorityKey
}

export interface SpecSection {
  id: string
  title: BilingualText
  intro?: BilingualText | null
  requirements: SpecRequirement[]
}

export interface SpecNote {
  title?: BilingualText | null
  body: BilingualText
}

export interface ApplianceAlternative {
  model: string
  price: string
  note: string
}

export interface ApplianceCandidate {
  category: string
  model: string
  price: string
  power: string
  dimensions: string
  status: string
  assessment: string
  alternatives?: ApplianceAlternative[]
  links?: Array<{ label: string; url: string }>
}

export interface ApplianceResearch {
  date: string
  summary: string
  shortlist: ApplianceCandidate[]
  aeg_note?: string
  builder_checklist?: string[]
}

export interface SpecDoc {
  slug: string
  order: number
  group: 'core' | 'systems'
  group_label: BilingualText
  label: BilingualText
  title: BilingualText
  file_path: string
  counts: {
    total: number
    required: number
    preferred: number
    target: number
    optional: number
  }
  meta?: Array<{ label: BilingualText; value: BilingualText }>
  sections: SpecSection[]
  notes?: SpecNote[]
  research?: ApplianceResearch
}
