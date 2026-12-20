import type { Vec3 } from '../engine3d/types.js'

export interface Camera {
  /** Quarter turns around the vertical axis (0..3). */
  yawQuarter: number
  /** Tilt looking down, radians. */
  pitch: number
  /** Distance from the well center. */
  distance: number
  /** Focal length in pixels. */
  focal: number
}

export const defaultCamera = (): Camera => ({ yawQuarter: 0, pitch: 0.5, distance: 20, focal: 700 })

export interface Projected {
  sx: number
  sy: number
  /** Depth from the camera; bigger = farther. */
  depth: number
}

/** Project a well-space point (y up) to screen space with perspective. Well center is the origin. */
export function project(p: Vec3, well: { width: number; depth: number; height: number }, cam: Camera, cx: number, cy: number): Projected {
  const x0 = p[0] - well.width / 2
  const y0 = p[1] - well.height / 2
  const z0 = p[2] - well.depth / 2
  const a = (cam.yawQuarter % 4) * (Math.PI / 2)
  const x1 = x0 * Math.cos(a) + z0 * Math.sin(a)
  const z1 = -x0 * Math.sin(a) + z0 * Math.cos(a)
  const cp = Math.cos(cam.pitch)
  const sp = Math.sin(cam.pitch)
  const y2 = y0 * cp - z1 * sp
  const z2 = y0 * sp + z1 * cp + cam.distance
  const k = cam.focal / z2
  return { sx: cx + x1 * k, sy: cy - y2 * k, depth: z2 }
}

/** Map an on-screen direction (right/left/away/toward) to a well-space [dx, dz] for the camera yaw. */
export function screenToWell(dir: 'left' | 'right' | 'away' | 'toward', yawQuarter: number): [number, number] {
  const base: Record<string, [number, number]> = { right: [1, 0], left: [-1, 0], away: [0, 1], toward: [0, -1] }
  // inverse of project(): screen right = (cos a, sin a), away = (-sin a, cos a) in well coordinates
  const q = ((yawQuarter % 4) + 4) % 4
  const [bx, bz] = base[dir]!
  const c = [1, 0, -1, 0][q]!
  const s = [0, 1, 0, -1][q]!
  const x = bx * c - bz * s
  const z = bx * s + bz * c
  return [x === 0 ? 0 : x, z === 0 ? 0 : z]
}
