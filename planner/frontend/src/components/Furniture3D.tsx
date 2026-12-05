import React from 'react'
import type { FurnitureSpec } from '../types'

interface Props {
  items: FurnitureSpec[]
  levelElevation: number
  levelHeight: number
}

const WOOD = '#c29668'
const WOOD_DARK = '#8c643f'
const FABRIC = '#8c9986'
const LINEN = '#efeae0'
const CERAMIC = '#f5f4f0'
const METAL = '#3a3e3c'
const COUNTER_TOP = '#ebe6dc'

function Piece({ item, levelHeight }: { item: FurnitureSpec; levelHeight: number }) {
  const { preset, w, d } = item
  const h = item.h ?? 0.85

  switch (preset) {
    case 'sofa':
      return (
        <group>
          {/* Base & cushions */}
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.36, d]} />
            <meshStandardMaterial color={item.color ?? FABRIC} roughness={0.88} />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, 0.56, -d / 2 + 0.12]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.44, 0.22]} />
            <meshStandardMaterial color={item.color ?? FABRIC} roughness={0.9} />
          </mesh>
          {/* Armrests */}
          <mesh position={[-w / 2 + 0.1, 0.44, 0]} castShadow>
            <boxGeometry args={[0.18, 0.3, d]} />
            <meshStandardMaterial color={item.color ?? FABRIC} roughness={0.9} />
          </mesh>
          <mesh position={[w / 2 - 0.1, 0.44, 0]} castShadow>
            <boxGeometry args={[0.18, 0.3, d]} />
            <meshStandardMaterial color={item.color ?? FABRIC} roughness={0.9} />
          </mesh>
          {/* Wood legs */}
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.12), 0.04, sz * (d / 2 - 0.12)]}>
                <cylinderGeometry args={[0.025, 0.02, 0.08, 8]} />
                <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
              </mesh>
            ))
          )}
        </group>
      )

    case 'coffee_table':
      return (
        <group>
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.045, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.62} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.1), 0.18, sz * (d / 2 - 0.08)]} castShadow>
                <boxGeometry args={[0.04, 0.34, 0.04]} />
                <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
              </mesh>
            ))
          )}
        </group>
      )

    case 'tv_console':
      return (
        <group>
          <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.42, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.65} />
          </mesh>
          {/* Flat screen TV */}
          <mesh position={[0, 0.92, -d * 0.12]} castShadow>
            <boxGeometry args={[Math.min(w * 0.72, 1.55), 0.85, 0.05]} />
            <meshStandardMaterial color="#1f2221" roughness={0.28} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.48, -d * 0.12]}>
            <boxGeometry args={[0.35, 0.08, 0.18]} />
            <meshStandardMaterial color={METAL} roughness={0.4} />
          </mesh>
        </group>
      )

    case 'dining_table':
    case 'deck_table': {
      const tableColor = preset === 'deck_table' ? '#9e7047' : WOOD
      return (
        <group>
          <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.05, d]} />
            <meshStandardMaterial color={tableColor} roughness={0.65} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.1), 0.36, sz * (d / 2 - 0.09)]} castShadow>
                <boxGeometry args={[0.055, 0.72, 0.055]} />
                <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
              </mesh>
            ))
          )}
          {/* Minimalist timber dining chairs */}
          {[-w * 0.26, w * 0.26].map((cx, i) =>
            [-1, 1].map((side) => (
              <group key={`${i}_${side}`} position={[cx, 0, side * (d / 2 + 0.26)]}>
                <mesh position={[0, 0.44, 0]} castShadow>
                  <boxGeometry args={[0.42, 0.04, 0.42]} />
                  <meshStandardMaterial color={WOOD} roughness={0.68} />
                </mesh>
                <mesh position={[0, 0.65, side * 0.19]} castShadow>
                  <boxGeometry args={[0.42, 0.36, 0.035]} />
                  <meshStandardMaterial color={WOOD} roughness={0.68} />
                </mesh>
                {[-0.17, 0.17].map((lx) =>
                  [-0.17, 0.17].map((lz) => (
                    <mesh key={`${lx}_${lz}`} position={[lx, 0.22, lz]} castShadow>
                      <boxGeometry args={[0.035, 0.44, 0.035]} />
                      <meshStandardMaterial color={WOOD_DARK} roughness={0.72} />
                    </mesh>
                  ))
                )}
              </group>
            ))
          )}
        </group>
      )
    }

    case 'desk':
      return (
        <group>
          <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.045, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.6} />
          </mesh>
          <mesh position={[-w / 2 + 0.05, 0.36, 0]} castShadow>
            <boxGeometry args={[0.05, 0.72, d - 0.06]} />
            <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
          </mesh>
          <mesh position={[w / 2 - 0.05, 0.36, 0]} castShadow>
            <boxGeometry args={[0.05, 0.72, d - 0.06]} />
            <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
          </mesh>
          {/* Chair */}
          <group position={[0, 0, d / 2 + 0.28]}>
            <mesh position={[0, 0.45, 0]} castShadow>
              <boxGeometry args={[0.46, 0.05, 0.46]} />
              <meshStandardMaterial color={FABRIC} roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.72, 0.2]} castShadow>
              <boxGeometry args={[0.46, 0.42, 0.05]} />
              <meshStandardMaterial color={FABRIC} roughness={0.85} />
            </mesh>
          </group>
        </group>
      )

    case 'kitchen_counter':
    case 'island':
      return (
        <group>
          {/* Warm wood custom cabinetry base */}
          <mesh position={[0, 0.41, 0]} castShadow receiveShadow>
            <boxGeometry args={[w - 0.02, 0.82, d - 0.02]} />
            <meshStandardMaterial color={preset === 'island' ? '#b88b5d' : WOOD} roughness={0.68} />
          </mesh>
          {/* Countertop */}
          <mesh position={[0, 0.845, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.05, d]} />
            <meshStandardMaterial color={COUNTER_TOP} roughness={0.35} />
          </mesh>
        </group>
      )

    case 'cooktop':
      return (
        <group>
          {/* Sleek flush induction plate */}
          <mesh position={[0, 0.875, 0]}>
            <boxGeometry args={[w * 0.86, 0.015, d * 0.92]} />
            <meshStandardMaterial color="#1d201f" roughness={0.18} metalness={0.35} />
          </mesh>
          {/* Range hood suspended cleanly above window */}
          <mesh position={[0, 2.02, 0]} castShadow>
            <boxGeometry args={[w * 0.92, 0.1, d * 1.15]} />
            <meshStandardMaterial color="#2c302e" roughness={0.38} metalness={0.45} />
          </mesh>
          <mesh position={[0, 2.32, 0]} castShadow>
            <boxGeometry args={[0.32, 0.52, 0.36]} />
            <meshStandardMaterial color="#2c302e" roughness={0.38} metalness={0.45} />
          </mesh>
        </group>
      )

    case 'sink':
      return (
        <group>
          <mesh position={[0, 0.875, 0]}>
            <boxGeometry args={[w, 0.02, d]} />
            <meshStandardMaterial color="#c4c8c7" roughness={0.25} metalness={0.65} />
          </mesh>
          {/* Faucet */}
          <mesh position={[0, 1.04, d / 2 - 0.06]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.32, 10]} />
            <meshStandardMaterial color="#b4b8b8" roughness={0.2} metalness={0.8} />
          </mesh>
        </group>
      )

    case 'dishwasher':
      return (
        <mesh position={[0, 0.42, 0]}>
          <boxGeometry args={[w - 0.02, 0.8, d + 0.01]} />
          <meshStandardMaterial color="#d2c9bc" roughness={0.45} metalness={0.12} />
        </mesh>
      )

    case 'fridge':
      return (
        <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 1.9, d]} />
          <meshStandardMaterial color="#d8d6d0" roughness={0.32} metalness={0.25} />
        </mesh>
      )

    case 'bed_single':
    case 'bed_queen':
    case 'bed_king':
      return (
        <group>
          {/* Timber platform frame */}
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.22, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.68} />
          </mesh>
          {/* Headboard */}
          <mesh position={[0, 0.56, -d / 2 + 0.04]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.92, 0.08]} />
            <meshStandardMaterial color={WOOD_DARK} roughness={0.68} />
          </mesh>
          {/* Mattress & Duvet */}
          <mesh position={[0, 0.38, 0.03]} castShadow receiveShadow>
            <boxGeometry args={[w - 0.08, 0.24, d - 0.14]} />
            <meshStandardMaterial color={LINEN} roughness={0.92} />
          </mesh>
          {/* Throw blanket */}
          <mesh position={[0, 0.39, d * 0.2]} castShadow>
            <boxGeometry args={[w - 0.05, 0.245, d * 0.48]} />
            <meshStandardMaterial color="#a8b4a0" roughness={0.92} />
          </mesh>
          {/* Pillows */}
          {(preset === 'bed_single' ? [0] : [-w * 0.23, w * 0.23]).map((px, i) => (
            <mesh key={i} position={[px, 0.54, -d / 2 + 0.32]} castShadow>
              <boxGeometry args={[preset === 'bed_single' ? w * 0.65 : w * 0.4, 0.12, 0.36]} />
              <meshStandardMaterial color="#faf8f4" roughness={0.9} />
            </mesh>
          ))}
        </group>
      )

    case 'wardrobe':
    case 'bookshelf': {
      const hh = item.h ?? (preset === 'wardrobe' ? 2.15 : 1.9)
      return (
        <mesh position={[0, hh / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, hh, d]} />
          <meshStandardMaterial color={preset === 'wardrobe' ? '#d4b48c' : WOOD} roughness={0.72} />
        </mesh>
      )
    }

    case 'toilet':
      return (
        <group>
          <mesh position={[0, 0.22, 0.1]} castShadow>
            <boxGeometry args={[w, 0.42, d * 0.68]} />
            <meshStandardMaterial color={CERAMIC} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.48, -d * 0.32]} castShadow>
            <boxGeometry args={[w * 0.92, 0.56, d * 0.32]} />
            <meshStandardMaterial color={CERAMIC} roughness={0.22} />
          </mesh>
        </group>
      )

    case 'vanity':
      return (
        <group>
          <mesh position={[0, 0.41, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.82, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.84, 0]}>
            <boxGeometry args={[w + 0.02, 0.05, d + 0.02]} />
            <meshStandardMaterial color={CERAMIC} roughness={0.25} />
          </mesh>
          {/* Mirror above */}
          <mesh position={[0, 1.48, -d / 2 + 0.02]}>
            <boxGeometry args={[w * 0.92, 0.85, 0.03]} />
            <meshStandardMaterial color="#cfdbe0" roughness={0.08} metalness={0.75} />
          </mesh>
        </group>
      )

    case 'bathtub':
      return (
        <group>
          <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.6, d]} />
            <meshStandardMaterial color={CERAMIC} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <boxGeometry args={[w - 0.14, 0.18, d - 0.16]} />
            <meshStandardMaterial color="#cbe0e8" roughness={0.15} />
          </mesh>
        </group>
      )

    case 'shower':
      return (
        <group>
          <mesh position={[0, 0.04, 0]} receiveShadow>
            <boxGeometry args={[w, 0.08, d]} />
            <meshStandardMaterial color="#e8e6e0" roughness={0.4} />
          </mesh>
          <mesh position={[-w / 2 + 0.02, 1.05, 0]}>
            <boxGeometry args={[0.03, 2.05, d]} />
            <meshPhysicalMaterial color="#dceef5" transparent opacity={0.28} roughness={0.08} depthWrite={false} />
          </mesh>
        </group>
      )

    case 'washer':
      return (
        <group>
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[w, 0.9, d]} />
            <meshStandardMaterial color="#f2f1ed" roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.46, d / 2 + 0.005]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.21, 0.21, 0.02, 20]} />
            <meshStandardMaterial color="#4a5054" roughness={0.2} metalness={0.4} />
          </mesh>
        </group>
      )

    case 'stairs': {
      // Clean U-turn timber staircase rising through levelHeight + slab
      const riseTotal = levelHeight + 0.22
      const stepsPerFlight = 7
      const stepH = riseTotal / (stepsPerFlight * 2 + 1)
      const flightW = d * 0.42
      const runLen = w * 0.68
      const stepD = runLen / stepsPerFlight
      return (
        <group>
          {/* First flight (north side, climbing +X) */}
          {Array.from({ length: stepsPerFlight }).map((_, i) => (
            <mesh
              key={`f1_${i}`}
              position={[-w / 2 + stepD * (i + 0.5), stepH * (i + 1), -d / 2 + flightW / 2]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[stepD, 0.055, flightW]} />
              <meshStandardMaterial color={WOOD} roughness={0.65} />
            </mesh>
          ))}
          {/* Mid landing */}
          <mesh
            position={[w / 2 - (w - runLen) / 2, stepH * (stepsPerFlight + 1), 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[w - runLen, 0.065, d]} />
            <meshStandardMaterial color={WOOD} roughness={0.65} />
          </mesh>
          {/* Second flight (south side, climbing -X) */}
          {Array.from({ length: stepsPerFlight }).map((_, i) => (
            <mesh
              key={`f2_${i}`}
              position={[
                -w / 2 + runLen - stepD * (i + 0.5),
                stepH * (stepsPerFlight + 2 + i),
                d / 2 - flightW / 2,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[stepD, 0.055, flightW]} />
              <meshStandardMaterial color={WOOD} roughness={0.65} />
            </mesh>
          ))}
        </group>
      )
    }

    case 'car':
      return (
        <group>
          {/* Clean minimalist architectural car silhouette */}
          <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.68, d]} />
            <meshStandardMaterial color="#6d787d" roughness={0.35} metalness={0.35} />
          </mesh>
          <mesh position={[0, 1.06, 0.15]} castShadow>
            <boxGeometry args={[w * 0.82, 0.48, d * 0.52]} />
            <meshStandardMaterial color="#586368" roughness={0.28} metalness={0.4} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh
                key={`${sx}${sz}`}
                position={[sx * (w / 2 - 0.08), 0.28, sz * (d * 0.32)]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.28, 0.28, 0.18, 16]} />
                <meshStandardMaterial color="#232526" roughness={0.85} />
              </mesh>
            ))
          )}
        </group>
      )

    case 'tree': {
      const th = item.h ?? 3.4
      return (
        <group>
          {/* Japanese maple / courtyard tree */}
          <mesh position={[0, th * 0.28, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.11, th * 0.56, 8]} />
            <meshStandardMaterial color="#6a523c" roughness={0.92} />
          </mesh>
          <mesh position={[0, th * 0.68, 0]} castShadow receiveShadow>
            <dodecahedronGeometry args={[w * 0.48, 1]} />
            <meshStandardMaterial color="#5c7d4b" roughness={0.88} />
          </mesh>
          <mesh position={[w * 0.22, th * 0.58, d * 0.15]} castShadow>
            <dodecahedronGeometry args={[w * 0.32, 1]} />
            <meshStandardMaterial color="#6d8f59" roughness={0.88} />
          </mesh>
        </group>
      )
    }

    case 'round_dining_table': {
      const r = Math.min(w, d) / 2
      return (
        <group>
          <mesh position={[0, 0.73, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[r, r, 0.05, 28]} />
            <meshStandardMaterial color={item.color ?? WOOD} roughness={0.62} />
          </mesh>
          {[0, 1, 2, 3].map((i) => {
            const ang = (i * Math.PI) / 2 + Math.PI / 4
            const lx = Math.cos(ang) * (r * 0.6)
            const lz = Math.sin(ang) * (r * 0.6)
            return (
              <mesh key={`leg_${i}`} position={[lx, 0.36, lz]} castShadow>
                <cylinderGeometry args={[0.028, 0.022, 0.72, 10]} />
                <meshStandardMaterial color={WOOD_DARK} roughness={0.7} />
              </mesh>
            )
          })}
          {[0, 1, 2, 3].map((i) => {
            const ang = (i * Math.PI) / 2 + Math.PI / 4
            const cx = Math.cos(ang) * (r + 0.3)
            const cz = Math.sin(ang) * (r + 0.3)
            return (
              <group key={`ch_${i}`} position={[cx, 0, cz]} rotation={[0, -ang - Math.PI / 2, 0]}>
                <mesh position={[0, 0.44, 0]} castShadow>
                  <boxGeometry args={[0.42, 0.04, 0.42]} />
                  <meshStandardMaterial color={WOOD} roughness={0.68} />
                </mesh>
                <mesh position={[0, 0.66, 0.19]} castShadow>
                  <boxGeometry args={[0.42, 0.38, 0.035]} />
                  <meshStandardMaterial color={WOOD} roughness={0.68} />
                </mesh>
              </group>
            )
          })}
        </group>
      )
    }

    case 'window_bench':
      return (
        <group>
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.06, d]} />
            <meshStandardMaterial color={item.color ?? WOOD} roughness={0.62} />
          </mesh>
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w - 0.08, 0.38, d - 0.08]} />
            <meshStandardMaterial color={WOOD_DARK} roughness={0.72} />
          </mesh>
        </group>
      )

    case 'attic_hatch':
      return (
        <group>
          <mesh position={[0, 0.015, 0]} receiveShadow>
            <boxGeometry args={[w, 0.03, d]} />
            <meshStandardMaterial color="#b38858" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.035, 0]}>
            <boxGeometry args={[w - 0.08, 0.012, d - 0.08]} />
            <meshStandardMaterial color="#8e6942" roughness={0.8} />
          </mesh>
        </group>
      )

    case 'ac_unit':
      return (
        <mesh position={[0, 0.22, 0]} castShadow>
          <boxGeometry args={[w, 0.28, d]} />
          <meshStandardMaterial color="#f2f1ed" roughness={0.35} />
        </mesh>
      )

    case 'shrub': {
      const sh = item.h ?? 0.95
      return (
        <mesh position={[0, sh * 0.48, 0]} castShadow receiveShadow>
          <dodecahedronGeometry args={[Math.min(w, d) * 0.5, 1]} />
          <meshStandardMaterial color="#5e7f4e" roughness={0.92} />
        </mesh>
      )
    }

    default:
      return (
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={item.color ?? WOOD} roughness={0.72} />
        </mesh>
      )
  }
}

export const Furniture3D: React.FC<Props> = ({ items, levelElevation, levelHeight }) => {
  return (
    <group position={[0, levelElevation, 0]}>
      {items.map((item) => (
        <group
          key={item.id}
          position={[item.x, item.elevation, item.y]}
          rotation={[0, -(item.rot * Math.PI) / 180, 0]}
        >
          <Piece item={item} levelHeight={levelHeight} />
        </group>
      ))}
    </group>
  )
}
