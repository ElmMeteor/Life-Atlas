// PoC-01C: all geometry uses logical canvas coordinates, not screen pixels.
export type Point = { x: number; y: number }
export type Pose = Point & { zoom: number; rotation: number }

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const center = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
const rotate = (p: Point, degrees: number): Point => {
  const rad = degrees * Math.PI / 180
  return { x: p.x * Math.cos(rad) - p.y * Math.sin(rad), y: p.x * Math.sin(rad) + p.y * Math.cos(rad) }
}

// Hit testing includes the current photo rotation/scale and optional frame.
export function hitsPhoto(p: Point, pose: Pose, width: number, height: number, margin: number): boolean {
  const local = rotate({ x: p.x - pose.x, y: p.y - pose.y }, -pose.rotation)
  return local.x / pose.zoom >= -margin && local.x / pose.zoom <= width + margin &&
    local.y / pose.zoom >= -margin && local.y / pose.zoom <= height + margin
}

export function movePhoto(pose: Pose, before: Point, after: Point): Pose {
  return { ...pose, x: pose.x + after.x - before.x, y: pose.y + after.y - before.y }
}

// Keep the point under the two-finger midpoint anchored, including at scale/rotation limits.
export function transformPhoto(pose: Pose, a: Point, b: Point, nextA: Point, nextB: Point): Pose {
  const oldDistance = distance(a, b)
  const newDistance = distance(nextA, nextB)
  if (oldDistance < 2 || newDistance < 2) return pose
  const before = center(a, b)
  const after = center(nextA, nextB)
  const delta = ((angle(nextA, nextB) - angle(a, b) + 540) % 360) - 180
  const zoom = clamp(pose.zoom * newDistance / oldDistance, 0.35, 1.4)
  const rotation = clamp(pose.rotation + delta, -35, 35)
  const offset = rotate({ x: pose.x - before.x, y: pose.y - before.y }, rotation - pose.rotation)
  const factor = zoom / pose.zoom
  return { x: after.x + offset.x * factor, y: after.y + offset.y * factor, zoom, rotation }
}
