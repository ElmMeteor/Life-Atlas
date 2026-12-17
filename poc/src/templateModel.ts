// PoC-03：内容、模板定义、生成的编辑元素是独立数据。
import type { EditorElement, TextElement, PhotoElement } from './editorModel.ts'

export type Palette = { name: string; bg: string; fg: string }
export type Asset = { id: string; file: File; image: HTMLImageElement | HTMLCanvasElement }
export type RecordContent = { title: string; date: string; location: string; body: string; photos: Asset[] }
export type EditorDocument = { width: number; height: number; palette: Palette; elements: EditorElement[] }
type Box = { x: number; y: number; width: number; height: number }
type PhotoSlot = Box & { rotation?: number; frame?: boolean }
type TextSlot = Box & { field: 'title' | 'meta' | 'date' | 'location' | 'body'; size: number; min: number; bold?: boolean; align?: 'left' | 'center' | 'right' }
export type Template = { id: string; name: string; description: string; width: number; height: number; palette: Palette; photoLayouts: PhotoSlot[][]; textSlots: TextSlot[] }

const b = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const slot = (field: TextSlot['field'], x: number, y: number, w: number, h: number, size: number, min: number, bold = false, align: TextSlot['align'] = 'left'): TextSlot =>
  ({ ...b(x, y, w, h), field, size, min, bold, align })

// 网上常见的纪念卡、拼贴和杂志设计语言；独立实现，不包含第三方原图、字体或模板文件。
export const TEMPLATES: Template[] = [
  {
    id: 'postcard', name: '留白纪念卡', description: '竖版 · 1 张主照片 · 极简留白', width: 560, height: 760,
    palette: { name: '暖白', bg: '#f7f3e9', fg: '#344b41' },
    photoLayouts: [[{ ...b(42, 124, 476, 382), frame: true }]],
    textSlots: [slot('title', 36, 25, 488, 62, 40, 20, true, 'center'),
      slot('meta', 36, 87, 488, 29, 16, 12, false, 'center'),
      slot('body', 48, 532, 464, 185, 23, 13)],
  },
  {
    id: 'scrapbook', name: '复古旅行手账', description: '正方形 · 1–4 张 · 错落拼贴', width: 640, height: 640,
    palette: { name: '复古纸张', bg: '#e9dac2', fg: '#594234' },
    photoLayouts: [
      [{ ...b(102, 114, 436, 354), frame: true, rotation: -3 }],
      [{ ...b(30, 133, 305, 285), frame: true, rotation: -6 }, { ...b(316, 183, 290, 278), frame: true, rotation: 5 }],
      [{ ...b(24, 121, 306, 326), frame: true, rotation: -4 }, { ...b(352, 114, 248, 166), frame: true, rotation: 4 }, { ...b(350, 298, 254, 171), frame: true, rotation: -3 }],
      [{ ...b(27, 119, 280, 164), frame: true, rotation: -4 }, { ...b(332, 123, 280, 164), frame: true, rotation: 4 }, { ...b(27, 300, 280, 164), frame: true, rotation: 3 }, { ...b(332, 304, 280, 164), frame: true, rotation: -3 }],
    ],
    textSlots: [slot('title', 34, 18, 572, 53, 37, 20, true),
      slot('meta', 34, 73, 572, 29, 17, 12), slot('body', 34, 488, 572, 122, 22, 12)],
  },
  {
    id: 'magazine', name: '周末杂志', description: '横版 · 1–2 张 · 双栏图文', width: 760, height: 560,
    palette: { name: '杂志白', bg: '#f9f8f4', fg: '#23383e' },
    photoLayouts: [[b(26, 122, 390, 397)], [b(26, 122, 390, 397), b(446, 356, 288, 163)]],
    textSlots: [slot('title', 26, 18, 708, 65, 48, 24, true),
      slot('meta', 26, 86, 708, 27, 18, 12), slot('body', 446, 122, 288, 225, 22, 12)],
  },
]

// 保守估计中日韩字符与拉丁字符占宽，按可用行数逐级缩小；超量提示而不删除原文。
// 浏览器实际字体可能不同，正式文字测量和分页留后续验证。
export function estimateLines(text: string, width: number, size: number): number {
  const capacity = Math.max(1, width / size)
  let lines = 1
  let used = 0
  for (const char of text) {
    if (char === '\n') { lines += 1; used = 0; continue }
    const advance = char.charCodeAt(0) <= 127 ? 0.65 : 1.08
    if (used + advance > capacity && used > 0) { lines += 1; used = 0 }
    used += advance
  }
  return lines
}

export function fitText(text: string, box: TextSlot): { size: number; overflow: boolean } {
  for (let size = box.size; size >= box.min; size -= 1) {
    if (estimateLines(text, box.width, size) * size * 1.22 <= box.height) return { size, overflow: false }
  }
  return { size: box.min, overflow: true }
}

function photoElement(asset: Asset, slot: PhotoSlot, index: number): PhotoElement {
  const factor = Math.min(slot.width / asset.image.width, slot.height / asset.image.height)
  return { id: 'element-' + (index + 1), name: '照片 ' + (index + 1), sourceKey: 'photo:' + index, kind: 'photo', image: asset.image,
    x: slot.x + slot.width / 2, y: slot.y + slot.height / 2, width: asset.image.width * factor,
    height: asset.image.height * factor, zoom: 1, rotation: slot.rotation ?? 0, frame: slot.frame ?? false }
}

export function createTemplateDocument(content: RecordContent, template: Template, includeEmpty = false) {
  const count = Math.min(content.photos.length, template.photoLayouts.length)
  const slots = count ? template.photoLayouts[count - 1] : []
  const elements: EditorElement[] = slots.map((s, i) => photoElement(content.photos[i], s, i))
  const values = { title: content.title, meta: [content.date.replaceAll('-', '.'), content.location].filter(Boolean).join('  /  '), body: content.body, date: content.date.replaceAll('-', '.'), location: content.location }
  const overflowFields: string[] = []
  for (const [i, s] of template.textSlots.entries()) {
    const value = values[s.field]
    if (!value.trim() && !includeEmpty) continue
    const fit = fitText(value, s)
    if (fit.overflow) overflowFields.push(s.field)
    const item: TextElement = { id: 'element-' + (101 + i), kind: 'text', name: s.field, sourceKey: 'text:' + s.field, text: value,
      x: s.x + s.width / 2, y: s.y + s.height / 2, width: s.width, height: s.height,
      zoom: 1, rotation: 0, fontSize: fit.size, fontStyle: s.bold ? 'bold' : 'normal', align: s.align }
    elements.push(item)
  }
  const document: EditorDocument = { width: template.width, height: template.height, palette: template.palette, elements }
  return { document, usedPhotos: count, unusedPhotos: content.photos.length - count, overflowFields }
}

// 保存手动版式和编辑时的自动排版基线。sourceKey 标识模板字段或照片槽位，不依赖图层 ID。
export type TemplateDraft = { document: EditorDocument; baseline: EditorDocument }
export type TemplateDrafts = Partial<Record<string, TemplateDraft>>
export function saveTemplateDraft(drafts: TemplateDrafts, id: string, document: EditorDocument, baseline: EditorDocument): TemplateDrafts {
  return { ...drafts, [id]: { document, baseline } }
}

// 合并最新内容与手动版式：原始字段变化时更新对应内容，其他手动属性不变。
// 照片按槽位关联，替换或排序更新槽位图片；手动复制/新增的元素不受原始字段影响。
export function mergeTemplateDraft(draft: TemplateDraft, generated: EditorDocument): EditorDocument {
  const previous = new Map(draft.baseline.elements.filter(e => e.sourceKey).map(e => [e.sourceKey, e]))
  const current = new Map(generated.elements.filter(e => e.sourceKey).map(e => [e.sourceKey, e]))
  const elements: EditorElement[] = []
  for (const item of draft.document.elements) {
    if (!item.sourceKey) { elements.push(item); continue }
    const next = current.get(item.sourceKey)
    if (!next) continue
    const before = previous.get(item.sourceKey)
    if (item.kind === 'text' && next.kind === 'text') {
      // 仅原始字段发生变化时覆盖该绑定文字，保留手动位置、角度、比例和样式。
      elements.push(before?.kind === 'text' && before.text === next.text ? item :
        { ...item, text: next.text, fontSize: next.fontSize })
    } else if (item.kind === 'photo' && next.kind === 'photo') {
      elements.push(item.image === next.image ? item :
        { ...item, image: next.image, width: next.width, height: next.height })
    }
  }
  // 新出现的字段/照片槽位采用模板默认位置；手动删除的既有槽位不自动复活。
  let sequence = Math.max(0, ...draft.document.elements.map(e => Number(e.id.replace(/^element-/, '')) || 0))
  const ids = new Set(elements.map(e => e.id))
  const newPhotos: EditorElement[] = []
  const newText: EditorElement[] = []
  for (const item of generated.elements) {
    if (!item.sourceKey || previous.has(item.sourceKey) || elements.some(e => e.sourceKey === item.sourceKey)) continue
    let id = item.id
    if (ids.has(id)) { do { id = 'element-' + ++sequence } while (ids.has(id)) }
    ids.add(id)
    ;(item.kind === 'photo' ? newPhotos : newText).push({ ...item, id })
  }
  return { ...draft.document, elements: [...newPhotos, ...elements, ...newText] }
}
export function resetTemplateDraft(drafts: TemplateDrafts, id: string): TemplateDrafts {
  const next = { ...drafts }
  delete next[id]
  return next
}

export function localDate(date = new Date()): string {
  return String(date.getFullYear()).padStart(4, '0') + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
}

// 日期可留空；只接受四位年份的真实公历日期，不限制历史或未来记录。
export function validRecordDate(value: string): boolean {
  if (value === '') return true
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}
