import React, { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Box,
  Loader2,
  Map as MapIcon,
  Sparkles,
  Sun,
  Wand2,
} from 'lucide-react'
import { fetchCompiledLayout, fetchLayouts, fetchSnapshots } from '../api'
import { useStore } from '../store'
import { TopNav } from '../components/TopNav'

export const LayoutWorkspaceShell: React.FC = () => {
  const { layoutId } = useParams<{ layoutId: string }>()
  const navigate = useNavigate()

  const layouts = useStore((s) => s.layouts)
  const compiled = useStore((s) => s.compiled)
  const snapshots = useStore((s) => s.snapshots)
  const toast = useStore((s) => s.toast)
  const setLayouts = useStore((s) => s.setLayouts)
  const setActiveLayoutId = useStore((s) => s.setActiveLayoutId)
  const setCompiled = useStore((s) => s.setCompiled)
  const setSnapshots = useStore((s) => s.setSnapshots)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!layoutId) return
    let cancelled = false
    setActiveLayoutId(layoutId)
    setLoading(true)

    async function load() {
      try {
        const [list, c, snaps] = await Promise.all([
          fetchLayouts(),
          fetchCompiledLayout(layoutId!),
          fetchSnapshots(layoutId!),
        ])
        if (cancelled) return
        setLayouts(list)
        setCompiled(c)
        setSnapshots(snaps)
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
    }
  }, [layoutId, setActiveLayoutId, setCompiled, setLayouts, setSnapshots])

  const base = `/layouts/${encodeURIComponent(layoutId || '')}`

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#161817] text-[#f3efe8]">
      <TopNav
        rightSlot={
          layoutId ? (
            <Link
              to={`${base}/3d`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c89662] hover:bg-[#d7a774] text-[#171918] text-xs font-semibold transition shadow-sm"
            >
              <Box className="w-3.5 h-3.5" />
              <span>Open in 3D</span>
            </Link>
          ) : undefined
        }
      />

      {/* Clean Secondary Layout Bar: Layout Switcher + Sub-Page Tabs */}
      <div className="bg-[#1b1f1d] border-b border-[#2b312e] px-3 sm:px-5 py-2 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to="/"
              className="p-1.5 rounded-lg bg-[#232825] hover:bg-[#2d3430] border border-[#343c37] text-[#c2cbc4] shrink-0 transition"
              title="All Layouts"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>

            {layouts.length > 1 ? (
              <select
                value={layoutId || ''}
                onChange={(e) => navigate(`/layouts/${encodeURIComponent(e.target.value)}`)}
                aria-label="Switch layout"
                className="bg-[#232825] text-[#f5efe6] text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#353d38] max-w-[260px] truncate cursor-pointer focus:outline-none focus:border-[#c89662]"
              >
                {layouts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-sm font-semibold text-[#f5efe6] truncate">
                {compiled?.spec.title || layoutId}
              </span>
            )}
          </div>

          {/* Dedicated Sub-Route Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            <NavLink
              to={base}
              end
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  isActive
                    ? 'bg-[#314138] text-[#f7f3eb] border border-[#476053]'
                    : 'text-[#a8b3ab] hover:text-white hover:bg-[#232825]'
                }`
              }
            >
              <MapIcon className="w-3.5 h-3.5 text-[#d8a46f]" />
              <span>2D Plan</span>
            </NavLink>

            <NavLink
              to={`${base}/solar`}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  isActive
                    ? 'bg-[#314138] text-[#f7f3eb] border border-[#476053]'
                    : 'text-[#a8b3ab] hover:text-white hover:bg-[#232825]'
                }`
              }
            >
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>
                Solar
                {compiled?.solar?.enabled && (
                  <span className="hidden sm:inline"> ({compiled.solar.total_kw_dc.toFixed(1)} kW)</span>
                )}
              </span>
            </NavLink>

            <NavLink
              to={`${base}/ai-edit`}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  isActive
                    ? 'bg-[#314138] text-[#f7f3eb] border border-[#476053]'
                    : 'text-[#a8b3ab] hover:text-white hover:bg-[#232825]'
                }`
              }
            >
              <Wand2 className="w-3.5 h-3.5 text-[#d8a46f]" />
              <span>AI Edit</span>
            </NavLink>

            <NavLink
              to={`${base}/gallery`}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  isActive
                    ? 'bg-[#314138] text-[#f7f3eb] border border-[#476053]'
                    : 'text-[#a8b3ab] hover:text-white hover:bg-[#232825]'
                }`
              }
            >
              <Sparkles className="w-3.5 h-3.5 text-[#d8a46f]" />
              <span>Gallery</span>
              {snapshots.length > 0 && (
                <span className="px-1.5 rounded-full bg-[#c89662] text-[#171918] text-[10px] font-bold">
                  {snapshots.length}
                </span>
              )}
            </NavLink>
          </nav>
        </div>
      </div>

      {/* Main Sub-Page Content */}
      <div className="flex-1 flex flex-col">
        {loading || !compiled || compiled.spec.id !== layoutId ? (
          <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#9fa9a2]">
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
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#d8a46f]" />
                Loading layout…
              </span>
            )}
          </div>
        ) : (
          <Outlet />
        )}
      </div>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#24322a] border border-[#4c6b58] text-xs text-[#e8f5ec] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  )
}
