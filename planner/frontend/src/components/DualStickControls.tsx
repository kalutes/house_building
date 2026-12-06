import React, { useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useStore } from '../store'
import type { LevelGeometry } from '../types'

interface StickProps {
  label: string
  onChange: (nx: number, ny: number) => void
}

const AnalogStick: React.FC<StickProps> = ({ label, onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null)
  const pointerIdRef = useRef<number | null>(null)
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [active, setActive] = useState(false)
  const MAX_R = 38
  const DEADZONE = 0.08

  const updateFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = baseRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    let dx = e.clientX - cx
    let dy = e.clientY - cy
    const dist = Math.hypot(dx, dy)
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R
      dy = (dy / dist) * MAX_R
    }
    setKnob({ x: dx, y: dy })
    let nx = dx / MAX_R
    let ny = dy / MAX_R
    if (Math.hypot(nx, ny) < DEADZONE) {
      nx = 0
      ny = 0
    }
    onChange(nx, ny)
  }

  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return
    pointerIdRef.current = null
    setActive(false)
    setKnob({ x: 0, y: 0 })
    onChange(0, 0)
  }

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.stopPropagation()
          if (pointerIdRef.current !== null) return
          pointerIdRef.current = e.pointerId
          e.currentTarget.setPointerCapture(e.pointerId)
          setActive(true)
          updateFromEvent(e)
        }}
        onPointerMove={(e) => {
          e.stopPropagation()
          if (pointerIdRef.current !== e.pointerId) return
          updateFromEvent(e)
        }}
        onPointerUp={(e) => {
          e.stopPropagation()
          release(e)
        }}
        onPointerCancel={(e) => {
          e.stopPropagation()
          release(e)
        }}
        onLostPointerCapture={(e) => {
          e.stopPropagation()
          release(e)
        }}
        className={`relative w-26 h-26 rounded-full border backdrop-blur-sm touch-none flex items-center justify-center transition ${
          active
            ? 'bg-[#1a1f1c]/75 border-[#d8a46f]/70'
            : 'bg-[#161a18]/55 border-[#49524c]/70'
        }`}
        aria-label={label}
      >
        {/* Crosshair guides */}
        <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />
        <div className="absolute w-1.5 h-1.5 rounded-full bg-white/25 pointer-events-none" />
        {/* Movable thumb stick */}
        <div
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          className={`w-11 h-11 rounded-full border shadow-lg pointer-events-none transition-colors ${
            active
              ? 'bg-[#d8a46f]/85 border-[#f4d7b4]'
              : 'bg-[#2c3430]/90 border-[#69746d]'
          }`}
        />
      </div>
      <span className="text-[10px] font-medium text-[#d7ded8]/80 bg-[#141816]/60 px-1.5 py-0.5 rounded pointer-events-none">
        {label}
      </span>
    </div>
  )
}

interface Props {
  levels: LevelGeometry[]
}

export const DualStickControls: React.FC<Props> = ({ levels }) => {
  const setVirtualMove = useStore((s) => s.setVirtualMove)
  const setVirtualLook = useStore((s) => s.setVirtualLook)
  const cameraPose = useStore((s) => s.cameraPose)
  const requestCamera = useStore((s) => s.requestCamera)

  const [upHeld, setUpHeld] = useState(false)
  const [downHeld, setDownHeld] = useState(false)

  return (
    <div className="absolute inset-x-0 bottom-12 px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] flex items-end justify-between pointer-events-none z-20">
      {/* Left side: Quick Floor Height Pills + Move Stick */}
      <div className="flex flex-col items-start gap-2 pointer-events-auto">
        <div className="flex items-center gap-1">
          {levels.map((lvl) => (
            <button
              key={lvl.id}
              onClick={() => {
                const eyeOff = Math.min(1.58, Math.max(0.95, lvl.height - 0.35))
                requestCamera({
                  pos: [cameraPose.pos[0], lvl.elevation + eyeOff, cameraPose.pos[2]],
                  target: [cameraPose.target[0], lvl.elevation + eyeOff - 0.1, cameraPose.target[2]],
                  fov: cameraPose.fov,
                })
              }}
              className="px-2 py-0.5 rounded-md bg-[#181c1a]/80 active:bg-[#c89662] active:text-[#171918] text-[10px] font-semibold text-[#e8d2b4] border border-[#3f4641] backdrop-blur-sm touch-none"
            >
              {lvl.id}
            </button>
          ))}
        </div>
        <AnalogStick
          label="Move"
          onChange={(nx, ny) => setVirtualMove({ strafe: nx, fwd: -ny })}
        />
      </div>

      {/* Right side: Dedicated Up/Down Z-Height buttons + Look/Pivot Stick */}
      <div className="flex items-end gap-2.5 pointer-events-auto">
        <div className="flex flex-col items-center gap-1.5 mb-5">
          <button
            onPointerDown={(e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setUpHeld(true)
              setVirtualMove({ vert: 1 })
            }}
            onPointerUp={(e) => {
              e.stopPropagation()
              setUpHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            onPointerCancel={(e) => {
              e.stopPropagation()
              setUpHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            onLostPointerCapture={() => {
              setUpHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center backdrop-blur-sm touch-none transition ${
              upHeld
                ? 'bg-[#c89662] text-[#171918] border-[#e6be92]'
                : 'bg-[#181c1a]/75 text-[#f0eae0] border-[#454f49]'
            }`}
            aria-label="Increase height"
          >
            <ChevronUp className="w-5 h-5 -mb-0.5" />
            <span className="text-[9px] font-semibold leading-none">UP</span>
          </button>
          <button
            onPointerDown={(e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setDownHeld(true)
              setVirtualMove({ vert: -1 })
            }}
            onPointerUp={(e) => {
              e.stopPropagation()
              setDownHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            onPointerCancel={(e) => {
              e.stopPropagation()
              setDownHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            onLostPointerCapture={() => {
              setDownHeld(false)
              setVirtualMove({ vert: 0 })
            }}
            className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center backdrop-blur-sm touch-none transition ${
              downHeld
                ? 'bg-[#c89662] text-[#171918] border-[#e6be92]'
                : 'bg-[#181c1a]/75 text-[#f0eae0] border-[#454f49]'
            }`}
            aria-label="Decrease height"
          >
            <span className="text-[9px] font-semibold leading-none">DN</span>
            <ChevronDown className="w-5 h-5 -mt-0.5" />
          </button>
        </div>

        <AnalogStick
          label="Look"
          onChange={(nx, ny) => setVirtualLook({ yaw: -nx, pitch: -ny })}
        />
      </div>
    </div>
  )
}
