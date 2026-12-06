import React, { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { fetchCompiledLayout, fetchLayouts } from '../api'
import { useStore, type CutawayMode } from '../store'
import { Scene3D } from './Scene3D'
import { Controls3D } from './Controls3D'
import { Plan2D } from './Plan2D'

function parseTriple(val: string | null): [number, number, number] | null {
  if (!val) return null
  const parts = val.split(',').map(Number)
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  return [parts[0], parts[1], parts[2]]
}

export const HeadlessRenderView: React.FC<{ params: URLSearchParams }> = ({ params }) => {
  const mode = (params.get('mode') || '3d') as '3d' | '2d'
  const level = params.get('level') || '1F'
  const urlLayout = params.get('layout')
  const urlCutaway = (params.get('cutaway') as CutawayMode | null) || 'full'

  const compiled = useStore((s) => s.compiled)
  const setCompiled = useStore((s) => s.setCompiled)
  const setCutaway = useStore((s) => s.setCutaway)
  const requestCamera = useStore((s) => s.requestCamera)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    setCutaway(urlCutaway)
    async function boot() {
      const list = await fetchLayouts()
      const targetId =
        urlLayout && list.some((l) => l.id === urlLayout)
          ? urlLayout
          : list[0]?.id || 'u_courtyard_188m2'
      const c = await fetchCompiledLayout(targetId)
      if (cancelled) return
      setCompiled(c)
      const camName = params.get('camera')
      const pos = parseTriple(params.get('pos'))
      const target = parseTriple(params.get('target'))
      const fov = Number(params.get('fov')) || 62
      if (pos && target) {
        requestCamera({ pos, target, fov, instant: true })
      } else if (camName) {
        const bm = c.spec.cameras.find((b) => b.id === camName || b.name === camName)
        if (bm) requestCamera({ pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
      } else if (c.spec.cameras[0]) {
        const bm = c.spec.cameras[0]
        requestCamera({ pos: bm.pos, target: bm.target, fov: bm.fov, instant: true })
      }
      setReady(true)
      if (mode === '2d') {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.__RENDER_READY__ = true
          })
        })
      }
    }
    boot()
    return () => {
      cancelled = true
    }
  }, [])

  if (!ready || !compiled) {
    return <div className="w-screen h-screen bg-[#161716]" />
  }

  if (mode === '2d') {
    return (
      <div className="w-screen h-screen bg-[#f5f1e8]">
        <Plan2D compiled={compiled} headless forcedLevel={level} />
      </div>
    )
  }

  return (
    <div className="w-screen h-screen bg-[#dbe6ef]">
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        camera={{ position: [3.2, 1.58, 8.8], fov: 65, near: 0.08, far: 180 }}
      >
        <Scene3D compiled={compiled} cutaway={urlCutaway} selectedRoomId={null} />
        <Controls3D isHeadlessRender />
      </Canvas>
    </div>
  )
}

export default HeadlessRenderView
