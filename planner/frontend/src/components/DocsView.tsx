import React, { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Building2,
  Cpu,
  ExternalLink,
  Printer,
  Search,
  Sparkles,
  Sun,
  UtensilsCrossed,
  Wind,
} from 'lucide-react'
import { fetchDocs } from '../api'
import type { BilingualText, PriorityKey, SpecDoc } from '../types'

type LangMode = 'both' | 'ja' | 'en'
type PriorityFilter = 'all' | PriorityKey

const PRIORITY_STYLE: Record<
  PriorityKey,
  { bg: string; text: string; border: string; en: string; ja: string }
> = {
  required: {
    bg: 'bg-[#f8e7df]',
    text: 'text-[#9e3f1c]',
    border: 'border-[#e8c3b1]',
    en: 'Required',
    ja: '必須',
  },
  preferred: {
    bg: 'bg-[#e3eee5]',
    text: 'text-[#28593c]',
    border: 'border-[#bfd9c6]',
    en: 'Preferred',
    ja: '希望',
  },
  target: {
    bg: 'bg-[#e2ecf4]',
    text: 'text-[#234e70]',
    border: 'border-[#bfd4e5]',
    en: 'Target',
    ja: '目標',
  },
  optional: {
    bg: 'bg-[#eceae3]',
    text: 'text-[#5b605c]',
    border: 'border-[#d5d2c8]',
    en: 'Optional',
    ja: '任意',
  },
}

function docIcon(slug: string) {
  if (slug === 'overview') return <BookOpen className="w-4 h-4 shrink-0" />
  if (slug === 'architecture') return <Building2 className="w-4 h-4 shrink-0" />
  if (slug.includes('hvac')) return <Wind className="w-4 h-4 shrink-0" />
  if (slug.includes('solar')) return <Sun className="w-4 h-4 shrink-0" />
  if (slug.includes('network')) return <Cpu className="w-4 h-4 shrink-0" />
  if (slug.includes('appliance')) return <UtensilsCrossed className="w-4 h-4 shrink-0" />
  return <BookOpen className="w-4 h-4 shrink-0" />
}

function pickText(t: BilingualText | undefined | null, lang: LangMode): string {
  if (!t) return ''
  if (lang === 'ja') return t.ja || t.en
  if (lang === 'en') return t.en || t.ja
  return t.en && t.ja && t.en !== t.ja ? `${t.en} / ${t.ja}` : t.en || t.ja
}

export const DocsView: React.FC = () => {
  const [docs, setDocs] = useState<SpecDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeSlug, setActiveSlug] = useState<string>('overview')
  const [lang, setLang] = useState<LangMode>('both')
  const [prioFilter, setPrioFilter] = useState<PriorityFilter>('all')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchDocs()
      .then((list) => {
        if (cancelled) return
        setDocs(list)
        if (list.length > 0 && !list.some((d) => d.slug === activeSlug)) {
          setActiveSlug(list[0].slug)
        }
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [])

  const q = query.trim().toLowerCase()

  const visibleDocs = useMemo(() => {
    const selected = activeSlug === '__all__' ? docs : docs.filter((d) => d.slug === activeSlug)
    return selected.map((doc) => {
      const sections = doc.sections
        .map((sec) => ({
          ...sec,
          requirements: sec.requirements.filter((req) => {
            if (prioFilter !== 'all' && req.priority !== prioFilter) return false
            if (!q) return true
            return (
              req.name.en.toLowerCase().includes(q) ||
              req.name.ja.toLowerCase().includes(q) ||
              req.spec.en.toLowerCase().includes(q) ||
              req.spec.ja.toLowerCase().includes(q)
            )
          }),
        }))
        .filter((sec) => sec.requirements.length > 0)
      return { ...doc, sections }
    })
  }, [docs, activeSlug, prioFilter, q])

  const coreDocs = docs.filter((d) => d.group === 'core')
  const systemDocs = docs.filter((d) => d.group === 'systems')
  const totalReqs = docs.reduce((acc, d) => acc + d.counts.total, 0)

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#f7f4ec] text-[#4c5750] text-sm">
        Loading project specifications…
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#f7f4ec] text-red-700 text-sm p-6">
        Failed to load specifications: {error}
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-[#f7f4ec] text-[#1e2823] print-full select-text">
      {/* Mobile Horizontal Category Strip */}
      <div className="no-print md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 py-2 bg-[#1b1e1c] border-b border-[#2d322e] shrink-0">
        {[...coreDocs, ...systemDocs].map((d) => {
          const active = activeSlug === d.slug
          return (
            <button
              key={d.slug}
              onClick={() => setActiveSlug(d.slug)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#2c3630] text-[#f5dcb9] font-semibold border border-[#45564c]'
                  : 'bg-[#232725] text-[#cfd5cf] border border-transparent'
              }`}
            >
              {docIcon(d.slug)}
              <span>{lang === 'ja' ? d.label.ja : d.label.en}</span>
            </button>
          )
        })}
        <button
          onClick={() => setActiveSlug('__all__')}
          className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer ${
            activeSlug === '__all__'
              ? 'bg-[#c89662] text-[#171918] font-semibold'
              : 'bg-[#232725] text-[#cfd5cf]'
          }`}
        >
          {lang === 'ja' ? `すべて (${totalReqs})` : `All (${totalReqs})`}
        </button>
      </div>

      {/* Desktop Left Category Sidebar */}
      <aside className="no-print hidden md:flex w-[264px] shrink-0 bg-[#1b1e1c] text-[#e7e2d9] border-r border-[#2d322e] flex-col overflow-y-auto p-3.5 gap-5">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#949d96] px-2 mb-1.5">
            {lang === 'ja' ? '基本仕様・建築' : 'Core Specification'}
          </div>
          <div className="space-y-1">
            {coreDocs.map((d) => {
              const active = activeSlug === d.slug
              return (
                <button
                  key={d.slug}
                  onClick={() => setActiveSlug(d.slug)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
                    active
                      ? 'bg-[#2c3630] text-[#f5dcb9] font-semibold border border-[#45564c]'
                      : 'text-[#cfd5cf] hover:bg-[#242826] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {docIcon(d.slug)}
                    <span className="truncate">
                      {lang === 'ja' ? d.label.ja : d.label.en}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-[#96a199] shrink-0">
                    {d.counts.total}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#949d96] px-2 mb-1.5">
            {lang === 'ja' ? '設備・電気・通信・機器' : 'Systems & Equipment'}
          </div>
          <div className="space-y-1">
            {systemDocs.map((d) => {
              const active = activeSlug === d.slug
              return (
                <button
                  key={d.slug}
                  onClick={() => setActiveSlug(d.slug)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
                    active
                      ? 'bg-[#2c3630] text-[#f5dcb9] font-semibold border border-[#45564c]'
                      : 'text-[#cfd5cf] hover:bg-[#242826] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {docIcon(d.slug)}
                    <span className="truncate">
                      {lang === 'ja' ? d.label.ja : d.label.en}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-[#96a199] shrink-0">
                    {d.counts.total}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-[#2c312e]">
          <button
            onClick={() => setActiveSlug('__all__')}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
              activeSlug === '__all__'
                ? 'bg-[#c89662] text-[#171918] font-semibold'
                : 'text-[#cfd5cf] hover:bg-[#242826]'
            }`}
          >
            <span>{lang === 'ja' ? 'すべての仕様を表示' : 'All Specifications'}</span>
            <span className="text-[10px] font-mono opacity-80">{totalReqs}</span>
          </button>
        </div>

        <div className="mt-auto px-2 pt-3 border-t border-[#2c312e] text-[11px] text-[#8f9891] leading-relaxed">
          Backed by structured JSON in <code className="text-[#d6b48c]">docs/</code>. Flip to{' '}
          <b className="text-[#dfe4df]">日本語</b> for builder meetings or click <b>Print / PDF</b> to
          export a clean handout.
        </div>
      </aside>

      {/* Main Specification Reader */}
      <div className="flex-1 flex flex-col overflow-hidden print-full">
        {/* Sticky Filter & Language Bar */}
        <div className="no-print px-3 md:px-6 py-2.5 md:py-3 bg-[#efe9dc] border-b border-[#dad2c3] flex flex-wrap items-center justify-between gap-2 md:gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Language Mode Switcher */}
            <div className="flex items-center bg-[#e3dccb] rounded-lg p-0.5 text-[11px] md:text-xs border border-[#d0c7b5] shrink-0">
              {(
                [
                  ['both', 'EN + 日本語'],
                  ['ja', '日本語'],
                  ['en', 'EN'],
                ] as [LangMode, string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  onClick={() => setLang(m)}
                  className={`px-2 md:px-2.5 py-1 rounded-md cursor-pointer transition ${
                    lang === m
                      ? 'bg-[#26362e] text-[#f7f3eb] font-semibold shadow-xs'
                      : 'text-[#435149] hover:text-[#1b241f]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Priority Filters */}
            <div className="flex items-center gap-1 text-[11px] overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  ['all', lang === 'ja' ? 'すべて' : 'All'],
                  ['required', lang === 'ja' ? '必須' : 'Required'],
                  ['preferred', lang === 'ja' ? '希望' : 'Preferred'],
                  ['target', lang === 'ja' ? '目標' : 'Target'],
                  ['optional', lang === 'ja' ? '任意' : 'Optional'],
                ] as [PriorityFilter, string][]
              ).map(([p, lbl]) => (
                <button
                  key={p}
                  onClick={() => setPrioFilter(p)}
                  className={`px-2.5 py-1 rounded-full border whitespace-nowrap cursor-pointer transition ${
                    prioFilter === p
                      ? 'bg-[#26362e] text-[#f7f3eb] border-[#26362e] font-medium'
                      : 'bg-[#faf7f0] text-[#4a5750] border-[#d6cebf] hover:border-[#a79e8c]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:flex-initial">
              <Search className="w-3.5 h-3.5 text-[#758079] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={lang === 'ja' ? '仕様を検索…' : 'Search specs (CO₂, V2H, Cat6A…)'}
                className="pl-8 pr-3 py-1.5 w-full md:w-52 text-xs bg-[#fbf9f4] border border-[#d2cab9] rounded-lg text-[#1f2924] placeholder:text-[#869089] focus:outline-none focus:border-[#8f6741]"
              />
            </div>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#26362e] hover:bg-[#33483e] text-[#f7f3eb] text-xs font-medium cursor-pointer transition shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'ja' ? '印刷 / PDF' : 'Print / PDF'}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 md:px-10 py-5 md:py-8 print-full print-doc-scroll">
          <div className="max-w-5xl mx-auto space-y-10 print:space-y-6">
            {visibleDocs.map((doc) => (
              <article key={doc.slug} className="space-y-6 print:space-y-4 print-doc-article">
                {/* Document Header */}
                <header className="border-b border-[#d8d0c1] pb-4 print:pb-3 print-keep-with-next">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8e633c] mb-1">
                    {pickText(doc.group_label, lang)}
                  </div>
                  <h1 className="text-2xl print:text-xl font-serif font-semibold text-[#1c2822] leading-snug">
                    {lang === 'ja'
                      ? doc.title.ja || doc.title.en
                      : lang === 'en'
                        ? doc.title.en
                        : doc.title.en}
                  </h1>
                  {lang === 'both' && doc.title.ja && (
                    <p className="text-base print:text-sm text-[#526058] mt-0.5">{doc.title.ja}</p>
                  )}

                  {/* Meta summary cards (Project / Budget / Priorities) */}
                  {doc.meta && doc.meta.length > 0 && (
                    <div className="mt-4 print:mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 print-three-col">
                      {doc.meta.map((m, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-[#fffdf8] border border-[#ded6c7] print-avoid-break print-card"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6145]">
                            {pickText(m.label, lang)}
                          </div>
                          {lang === 'both' ? (
                            <div className="mt-1 space-y-1 text-xs leading-relaxed">
                              <p className="text-[#232f29]">{m.value.en}</p>
                              {m.value.ja && <p className="text-[#55635b]">{m.value.ja}</p>}
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-[#232f29] leading-relaxed">
                              {pickText(m.value, lang)}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </header>

                {/* Requirement Sections */}
                {doc.sections.length === 0 && !doc.research ? (
                  <div className="p-6 rounded-xl bg-[#fffdf8] border border-[#e0d8c9] text-sm text-[#606c65]">
                    No matching requirements for the current filter.
                  </div>
                ) : (
                  doc.sections.map((sec) => (
                    <section key={sec.id} className="space-y-3 print:space-y-2">
                      <div className="print-keep-with-next">
                        <h2 className="text-lg print:text-base font-semibold text-[#1e2c25]">
                          {lang === 'ja' ? sec.title.ja || sec.title.en : sec.title.en}
                        </h2>
                        {lang === 'both' && sec.title.ja && (
                          <p className="text-xs text-[#5d6b63]">{sec.title.ja}</p>
                        )}
                        {sec.intro && (
                          <div
                            className={`mt-2 p-3.5 rounded-xl bg-[#f1ece0] border border-[#dfd7c7] text-xs leading-relaxed print-avoid-break print-card ${
                              lang === 'both' ? 'grid grid-cols-1 md:grid-cols-2 gap-4 print-two-col' : ''
                            }`}
                          >
                            {lang !== 'ja' && <p className="text-[#2a3630]">{sec.intro.en}</p>}
                            {lang !== 'en' && sec.intro.ja && (
                              <p className="text-[#3e4c44]">{sec.intro.ja}</p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2.5 print:space-y-2">
                        {sec.requirements.map((req) => {
                          const ps = PRIORITY_STYLE[req.priority] || PRIORITY_STYLE.optional
                          return (
                            <div
                              key={req.id}
                              className="p-4 rounded-xl bg-[#fffdf8] border border-[#dfd7c8] shadow-[0_1px_2px_rgba(0,0,0,0.03)] print-avoid-break print-card"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                  {lang !== 'ja' && (
                                    <span className="font-semibold text-sm text-[#1a2620]">
                                      {req.name.en}
                                    </span>
                                  )}
                                  {lang !== 'en' && req.name.ja && (
                                    <span
                                      className={
                                        lang === 'ja'
                                          ? 'font-semibold text-sm text-[#1a2620]'
                                          : 'text-xs font-medium text-[#5e6c64]'
                                      }
                                    >
                                      {req.name.ja}
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${ps.bg} ${ps.text} ${ps.border}`}
                                >
                                  {lang === 'ja'
                                    ? ps.ja
                                    : lang === 'en'
                                      ? ps.en
                                      : `${ps.en} / ${ps.ja}`}
                                </span>
                              </div>

                              <div
                                className={
                                  lang === 'both'
                                    ? 'grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-[#efe9dc] text-[13px] print:text-[11px] leading-relaxed print-two-col'
                                    : 'pt-1 border-t border-[#efe9dc] text-[13px] print:text-[11px] leading-relaxed'
                                }
                              >
                                {lang !== 'ja' && <p className="text-[#27332d]">{req.spec.en}</p>}
                                {lang !== 'en' && req.spec.ja && (
                                  <p className="text-[#36443c]">{req.spec.ja}</p>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  ))
                )}

                {/* Notes / Scope Clarification */}
                {doc.notes && doc.notes.length > 0 && (
                  <div className="space-y-3">
                    {doc.notes.map((note, idx) => (
                      <div
                        key={idx}
                        className="p-5 rounded-xl bg-[#eef2ea] border border-[#cdd8c6] print-avoid-break print-card space-y-2"
                      >
                        {note.title && (
                          <h3 className="font-semibold text-sm text-[#22352a]">
                            {pickText(note.title, lang)}
                          </h3>
                        )}
                        <div
                          className={
                            lang === 'both'
                              ? 'grid grid-cols-1 md:grid-cols-2 gap-5 text-xs print:text-[10.5px] leading-relaxed whitespace-pre-line print-two-col'
                              : 'text-xs print:text-[10.5px] leading-relaxed whitespace-pre-line'
                          }
                        >
                          {lang !== 'ja' && <p className="text-[#24342b]">{note.body.en}</p>}
                          {lang !== 'en' && note.body.ja && (
                            <p className="text-[#34463b]">{note.body.ja}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Kitchen Appliance Shortlist Research Section */}
                {doc.research && (
                  <section className="space-y-4 pt-4 border-t border-[#d8d0c1]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#a16c3c]" />
                        <h2 className="text-lg font-semibold text-[#1e2c25]">
                          Japan Appliance Research Shortlist (Owner Reference)
                        </h2>
                      </div>
                      <span className="text-xs font-mono text-[#6a756e]">
                        Researched {doc.research.date}
                      </span>
                    </div>
                    <p className="text-xs text-[#4a5750] leading-relaxed">{doc.research.summary}</p>

                    <div className="grid grid-cols-1 gap-4">
                      {doc.research.shortlist.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-5 rounded-xl bg-[#fffdf8] border border-[#ded6c7] space-y-3 print-avoid-break"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#91633b]">
                                {item.category}
                              </div>
                              <h3 className="text-base font-semibold text-[#1a2620]">
                                {item.model}
                              </h3>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-[#e4efe6] text-[#28563b] border border-[#c0dac6] text-[11px] font-semibold">
                              {item.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-3 text-xs font-mono bg-[#f4efe4] px-3 py-2 rounded-lg text-[#38443d]">
                            <span>
                              <b>Price:</b> {item.price}
                            </span>
                            <span>·</span>
                            <span>
                              <b>Power:</b> {item.power}
                            </span>
                            <span>·</span>
                            <span>
                              <b>Size:</b> {item.dimensions}
                            </span>
                          </div>

                          <p className="text-[13px] text-[#2a3630] leading-relaxed">
                            {item.assessment}
                          </p>

                          {item.alternatives && item.alternatives.length > 0 && (
                            <div className="pt-2 border-t border-[#eee8da] space-y-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6b766f]">
                                Alternatives to Compare
                              </div>
                              {item.alternatives.map((alt, aIdx) => (
                                <div key={aIdx} className="text-xs text-[#3b4841] leading-relaxed">
                                  <b className="text-[#1e2a24]">{alt.model}</b> ({alt.price}) —{' '}
                                  {alt.note}
                                </div>
                              ))}
                            </div>
                          )}

                          {item.links && item.links.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {item.links.map((lk, lIdx) => (
                                <a
                                  key={lIdx}
                                  href={lk.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#f2ede2] hover:bg-[#e5decb] text-[11px] font-medium text-[#2c4a3a] border border-[#d8cfbe]"
                                >
                                  {lk.label} <ExternalLink className="w-3 h-3" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {doc.research.aeg_note && (
                      <div className="p-3.5 rounded-xl bg-[#f7ede6] border border-[#e3c8b6] text-xs text-[#6e3a1d] leading-relaxed">
                        <b>AEG note:</b> {doc.research.aeg_note}
                      </div>
                    )}

                    {doc.research.builder_checklist && (
                      <div className="p-4 rounded-xl bg-[#fffdf8] border border-[#ded6c7] space-y-2 print-avoid-break">
                        <h3 className="text-sm font-semibold text-[#1e2c25]">
                          Kitchen Builder Coordination Checklist
                        </h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-xs text-[#303d36] leading-relaxed">
                          {doc.research.builder_checklist.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
