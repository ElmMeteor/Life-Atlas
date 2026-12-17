// PoC-03D：共享内容只有一份；模板只存布局差异、顺序、隐藏状态和独立元素。
import { createTemplateDocument, TEMPLATES, validRecordDate } from './templateModel.ts'
import type { Asset, EditorDocument, Palette, RecordContent, Template } from './templateModel.ts'
import { initialCenter, photoSize } from './editorModel.ts'
import type { EditorElement, PhotoElement, TextElement } from './editorModel.ts'

export type RecordField = 'title' | 'date' | 'location' | 'body'
export function boundField(item: EditorElement | undefined): RecordField | undefined {
  const key = item?.sourceKey
  if (key === 'text:title' || key === 'text:date' || key === 'text:location' || key === 'text:body') return key.slice(5) as RecordField
}
export function boundPhoto(item: EditorElement | undefined): number | undefined {
  if (item?.kind !== 'photo' || !item.sourceKey?.startsWith('photo:')) return
  const n = Number(item.sourceKey.slice(6))
  return Number.isInteger(n) && n >= 0 ? n : undefined
}
export const FIELD_LABELS: Record<RecordField, string> = { title: '标题', date: '日期', location: '地点', body: '正文' }

// 日期、地点拆为两个真实字段；旧原型定义不变。
export const UNIFIED_TEMPLATES: Template[] = TEMPLATES.map(t => ({
  ...t,
  textSlots: t.textSlots.flatMap(s => s.field !== 'meta' ? [s] : [
    { ...s, field: 'date' as const, width: Math.floor(s.width * 0.44), align: 'left' as const },
    { ...s, field: 'location' as const, x: s.x + Math.floor(s.width * 0.44) + 8,
      width: s.width - Math.floor(s.width * 0.44) - 8, align: 'left' as const },
  ]),
}))
UNIFIED_TEMPLATES.push({
  id: 'blank', name: '空白画布', description: '竖版 · 从零自由创作', width: 560, height: 760,
  palette: { name: '暖白', bg: '#f7f3e9', fg: '#344b41' }, photoLayouts: [], textSlots: [],
})

// 绑定元素只保存允许手动改变的布局属性，不存文字或位图。
type Geometry = Pick<EditorElement, 'x' | 'y' | 'width' | 'height' | 'zoom' | 'rotation'> &
  Pick<TextElement, 'fontSize' | 'fontStyle' | 'align' | 'color'> & Pick<PhotoElement, 'frame'>
type BoundLayout = { sourceKey: string; id: string; patch: Partial<Geometry> }
type Entry = { kind: 'bound'; layout: BoundLayout } | { kind: 'independent'; element: EditorElement }
export type TemplateLayout = { entries: Entry[]; hidden: string[]; palette?: Palette }
export type Layouts = Partial<Record<string, TemplateLayout>>
export type Project = { content: RecordContent; layouts: Layouts }

function geometry(item: EditorElement): Partial<Geometry> {
  const { x, y, width, height, zoom, rotation } = item
  const common = { x, y, width, height, zoom, rotation }
  return item.kind === 'photo' ? { ...common, frame: item.frame } :
    { ...common, fontSize: item.fontSize, fontStyle: item.fontStyle, align: item.align, color: item.color }
}

export function generateUnified(content: RecordContent, template: Template) {
  return createTemplateDocument(content, template, true)
}
export function materializeLayout(base: EditorDocument, layout?: TemplateLayout): EditorDocument {
  if (!layout) return base
  const source = new Map(base.elements.map(e => [e.sourceKey, e]))
  const hidden = new Set(layout.hidden)
  const used = new Set<string>()
  const ids = new Set<string>()
  const elements: EditorElement[] = []
  for (const entry of layout.entries) {
    if (entry.kind === 'independent') {
      elements.push(entry.element)
      ids.add(entry.element.id)
      continue
    }
    const { sourceKey, id, patch } = entry.layout
    const item = source.get(sourceKey)
    if (!item || hidden.has(sourceKey)) continue
    elements.push({ ...item, ...patch, id } as EditorElement)
    used.add(sourceKey)
    ids.add(id)
  }
  let n = Math.max(0, ...base.elements.map(e => Number(e.id.slice(8)) || 0), ...elements.map(e => Number(e.id.slice(8)) || 0))
  const photos: EditorElement[] = []
  const text: EditorElement[] = []
  for (const item of base.elements) {
    if (!item.sourceKey || used.has(item.sourceKey) || hidden.has(item.sourceKey)) continue
    let id = item.id
    while (ids.has(id)) id = 'element-' + ++n
    ids.add(id)
    ;(item.kind === 'photo' ? photos : text).push({ ...item, id })
  }
  return { ...base, palette: layout.palette ?? base.palette, elements: [...photos, ...elements, ...text] }
}

export function captureLayout(base: EditorDocument, next: EditorElement[], previous?: TemplateLayout): TemplateLayout {
  const source = new Map(base.elements.map(e => [e.sourceKey, e]))
  const present = new Set(next.map(e => e.sourceKey))
  const hidden = new Set(previous?.hidden ?? [])
  for (const item of base.elements) {
    if (item.sourceKey && !present.has(item.sourceKey)) hidden.add(item.sourceKey)
  }
  const entries: Entry[] = next.map(item => {
    const key = item.sourceKey
    const original = source.get(key)
    if (!key || !original) return { kind: 'independent', element: item }
    hidden.delete(key)
    const values = geometry(item)
    const defaults = geometry(original)
    const patch = Object.fromEntries(Object.entries(values).filter(([k,v]) => v !== defaults[k as keyof Geometry])) as Partial<Geometry>
    return { kind: 'bound', layout: { sourceKey: key, id: item.id, patch } }
  })
  // 当前未使用的槽位不删除其历史排版；再次出现时可恢复。
  for (const entry of previous?.entries ?? []) {
    if (entry.kind === 'bound' && !source.has(entry.layout.sourceKey) && !present.has(entry.layout.sourceKey)) entries.push(entry)
  }
  return { entries, hidden: [...hidden], palette: previous?.palette }
}

export function updateField(content: RecordContent, field: RecordField, value: string): RecordContent {
  if (field === 'date' && !validRecordDate(value)) return content
  return { ...content, [field]: value }
}
export function replaceAsset(content: RecordContent, index: number, asset: Asset): RecordContent {
  if (!content.photos[index]) return content
  return { ...content, photos: content.photos.map((old, i) => i === index ? asset : old) }
}
export function resetLayout(layouts: Layouts, id: string): Layouts {
  const next = { ...layouts }
  delete next[id]
  return next
}
export function restoreField(layout: TemplateLayout | undefined, field: RecordField): TemplateLayout | undefined {
  if (!layout) return layout
  return { ...layout, hidden: layout.hidden.filter(key => key !== 'text:' + field) }
}

// 空白画布使用独立元素；可以显式将共享素材添加到画布，不影响其他模板。
export function appendBlankPhotos(elements: EditorElement[], assets: Asset[]): EditorElement[] {
  let n = Math.max(1000, ...elements.map(e => Number(e.id.slice(8)) || 0))
  return [...elements, ...assets.map((asset, i): PhotoElement => ({
    id: 'element-' + ++n, kind: 'photo', name: '照片', image: asset.image, frame: true,
    ...photoSize(asset.image.width, asset.image.height), ...initialCenter(elements.length + i),
    zoom: 1, rotation: 0,
  }))]
}
