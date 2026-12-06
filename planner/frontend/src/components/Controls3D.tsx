import React, { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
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
  const cutaway = useStore((s) => s.cutaway)
  const activeLayoutId = useStore((s) => s.activeLayoutId)
  const compiled = useStore((s) => s.compiled)
  const cameraRequest = useStore((s) => s.cameraRequest)
  const setCameraPose = useStore((s) => s.setCameraPose)
  const setPointerLocked = useStore((s) => s.setPointerLocked)
  const pointerLockToggleSeq = useStore((s) => s.pointerLockToggleSeq)
  const userFov = useStore((s) => s.fov)
  const captureTriggerSeq = useStore((s) => s.captureTriggerSeq)
  const capturePendingLabel = useStore((s) => s.capturePendingLabel)
  const setSnapshots = useStore((s) => s.setSnapshots)
  const showToast = useStore((s) => s.showToast)

  const codes = useRef<Set<string>>(new Set())
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const lastPinchDist = useRef<number | null>(null)

  const flyState = useRef({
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
  const handledLockSeq = useRef(0)
  const headlessFrames = useRef(0)

  // Sync live user-adjustable FOV to Three.js camera immediately
  useEffect(() => {
    if (isHeadlessRender) return
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - userFov) > 0.01) {
      camera.fov = userFov
      camera.updateProjectionMatrix()
    }
  }, [userFov, camera, isHeadlessRender])

  // Initialize camera once when layout first loads
  useEffect(() => {
    if (!compiled || cameraRequest) return
    const firstCam = compiled.spec.cameras[0]
    if (firstCam) {
      const activeFov = isHeadlessRender ? firstCam.fov : userFov
      const pose = poseFromPosTarget(firstCam.pos, firstCam.target, activeFov)
      camera.position.set(...firstCam.pos)
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = activeFov
        camera.updateProjectionMatrix()
      }
      flyState.current.yaw = pose.yaw
      flyState.current.pitch = pose.pitch
      camera.rotation.order = 'YXZ'
      camera.rotation.set(pose.pitch, pose.yaw, 0)
      setCameraPose(pose)
    }
  }, [compiled?.spec.id])

  // Apply explicit camera requests (bookmarks, 2D plan teleport, or headless render URL params)
  useEffect(() => {
    if (!cameraRequest || cameraRequest.seq === handledSeq.current) return
    handledSeq.current = cameraRequest.seq
    const { pos, target, fov, instant } = cameraRequest
    const activeFov = isHeadlessRender ? (fov ?? 65) : userFov
    const pose = poseFromPosTarget(pos, target, activeFov)

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = activeFov
      camera.updateProjectionMatrix()
    }

    if (instant || isHeadlessRender) {
      camera.position.set(...pos)
      flyState.current.yaw = pose.yaw
      flyState.current.pitch = pose.pitch
      flyState.current.targetPos = null
      flyState.current.targetYaw = null
      flyState.current.targetPitch = null
      camera.rotation.order = 'YXZ'
      camera.rotation.set(pose.pitch, pose.yaw, 0)
      setCameraPose(pose)
    } else {
      flyState.current.targetPos = new THREE.Vector3(...pos)
      flyState.current.targetYaw = pose.yaw
      flyState.current.targetPitch = pose.pitch
    }
  }, [cameraRequest, camera, isHeadlessRender, setCameraPose])

  // Top-bar "Lock Mouse" button trigger
  useEffect(() => {
    if (isHeadlessRender || pointerLockToggleSeq === handledLockSeq.current) return
    handledLockSeq.current = pointerLockToggleSeq
    const dom = gl.domElement
    if (document.pointerLockElement === dom) {
      document.exitPointerLock()
    } else {
      dom.requestPointerLock?.()
    }
  }, [pointerLockToggleSeq, gl, isHeadlessRender])

  // Free-floating fly camera keyboard & mouse listeners
  useEffect(() => {
    if (isHeadlessRender) return
    const dom = gl.domElement
    const MAX_PITCH = 1.48

    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null
      const tag = el?.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      if (e.code === 'Space') {
        e.preventDefault()
      }
      codes.current.add(e.code)

      if (e.code === 'Digit1' && compiled?.levels[0]) {
        flyState.current.targetPos = new THREE.Vector3(
          camera.position.x,
          compiled.levels[0].elevation + 1.58,
          camera.position.z
        )
      } else if (e.code === 'Digit2' && compiled?.levels[1]) {
        flyState.current.targetPos = new THREE.Vector3(
          camera.position.x,
          compiled.levels[1].elevation + 1.58,
          camera.position.z
        )
      } else if (e.code === 'Digit3' && compiled?.levels[2]) {
        const lvl = compiled.levels[2]
        const eyeOff = Math.min(1.58, Math.max(0.95, lvl.height - 0.35))
        flyState.current.targetPos = new THREE.Vector3(
          camera.position.x,
          lvl.elevation + eyeOff,
          camera.position.z
        )
      } else if (e.code === 'KeyF') {
        if (document.pointerLockElement === dom) document.exitPointerLock()
        else dom.requestPointerLock?.()
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      codes.current.delete(e.code)
    }

    const onBlur = () => {
      codes.current.clear()
      activePointers.current.clear()
      lastPinchDist.current = null
    }

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault()
    }

    const onPointerDown = (e: PointerEvent) => {
      // Allow holding left, middle, or right mouse button (or touch) to look around
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) return
      activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (activePointers.current.size === 2) {
        const pts = Array.from(activePointers.current.values())
        lastPinchDist.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      }
      flyState.current.targetYaw = null
      flyState.current.targetPitch = null
    }

    const onPointerUp = (e: PointerEvent) => {
      activePointers.current.delete(e.pointerId)
      if (activePointers.current.size < 2) {
        lastPinchDist.current = null
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === dom) {
        flyState.current.yaw -= e.movementX * 0.0024
        flyState.current.pitch = Math.max(
          -MAX_PITCH,
          Math.min(MAX_PITCH, flyState.current.pitch - e.movementY * 0.0024)
        )
        return
      }
      const prev = activePointers.current.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (activePointers.current.size === 2) {
        // Two-finger pinch on mobile moves forward/backward smoothly
        const pts = Array.from(activePointers.current.values())
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        if (lastPinchDist.current !== null) {
          const deltaPinch = (dist - lastPinchDist.current) * 0.025
          const { yaw } = flyState.current
          camera.position.x += -Math.sin(yaw) * deltaPinch
          camera.position.z += -Math.cos(yaw) * deltaPinch
          flyState.current.targetPos = null
        }
        lastPinchDist.current = dist
      } else if (activePointers.current.size === 1) {
        // Touch uses natural grab-world panning (swipe left = look right);
        // Mouse drag matches FPS / locked-mouse look (move right = look right)
        if (e.pointerType === 'touch') {
          const sens = 0.0052
          flyState.current.yaw += dx * sens
          flyState.current.pitch = Math.max(
            -MAX_PITCH,
            Math.min(MAX_PITCH, flyState.current.pitch + dy * (sens * 0.85))
          )
        } else {
          const sens = 0.0038
          flyState.current.yaw -= dx * sens
          flyState.current.pitch = Math.max(
            -MAX_PITCH,
            Math.min(MAX_PITCH, flyState.current.pitch - dy * sens)
          )
        }
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const step = -Math.sign(e.deltaY) * 0.75
      const { yaw } = flyState.current
      camera.position.x += -Math.sin(yaw) * step
      camera.position.z += -Math.cos(yaw) * step
      flyState.current.targetPos = null
    }

    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === dom)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    dom.addEventListener('contextmenu', onContextMenu)
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('wheel', onWheel, { passive: false })
    document.addEventListener('pointerlockchange', onPointerLockChange)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      dom.removeEventListener('contextmenu', onContextMenu)
      dom.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('wheel', onWheel)
      document.removeEventListener('pointerlockchange', onPointerLockChange)
    }
  }, [gl, camera, compiled, isHeadlessRender, setPointerLocked])

  // Handle "Capture View for AI Concept Render" button
  useEffect(() => {
    if (captureTriggerSeq === 0 || captureTriggerSeq === handledCaptureSeq.current) return
    handledCaptureSeq.current = captureTriggerSeq
    gl.render(scene, camera)
    const dataUrl = gl.domElement.toDataURL('image/png')
    const { yaw, pitch } = flyState.current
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
      label: capturePendingLabel || '3D View',
      image_data_url: dataUrl,
      camera: {
        mode: 'walk',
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
        useStore.getState().showToast('Captured 3D snapshot — open Gallery to render with Gemini!')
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

    const fs = flyState.current
    const c = codes.current
    const vm = useStore.getState().virtualMove
    const vl = useStore.getState().virtualLook
    const horizSpeed = 4.6
    const vertSpeed = 3.2
    const lookYawSpeed = 2.05
    const lookPitchSpeed = 1.45

    // Right analog stick smoothly rotates/pivots the camera
    if (vl.yaw !== 0 || vl.pitch !== 0) {
      fs.targetYaw = null
      fs.targetPitch = null
      fs.yaw += vl.yaw * lookYawSpeed * dt
      fs.pitch = Math.max(-1.48, Math.min(1.48, fs.pitch + vl.pitch * lookPitchSpeed * dt))
    }

    // WASD / Arrow keys / Left analog stick move purely in the horizontal floor plane
    const fwd =
      (c.has('KeyW') || c.has('ArrowUp') ? 1 : 0) -
      (c.has('KeyS') || c.has('ArrowDown') ? 1 : 0) +
      vm.fwd
    const strafe =
      (c.has('KeyD') || c.has('ArrowRight') ? 1 : 0) -
      (c.has('KeyA') || c.has('ArrowLeft') ? 1 : 0) +
      vm.strafe
    // Space / Up button moves up, Shift / Down button moves down
    const vert =
      (c.has('Space') ? 1 : 0) -
      (c.has('ShiftLeft') || c.has('ShiftRight') ? 1 : 0) +
      vm.vert

    if (fwd !== 0 || strafe !== 0 || vert !== 0) {
      fs.targetPos = null
    }

    const desired = new THREE.Vector3()
    if (fwd !== 0) {
      desired.x += -Math.sin(fs.yaw) * fwd
      desired.z += -Math.cos(fs.yaw) * fwd
    }
    if (strafe !== 0) {
      desired.x += Math.cos(fs.yaw) * strafe
      desired.z += -Math.sin(fs.yaw) * strafe
    }
    const horizMag = Math.hypot(desired.x, desired.z)
    if (horizMag > 0) {
      // Preserve analog stick partial-tilt speed up to 1.0, clamp keyboard diagonals to 1.0
      const scale = Math.min(1, horizMag) * horizSpeed / horizMag
      desired.x *= scale
      desired.z *= scale
    }
    desired.y = Math.max(-1, Math.min(1, vert)) * vertSpeed

    // Smooth velocity damping
    fs.vel.lerp(desired, Math.min(1, dt * 13))
    camera.position.addScaledVector(fs.vel, dt)

    // Smooth teleport glide
    if (fs.targetPos) {
      camera.position.lerp(fs.targetPos, Math.min(1, dt * 9))
      if (camera.position.distanceTo(fs.targetPos) < 0.03) {
        camera.position.copy(fs.targetPos)
        fs.targetPos = null
      }
    }
    if (fs.targetYaw !== null) {
      let diff = fs.targetYaw - fs.yaw
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      fs.yaw += diff * Math.min(1, dt * 10)
      if (Math.abs(diff) < 0.01) {
        fs.yaw = fs.targetYaw
        fs.targetYaw = null
      }
    }
    if (fs.targetPitch !== null) {
      fs.pitch += (fs.targetPitch - fs.pitch) * Math.min(1, dt * 10)
      if (Math.abs(fs.targetPitch - fs.pitch) < 0.01) {
        fs.pitch = fs.targetPitch
        fs.targetPitch = null
      }
    }

    camera.rotation.order = 'YXZ'
    camera.rotation.set(fs.pitch, fs.yaw, 0)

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
      const pose = poseFromPosTarget(
        pos,
        target,
        camera instanceof THREE.PerspectiveCamera ? camera.fov : 65
      )
      setCameraPose(pose)
    }
  })

  return null
}
