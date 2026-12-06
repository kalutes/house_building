import React from 'react'
import { TopNav } from '../components/TopNav'
import { DocsView } from '../components/DocsView'

export const SpecsPage: React.FC = () => {
  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col bg-[#f5f1e8] text-[#1f2924] print-full">
      <TopNav />
      <div className="flex-1 flex flex-col min-h-0 print-full">
        <DocsView />
      </div>
    </div>
  )
}
