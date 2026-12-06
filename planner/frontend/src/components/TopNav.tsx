import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BookOpen, Home, Layers } from 'lucide-react'

export const TopNav: React.FC<{ rightSlot?: React.ReactNode }> = ({ rightSlot }) => {
  const { pathname } = useLocation()
  const isSpecs = pathname.startsWith('/specs')
  const isLayouts = !isSpecs

  return (
    <header className="no-print sticky top-0 z-30 min-h-12 py-1.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:px-5 flex items-center justify-between gap-2 bg-[#1a1d1c]/95 border-b border-[#2c312e] backdrop-blur-md shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <Link
          to="/"
          className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase text-[#d8a46f] hover:text-[#ebb986] transition shrink-0"
        >
          <Home className="w-4 h-4" />
          <span className="hidden sm:inline">House Studio</span>
        </Link>

        <nav className="flex items-center bg-[#232725] rounded-lg p-0.5 border border-[#323834] text-xs">
          <Link
            to="/"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition ${
              isLayouts
                ? 'bg-[#36443c] text-[#f7f3eb] font-semibold'
                : 'text-[#aeb7b0] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Layouts</span>
          </Link>
          <Link
            to="/specs"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition ${
              isSpecs
                ? 'bg-[#36443c] text-[#f7f3eb] font-semibold'
                : 'text-[#aeb7b0] hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Specs</span>
          </Link>
        </nav>
      </div>

      {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
    </header>
  )
}
