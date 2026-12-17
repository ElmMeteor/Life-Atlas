// PoC-01D：所有坐标均为逻辑画布坐标，位置表示照片中心。
export type Point = { x: number; y: number }
export type Pose = Point & { zoom: number; rotation: number }

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const pointerDistance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

const rotate = (p: Point, degrees: number): Point => {
  const rad = degrees * Math.PI / 180
  return { x: p.x * Math.cos(rad) - p.y * Math.sin(rad), y: p.x * Math.sin(rad) + p.y * Math.cos(rad) }
}

// 将触点反向旋转、缩放到照片局部坐标，以中心为原点进行命中判断。
export function hitsPhoto(p: Point, pose: Pose, width: number, height: number, margin: number): boolean {
  const local = rotate({ x: p.x - pose.x, y: p.y - pose.y }, -pose.rotation)
  return Math.abs(local.x / pose.zoom) <= width / 2 + margin &&
    Math.abs(local.y / pose.zoom) <= height / 2 + margin
}

// 单指仅改变中心位置，保留原有缩放比例和旋转角度。
export function movePhoto(pose: Pose, before: Point, after: Point): Pose {
  return { ...pose, x: pose.x + after.x - before.x, y: pose.y + after.y - before.y }
}

// 双指仅根据两指间距计算缩放，不计算中点位置或角度。
export function pinchZoom(startZoom: number, startDistance: number, a: Point, b: Point): number {
  if (startDistance < 2) return startZoom
  return clamp(startZoom * pointerDistance(a, b) / startDistance, 0.35, 1.4)
}
