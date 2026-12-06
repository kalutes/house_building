import React, { Suspense, lazy, useEffect, useMemo } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { fetchCompiledLayout, fetchLayouts, fetchSnapshots } from './api'
import { useStore } from './store'
import { LayoutsHubPage } from './pages/LayoutsHubPage'
import { LayoutWorkspaceShell } from './pages/LayoutWorkspaceShell'
import { Plan2DPage } from './pages/Plan2DPage'
import { SolarPage } from './pages/SolarPage'
import { AiEditPage } from './pages/AiEditPage'
import { GalleryPage } from './pages/GalleryPage'
import { SpecsPage } from './pages/SpecsPage'

// Lazy-load Three.js / React Three Fiber ONLY when visiting the dedicated 3D Viewer or headless render
const Viewer3DPage = lazy(() => import('./pages/Viewer3DPage'))
const HeadlessRenderView = lazy(() => import('./components/HeadlessRenderView'))

function WebSocketSync() {
  const setLayouts = useStore((s) => s.setLayouts)
  const setCompiled = useStore((s) => s.setCompiled)
  const setSnapshots = useStore((s) => s.setSnapshots)

  useEffect(() => {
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
            if (!msg.layout_id || msg.layout_id === curId) {
              if (curId && list.some((l) => l.id === curId)) {
                const c = await fetchCompiledLayout(curId)
                setCompiled(c)
              }
            }
          } else if (msg.type === 'snapshot_updated') {
            if (curId) {
              const snaps = await fetchSnapshots(curId)
              setSnapshots(snaps)
            }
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
        reconnectTimer = window.setTimeout(connect, 2500)
      }
    }

    connect()
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [setCompiled, setLayouts, setSnapshots])

  return null
}

export const App: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const isHeadless = params.get('render') === '1'

  if (isHeadless) {
    return (
      <Suspense fallback={<div className="w-screen h-screen bg-[#161716]" />}>
        <HeadlessRenderView params={params} />
      </Suspense>
    )
  }

  return (
    <BrowserRouter>
      <WebSocketSync />
      <Routes>
        <Route path="/" element={<LayoutsHubPage />} />
        <Route path="/layouts" element={<LayoutsHubPage />} />

        {/* Dedicated Fullscreen 3D Viewer (lazy-loads Three.js bundle) */}
        <Route
          path="/layouts/:layoutId/3d"
          element={
            <Suspense
              fallback={
                <div className="fixed inset-0 h-[100dvh] flex items-center justify-center bg-[#161716] text-[#e8e3d9] text-sm">
                  Loading 3D Viewer…
                </div>
              }
            >
              <Viewer3DPage />
            </Suspense>
          }
        />

        {/* 2D-First Layout Workspace with clean sub-routes */}
        <Route path="/layouts/:layoutId" element={<LayoutWorkspaceShell />}>
          <Route index element={<Plan2DPage />} />
          <Route path="solar" element={<SolarPage />} />
          <Route path="ai-edit" element={<AiEditPage />} />
          <Route path="gallery" element={<GalleryPage />} />
        </Route>

        {/* Dedicated Builder Specs & Docs Portal */}
        <Route path="/specs" element={<SpecsPage />} />
        <Route path="/specs/*" element={<SpecsPage />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
