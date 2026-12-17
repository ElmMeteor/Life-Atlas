import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type Konva from 'konva'
import { Stage } from 'react-konva'
import { Artwork } from './Artwork'
import MultiEditor from './MultiEditor'
import { ExportPreview } from './ExportPreview'
import type { ExportResult } from './ExportPreview'
import { downloadImage, isMobileExport, loadPhoto } from './imageIO'
import { createTemplateDocument, localDate, resetTemplateDraft, saveTemplateDraft, TEMPLATES, validRecordDate } from './templateModel'
import type { Asset, RecordContent, TemplateDrafts } from './templateModel'
import './App.css'
import './templateStudio.css'

const TABS = [{ id: 'template', label: '模板' }, { id: 'content', label: '内容' }, { id: 'output', label: '导出' }] as const
type Tab = typeof TABS[number]['id']
const INITIAL: RecordContent = { title: '周末的记忆', date: '', location: '我的旅行', body: '记录每一个值得纪念的瞬间。', photos: [] }

export default function TemplateStudio() {
  const [content, setContent] = useState<RecordContent>(() => ({ ...INITIAL, date: localDate() }))
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id)
  const [tab, setTab] = useState<Tab>('template')
  const [drafts, setDrafts] = useState<TemplateDrafts>({})
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ratio, setRatio] = useState(2)
  const [scale, setScale] = useState(0.5)
  const [status, setStatus] = useState('选择模板，再填写内容和添加照片。')
  const [result, setResult] = useState<ExportResult | null>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const lock = useRef(false)
  const seq = useRef(0)
  const template = TEMPLATES.find(t => t.id === templateId) ?? TEMPLATES[0]
  const generated = useMemo(() => createTemplateDocument(content, template), [content, template])
  // 自由调整的快照与原始内容隔离；返回模板时可继续调整或导出快照。
  const draft = drafts[templateId]
  const stale = draft !== undefined && draft.revision !== revision
  const doc = draft?.document ?? generated.document

  useEffect(() => {
    const el = previewRef.current
    if (!el || editing) return
    const narrow = window.matchMedia('(max-width: 760px)')
    const fit = () => {
      if (!el.clientWidth || (narrow.matches && !el.clientHeight)) return
      setScale(Math.min(1, el.clientWidth / doc.width, narrow.matches ? el.clientHeight / doc.height : 1))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    narrow.addEventListener('change', fit)
    fit()
    return () => { observer.disconnect(); narrow.removeEventListener('change', fit) }
  }, [doc.width, doc.height, editing])

  useEffect(() => {
    const root = rootRef.current
    const viewport = window.visualViewport
    if (!root || !viewport || editing) return
    const update = () => { if (Math.abs(viewport.scale - 1) < 0.01) root.style.setProperty('--visible-height', viewport.height + 'px') }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [editing])

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  function changeTemplate(id: string) {
    if (id === templateId) return
    setTemplateId(id)
    setStatus(drafts[id] ? '已恢复该模板独立保存的调整。' : '已切换模板，原始内容保持不变。')
  }

  function updateContent(patch: Partial<RecordContent>) {
    setContent(old => ({ ...old, ...patch }))
    setRevision(old => old + 1)
  }

  async function importPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (!files.length || lock.current) return
    lock.current = true
    setLoading(true)
    const assets: Asset[] = []
    let failed = 0
    try {
      for (const file of files) {
        try { assets.push({ id: 'asset-' + ++seq.current, file, image: await loadPhoto(file) }) }
        catch { failed += 1 }
      }
      if (assets.length) {
        setContent(old => ({ ...old, photos: [...old.photos, ...assets] }))
        setRevision(old => old + 1)
      }
      setStatus('新增 ' + assets.length + ' 张照片' + (failed ? '，' + failed + ' 张读取失败。' : '。'))
    } finally { lock.current = false; setLoading(false) }
  }

  function moveAsset(index: number, delta: number) {
    const to = index + delta
    if (to < 0 || to >= content.photos.length) return
    const photos = [...content.photos]
    ;[photos[index], photos[to]] = [photos[to], photos[index]]
    updateContent({ photos })
  }

  async function exportImage(mime: 'image/png' | 'image/jpeg') {
    const stage = stageRef.current
    if (!stage || lock.current || !doc.elements.length) return
    lock.current = true
    setBusy(true)
    try {
      const canvas = stage.toCanvas({ pixelRatio: ratio / scale })
      const width = canvas.width
      const height = canvas.height
      let blob: Blob | null
      try { blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.95)) }
      finally { canvas.width = 0; canvas.height = 0 }
      if (!blob || blob.size === 0 || blob.type !== mime) throw new Error('导出失败，请降低分辨率重试。')
      const file = new File([blob], 'life-atlas-' + Date.now() + (mime === 'image/png' ? '.png' : '.jpg'), { type: mime })
      if (isMobileExport()) setResult({ file, url: URL.createObjectURL(file), width, height })
      else downloadImage(file)
      setStatus('图片已生成，请确认实际保存结果。')
    } catch (error) { setStatus(error instanceof Error ? error.message : '导出失败。') }
    finally { setBusy(false); lock.current = false }
  }

  function resetCurrentTemplate() {
    if (!draft) return
    if (!window.confirm('恢复当前模板的自动排版？此操作仅清除当前模板的手动调整，保留原始内容和其他模板的调整。')) return
    setDrafts(old => resetTemplateDraft(old, templateId))
    setStatus('当前模板已复位，使用最新原始内容重新排版。')
  }

  if (editing) return <MultiEditor initialDocument={doc} onReturn={next => {
    setDrafts(old => saveTemplateDraft(old, templateId, next, draft?.revision ?? revision))
    setEditing(false)
    setStatus('已自动保存当前模板的自由调整，切换模板后仍可恢复。')
  }} />

  const fieldNames = { title: '标题', meta: '日期/地点', body: '正文' }
  return <main className="studio template-studio" ref={rootRef}>
    <header className="topbar">
      <div><span className="eyebrow">LIFE ATLAS / TEMPLATE PROTOTYPE</span><h1>我的生活图鉴</h1></div>
      <span className="tag">模板 · PoC-03B</span>
    </header>
    <div className="workspace">
      <section className="preview-panel" aria-label="模板作品预览">
        <div className="panel-head"><h2>{template.name}</h2><span>{doc.width} × {doc.height}</span></div>
        <div className="preview" ref={previewRef}>
          <div className="canvas-paper" style={{ width: doc.width * scale, height: doc.height * scale }}>
            <Stage ref={stageRef} width={doc.width * scale} height={doc.height * scale} scaleX={scale} scaleY={scale}>
              <Artwork width={doc.width} height={doc.height} palette={doc.palette} elements={doc.elements} />
            </Stage>
          </div>
        </div>
        <p className="muted">模板自动排版；点击自由调整可使用已验证的焦点编辑功能。</p>
      </section>
      <section className="controls template-controls" aria-label="模板创作工具">
        <div className="panel-head"><h2>快速创作</h2><span>PoC-03B</span></div>
        <fieldset className="tool-content" disabled={loading || busy}>
          <div className="tool-group" data-active={tab === 'template'}>
            <div className="template-options">{TEMPLATES.map(t => <button type="button" key={t.id}
              className={templateId === t.id ? 'template-option active' : 'template-option secondary'}
              aria-pressed={templateId === t.id} onClick={() => changeTemplate(t.id)}>
              <span className={'template-mini ' + t.id} aria-hidden="true"><i /><i /><i /></span>
              <span><strong>{t.name}{drafts[t.id] ? ' · 已调整' : ''}</strong><small>{t.description}</small></span>
            </button>)}</div>
            <p className="muted">切换模板保留全部原始内容和各自的手动调整（当前页面内）。</p>
            {draft && <button type="button" className="secondary" onClick={resetCurrentTemplate}>模板复位</button>}
            <button type="button" onClick={() => setTab('content')} className="template-next">填写内容</button>
          </div>
          <div className="tool-group" data-active={tab === 'content'}>
            <label className="file-button">添加照片（可多选）<input type="file" accept="image/*" multiple onChange={importPhotos} /></label>
            <p className="muted">已导入 {content.photos.length} 张 · 自动排版使用 {generated.usedPhotos} 张</p>
            {generated.unusedPhotos > 0 && <p className="template-warning">其余 {generated.unusedPhotos} 张仍保留，切换模板或调整照片顺序可使用。</p>}
            {content.photos.map((asset, i) => <div className="template-asset" key={asset.id}>
              <span>照片 {i + 1}{i >= generated.usedPhotos ? '（未排版）' : ''}</span>
              <button type="button" className="secondary" disabled={i === 0} onClick={() => moveAsset(i, -1)}>↑</button>
              <button type="button" className="secondary" disabled={i === content.photos.length - 1} onClick={() => moveAsset(i, 1)}>↓</button>
              <button type="button" className="secondary" onClick={() => updateContent({ photos: content.photos.filter(p => p.id !== asset.id) })}>移除</button>
            </div>)}
            <label>标题<input value={content.title} onChange={e => updateContent({ title: e.target.value })} /></label>
            <div className="two"><label>日期<input type="date" min="0001-01-01" max="9999-12-31" value={content.date}
              onChange={e => { if (validRecordDate(e.target.value)) updateContent({ date: e.target.value }) }} /></label>
              <label>地点<input value={content.location} onChange={e => updateContent({ location: e.target.value })} /></label></div>
            <label>正文<textarea rows={4} value={content.body} onChange={e => updateContent({ body: e.target.value })} /></label>
            {generated.overflowFields.length > 0 && <p className="template-warning">当前模板 {generated.overflowFields.map(f => fieldNames[f as keyof typeof fieldNames]).join('、')} 可能显示不全；原文仍保留，请换模板、减少内容或自由调整。</p>}
            {draft && <p className="muted">修改原始内容不会删除已保存的调整；如需应用新内容，可对当前模板复位。</p>}
          </div>
          <div className="tool-group" data-active={tab === 'output'}>
            <p className="muted">{draft ? '正在预览自由调整后的快照。' : '正在预览自动排版结果。'}</p>
            <button type="button" disabled={!doc.elements.length} onClick={() => setEditing(true)}>{draft ? '继续自由调整' : '自由调整（进阶）'}</button>
            {draft && <button type="button" className="secondary" onClick={resetCurrentTemplate}>模板复位</button>}
            <label>导出分辨率<select value={ratio} onChange={e => setRatio(Number(e.target.value))}>
              {[1, 2, 3].map(n => <option key={n} value={n}>{n}× · {doc.width * n} × {doc.height * n}</option>)}
            </select></label>
            <div className="two"><button type="button" disabled={!doc.elements.length} onClick={() => void exportImage('image/png')}>导出 PNG</button>
              <button type="button" disabled={!doc.elements.length} onClick={() => void exportImage('image/jpeg')}>导出 JPG</button></div>
            <a className="multi-baseline" href="?mode=multi">旧多图层原型（离开本页会丢失内容）</a>
          </div>
        </fieldset>
        {stale && <p className="template-warning" role="status">当前预览是已保存的旧版式；原始内容已更新。模板复位可应用最新内容，但会清除当前模板的手动调整。</p>}
        <p className="status" role="status">{loading ? '正在读取照片…' : busy ? '正在生成图片…' : status}</p>
        <nav className="mobile-tools" aria-label="快速创作步骤">
          {TABS.map(t => <button type="button" key={t.id} disabled={loading || busy} className={tab === t.id ? 'tool-active' : 'secondary'} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </nav>
      </section>
    </div>
    {result && <ExportPreview result={result} onDismiss={() => setResult(null)} />}
  </main>
}
