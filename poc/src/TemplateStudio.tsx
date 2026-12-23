import { useMemo, useState } from 'react'
import MultiEditor from './MultiEditor'
import { localDate } from './templateModel'
import CreationWizard from './customCreation/CreationWizard'
import type { Asset, Palette, EditorDocument } from './templateModel'
import type { EditorElement } from './editorModel'
import { appendBlankPhotos, captureLayout, FIELD_LABELS, generateUnified, materializeLayout, replaceAsset, resetLayout, restoreField, UNIFIED_TEMPLATES, updateField } from './unifiedModel'
import type { Project, RecordField } from './unifiedModel'
import './templateStudio.css'

export default function TemplateStudio() {
  const [project, setProject] = useState<Project>(() => ({
    content: { title: '周末的记忆', date: localDate(), location: '我的旅行', body: '记录每一个值得纪念的瞬间。', photos: [] },
    layouts: {},
  }))
  const [templateId, setTemplateId] = useState(UNIFIED_TEMPLATES[0].id)
  const [epoch, setEpoch] = useState(0)
  const [wizard,setWizard] = useState(false)
  const [custom,setCustom] = useState<EditorDocument>()
  const template = useMemo(()=>{
    const current = UNIFIED_TEMPLATES.find(t=>t.id===templateId) ?? UNIFIED_TEMPLATES[0]
    return templateId==='blank' && custom
      ? {...current,width:custom.width,height:custom.height,palette:custom.palette}
      : current
  },[templateId,custom])
  function finishWizard(result: EditorDocument) {
    if (custom && !window.confirm('替换现有自定义画布？原自定义排版将丢失。')) return
    setCustom(result)
    setProject(old=>({...old,layouts:{...old.layouts,blank:captureLayout({...result,elements:[]},result.elements)}}))
    setTemplateId('blank')
    setEpoch(n=>n+1)
    setWizard(false)
  }
  const { content, layouts } = project
  const layout = layouts[templateId]
  const generated = useMemo(() => generateUnified(content, template), [content, template])
  const doc = useMemo(() => materializeLayout(generated.document, layout), [generated, layout])

  // 手势与所有普通编辑操作直接更新当前模板布局，不需要保存整份作品快照。
  function onElements(update: (old: EditorElement[]) => EditorElement[]) {
    setProject(old => {
      const base = old.content === content ? generated.document : generateUnified(old.content, template).document
      const previous = old.layouts[templateId]
      const current = materializeLayout(base, previous)
      return { ...old, layouts: { ...old.layouts, [templateId]: captureLayout(base, update(current.elements), previous) } }
    })
  }
  function onPalette(palette: Palette) {
    setProject(old => {
      const base = old.content === content ? generated.document : generateUnified(old.content, template).document
      const previous = old.layouts[templateId] ?? captureLayout(base, base.elements)
      return { ...old, layouts: { ...old.layouts, [templateId]: { ...previous, palette } } }
    })
  }
  function onField(field: RecordField, value: string) {
    setProject(old => ({ ...old, content: updateField(old.content, field, value) }))
  }
  function onAssets(assets: Asset[]) {
    setProject(old => {
      const next = { ...old, content: { ...old.content, photos: [...old.content.photos, ...assets] } }
      if (templateId !== 'blank') return next
      const base = generateUnified(old.content, template).document
      const previous = old.layouts[templateId]
      const elements = appendBlankPhotos(materializeLayout(base, previous).elements, assets)
      return { ...old, layouts: { ...old.layouts, [templateId]: captureLayout(base, elements, previous) } }
    })
  }
  function onReplace(index: number, asset: Asset) {
    setProject(old => ({ ...old, content: replaceAsset(old.content, index, asset) }))
  }
  function moveAsset(index: number, delta: number) {
    setProject(old => {
      const photos = [...old.content.photos]
      const to = index + delta
      if (to < 0 || to >= photos.length) return old
      ;[photos[index], photos[to]] = [photos[to], photos[index]]
      return { ...old, content: { ...old.content, photos } }
    })
  }
  function removeAsset(id: string) {
    if (!window.confirm('从共享素材中移除此照片？所有模板的绑定照片都会更新，独立复制的照片不受影响。')) return
    setProject(old => ({ ...old, content: { ...old.content, photos: old.content.photos.filter(a => a.id !== id) } }))
    setEpoch(n => n + 1)
  }
  function reset() {
    if (templateId==='blank' && custom) {
      if (window.confirm('恢复创建时的自定义画布？后续修改将丢失。')) {
        setProject(old=>({...old,layouts:{...old.layouts,blank:captureLayout({...custom,elements:[]},custom.elements)}}))
        setEpoch(n=>n+1)
      }
      return
    }
    if (!window.confirm('复位当前模板？共享内容及其他模板不受影响；当前模板的独立新增元素也将清除。')) return
    setProject(old => ({ ...old, layouts: resetLayout(old.layouts, templateId) }))
    setEpoch(n => n + 1)
  }

  return <>
    {wizard && <CreationWizard content={content} cancel={()=>setWizard(false)} finish={finishWizard}/>}
    <MultiEditor key={templateId + ':' + epoch} unified={{
    defaults: generated.document.elements, rollback: () => setProject(project),
    document: doc, templateName: template.name,
    onElements, onPalette, onField, onAssets, onReplace,
    fieldValue: field => content[field],
    templateTools: <>
      <div className="template-options">{UNIFIED_TEMPLATES.map(t => <button type="button" key={t.id}
        className={templateId === t.id ? 'template-option active' : 'template-option secondary'}
        aria-pressed={templateId === t.id} onClick={() => t.id==='blank' && !custom ? setWizard(true) : setTemplateId(t.id)}>
        <span className={'template-mini ' + t.id} aria-hidden="true"><i /><i /><i /></span>
        <span><strong>{t.name}{layouts[t.id] ? ' · 已调整' : ''}</strong><small>{t.description}</small></span>
      </button>)}</div>
      {templateId==='blank' ? <>
        <button className="secondary" onClick={()=>setWizard(true)}>重新创建</button>
        <p className="muted">自定义排版独立保存，可使用已有素材。</p>
      </> : <p className="muted">普通模板共享内容，各自保留排版。</p>}
      {layout && <button type="button" className="secondary" onClick={reset}>模板复位</button>}
    </>,
    photoTools: <>
      <p className="muted">素材 {content.photos.length} 张 · {templateId === 'blank' ? '可将共享素材添加到空白画布。' : '当前模板最多使用 ' + template.photoLayouts.length + ' 张；多余素材保留。'}</p>
      {content.photos.map((asset, i) => <div className="template-asset" key={asset.id}>
        <span>照片 {i + 1}{templateId !== 'blank' && i >= generated.usedPhotos ? '（未排版）' : ''}</span>
        {templateId === 'blank' ? <button type="button" className="secondary" onClick={() => onElements(old => appendBlankPhotos(old, [asset]))}>添加</button> : <>
          <button type="button" className="secondary" disabled={i === 0} onClick={() => moveAsset(i, -1)}>↑</button>
          <button type="button" className="secondary" disabled={i === content.photos.length - 1} onClick={() => moveAsset(i, 1)}>↓</button>
        </>}
        {templateId !== 'blank' && <button type="button" className="secondary" onClick={() => removeAsset(asset.id)}>移除</button>}
      </div>)}
    </>,
    fieldTools: <>
      {generated.overflowFields.length > 0 && <p className="template-warning">部分文字可能显示不全，完整原文仍保留。</p>}
      {(Object.keys(FIELD_LABELS) as RecordField[]).filter(field => layout?.hidden.includes('text:' + field)).map(field =>
        <button type="button" key={field} className="secondary" onClick={() => setProject(old => ({
          ...old, layouts: { ...old.layouts, [templateId]: restoreField(old.layouts[templateId], field) },
        }))}>恢复{FIELD_LABELS[field]}元素</button>)}
    </>,
  }} />
  </>
}
