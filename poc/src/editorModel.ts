// PoC-02：元素数组由底到顶排列，位置统一表示元素中心。
import { hitsPhoto } from './photoGesture.ts'
import type { Point, Pose } from './photoGesture.ts'

type BaseElement = Pose & { id: string; name: string; width: number; height: number }
export type PhotoElement = BaseElement & { kind: 'photo'; image: HTMLImageElement | HTMLCanvasElement; frame: boolean }
export type TextElement = BaseElement & { kind: 'text'; text: string }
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
  return { ...item, id, name: item.name + ' 副本', x: Math.min(520, item.x + 20), y: Math.min(720, item.y + 20) }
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
