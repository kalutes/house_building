import * as THREE from 'three'

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  draw(ctx, w, h)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

// Seeded deterministic RNG so textures never flicker across reloads
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface MaterialPalette {
  oak: THREE.MeshStandardMaterial
  cherry: THREE.MeshStandardMaterial
  hinoki: THREE.MeshStandardMaterial
  tatami: THREE.MeshStandardMaterial
  cedar: THREE.MeshStandardMaterial
  cedarDeck: THREE.MeshStandardMaterial
  charcoal: THREE.MeshStandardMaterial
  exteriorPlaster: THREE.MeshStandardMaterial
  plaster: THREE.MeshStandardMaterial
  tile: THREE.MeshStandardMaterial
  stone: THREE.MeshStandardMaterial
  concrete: THREE.MeshStandardMaterial
  grass: THREE.MeshStandardMaterial
  slateRoof: THREE.MeshStandardMaterial
  soffitWood: THREE.MeshStandardMaterial
  solarPanel: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  frameDark: THREE.MeshStandardMaterial
  woodDoor: THREE.MeshStandardMaterial
}

let cached: MaterialPalette | null = null

export function getMaterialPalette(): MaterialPalette {
  if (cached) return cached

  // 1. Warm Japanese Oak Flooring (natural wide planks)
  const oakTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(101)
      ctx.fillStyle = '#c8a377'
      ctx.fillRect(0, 0, w, h)
      const planks = 8
      const ph = h / planks
      const tones = ['#cfa97c', '#c59e70', '#d5b389', '#be9567', '#cca578']
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)]
        ctx.fillRect(0, i * ph, w, ph)
        // Subtle wood grain
        for (let g = 0; g < 18; g++) {
          ctx.strokeStyle = rand() > 0.5 ? 'rgba(130, 88, 46, 0.09)' : 'rgba(255, 238, 210, 0.08)'
          ctx.lineWidth = 1 + rand() * 1.5
          ctx.beginPath()
          const gy = i * ph + rand() * ph
          ctx.moveTo(0, gy)
          ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 4, w * 0.66, gy + (rand() - 0.5) * 4, w, gy)
          ctx.stroke()
        }
        // Plank horizontal seam
        ctx.fillStyle = 'rgba(85, 58, 34, 0.25)'
        ctx.fillRect(0, i * ph, w, 1.5)
        // Staggered butt joint
        const bx = ((i * 173 + 90) % (w - 80)) + 40
        ctx.fillRect(bx, i * ph, 1.5, ph)
      }
    },
    0.55,
    0.55
  )

  // 2. Vertical Japanese Cedar Siding (板張り) for courtyard walls
  const cedarTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(202)
      const boards = 12
      const bw = w / boards
      const tones = ['#9d6d45', '#a9774d', '#91633d', '#b28157', '#996a43']
      for (let i = 0; i < boards; i++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)]
        ctx.fillRect(i * bw, 0, bw, h)
        for (let g = 0; g < 14; g++) {
          ctx.strokeStyle = rand() > 0.5 ? 'rgba(65, 38, 18, 0.12)' : 'rgba(235, 195, 150, 0.09)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          const gx = i * bw + rand() * bw
          ctx.moveTo(gx, 0)
          ctx.lineTo(gx + (rand() - 0.5) * 3, h)
          ctx.stroke()
        }
        // Deep crisp vertical shadow groove
        ctx.fillStyle = 'rgba(42, 26, 14, 0.42)'
        ctx.fillRect(i * bw, 0, 2.5, h)
      }
    },
    0.5,
    0.5
  )

  // 3. Timber Deck Planks
  const deckTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(303)
      const boards = 10
      const bh = h / boards
      const tones = ['#9d714a', '#a77b52', '#946943', '#ad8158']
      for (let i = 0; i < boards; i++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)]
        ctx.fillRect(0, i * bh, w, bh - 3)
        ctx.fillStyle = '#3b2b1d'
        ctx.fillRect(0, (i + 1) * bh - 3, w, 3)
      }
    },
    0.6,
    0.6
  )

  // 4. Matte Charcoal / Galvalume Siding
  const charcoalTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#3a403d'
      ctx.fillRect(0, 0, w, h)
      const ribs = 8
      const rw = w / ribs
      for (let i = 0; i < ribs; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.035)'
        ctx.fillRect(i * rw, 0, 2, h)
        ctx.fillStyle = 'rgba(0,0,0,0.16)'
        ctx.fillRect(i * rw + 2, 0, 2, h)
      }
    },
    0.7,
    0.7
  )

  // 5. Warm Natural Plaster
  const plasterTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(404)
      ctx.fillStyle = '#f3eee4'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(180,168,150,0.08)' : 'rgba(255,255,255,0.12)'
        ctx.fillRect(rand() * w, rand() * h, 2, 2)
      }
    },
    1,
    1
  )

  // 6. Soft Architectural Tiles
  const tileTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#dedad2'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = 'rgba(110,108,102,0.28)'
      ctx.lineWidth = 2
      const step = 64
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
    },
    0.8,
    0.8
  )

  // 7. Garden Grass
  const grassTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(505)
      ctx.fillStyle = '#7e9968'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(95,122,72,0.35)' : 'rgba(155,178,125,0.28)'
        ctx.fillRect(rand() * w, rand() * h, 3, 3)
      }
    },
    0.35,
    0.35
  )

  // 8. Black Cherry Wide-Plank Flooring (1F warm reddish-amber timber)
  const cherryTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(606)
      ctx.fillStyle = '#a86e4b'
      ctx.fillRect(0, 0, w, h)
      const planks = 8
      const ph = h / planks
      const tones = ['#ae734f', '#a16745', '#b87d58', '#985e3d', '#ab704c']
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)]
        ctx.fillRect(0, i * ph, w, ph)
        for (let g = 0; g < 18; g++) {
          ctx.strokeStyle = rand() > 0.5 ? 'rgba(72, 32, 16, 0.12)' : 'rgba(245, 200, 165, 0.09)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          const gy = i * ph + rand() * ph
          ctx.moveTo(0, gy)
          ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 4, w * 0.66, gy + (rand() - 0.5) * 4, w, gy)
          ctx.stroke()
        }
        ctx.fillStyle = 'rgba(62, 34, 18, 0.28)'
        ctx.fillRect(0, i * ph, w, 1.5)
        const bx = ((i * 197 + 70) % (w - 80)) + 40
        ctx.fillRect(bx, i * ph, 1.5, ph)
      }
    },
    0.55,
    0.55
  )

  // 9. Japanese Hinoki Cypress Flooring (2F & Loft pale creamy natural wood)
  const hinokiTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(707)
      ctx.fillStyle = '#dfc39b'
      ctx.fillRect(0, 0, w, h)
      const planks = 9
      const ph = h / planks
      const tones = ['#e4caa4', '#d9bc92', '#e8d0ac', '#d4b68c', '#e0c59d']
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = tones[Math.floor(rand() * tones.length)]
        ctx.fillRect(0, i * ph, w, ph)
        for (let g = 0; g < 14; g++) {
          ctx.strokeStyle = rand() > 0.5 ? 'rgba(155, 118, 72, 0.08)' : 'rgba(255, 248, 232, 0.12)'
          ctx.lineWidth = 1
          ctx.beginPath()
          const gy = i * ph + rand() * ph
          ctx.moveTo(0, gy)
          ctx.lineTo(w, gy + (rand() - 0.5) * 2)
          ctx.stroke()
        }
        ctx.fillStyle = 'rgba(135, 102, 64, 0.22)'
        ctx.fillRect(0, i * ph, w, 1.2)
      }
    },
    0.55,
    0.55
  )

  // 10. Woven Japanese Igusa Tatami Mats (畳)
  const tatamiTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = mulberry32(808)
      ctx.fillStyle = '#c8c499'
      ctx.fillRect(0, 0, w, h)
      // Fine woven rush ribs
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(145, 148, 104, 0.22)' : 'rgba(225, 222, 185, 0.2)'
        ctx.fillRect(0, y, w, 1.5)
      }
      // Subtle mat panel border (rimless / soft modern Ryukyu-style heri)
      ctx.strokeStyle = 'rgba(110, 112, 82, 0.45)'
      ctx.lineWidth = 5
      ctx.strokeRect(2, 2, w - 4, h - 4)
    },
    1.1,
    1.1
  )

  // 11. Hand-troweled Matte Jolypate Exterior Plaster (ジョリパット仕上げ)
  const extPlasterTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(909)
      ctx.fillStyle = '#cfc9be'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(120,114,104,0.1)' : 'rgba(248,244,236,0.14)'
        ctx.fillRect(rand() * w, rand() * h, 3, 2)
      }
    },
    0.85,
    0.85
  )

  // 12. Sleek All-Black Monocrystalline Solar PV Module
  const solarTex = makeCanvasTexture(
    256,
    384,
    (ctx, w, h) => {
      ctx.fillStyle = '#141c2b'
      ctx.fillRect(0, 0, w, h)
      // Subtle monocrystalline cell grid (6 x 10 half-cut cells)
      ctx.strokeStyle = 'rgba(130, 165, 210, 0.28)'
      ctx.lineWidth = 1.5
      for (let i = 1; i < 6; i++) {
        const x = (w / 6) * i
        ctx.beginPath()
        ctx.moveTo(x, 6)
        ctx.lineTo(x, h - 6)
        ctx.stroke()
      }
      for (let j = 1; j < 10; j++) {
        const y = (h / 10) * j
        ctx.beginPath()
        ctx.moveTo(6, y)
        ctx.lineTo(w - 6, y)
        ctx.stroke()
      }
      // Subtle center busbar split
      ctx.fillStyle = 'rgba(170, 195, 225, 0.35)'
      ctx.fillRect(4, h / 2 - 1.5, w - 8, 3)
      // Crisp anodized dark aluminum module frame
      ctx.strokeStyle = '#333b44'
      ctx.lineWidth = 10
      ctx.strokeRect(5, 5, w - 10, h - 10)
    },
    1,
    1
  )

  cached = {
    oak: new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.62, metalness: 0.02 }),
    cherry: new THREE.MeshStandardMaterial({ map: cherryTex, roughness: 0.58, metalness: 0.02 }),
    hinoki: new THREE.MeshStandardMaterial({ map: hinokiTex, roughness: 0.66, metalness: 0.01 }),
    tatami: new THREE.MeshStandardMaterial({ map: tatamiTex, roughness: 0.9, metalness: 0.0 }),
    cedar: new THREE.MeshStandardMaterial({ map: cedarTex, roughness: 0.78, metalness: 0.02 }),
    cedarDeck: new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.82, metalness: 0.0 }),
    charcoal: new THREE.MeshStandardMaterial({ map: charcoalTex, roughness: 0.68, metalness: 0.12 }),
    exteriorPlaster: new THREE.MeshStandardMaterial({ map: extPlasterTex, roughness: 0.88, metalness: 0.0 }),
    plaster: new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.9, metalness: 0.0 }),
    tile: new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.55, metalness: 0.04 }),
    stone: new THREE.MeshStandardMaterial({ color: '#c4beb3', roughness: 0.82, metalness: 0.02 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#b7b5ae', roughness: 0.88, metalness: 0.02 }),
    grass: new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95, metalness: 0.0 }),
    slateRoof: new THREE.MeshStandardMaterial({ color: '#424744', roughness: 0.72, metalness: 0.16 }),
    soffitWood: new THREE.MeshStandardMaterial({ color: '#b88b5e', roughness: 0.78, metalness: 0.0 }),
    solarPanel: new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.22, metalness: 0.32 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#dceef5',
      transparent: true,
      opacity: 0.3,
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.15,
      depthWrite: false,
    }),
    frameDark: new THREE.MeshStandardMaterial({ color: '#2b2e2c', roughness: 0.42, metalness: 0.35 }),
    woodDoor: new THREE.MeshStandardMaterial({ color: '#b5885c', roughness: 0.68, metalness: 0.02 }),
  }
  return cached
}
