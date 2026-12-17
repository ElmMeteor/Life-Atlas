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
