import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from 'react'
import type Konva from 'konva'
import { Stage, Layer, Group, Rect, Text, Image as CanvasImage } from 'react-konva'
import { movePhoto, pointerDistance } from './photoGesture'
import type { Point, Pose } from './photoGesture'
import { copyElement, focusOpacity, freePinchZoom, hitElement, initialCenter, isDoubleTap, isTapMovement, layerLabel, normalizeRotation, patchPose, photoSize, recoverCenter, removeElement, reorderElement, safeZoom, withFullOpacity } from './editorModel'
import type { EditorElement, OrderAction, PhotoElement, Tap, TextElement } from './editorModel'
import { ExportPreview } from './ExportPreview'
import type { ExportResult } from './ExportPreview'
import './App.css'
import './multiEditor.css'

const WIDTH = 560
const HEIGHT = 760
const FONT = 'Arial, Microsoft YaHei, sans-serif'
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
type Tool = (typeof TOOLS)[number]['id']

// PoC 内存策略：长边最多 2048 像素的工作位图，原始文件不被修改。
// 自由放大不增加工作位图像素，过度放大可能模糊；原始素材保真与持久化后续验证。
function loadPhoto(file: File): Promise<HTMLImageElement | HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new window.Image()
    image.onload = () => {
      try {
        const w = image.naturalWidth
        const h = image.naturalHeight
        if (!w || !h) throw new Error('图片尺寸无效')
        const factor = Math.min(1, 2048 / Math.max(w, h))
        if (factor === 1) {
          resolve(image)
        } else {
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(w * factor))
          canvas.height = Math.max(1, Math.round(h * factor))
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('无法分配图片画布')
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
          resolve(canvas)
        }
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片无法读取')) }
    image.src = url
  })
}

// 与 01E-R2 一致：手机和平板预览，桌面直接下载。
function isMobileExport(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function downloadImage(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  try {
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

export default function MultiEditor() {
  const studioRef = useRef<HTMLElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const idSequence = useRef(0)
  const importLock = useRef(false)
  const exportLock = useRef(false)
  // 一次手势绑定一个稳定的元素 ID，不因触点经过其他元素而改变目标。
  const pointers = useRef(new Map<number, Point>())
  const target = useRef<{ id: string; pose: Pose; type: string } | null>(null)
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const [elements, setElements] = useState<EditorElement[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 普通选中只用于选取对象；焦点 ID 跨多次手势保持不变。
  const [focusId, setFocusId] = useState<string | null>(null)
  const tapStart = useRef<(Point & { pointerId: number; id: string | null; time: number; pointerType: string; moved: boolean }) | null>(null)
  const lastTap = useRef<Tap | null>(null)
  const [scale, setScale] = useState(1)
  const [tool, setTool] = useState<Tool>('photo')
  const [paletteIndex, setPaletteIndex] = useState(0)
  const [ratio, setRatio] = useState(2)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('请选择多张照片，或添加独立文字。')
  const [exportResult, setExportResult] = useState<ExportResult | null>(null)
  const palette = PALETTES[paletteIndex]
  const selected = elements.find(item => item.id === selectedId)
  const selectedIndex = elements.findIndex(item => item.id === selectedId)
  const focused = selected !== undefined && selected.id === focusId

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
  }, [])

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
  function choose(id: string | null) {
    if (focusId) return
    clearGesture()
    setSelectedId(id)
    setFocusId(id)
    if (id) setTool('layers')
  }

  function finishFocus() {
    clearGesture()
    setFocusId(null)
  }

  function restoreCenter() {
    if (!focusId) return
    clearGesture()
    setElements(old => recoverCenter(old, focusId, WIDTH, HEIGHT))
    setStatus('已将选中元素恢复至画布中心，大小、角度及层级保持不变。')
  }

  async function importPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (focusId || !files.length || importLock.current || exportLock.current) return
    importLock.current = true
    clearGesture()
    setLoading(true)
    const loaded: PhotoElement[] = []
    let failed = 0
    try {
      // 顺序解码，减少同时处理多张高像素照片产生的内存峰值。
      for (const file of files) {
        try {
          const image = await loadPhoto(file)
          const size = photoSize(image.width, image.height)
          const id = 'element-' + ++idSequence.current
          loaded.push({ id, kind: 'photo', name: file.name, image, frame: true, ...size,
            ...initialCenter(elements.length + loaded.length), zoom: 1, rotation: 0 })
        } catch {
          failed += 1
        }
      }
      if (loaded.length) {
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
    const id = 'element-' + ++idSequence.current
    const item: TextElement = { id, kind: 'text', name: '文字 ' + idSequence.current, text: '请输入文字',
      ...initialCenter(elements.length), width: 280, height: 96, zoom: 1, rotation: 0 }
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
    const copy = copyElement(selected, 'element-' + ++idSequence.current)
    setElements(old => [...old, copy])
    setSelectedId(copy.id)
    setFocusId(copy.id)
    setStatus('已复制选中元素。')
  }

  function remove() {
    if (!focused || !selected) return
    clearGesture()
    const rest = removeElement(elements, selected.id)
    setElements(rest)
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
      setElements(old => patchPose(old, active.id, { x, y }))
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
      const file = new File([blob], 'life-atlas-' + Date.now() + (mimeType === 'image/png' ? '.png' : '.jpg'), { type: mimeType })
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
        <div><span className="eyebrow">LIFE ATLAS / TECHNICAL PROTOTYPE 02C</span><h1>我的生活图鉴</h1></div>
        <span className="tag">多图层 · PoC-02C</span>
      </header>
      <div className="workspace">
        <section className="preview-panel" aria-label="作品预览">
          <div className="panel-head"><h2>作品预览</h2><span>{elements.length} 个元素 · {WIDTH} × {HEIGHT}</span></div>
          <div className="preview" ref={previewRef}>
            <div className="canvas-paper multi-canvas" style={{ width: WIDTH * scale, height: HEIGHT * scale }}
              onPointerDownCapture={startGesture} onPointerMoveCapture={updateGesture}
              onPointerUpCapture={endGesture} onPointerCancelCapture={cancelGesture}
              onLostPointerCapture={cancelGesture}>
              <Stage ref={stageRef} width={WIDTH * scale} height={HEIGHT * scale} scaleX={scale} scaleY={scale}>
                <Layer listening={false}><Rect width={WIDTH} height={HEIGHT} fill={palette.bg} /></Layer>
                {/* 所有可编辑元素共用一个 Konva Layer，数组顺序就是画面叠放顺序。 */}
                <Layer listening={false}>
                  {elements.map(item => (
                    <Group key={item.id} name="editable-element" opacity={focusOpacity(item.id, focusId)}
                      x={item.x} y={item.y} offsetX={item.width / 2} offsetY={item.height / 2}
                      scaleX={item.zoom} scaleY={item.zoom} rotation={item.rotation}>
                      {item.kind === 'photo' ? <>
                        {item.frame && <Rect x={-6} y={-6} width={item.width + 12} height={item.height + 12} fill="#ffffff" />}
                        <CanvasImage image={item.image} width={item.width} height={item.height} />
                      </> : <Text width={item.width} height={item.height} text={item.text}
                        fontSize={26} fontFamily={FONT} fill={palette.fg} wrap="char" verticalAlign="middle" ellipsis />}
                    </Group>
                  ))}
                </Layer>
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
          <div className="panel-head"><h2>编辑作品</h2><span>02C</span></div>
          <div className="multi-focus-bar">
            <span>{focused && selected ? '正在编辑：' + layerLabel(selected) : selected ? '已选中：' + layerLabel(selected) : '双击元素进入焦点编辑'}</span>
            {focused ? <button type="button" disabled={loading || busy} onClick={finishFocus}>完成编辑</button> :
              <button type="button" className="secondary" disabled={!selected || loading || busy} onClick={() => choose(selectedId)}>进入编辑</button>}
          </div>
          <fieldset className="tool-content" disabled={loading || busy}>
            {focused ? <>
              {focused && selected && <div className="tool-group" data-active="true">
                <button type="button" className="secondary" onClick={restoreCenter}>恢复至画布中心</button>
                {selected.kind === 'text' && <label>文字内容<textarea rows={3} maxLength={180}
                  value={selected.text} onChange={e => changeText(e.target.value)} /></label>}
                {selected.kind === 'photo' && <label className="inline"><input type="checkbox" checked={selected.frame}
                  onChange={e => changeFrame(e.target.checked)} /> 白色相框</label>}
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
            <div className="tool-group" data-active={tool === 'photo'}>
              <label className="file-button">添加照片（可多选）<input type="file" accept="image/*" multiple onChange={importPhotos} /></label>
              <p className="muted">多次添加不会替换旧照片。工作位图长边最多 2048 像素，原文件不修改。</p>
            </div>
            <div className="tool-group" data-active={tool === 'text'}>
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
                <button key={p.name} type="button" className={paletteIndex === i ? 'swatch active' : 'swatch'}
                  style={{ background: p.bg, color: p.fg }} aria-pressed={paletteIndex === i} onClick={() => setPaletteIndex(i)}>{p.name}</button>
              )}</div></fieldset>
              <a href="?mode=single" className="multi-baseline">打开已验收的单照片原型（将离开本页）</a>
            </div>
            <div className="tool-group" data-active={tool === 'export'}>
              <label>导出分辨率<select value={ratio} onChange={e => setRatio(Number(e.target.value))}>
                <option value={1}>标准 · 560 × 760</option><option value={2}>高清 · 1120 × 1520</option>
                <option value={3}>超清 · 1680 × 2280</option></select></label>
              <div className="two">
                <button type="button" disabled={!elements.length} onClick={() => void exportImage('image/png')}>导出 PNG</button>
                <button type="button" disabled={!elements.length} onClick={() => void exportImage('image/jpeg')}>导出 JPG</button>
              </div>
            </div>
            </>}
          </fieldset>
          <p className="status" role="status">{loading ? '正在顺序读取照片…' : busy ? '正在生成图片…' : status}</p>
          <p className="muted">技术验证版：刷新或离开页面会清除未导出的编辑内容。尚未接入本地数据库或 PWA。</p>
          {!focused && <nav className="mobile-tools" aria-label="手机编辑工具">
            {TOOLS.map(item => <button type="button" key={item.id} disabled={loading || busy}
              className={tool === item.id ? 'tool-active' : 'secondary'} aria-pressed={tool === item.id}
              onClick={() => { clearGesture(); setTool(item.id) }}>{item.label}</button>)}
          </nav>}
        </section>
      </div>
      {exportResult && <ExportPreview result={exportResult} onDismiss={() => setExportResult(null)} />}
    </main>
  )
}
