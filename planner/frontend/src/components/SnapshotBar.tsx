import React, { useState } from 'react'
import { X, Sparkles, Camera, Copy, Check } from 'lucide-react'
import { useStore } from '../store'

export const SnapshotGalleryModal: React.FC = () => {
  const open = useStore((s) => s.galleryOpen)
  const setOpen = useStore((s) => s.setGalleryOpen)
  const snapshots = useStore((s) => s.snapshots)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sliderPct, setSliderPct] = useState(50)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  if (!open) return null

  const active = snapshots.find((s) => s.id === selectedId) || snapshots[0] || null
  const latestConcept = active?.concept_renders[active.concept_renders.length - 1]

  const copyPrompt = (snapId: string) => {
    navigator.clipboard?.writeText(
      `Turn snapshot ${snapId} into a photorealistic warm Japanese cedar & oak architectural concept render and attach it back to the gallery.`
    )
    setCopiedId(snapId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[88vh] bg-[#1c1e1d] border border-[#323633] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2e322f]">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#d8a46f]" />
            <h2 className="font-semibold text-sm text-[#f4efe7]">
              AI Concept Render Bridge & Gallery ({snapshots.length})
            </h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[#2a2e2b] text-[#b4bbb5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="p-12 text-center text-[#a6aea7] text-sm">
            <Camera className="w-8 h-8 mx-auto mb-3 text-[#d8a46f]/70" />
            <p className="font-medium text-[#e5dfd5]">No captured viewpoints yet</p>
            <p className="mt-1 text-xs max-w-md mx-auto">
              Walk to any angle you like in 3D and click <b>Capture View</b> in the top bar. Then ask
              your agent to generate a photorealistic Japanese timber concept render from that snapshot!
            </p>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-[260px_1fr] overflow-hidden">
            {/* Snapshot list */}
            <div className="border-r border-[#2e322f] overflow-y-auto p-3 space-y-2">
              {snapshots.map((snap) => (
                <button
                  key={snap.id}
                  onClick={() => setSelectedId(snap.id)}
                  className={`w-full text-left p-2 rounded-xl border transition cursor-pointer ${
                    active?.id === snap.id
                      ? 'bg-[#2a2f2c] border-[#c89662]'
                      : 'bg-[#212422] border-transparent hover:border-[#3c413d]'
                  }`}
                >
                  <img
                    src={snap.snapshot_url}
                    alt={snap.label}
                    className="w-full h-24 object-cover rounded-lg mb-1.5"
                  />
                  <div className="text-xs font-medium text-[#f2ece3] truncate">{snap.label}</div>
                  <div className="flex items-center justify-between text-[10px] text-[#98a19a] mt-0.5">
                    <span className="font-mono truncate">{snap.id}</span>
                    {snap.concept_renders.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#3b4e3f] text-[#bce3c2]">
                        {snap.concept_renders.length} AI
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {/* Active snapshot / Before-After comparison */}
            {active && (
              <div className="p-5 overflow-y-auto flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-base text-[#f6f1e9]">{active.label}</h3>
                    <p className="text-xs text-[#9ca49d] font-mono">ID: {active.id}</p>
                  </div>
                  <button
                    onClick={() => copyPrompt(active.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2e3430] hover:bg-[#3a423d] text-xs text-[#ecd6bc] border border-[#49524c] cursor-pointer"
                  >
                    {copiedId === active.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied agent prompt
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy prompt for AI Concept Render
                      </>
                    )}
                  </button>
                </div>

                {latestConcept ? (
                  <div className="space-y-2">
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-[#323633]">
                      {/* Base 3D model snapshot */}
                      <img
                        src={active.snapshot_url}
                        alt="3D Model View"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      {/* AI Concept Render clipped by slider */}
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                      >
                        <img
                          src={latestConcept.image_url}
                          alt="AI Concept Render"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#e5b884] shadow"
                        style={{ left: `${sliderPct}%` }}
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/65 text-[11px] text-[#f3d6b2]">
                        AI Concept Render
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/65 text-[11px] text-[#d5dcd6]">
                        3D Model View
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPct}
                      onChange={(e) => setSliderPct(Number(e.target.value))}
                      className="w-full accent-[#c89662]"
                    />
                    {latestConcept.notes && (
                      <p className="text-xs text-[#b7bfb8]">{latestConcept.notes}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <img
                      src={active.snapshot_url}
                      alt={active.label}
                      className="w-full aspect-video object-cover rounded-xl border border-[#323633]"
                    />
                    <p className="text-xs text-[#a5ada6]">
                      No AI concept render attached yet. Ask me in chat: <i>"Render snapshot {active.id} with a warm Japanese cedar &amp; oak vibe"</i> and I'll attach it right here!
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
