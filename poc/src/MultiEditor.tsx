import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type Konva from 'konva'
import { Stage } from 'react-konva'
import { movePhoto, pointerDistance } from './photoGesture'
import type { Point, Pose } from './photoGesture'
import { copyElement, freePinchZoom, hitElement, initialCenter, isDoubleTap, isTapMovement, layerLabel, normalizeRotation, moveWithOrigin, patchPose, photoSize, resetPosition, removeElement, reorderElement, safeZoom, withFullOpacity } from './editorModel'
import type { EditorElement, OrderAction, PhotoElement, Tap, TextElement } from './editorModel'
import { ExportPreview } from './ExportPreview'
import type { ExportResult } from './ExportPreview'
import './App.css'
import './multiEditor.css'
import { TextEntry } from './TextEntry'
import { loadPhoto, isMobileExport, downloadImage, createExportFile } from './imageIO'
import { Artwork } from './Artwork'
import type { Asset, EditorDocument, Palette } from './templateModel'
import { boundField, boundPhoto, FIELD_LABELS } from './unifiedModel'
import type { RecordField } from './unifiedModel'

const PALETTES = [
  { name: '暖白', bg: '#f8f4ea', fg: '#303d36' },
  { name: '复古', bg: '#e8d7b7', fg: '#543b28' },
  { name: '深色', bg: '#202c30', fg: '#f3e4c4' },
  { name: '海蓝', bg: '#dcebf0', fg: '#264b5c' },
]
const TOOLS = [
  { id: 'photo', label: '照片' },
  { id: 'text', label: '文字' },
  { id: 'layers', label: '图层' },
  { id: 'style', label: '风格' },
  { id: 'export', label: '导出' },
] as const
type Tool = (typeof TOOLS)[number]['id'] | 'template'

type UnifiedControls = {
  defaults: EditorElement[]
  rollback: () => void
  document: EditorDocument
  templateName: string
  templateTools: ReactNode
  photoTools: ReactNode
  fieldTools: ReactNode
  fieldValue: (field: RecordField) => string
  onField: (field: RecordField, value: string) => void
  onAssets: (assets: Asset[]) => void
  onReplace: (index: number, asset: Asset) => void
  onElements: (update: (old: EditorElement[]) => EditorElement[]) => void
  onPalette: (palette: Palette) => void
}
type Props = { initialDocument?: EditorDocument; onReturn?: (draft: EditorDocument) => void; unified?: UnifiedControls }
export default function MultiEditor({ initialDocument, onReturn, unified }: Props) {
  const WIDTH = unified?.document.width ?? initialDocument?.width ?? 560
  const HEIGHT = unified?.document.height ?? initialDocument?.height ?? 760
  const centerFor = (index: number) => {
    const p = initialCenter(index)
    return { x: p.x * WIDTH / 560, y: p.y * HEIGHT / 760 }
  }
  const studioRef = useRef<HTMLElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const idSequence = useRef(unified ? 1000 : initialDocument ? Math.max(0, ...initialDocument.elements.map(e => Number(e.id.slice(8)) || 0)) : 0)
  function newId() {
    let id: string
    do { id = 'element-' + ++idSequence.current } while (elements.some(e => e.id === id))
    return id
  }
  const importLock = useRef(false)
  const exportLock = useRef(false)
  // 一次手势绑定一个稳定的元素 ID，不因触点经过其他元素而改变目标。
  const pointers = useRef(new Map<number, Point>())
  const target = useRef<{ id: string; pose: Pose; type: string } | null>(null)
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const [localElements, setLocalElements] = useState<EditorElement[]>(() => initialDocument?.elements ?? [])
  const elements = unified?.document.elements ?? localElements
  const setElements = unified?.onElements ?? setLocalElements
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 普通选中只用于选取对象；焦点 ID 跨多次手势保持不变。
  const [focusId, setFocusId] = useState<string | null>(null)
  const tapStart = useRef<(Point & { pointerId: number; id: string | null; time: number; pointerType: string; moved: boolean }) | null>(null)
  const lastTap = useRef<Tap | null>(null)
  const [scale, setScale] = useState(1)
  const [tool, setTool] = useState<Tool>(unified ? 'template' : 'photo')
  const [paletteIndex, setPaletteIndex] = useState(initialDocument ? -1 : 0)
  const [ratio, setRatio] = useState(2)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('请选择多张照片，或添加独立文字。')
  const [exportResult, setExportResult] = useState<ExportResult | null>(null)
  const palette = unified?.document.palette ?? (paletteIndex === -1 && initialDocument ? initialDocument.palette : PALETTES[paletteIndex])
  const selected = elements.find(item => item.id === selectedId)
  const selectedIndex = elements.findIndex(item => item.id === selectedId)
  const focused = selected !== undefined && selected.id === focusId
  const field = unified ? boundField(selected) : undefined
  const tools = unified ? [{ id: 'template' as const, label: '模板' }, ...TOOLS] : TOOLS

  useEffect(() => {
    return () => { if (exportResult) URL.revokeObjectURL(exportResult.url) }
  }, [exportResult])

  // 延用 01B 的预览尺寸适配，逻辑画布与导出尺寸不依赖屏幕。
  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const narrow = window.matchMedia('(max-width: 760px)')
    const fit = () => {
      if (el.clientWidth <= 0 || (narrow.matches && el.clientHeight <= 0)) return
      setScale(Math.min(1, el.clientWidth / WIDTH, narrow.matches ? el.clientHeight / HEIGHT : 1))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    narrow.addEventListener('change', fit)
    fit()
    return () => { observer.disconnect(); narrow.removeEventListener('change', fit) }
  }, [WIDTH, HEIGHT])

  useEffect(() => {
    const el = studioRef.current
    const viewport = window.visualViewport
    if (!el || !viewport) return
    const update = () => {
      if (Math.abs(viewport.scale - 1) < 0.01) el.style.setProperty('--visible-height', viewport.height + 'px')
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])

  function clearGesture() {
    pointers.current.clear()
    target.current = null
    pinch.current = null
    tapStart.current = null
    lastTap.current = null
  }

  useEffect(() => {
    const clearOnBlur = () => {
      pointers.current.clear()
      target.current = null
      pinch.current = null
      tapStart.current = null
      lastTap.current = null
    }
    window.addEventListener('blur', clearOnBlur)
    return () => window.removeEventListener('blur', clearOnBlur)
  }, [])

  // 只允许普通模式进入焦点；编辑中不能通过其他入口切换目标。
  // 编辑期间使用不可变数据，快照只保留引用，不再解码照片。
  const undoFocus = useRef<(() => void) | null>(null)
  function beginFocus() {
    const restore = unified?.rollback ?? (() => setLocalElements(localElements))
    undoFocus.current = () => {
      restore()
      setSelectedId(selectedId)
    }
  }
  function cancelFocus() {
    undoFocus.current?.()
    finishFocus()
    setStatus('已取消本次编辑。')
  }
  function choose(id: string | null) {
    if (focusId) return
    if (id) beginFocus()
    clearGesture()
    setSelectedId(id)
    setFocusId(id)
    if (id) setTool('layers')
  }

  function finishFocus() {
    undoFocus.current = null
    clearGesture()
    setFocusId(null)
  }

  function restorePosition() {
    if (!focusId) return
    clearGesture()
    setElements(old => resetPosition(old, focusId, unified?.defaults ?? [], WIDTH, HEIGHT))
    setStatus('已复位位置，大小、角度及层级保持不变。')
  }

  async function importPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (focusId || !files.length || importLock.current || exportLock.current) return
    importLock.current = true
    clearGesture()
    setLoading(true)
    const loaded: PhotoElement[] = []
    const assets: Asset[] = []
    let failed = 0
    try {
      // 顺序解码，减少同时处理多张高像素照片产生的内存峰值。
      for (const file of files) {
        try {
          const image = await loadPhoto(file)
          const size = photoSize(image.width, image.height)
          const id = newId()
          assets.push({ id: crypto.randomUUID(), file, image })
          loaded.push({ id, kind: 'photo', name: file.name, image, frame: true, ...size,
            ...centerFor(elements.length + loaded.length), zoom: 1, rotation: 0 })
        } catch {
          failed += 1
        }
      }
      if (loaded.length && unified) {
        unified.onAssets(assets)
        setSelectedId(null)
        setFocusId(null)
      } else if (loaded.length) {
        setElements(old => [...old, ...loaded])
        setSelectedId(loaded[loaded.length - 1].id)
        setFocusId(null)
        setTool('layers')
      }
      setStatus('已导入 ' + loaded.length + ' 张照片' + (failed ? '，' + failed + ' 张读取失败（可尝试 JPG/PNG）' : '。'))
    } finally {
      importLock.current = false
      setLoading(false)
    }
  }

  function addText() {
    if (focusId) return
    clearGesture()
    const id = newId()
    beginFocus()
    const item: TextElement = { id, kind: 'text', name: '文字 ' + idSequence.current, text: '请输入文字',
      ...centerFor(elements.length), width: 280, height: 96, zoom: 1, rotation: 0 }
    setElements(old => [...old, item])
    setSelectedId(id)
    setFocusId(id)
    setTool('layers')
    setStatus('已添加独立文字，请在图层工具中编辑。')
  }

  function updateSelectedPose(patch: Partial<Pose>) {
    if (!focusId) return
    clearGesture()
    setElements(old => old.map(item => item.id === focusId ? {
      ...item, ...patch,
      zoom: patch.zoom === undefined ? item.zoom : safeZoom(patch.zoom, item.zoom),
      rotation: patch.rotation === undefined ? item.rotation : normalizeRotation(patch.rotation, item.rotation),
    } : item))
  }

  function changeText(text: string) {
    if (!focusId) return
    clearGesture()
    setElements(old => old.map(item => item.id === focusId && item.kind === 'text' ? { ...item, text } : item))
  }

  async function replacePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || !selected || selected.kind !== 'photo' || !focused || importLock.current || exportLock.current) return
    const id = selected.id
    const index = boundPhoto(selected)
    clearGesture()
    importLock.current = true
    setLoading(true)
    try {
      const image = await loadPhoto(file)
      if (unified && index !== undefined) unified.onReplace(index, { id: crypto.randomUUID(), file, image })
      else {
        const factor = Math.min(selected.width / image.width, selected.height / image.height)
        setElements(old => old.map(item => item.id === id && item.kind === 'photo' ? {
          ...item, image, width: image.width * factor, height: image.height * factor,
        } : item))
      }
      setStatus('照片已替换，保留排版变换。')
    } catch { setStatus('照片读取失败，原照片保留。') }
    finally { importLock.current = false; setLoading(false) }
  }

  function changeFrame(frame: boolean) {
    if (!focusId) return
    clearGesture()
    setElements(old => old.map(item => item.id === focusId && item.kind === 'photo' ? { ...item, frame } : item))
  }

  function reorder(action: OrderAction) {
    if (!focusId) return
    clearGesture()
    setElements(old => reorderElement(old, focusId, action))
  }

  function duplicate() {
    if (!focused || !selected) return
    clearGesture()
    const copy = copyElement(selected, newId())
    setElements(old => [...old, copy])
    setSelectedId(copy.id)
    setFocusId(copy.id)
    setStatus('已复制选中元素。')
  }

  function remove() {
    if (!focused || !selected) return
    clearGesture()
    if (!window.confirm('删除此元素并结束本次编辑？')) return
    undoFocus.current = null
    const rest = removeElement(elements, selected.id)
    setElements(() => rest)
    setSelectedId(rest[Math.min(selectedIndex, rest.length - 1)]?.id ?? null)
    setFocusId(null)
    setStatus('已删除选中元素。')
  }

  function logicalPoint(event: ReactPointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: (event.clientX - rect.left) * WIDTH / rect.width,
      y: (event.clientY - rect.top) * HEIGHT / rect.height }
  }

  function startGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (importLock.current || exportLock.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    // 普通模式只识别单击/双击；移动、缩放前必须进入焦点编辑。
    if (!focusId) {
      if (!event.isPrimary || tapStart.current) {
        tapStart.current = null
        lastTap.current = null
        return
      }
      const item = hitElement(elements, logicalPoint(event))
      tapStart.current = { pointerId: event.pointerId, id: item?.id ?? null, time: event.timeStamp,
        pointerType: event.pointerType, x: event.clientX, y: event.clientY, moved: false }
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
      return
    }
    const points = pointers.current
    if (points.has(event.pointerId)) return
    if (event.pointerType === 'touch' && event.isPrimary && target.current?.type === 'touch') clearGesture()
    if (points.size >= 2 || (pinch.current && points.size > 0)) return
    const p = logicalPoint(event)
    if (points.size === 0) {
      if (event.pointerType === 'touch' && !event.isPrimary) return
      // 焦点模式直接使用固定 ID，不再做最上层命中测试。
      // 可从画布任意位置开始手势，包括被其他元素遮挡或越界的目标。
      const item = elements.find(element => element.id === focusId)
      if (!item) return
      target.current = { id: item.id, pose: { x: item.x, y: item.y, zoom: item.zoom, rotation: item.rotation }, type: event.pointerType }
    } else if (event.pointerType !== 'touch' || target.current?.type !== 'touch') return
    event.currentTarget.setPointerCapture(event.pointerId)
    points.set(event.pointerId, p)
    if (points.size === 2 && target.current) {
      const [a, b] = [...points.values()]
      pinch.current = { distance: pointerDistance(a, b), zoom: target.current.pose.zoom }
    }
    event.preventDefault()
  }

  function updateGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const tap = tapStart.current
    if (tap?.pointerId === event.pointerId) {
      if (!isTapMovement(tap, { x: event.clientX, y: event.clientY })) tap.moved = true
      event.preventDefault()
      return
    }
    const points = pointers.current
    const active = target.current
    const before = points.get(event.pointerId)
    if (!active || !before) return
    const after = logicalPoint(event)
    points.set(event.pointerId, after)
    if (points.size === 2 && pinch.current) {
      const [a, b] = [...points.values()]
      const zoom = freePinchZoom(pinch.current.zoom, pinch.current.distance, a, b)
      active.pose = { ...active.pose, zoom }
      setElements(old => patchPose(old, active.id, { zoom }))
    } else if (points.size === 1 && !pinch.current) {
      active.pose = movePhoto(active.pose, before, after)
      const { x, y } = active.pose
      setElements(old => moveWithOrigin(old, active.id, { x, y }))
    }
    event.preventDefault()
  }

  function endGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const tap = tapStart.current
    if (tap?.pointerId === event.pointerId) {
      tapStart.current = null
      const point = { x: event.clientX, y: event.clientY }
      if (tap.moved || !isTapMovement(tap, point) || event.timeStamp - tap.time > 350) {
        lastTap.current = null
        return
      }
      const hit = hitElement(elements, logicalPoint(event))
      if (!tap.id || hit?.id !== tap.id) {
        setSelectedId(null)
        lastTap.current = null
        return
      }
      setSelectedId(tap.id)
      const next: Tap = { ...point, id: tap.id, time: event.timeStamp, pointerType: tap.pointerType }
      if (isDoubleTap(lastTap.current, next)) choose(tap.id)
      else lastTap.current = next
      event.preventDefault()
      return
    }
    if (!pointers.current.delete(event.pointerId)) return
    if (pointers.current.size === 0) clearGesture()
  }

  // 触点取消或意外丢失 capture 不计入双击；正常 pointerup 后的 lostcapture 不清除上次点击。
  function cancelGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (tapStart.current?.pointerId === event.pointerId || pointers.current.has(event.pointerId)) clearGesture()
  }

  async function exportImage(mimeType: 'image/png' | 'image/jpeg') {
    const stage = stageRef.current
    if (focusId || !stage || exportLock.current || importLock.current || !elements.length) return
    clearGesture()
    exportLock.current = true
    setBusy(true)
    try {
      // 选中框是 DOM 覆盖层；淡化仅在同步生成画布期间恢复，之后立即还原。
      const canvas = withFullOpacity(stage.find('.editable-element'), () => stage.toCanvas({ pixelRatio: ratio / scale }))
      let blob: Blob | null
      try {
        blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mimeType, 0.95))
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
      if (!blob || blob.size === 0 || blob.type !== mimeType) throw new Error('图片生成失败，请降低分辨率后重试。')
      const file = createExportFile(blob, mimeType)
      if (isMobileExport()) {
        setExportResult({ file, url: URL.createObjectURL(file), width: WIDTH * ratio, height: HEIGHT * ratio })
        setStatus('图片已生成，请长按保存或使用系统分享。')
      } else {
        downloadImage(file)
        setStatus('图片已生成并请求下载，请检查浏览器下载结果。')
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '导出失败。')
    } finally {
      exportLock.current = false
      setBusy(false)
    }
  }

  return (
    <main className={focused ? 'studio multi-studio multi-focused' : 'studio multi-studio'} ref={studioRef}>
      <header className="topbar">
        <div><span className="eyebrow">LIFE ATLAS / EDITOR PROTOTYPE</span><h1>我的生活图鉴</h1></div>
        {onReturn && !focused ? <button type="button" disabled={loading || busy} onClick={() => onReturn({ width: WIDTH, height: HEIGHT, palette, elements })}>保存并返回</button> : <span className="tag">{unified ? '统一编辑 · PoC-03E' : onReturn ? '模板自由调整 · PoC-03C' : '多图层 · PoC-02C'}</span>}
      </header>
      <div className="workspace">
        <section className="preview-panel" aria-label="作品预览">
          <div className="panel-head"><h2>{unified?.templateName ?? '作品预览'}</h2><span>{elements.length} 个元素 · {WIDTH} × {HEIGHT}</span></div>
          <div className="preview" ref={previewRef}>
            <div className="canvas-paper multi-canvas" style={{ width: WIDTH * scale, height: HEIGHT * scale }}
              onPointerDownCapture={startGesture} onPointerMoveCapture={updateGesture}
              onPointerUpCapture={endGesture} onPointerCancelCapture={cancelGesture}
              onLostPointerCapture={cancelGesture}>
              <Stage ref={stageRef} width={WIDTH * scale} height={HEIGHT * scale} scaleX={scale} scaleY={scale}>
                <Artwork width={WIDTH} height={HEIGHT} palette={palette} elements={elements} focusId={focusId} />
              </Stage>
              {selected && <div className={focused ? 'multi-selection multi-selection-focused' : 'multi-selection'} aria-hidden="true" style={{
                left: selected.x * scale, top: selected.y * scale,
                width: (selected.width + (selected.kind === 'photo' && selected.frame ? 12 : 0)) * selected.zoom * scale,
                height: (selected.height + (selected.kind === 'photo' && selected.frame ? 12 : 0)) * selected.zoom * scale,
                transform: 'translate(-50%, -50%) rotate(' + selected.rotation + 'deg)',
              }} />}
            </div>
          </div>
          <p className="muted">双击元素或从图层列表选择进入焦点编辑；单指移动，双指缩放，旋转用滑块。点击完成退出焦点。</p>
        </section>
        <section className="controls" aria-label="编辑工具">
          <div className="panel-head"><h2>编辑作品</h2><span>{unified ? '03E' : '02C'}</span></div>
          <div className="multi-focus-bar">
            <span>{focused && selected ? '正在编辑：' + layerLabel(selected) : selected ? '已选中：' + layerLabel(selected) : '双击元素进入焦点编辑'}</span>
            {focused ? <><button type="button" className="secondary" disabled={loading || busy} onClick={cancelFocus}>取消编辑</button>
              <button type="button" disabled={loading || busy} onClick={finishFocus}>完成编辑</button></> :
              <button type="button" className="secondary" disabled={!selected || loading || busy} onClick={() => choose(selectedId)}>进入编辑</button>}
          </div>
          <fieldset className="tool-content" disabled={loading || busy}>
            {focused ? <>
              {focused && selected && <div className="tool-group" data-active="true">
                {selected.kind === 'text' && (field && unified ?
                  <TextEntry key={field} label={FIELD_LABELS[field]} type={field === 'date' ? 'date' : 'text'}
                    multiline={field === 'body'} value={unified.fieldValue(field)} onChange={value => unified.onField(field, value)} /> :
                  <TextEntry key={selected.id} label="文字内容" multiline value={selected.text} onChange={changeText} />)}
                {selected.kind === 'photo' && <>
                  <label className="file-button">替换照片<input type="file" accept="image/*" onChange={replacePhoto} /></label>
                  <label className="inline"><input type="checkbox" checked={selected.frame}
                    onChange={e => changeFrame(e.target.checked)} /> 白色相框</label>
                </>}
                <button type="button" className="secondary" onClick={restorePosition}>位置复位</button>
                <label>元素缩放 <span className="value">{Number((selected.zoom * 100).toPrecision(4))}%</span></label>
                <div className="multi-three">
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ zoom: selected.zoom / 1.25 })}>缩小</button>
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ zoom: 1 })}>100% 复位</button>
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ zoom: selected.zoom * 1.25 })}>放大</button>
                </div>
                <label>元素旋转 <span className="value">{Math.round(selected.rotation)}°</span>
                  <input type="range" min={0} max={359} step={1} value={selected.rotation}
                    onChange={e => updateSelectedPose({ rotation: Number(e.target.value) })} /></label>
                <div className="multi-three">
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ rotation: selected.rotation - 90 })}>左转90°</button>
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ rotation: 0 })}>角度复位</button>
                  <button type="button" className="secondary" onClick={() => updateSelectedPose({ rotation: selected.rotation + 90 })}>右转90°</button>
                </div>
                <div className="two">
                  <button type="button" className="secondary" disabled={selectedIndex === elements.length - 1} onClick={() => reorder('up')}>上移一层</button>
                  <button type="button" className="secondary" disabled={selectedIndex === 0} onClick={() => reorder('down')}>下移一层</button>
                  <button type="button" className="secondary" disabled={selectedIndex === elements.length - 1} onClick={() => reorder('top')}>置顶</button>
                  <button type="button" className="secondary" disabled={selectedIndex === 0} onClick={() => reorder('bottom')}>置底</button>
                  <button type="button" className="secondary" onClick={duplicate}>复制元素</button>
                  <button type="button" className="secondary" onClick={remove}>删除元素</button>
                </div>
              </div>}
            </> : <>
            {unified && <div className="tool-group" data-active={tool === 'template'}>{unified.templateTools}</div>}
            <div className="tool-group" data-active={tool === 'photo'}>
              <label className="file-button">添加照片（可多选）<input type="file" accept="image/*" multiple onChange={importPhotos} /></label>
              <p className="muted">多次添加不会替换旧照片。工作位图长边最多 2048 像素，原文件不修改。</p>
              {unified?.photoTools}
            </div>
            <div className="tool-group" data-active={tool === 'text'}>
              {unified?.fieldTools}
              {unified && elements.filter(e => boundField(e)).map(e =>
                <button type="button" key={e.id} className="secondary" onClick={() => choose(e.id)}>编辑{FIELD_LABELS[boundField(e)!]}</button>)}
              <button type="button" onClick={addText}>添加独立文字</button>
            </div>
            <div className="tool-group" data-active={tool === 'layers'}>
              <label>图层（从上到下）
                <select value="" onChange={e => choose(e.target.value || null)}>
                  <option value="">选择元素进入编辑</option>
                  {[...elements].reverse().map(item => <option key={item.id} value={item.id}>
                    {layerLabel(item)}
                  </option>)}
                </select>
              </label>

            </div>
            <div className="tool-group" data-active={tool === 'style'}>
              <fieldset><legend>背景风格</legend><div className="swatches">{PALETTES.map((p, i) =>
                <button key={p.name} type="button" className={palette.bg === p.bg ? 'swatch active' : 'swatch'}
                  style={{ background: p.bg, color: p.fg }} aria-pressed={palette.bg === p.bg} onClick={() => unified ? unified.onPalette(p) : setPaletteIndex(i)}>{p.name}</button>
              )}</div></fieldset>
              {!onReturn && !unified && <a href="?mode=single" className="multi-baseline">打开已验收的单照片原型（将离开本页）</a>}
            </div>
            <div className="tool-group" data-active={tool === 'export'}>
              <label>导出分辨率<select value={ratio} onChange={e => setRatio(Number(e.target.value))}>
                {[1, 2, 3].map(n => <option key={n} value={n}>{n}× · {WIDTH * n} × {HEIGHT * n}</option>)}</select></label>
              <div className="two">
                <button type="button" disabled={!elements.length} onClick={() => void exportImage('image/png')}>导出 PNG</button>
                <button type="button" disabled={!elements.length} onClick={() => void exportImage('image/jpeg')}>导出 JPG</button>
              </div>
            </div>
            </>}
          </fieldset>
          <p className="status" role="status">{loading ? '正在顺序读取照片…' : busy ? '正在生成图片…' : status}</p>
          <p className="muted">技术验证版：刷新或离开页面会清除未导出的编辑内容。尚未接入本地数据库或 PWA。</p>
          {!focused && <nav className={unified ? 'mobile-tools unified-tools' : 'mobile-tools'} aria-label="手机编辑工具">
            {tools.map(item => <button type="button" key={item.id} disabled={loading || busy}
              className={tool === item.id ? 'tool-active' : 'secondary'} aria-pressed={tool === item.id}
              onClick={() => { clearGesture(); setTool(item.id) }}>{item.label}</button>)}
          </nav>}
        </section>
      </div>
      {exportResult && <ExportPreview result={exportResult} onDismiss={() => setExportResult(null)} />}
    </main>
  )
}
