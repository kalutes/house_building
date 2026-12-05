import React, { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { poseFromPosTarget, useStore } from '../store'
import { postSnapshot } from '../api'

declare global {
  interface Window {
    __RENDER_READY__?: boolean
  }
}

interface Props {
  isHeadlessRender?: boolean
}

export const Controls3D: React.FC<Props> = ({ isHeadlessRender = false }) => {
  const { camera, gl, scene } = useThree()
  const navMode = useStore((s) => s.navMode)
  const cutaway = useStore((s) => s.cutaway)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const compiled = useStore((s) => s.compiled)
  const cameraRequest = useStore((s) => s.cameraRequest)
  const setCameraPose = useStore((s) => s.setCameraPose)
  const setPointerLocked = useStore((s) => s.setPointerLocked)
  const captureTriggerSeq = useStore((s) => s.captureTriggerSeq)
  const capturePendingLabel = useStore((s) => s.capturePendingLabel)
  const setSnapshots = useStore((s) => s.setSnapshots)
  const showToast = useStore((s) => s.showToast)

  const orbitRef = useRef<OrbitControlsImpl | null>(null)
  const keys = useRef<Set<string>>(new Set())
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const lastPinchDist = useRef<number | null>(null)

  // Walk-mode euler & target animation state
  const walkState = useRef({
    yaw: -1.4,
    pitch: -0.05,
    vel: new THREE.Vector3(),
    targetPos: null as THREE.Vector3 | null,
    targetYaw: null as number | null,
    targetPitch: null as number | null,
  })
  const lastTelemetry = useRef(0)
  const handledSeq = useRef(-1)
  const handledCaptureSeq = useRef(0)
  const headlessFrames = useRef(0)

  // Initialize camera once when layout first arrives (unless already requested)
  useEffect(() => {
    if (!compiled || cameraRequest) return
    const firstCam = compiled.spec.cameras[0]
    if (firstCam) {
      const pose = poseFromPosTarget(firstCam.pos, firstCam.target, firstCam.fov)
      camera.position.set(...firstCam.pos)
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = firstCam.fov
        camera.updateProjectionMatrix()
      }
      walkState.current.yaw = pose.yaw
      walkState.current.pitch = pose.pitch
      camera.rotation.order = 'YXZ'
      camera.rotation.set(pose.pitch, pose.yaw, 0)
      setCameraPose(pose)
    }
  }, [compiled?.spec.id])

  // Apply explicit camera requests (bookmarks, 2D teleport, or headless render URL params)
  useEffect(() => {
    if (!cameraRequest || cameraRequest.seq === handledSeq.current) return
    handledSeq.current = cameraRequest.seq
    const { pos, target, fov, instant } = cameraRequest
    const pose = poseFromPosTarget(pos, target, fov ?? 65)

    if (camera instanceof THREE.PerspectiveCamera && fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }

    const mode = cameraRequest.mode ?? navMode
    if (mode === 'orbit') {
      camera.position.set(...pos)
      if (orbitRef.current) {
        orbitRef.current.target.set(...target)
        orbitRef.current.update()
      } else {
        camera.lookAt(...target)
      }
      walkState.current.yaw = pose.yaw
      walkState.current.pitch = pose.pitch
      walkState.current.targetPos = null
      setCameraPose(pose)
    } else if (instant || isHeadlessRender) {
      camera.position.set(...pos)
      walkState.current.yaw = pose.yaw
      walkState.current.pitch = pose.pitch
      walkState.current.targetPos = null
      walkState.current.targetYaw = null
      walkState.current.targetPitch = null
      camera.rotation.order = 'YXZ'
      camera.rotation.set(pose.pitch, pose.yaw, 0)
      setCameraPose(pose)
    } else {
      // Smoothly glide to teleported point
      walkState.current.targetPos = new THREE.Vector3(...pos)
      walkState.current.targetYaw = pose.yaw
      walkState.current.targetPitch = pose.pitch
    }
  }, [cameraRequest, camera, navMode, isHeadlessRender, setCameraPose])

  // Keyboard & mouse listeners for silky-smooth WASD walkthrough
  useEffect(() => {
    if (isHeadlessRender) return
    const dom = gl.domElement

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const k = e.key.toLowerCase()
      keys.current.add(k)
      if (navMode === 'walk') {
        if (k === '1' && compiled?.levels[0]) {
          walkState.current.targetPos = new THREE.Vector3(
            camera.position.x,
            compiled.levels[0].elevation + 1.58,
            camera.position.z
          )
        } else if (k === '2' && compiled?.levels[1]) {
          walkState.current.targetPos = new THREE.Vector3(
            camera.position.x,
            compiled.levels[1].elevation + 1.58,
            camera.position.z
          )
        } else if (k === '3' && compiled?.levels[2]) {
          const lvl = compiled.levels[2]
          const eyeOff = Math.min(1.58, Math.max(0.95, lvl.height - 0.35))
          walkState.current.targetPos = new THREE.Vector3(
            camera.position.x,
            lvl.elevation + eyeOff,
            camera.position.z
          )
        } else if (k === 'f') {
          if (document.pointerLockElement === dom) document.exitPointerLock()
          else dom.requestPointerLock?.()
        }
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase())
    }
    const onPointerDown = (e: PointerEvent) => {
      if (navMode !== 'walk') return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (activePointers.current.size === 2) {
        const pts = Array.from(activePointers.current.values())
        lastPinchDist.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      }
      walkState.current.targetYaw = null
      walkState.current.targetPitch = null
    }
    const onPointerUp = (e: PointerEvent) => {
      activePointers.current.delete(e.pointerId)
      if (activePointers.current.size < 2) {
        lastPinchDist.current = null
      }
    }
    const onPointerMove = (e: PointerEvent) => {
      if (navMode !== 'walk') return
      if (document.pointerLockElement === dom) {
        walkState.current.yaw -= e.movementX * 0.0024
        walkState.current.pitch = Math.max(
          -1.2,
          Math.min(1.2, walkState.current.pitch - e.movementY * 0.0024)
        )
        return
      }
      const prev = activePointers.current.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (activePointers.current.size === 2) {
        // Two-finger pinch on mobile walks forward/backward smoothly
        const pts = Array.from(activePointers.current.values())
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        if (lastPinchDist.current !== null) {
          const deltaPinch = (dist - lastPinchDist.current) * 0.025
          const { yaw } = walkState.current
          camera.position.x += -Math.sin(yaw) * deltaPinch
          camera.position.z += -Math.cos(yaw) * deltaPinch
          walkState.current.targetPos = null
        }
        lastPinchDist.current = dist
      } else if (activePointers.current.size === 1) {
        // Single-finger touch or left-mouse drag looks around smoothly
        const sens = e.pointerType === 'touch' ? 0.0052 : 0.0042
        walkState.current.yaw += dx * sens
        walkState.current.pitch = Math.max(-1.2, Math.min(1.2, walkState.current.pitch + dy * (sens * 0.85)))
      }
    }
    const onWheel = (e: WheelEvent) => {
      if (navMode !== 'walk') return
      e.preventDefault()
      const step = -Math.sign(e.deltaY) * 0.65
      const { yaw } = walkState.current
      camera.position.x += -Math.sin(yaw) * step
      camera.position.z += -Math.cos(yaw) * step
      walkState.current.targetPos = null
    }
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === dom)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('wheel', onWheel, { passive: false })
    document.addEventListener('pointerlockchange', onPointerLockChange)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      dom.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('wheel', onWheel)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
    }
  }, [gl, camera, navMode, compiled, isHeadlessRender, setPointerLocked])

  // Handle "Capture View for AI Concept Render" button
  useEffect(() => {
    if (captureTriggerSeq === 0 || captureTriggerSeq === handledCaptureSeq.current) return
    handledCaptureSeq.current = captureTriggerSeq
    gl.render(scene, camera)
    const dataUrl = gl.domElement.toDataURL('image/png')
    const { yaw, pitch } = walkState.current
    const dist = 4
    const target: [number, number, number] = [
      Number((camera.position.x - Math.sin(yaw) * Math.cos(pitch) * dist).toFixed(2)),
      Number((camera.position.y + Math.sin(pitch) * dist).toFixed(2)),
      Number((camera.position.z - Math.cos(yaw) * Math.cos(pitch) * dist).toFixed(2)),
    ]
    const pos: [number, number, number] = [
      Number(camera.position.x.toFixed(2)),
      Number(camera.position.y.toFixed(2)),
      Number(camera.position.z.toFixed(2)),
    ]
    postSnapshot({
      layout_id: activeLayoutId,
      label: capturePendingLabel || `3D View (${navMode})`,
      image_data_url: dataUrl,
      camera: {
        mode: navMode,
        pos,
        target,
        yaw: Number(yaw.toFixed(3)),
        pitch: Number(pitch.toFixed(3)),
        fov: camera instanceof THREE.PerspectiveCamera ? camera.fov : 65,
        cutaway,
      },
    })
      .then((snap) => {
        const cur = useStore.getState().snapshots
        setSnapshots([snap, ...cur])
        useStore.getState().setGalleryOpen(true)
        showToast(`Captured snapshot — click "Render with Gemini" to generate a photorealistic view!`)
        setTimeout(() => showToast(null), 4000)
      })
      .catch((err) => {
        showToast(`Snapshot failed: ${err.message}`)
        setTimeout(() => showToast(null), 4000)
      })
  }, [captureTriggerSeq])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    if (isHeadlessRender) {
      headlessFrames.current += 1
      if (headlessFrames.current >= 4 && !window.__RENDER_READY__) {
        window.__RENDER_READY__ = true
      }
      return
    }

    if (navMode === 'walk') {
      const ws = walkState.current
      const k = keys.current
      const vm = useStore.getState().virtualMove
      const speed = k.has('shift') ? 6.8 : 3.4

      const fwd =
        (k.has('w') || k.has('arrowup') ? 1 : 0) -
        (k.has('s') || k.has('arrowdown') ? 1 : 0) +
        vm.fwd
      const strafe =
        (k.has('d') || k.has('arrowright') ? 1 : 0) -
        (k.has('a') || k.has('arrowleft') ? 1 : 0) +
        vm.strafe
      const vert = (k.has('e') ? 1 : 0) - (k.has('q') ? 1 : 0)

      if (fwd !== 0 || strafe !== 0 || vert !== 0) {
        ws.targetPos = null
      }

      const desired = new THREE.Vector3()
      if (fwd !== 0) {
        desired.x += -Math.sin(ws.yaw) * fwd
        desired.z += -Math.cos(ws.yaw) * fwd
      }
      if (strafe !== 0) {
        desired.x += Math.cos(ws.yaw) * strafe
        desired.z += -Math.sin(ws.yaw) * strafe
      }
      if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(speed)
      desired.y = vert * 2.2

      // Smooth velocity damping
      ws.vel.lerp(desired, Math.min(1, dt * 12))
      camera.position.addScaledVector(ws.vel, dt)

      // Smooth teleport glide
      if (ws.targetPos) {
        camera.position.lerp(ws.targetPos, Math.min(1, dt * 9))
        if (camera.position.distanceTo(ws.targetPos) < 0.03) {
          camera.position.copy(ws.targetPos)
          ws.targetPos = null
        }
      }
      if (ws.targetYaw !== null) {
        let diff = ws.targetYaw - ws.yaw
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        ws.yaw += diff * Math.min(1, dt * 10)
        if (Math.abs(diff) < 0.01) {
          ws.yaw = ws.targetYaw
          ws.targetYaw = null
        }
      }
      if (ws.targetPitch !== null) {
        ws.pitch += (ws.targetPitch - ws.pitch) * Math.min(1, dt * 10)
        if (Math.abs(ws.targetPitch - ws.pitch) < 0.01) {
          ws.pitch = ws.targetPitch
          ws.targetPitch = null
        }
      }

      camera.rotation.order = 'YXZ'
      camera.rotation.set(ws.pitch, ws.yaw, 0)
    }

    // Throttle 2D minimap camera cone updates (~18 Hz)
    const now = state.clock.elapsedTime
    if (now - lastTelemetry.current > 0.055) {
      lastTelemetry.current = now
      const dir = new THREE.Vector3()
      camera.getWorldDirection(dir)
      const pos: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z]
      const target: [number, number, number] = [
        pos[0] + dir.x * 4,
        pos[1] + dir.y * 4,
        pos[2] + dir.z * 4,
      ]
      const pose = poseFromPosTarget(pos, target, camera instanceof THREE.PerspectiveCamera ? camera.fov : 65)
      setCameraPose(pose)
    }
  })

  if (navMode === 'orbit' && !isHeadlessRender) {
    return (
      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.49}
        minDistance={2.0}
        maxDistance={48}
      />
    )
  }

  return null
}
