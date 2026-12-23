// PoC-02：元素数组由底到顶排列，位置统一表示元素中心。
import { hitsPhoto, pointerDistance } from './photoGesture.ts'
import type { Point, Pose } from './photoGesture.ts'

type BaseElement = Pose & { origin?: Point; id: string; name: string; width: number; height: number; sourceKey?: string }
export type PhotoElement = BaseElement & { kind: 'photo'; image: HTMLImageElement | HTMLCanvasElement; frame: boolean }
export type TextElement = BaseElement & { kind: 'text'; text: string; fontSize?: number; fontStyle?: string; align?: 'left' | 'center' | 'right'; color?: string }
export type EditorElement = PhotoElement | TextElement
export type OrderAction = 'up' | 'down' | 'top' | 'bottom'

// 从最上层向下查找；完全遮挡的元素仍可从列表选择。
export function hitElement(items: EditorElement[], point: Point): EditorElement | undefined {
  return items.findLast(item => hitsPhoto(point, item, item.width, item.height,
    item.kind === 'photo' && item.frame ? 6 : 0))
}

export function reorderElement(items: EditorElement[], id: string, action: OrderAction): EditorElement[] {
  const from = items.findIndex(item => item.id === id)
  if (from < 0) return items
  const to = action === 'top' ? items.length - 1 : action === 'bottom' ? 0 :
    Math.max(0, Math.min(items.length - 1, from + (action === 'up' ? 1 : -1)))
  if (from === to) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function patchPose(items: EditorElement[], id: string, patch: Partial<Pose>): EditorElement[] {
  return items.map(item => item.id === id ? { ...item, ...patch } : item)
}

// 复制仅创建新的元素实例；照片复用同一只读位图，不重复解码。
export function copyElement(item: EditorElement, id: string): EditorElement {
  return { ...item, origin: undefined, id, sourceKey: undefined, name: item.name + ' 副本', x: item.x + 20, y: item.y + 20 }
}

export function removeElement(items: EditorElement[], id: string): EditorElement[] {
  return items.filter(item => item.id !== id)
}

export function photoSize(width: number, height: number) {
  const factor = Math.min(320 / width, 230 / height)
  return { width: width * factor, height: height * factor }
}

// 初次导入错开元素，避免多张照片完全重合。
export function initialCenter(index: number): Point {
  return { x: index % 2 === 0 ? 190 : 370, y: 155 + (Math.floor(index / 2) % 3) * 190 }
}

// 焦点模式的短名称与原始文件名无关，稳定 ID 在排序、复制后仍可辨识。
export function layerLabel(item: EditorElement): string {
  const field = item.sourceKey?.slice(5)
  if (item.sourceKey?.startsWith('text:')) {
    const labels: Record<string, string> = { title: '标题', date: '日期', location: '地点', body: '正文', meta: '日期/地点' }
    if (field && labels[field]) return labels[field]
  }
  return (item.kind === 'photo' ? '照片 ' : '文字 ') + item.id.replace(/^element-/, '').padStart(2, '0')
}

export type Tap = Point & { id: string; time: number; pointerType: string }

// 用屏幕 CSS 像素识别点击，不受画布预览比例影响。
export function isTapMovement(before: Point, after: Point): boolean {
  return Math.hypot(after.x - before.x, after.y - before.y) <= 8
}

export function isDoubleTap(first: Tap | null, next: Tap): boolean {
  if (!first) return false
  const interval = next.time - first.time
  return first.id === next.id && first.pointerType === next.pointerType &&
    interval >= 0 && interval <= 350 && Math.hypot(next.x - first.x, next.y - first.y) <= 24
}

// 透明度只属于编辑预览，不写入元素模型，也不改变图层顺序。
export function focusOpacity(id: string, focusId: string | null): number {
  return focusId && id !== focusId ? 0.3 : 1
}

export function recoverCenter(items: EditorElement[], id: string, width: number, height: number): EditorElement[] {
  return patchPose(items, id, { x: width / 2, y: height / 2 })
}

// 同步生成导出画布期间恢复原始不透明度；异常时也还原编辑预览。
// 不创建新图层、不缓存滤镜、不异步修改正在编辑的场景。
type OpacityNode = { opacity(): number; opacity(value: number): unknown }
export function withFullOpacity<T>(nodes: OpacityNode[], render: () => T): T {
  const changed = nodes.map(node => ({ node, previous: node.opacity() })).filter(item => item.previous !== 1)
  try {
    for (const { node } of changed) node.opacity(1)
    return render()
  } finally {
    for (const { node, previous } of changed) node.opacity(previous)
  }
}

// 02C：取消业务缩放上下限。仅在极端数值处保护 Canvas、CSS 和除法运算。
// 这些是数值保护阈值，不是产品允许尺寸或已经实测的性能上限。
const MIN_RENDER_ZOOM = 0.000001
const MAX_RENDER_ZOOM = 10000

export function safeZoom(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback
  return Math.max(MIN_RENDER_ZOOM, Math.min(MAX_RENDER_ZOOM, value))
}

// 单照片验收基线仍使用原 pinchZoom；多元素采用独立的自由缩放规则。
export function freePinchZoom(startZoom: number, startDistance: number, a: Point, b: Point): number {
  if (!Number.isFinite(startDistance) || startDistance < 2) return startZoom
  const distance = pointerDistance(a, b)
  if (!Number.isFinite(distance)) return startZoom
  return safeZoom(Math.max(MIN_RENDER_ZOOM, startZoom * distance / startDistance), startZoom)
}

// 角度取模只统一数据表示，不限制实际旋转方向或圈数。
export function normalizeRotation(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback
  return ((value % 360) + 360) % 360
}

export function moveWithOrigin(items: EditorElement[], id: string, point: Point) {
  return items.map(e => e.id !== id ? e : {
    ...e, ...point, origin: e.sourceKey ? undefined : e.origin ?? { x: e.x, y: e.y }
  })
}

export function resetPosition(items: EditorElement[], id: string, defaults: EditorElement[], width: number, height: number) {
  const item = items.find(e => e.id === id)
  if (!item) return items
  const point = item.sourceKey ? defaults.find(e => e.sourceKey === item.sourceKey) : item.origin ?? item
  if (!point || point.x < 0 || point.y < 0 || point.x > width || point.y > height)
    return recoverCenter(items, id, width, height)
  return patchPose(items, id, { x: point.x, y: point.y })
}
