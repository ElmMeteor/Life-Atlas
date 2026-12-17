import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from 'react'
import type Konva from 'konva'
import { Stage, Layer, Group, Rect, Text, Image as CanvasImage } from 'react-konva'
import { hitsPhoto, movePhoto, pinchZoom, pointerDistance } from './photoGesture'
import type { Point, Pose } from './photoGesture'
import { ExportPreview } from './ExportPreview'
import type { ExportResult } from './ExportPreview'
import './App.css'

// PoC: logical canvas size is independent of the preview window.
// 导出使用逻辑尺寸，避免手机与电脑导出结果尺寸不同。
const WIDTH = 560
const HEIGHT = 760
const PHOTO_W = 464
const PHOTO_H = 330
// 坐标记录照片中心；初始显示位置保持不变。
const INITIAL_POSITION = { x: 48 + PHOTO_W / 2, y: 154 + PHOTO_H / 2 }
const PALETTES = [
  { name: '暖白', bg: '#f8f4ea', fg: '#303d36', sub: '#69685f' },
  { name: '复古', bg: '#e8d7b7', fg: '#543b28', sub: '#775f46' },
  { name: '深色', bg: '#202c30', fg: '#f3e4c4', sub: '#bdc7c4' },
  { name: '海蓝', bg: '#dcebf0', fg: '#264b5c', sub: '#536e7c' },
]
const FONT = 'Arial, Microsoft YaHei, sans-serif'
const TOOLS = [
  { id: 'photo', label: '照片' },
  { id: 'text', label: '文字' },
  { id: 'style', label: '风格' },
  { id: 'export', label: '导出' },
] as const
type Tool = (typeof TOOLS)[number]['id']

// 从本地照片解码；不发送照片到服务器，也不依赖远程图片。
function loadPhoto(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new window.Image()
    image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取照片，请尝试 JPG 或 PNG。')) }
    image.src = url
  })
}

function App() {
  const studioRef = useRef<HTMLElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const loadId = useRef(0)
  // 鼠标和触摸统一使用 Pointer Events，避免两套拖动逻辑冲突。
  const pointers = useRef(new Map<number, Point>())
  const activePose = useRef<Pose | null>(null)
  const pointerType = useRef<string | null>(null)
  // 双指缩放基准固定；缩放结束后全部抬手才能开始新的拖动。
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const [scale, setScale] = useState(1)
  const [tool, setTool] = useState<Tool>('photo')
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)
  const [title, setTitle] = useState('港口与旧时光')
  const [date, setDate] = useState('2026.12.15')
  const [place, setPlace] = useState('地点 · 自由填写')
  const [description, setDescription] = useState('把今天的风景，留给未来的自己。')
  const [paletteIndex, setPaletteIndex] = useState(0)
  const [frame, setFrame] = useState(true)
  const [position, setPosition] = useState(INITIAL_POSITION)
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [ratio, setRatio] = useState(2)
  const [status, setStatus] = useState('请导入一张本地照片。')
  const [busy, setBusy] = useState(false)
  const [exportResult, setExportResult] = useState<ExportResult | null>(null)

  // 关闭预览或离开页面时释放图片 URL；编辑数据不受影响。
  useEffect(() => {
    return () => {
      if (exportResult) URL.revokeObjectURL(exportResult.url)
    }
  }, [exportResult])
  const [loading, setLoading] = useState(false)
  const palette = PALETTES[paletteIndex]

  // 仅缩放预览；作品坐标始终使用固定逻辑尺寸。
  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const narrow = window.matchMedia('(max-width: 760px)')
    // 手机同时按可用高度和宽度缩放，避免工具栏把作品挤出视口。
    const fit = () => {
      const { clientWidth, clientHeight } = el
      if (clientWidth <= 0 || (narrow.matches && clientHeight <= 0)) return
      setScale(Math.min(1, clientWidth / WIDTH, narrow.matches ? clientHeight / HEIGHT : 1))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    narrow.addEventListener('change', fit)
    fit()
    return () => {
      observer.disconnect()
      narrow.removeEventListener('change', fit)
    }
  }, [])

  // iOS 输入法出现时，尝试根据可视视口调整布局；仍须真机验证。
  useEffect(() => {
    const el = studioRef.current
    const viewport = window.visualViewport
    if (!el || !viewport) return
    const update = () => {
      if (Math.abs(viewport.scale - 1) < 0.01) {
        el.style.setProperty('--visible-height', `${viewport.height}px`)
      }
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])

  async function importPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const id = ++loadId.current
    setLoading(true)
    try {
      const image = await loadPhoto(file)
      if (id !== loadId.current) return
      setPhoto(image)
      setPosition(INITIAL_POSITION)
      setZoom(1)
      setRotation(0)
      setStatus('照片已导入：单指移动，双指缩放，旋转请使用滑块。')
    } catch (error) {
      if (id === loadId.current) setStatus(error instanceof Error ? error.message : '导入失败。')
    } finally {
      if (id === loadId.current) setLoading(false)
    }
  }

  // 将屏幕触点换算为逻辑画布坐标。
  function logicalPoint(event: ReactPointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: (event.clientX - rect.left) * WIDTH / rect.width,
      y: (event.clientY - rect.top) * HEIGHT / rect.height }
  }

  // 清除手势状态，避免取消触控或窗口失焦后残留触点。
  function clearGesture() {
    pointers.current.clear()
    activePose.current = null
    pointerType.current = null
    pinch.current = null
  }

  useEffect(() => {
    function clearOnBlur() {
      pointers.current.clear()
      activePose.current = null
      pointerType.current = null
      pinch.current = null
    }
    window.addEventListener('blur', clearOnBlur)
    return () => window.removeEventListener('blur', clearOnBlur)
  }, [])

  function startGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const points = pointers.current
    if (points.has(event.pointerId)) return
    // 新的主触点意味着新的触摸序列，不能继承上一次遗留的触点。
    if (event.pointerType === 'touch' && event.isPrimary && pointerType.current === 'touch') clearGesture()
    if (points.size >= 2 || (pinch.current && points.size > 0)) return
    const p = logicalPoint(event)
    if (points.size === 0) {
      if (event.pointerType === 'touch' && !event.isPrimary) return
      const pose = { ...position, zoom, rotation }
      if (!hitsPhoto(p, pose, PHOTO_W, PHOTO_H, frame ? 9 : 0)) return
      activePose.current = pose
      pointerType.current = event.pointerType
    } else if (event.pointerType !== 'touch' || pointerType.current !== 'touch') return

    event.currentTarget.setPointerCapture(event.pointerId)
    points.set(event.pointerId, p)
    if (points.size === 2 && activePose.current) {
      const [a, b] = [...points.values()]
      pinch.current = { distance: pointerDistance(a, b), zoom: activePose.current.zoom }
    }
    event.preventDefault()
  }

  function updateGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const points = pointers.current
    const pose = activePose.current
    const before = points.get(event.pointerId)
    if (!pose || !before) return
    const after = logicalPoint(event)
    points.set(event.pointerId, after)

    if (points.size === 2 && pinch.current) {
      // 双指只改变缩放比例，不计算两指中点或角度。
      const [a, b] = [...points.values()]
      const nextZoom = pinchZoom(pinch.current.zoom, pinch.current.distance, a, b)
      activePose.current = { ...pose, zoom: nextZoom }
      setZoom(nextZoom)
    } else if (points.size === 1 && !pinch.current) {
      // 单指只移动照片，不写入缩放或旋转属性。
      const next = movePhoto(pose, before, after)
      activePose.current = next
      setPosition({ x: next.x, y: next.y })
    }
    event.preventDefault()
  }

  function endGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return
    if (pointers.current.size === 0) clearGesture()
  }

  // 等比裁切到相框，原始照片不进行覆盖或修改。
  const cropScale = photo ? Math.max(PHOTO_W / photo.naturalWidth, PHOTO_H / photo.naturalHeight) : 1
  const crop = photo ? {
    x: (photo.naturalWidth - PHOTO_W / cropScale) / 2,
    y: (photo.naturalHeight - PHOTO_H / cropScale) / 2,
    width: PHOTO_W / cropScale,
    height: PHOTO_H / cropScale,
  } : undefined

  // 手机和平板保留预览与系统分享；桌面浏览器直接下载。
  // 不使用屏幕宽度判断设备，避免窄窗口或触屏 Windows 误入手机流程。
  function isMobileExport(): boolean {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  }

  // 桌面端沿用原有下载方式，由浏览器决定保存位置。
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

  // 直接从画布导出，不包含任何 APP 按钮或工具栏。
  async function exportImage(mimeType: 'image/png' | 'image/jpeg') {
    const stage = stageRef.current
    if (!stage || busy || loading) return
    setBusy(true)
    try {
      const blob = await stage.toBlob({ mimeType, quality: 0.95, pixelRatio: ratio / scale })
      if (!blob || blob.size === 0 || blob.type !== mimeType) throw new Error('图片生成失败，请降低导出分辨率后重试。')
      const file = new File([blob], `life-atlas-${Date.now()}.${mimeType === 'image/png' ? 'png' : 'jpg'}`, { type: mimeType })
      if (isMobileExport()) {
        // 先生成实际文件，再在独立的用户点击事件中调用系统分享。
        const url = URL.createObjectURL(file)
        setExportResult({ file, url, width: WIDTH * ratio, height: HEIGHT * ratio })
        setStatus('图片已生成。请在预览中选择保存或分享。')
      } else {
        downloadImage(file)
        setStatus(`已生成 ${WIDTH * ratio} × ${HEIGHT * ratio} 图片并请求下载，请检查浏览器下载结果。`)
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '导出失败。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="studio" ref={studioRef}>
      <header className="topbar">
        <div><span className="eyebrow">LIFE ATLAS / TECHNICAL PROTOTYPE 01E-R1</span><h1>我的生活图鉴</h1></div>
        <span className="tag">照片纪念卡 · PoC-01E-R1</span>
      </header>
      <div className="workspace">
        <section className="preview-panel" aria-label="作品预览">
          <div className="panel-head"><h2>作品预览</h2><span>{WIDTH} × {HEIGHT}</span></div>
          <div className="preview" ref={previewRef}>
            <div className="canvas-paper" style={{ width: WIDTH * scale, height: HEIGHT * scale }}
              onPointerDownCapture={startGesture} onPointerMoveCapture={updateGesture}
              onPointerUpCapture={endGesture} onPointerCancelCapture={endGesture}
              onLostPointerCapture={endGesture}>
              <Stage ref={stageRef} width={WIDTH * scale} height={HEIGHT * scale} scaleX={scale} scaleY={scale}>
                <Layer listening={false}>
                  <Rect width={WIDTH} height={HEIGHT} fill={palette.bg} />
                  <Text x={48} y={40} width={464} text="LIFE ATLAS  /  MY MEMORY" fontSize={13} letterSpacing={2} fill={palette.sub} fontFamily={FONT} />
                  <Text x={48} y={75} width={464} height={65} text={title} fontSize={33} fontStyle="bold" fill={palette.fg} fontFamily={FONT} ellipsis />
                </Layer>
                <Layer>
                  <Group x={position.x} y={position.y} scaleX={zoom} scaleY={zoom} rotation={rotation} offsetX={PHOTO_W / 2} offsetY={PHOTO_H / 2}>
                    {frame && <Rect x={-9} y={-9} width={PHOTO_W + 18} height={PHOTO_H + 18} fill="#ffffff" shadowColor="#000000" shadowOpacity={0.16} shadowBlur={12} shadowOffsetY={5} />}
                    {photo ? <CanvasImage image={photo} width={PHOTO_W} height={PHOTO_H} crop={crop} /> : <>
                      <Rect width={PHOTO_W} height={PHOTO_H} fill="#a9b9b4" />
                      <Text y={PHOTO_H / 2 - 10} width={PHOTO_W} text="导入你的照片" align="center" fontSize={20} fill="#304b45" fontFamily={FONT} />
                    </>}
                  </Group>
                </Layer>
                <Layer listening={false}>
                  <Text x={48} y={510} width={464} height={25} text={date} fontSize={17} fill={palette.sub} fontFamily={FONT} ellipsis />
                  <Text x={48} y={542} width={464} height={28} text={place} fontSize={19} fontStyle="bold" fill={palette.fg} fontFamily={FONT} ellipsis />
                  <Rect x={48} y={581} width={464} height={1} fill={palette.sub} opacity={0.45} />
                  <Text x={48} y={601} width={464} height={100} text={description} fontSize={21} lineHeight={1.45} fill={palette.fg} fontFamily={FONT} ellipsis />
                  <Text x={48} y={724} width={464} text="THE LITTLE THINGS IN LIFE" fontSize={11} letterSpacing={2} fill={palette.sub} fontFamily={FONT} />
                </Layer>
              </Stage>
            </div>
          </div>
          <p className="muted">鼠标或单指只移动照片，双指只缩放，旋转使用滑块。此原型采用固定卡片画布，文字超过显示范围时会截断。</p>
        </section>
        <section className="controls" aria-label="编辑工具">
          <div className="panel-head"><h2>编辑作品</h2><span>01</span></div>
          <div className="tool-content">
            <div className="tool-group" data-active={tool === 'photo'}>
              <label className="file-button">导入本地照片<input type="file" accept="image/*" onChange={importPhoto} /></label>
              <label>照片缩放 <span className="value">{Math.round(zoom * 100)}%</span><input type="range" min={0.35} max={1.4} step={0.05} value={zoom} onChange={e => setZoom(Number(e.target.value))} /></label>
              <label>照片旋转 <span className="value">{Math.round(rotation)}°</span><input type="range" min={-35} max={35} value={rotation} onChange={e => setRotation(Number(e.target.value))} /></label>
              <button type="button" className="secondary" onClick={() => { setPosition(INITIAL_POSITION); setZoom(1); setRotation(0) }}>恢复照片位置</button>
            </div>
            <div className="tool-group" data-active={tool === 'text'}>
              <label>标题<input value={title} onChange={e => setTitle(e.target.value)} maxLength={50} /></label>
              <div className="two"><label>日期<input value={date} onChange={e => setDate(e.target.value)} maxLength={30} /></label><label>地点<input value={place} onChange={e => setPlace(e.target.value)} maxLength={60} /></label></div>
              <label>说明<textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={180} /></label>
            </div>
            <div className="tool-group" data-active={tool === 'style'}>
              <fieldset><legend>视觉风格</legend><div className="swatches">{PALETTES.map((p, i) => <button key={p.name} type="button" className={paletteIndex === i ? 'swatch active' : 'swatch'} style={{ background: p.bg, color: p.fg }} aria-pressed={paletteIndex === i} onClick={() => setPaletteIndex(i)}>{p.name}</button>)}</div></fieldset>
              <label className="inline"><input type="checkbox" checked={frame} onChange={e => setFrame(e.target.checked)} /> 白色相框</label>
            </div>
            <div className="tool-group" data-active={tool === 'export'}>
              <label>导出分辨率<select value={ratio} onChange={e => setRatio(Number(e.target.value))}><option value={1}>标准 · 560 × 760</option><option value={2}>高清 · 1120 × 1520</option><option value={3}>超清 · 1680 × 2280</option></select></label>
              <div className="two"><button type="button" disabled={busy || loading} onClick={() => void exportImage('image/png')}>导出 PNG</button><button type="button" disabled={busy || loading} onClick={() => void exportImage('image/jpeg')}>导出 JPG</button></div>
            </div>
          </div>
          <p className="status" role="status">{loading ? '正在读取照片…' : busy ? '正在生成图片…' : status}</p>
          <p className="muted">技术验证版：刷新页面会清除未导出的编辑内容。尚未接入本地数据库或 PWA。</p>
          <nav className="mobile-tools" aria-label="手机编辑工具">
            {TOOLS.map(item => <button type="button" key={item.id} className={tool === item.id ? 'tool-active' : 'secondary'} aria-pressed={tool === item.id} onClick={() => setTool(item.id)}>{item.label}</button>)}
          </nav>
        </section>
      </div>
      {exportResult && <ExportPreview result={exportResult} onDismiss={() => setExportResult(null)} />}
    </main>
  )
}

export default App
