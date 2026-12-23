import { useEffect, useRef, useState } from 'react'
import { Stage } from 'react-konva'
import { Artwork } from '../Artwork'
import { PALETTES } from '../palettes'
import { loadPhoto } from '../imageIO'
import { FIELD_LABELS } from '../unifiedModel'
import { TextEntry } from '../TextEntry'
import type { EditorDocument, RecordContent, Asset } from '../templateModel'
import { generate } from './layoutGenerator'
import type { Draft } from './layoutGenerator'
import { arrangements, fields, sizes, steps } from './options'
import './wizard.css'

type Props = { content: RecordContent; cancel: () => void; finish: (doc: EditorDocument) => void }
export default function CreationWizard({content,cancel,finish}: Props) {
  const [step,setStep] = useState(0)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [draft,setDraft] = useState<Draft>(()=>({
    size:0,palette:PALETTES[0],photos:[],arrangement:0,top:false,
    selected:['title','date'],values:{ title:content.title,date:content.date,location:content.location,body:content.body }
  }))
  const panel = useRef<HTMLDialogElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const [area,setArea] = useState([260,200])
  useEffect(()=>{
    const dialog = panel.current!
    dialog.showModal()
    const observer = new ResizeObserver(([entry])=>setArea([entry.contentRect.width,entry.contentRect.height]))
    observer.observe(preview.current!)
    return ()=>{observer.disconnect();dialog.close()}
  },[])
  const {document:doc,overflowFields} = generate(draft)
  const scale = Math.min(area[0]/doc.width,area[1]/doc.height,1)
  function patch(change: Partial<Draft>) {
    setDraft(old=>({...old,...change}))
    setError('')
  }
  async function add(files: File[]) {
    if (!files.length) return
    const photos = [...draft.photos]
    if (files.length + photos.length > 4) return setError('最多选择 4 张，请减少选择数量。')
    setBusy(true)
    try {
      for (const file of files) photos.push({id:crypto.randomUUID(),file,image:await loadPhoto(file)})
      patch({photos,arrangement:0})
    } catch { setError('本次照片未添加，请检查文件后重试。') }
    finally { setBusy(false) }
  }
  const count = draft.photos.length
  const last = step === steps.length-1
  function advance(delta:number) {
    const next = step+delta
    setStep(next===3 && count<2 ? next+delta : next)
    setError('')
  }
  return <dialog ref={panel} className="la-wizard" aria-label="自定义创作" onCancel={e=>{e.preventDefault();cancel()}}>
    <header><button className="secondary" onClick={cancel}>取消</button>
      <strong>自定义创作</strong>
      <button className="secondary" disabled={busy} onClick={()=>finish({...doc,elements:[]})}>跳过 · 空白</button>
    </header>
    <div className="la-preview" ref={preview}>
      <Stage width={doc.width*scale} height={doc.height*scale} scaleX={scale} scaleY={scale}>
        <Artwork {...doc}/>
      </Stage>
    </div>
    <section key={step}>
      <h2>{steps[step]}</h2>
      {step===0 && sizes.map((s,i)=><button key={s.name} aria-pressed={draft.size===i} onClick={()=>patch({size:i})}>{s.name}</button>)}
      {step===1 && PALETTES.map(p=><button key={p.name} style={{background:p.bg,color:p.fg}} aria-pressed={p===draft.palette} onClick={()=>patch({palette:p})}>{p.name}</button>)}
      {step===2 && <>
        <label className="file-button">选择照片（{count}/4）
          <input type="file" accept="image/*" multiple disabled={busy||count===4} onChange={e=>{
            const files=Array.from(e.target.files??[])
            e.target.value=''
            void add(files)
          }}/>
        </label>
        {draft.photos.map((p,i)=><button key={p.id} disabled={busy} onClick={()=>patch({photos:draft.photos.filter(a=>a!==p),arrangement:0})}>移除第 {i+1} 张</button>)}
        {content.photos.length>0 && <p>从已有素材添加</p>}
        {content.photos.map((p,i)=><button key={p.id} disabled={busy||count===4||draft.photos.includes(p)} onClick={()=>patch({photos:[...draft.photos,p]})}>照片 {i+1}</button>)}
        {busy && <p role="status">正在读取照片…</p>}
        {error && <p role="alert">{error}</p>}
      </>}
      {step===3 && arrangements.map((name,i)=><button key={name} aria-pressed={draft.arrangement===i} onClick={()=>patch({arrangement:i})}>{name}</button>)}
      {step===4 && <>
        {fields.map(f=><button key={f} aria-pressed={draft.selected.includes(f)} onClick={()=>patch({selected:draft.selected.includes(f)?draft.selected.filter(k=>k!==f):[...draft.selected,f]})}>{FIELD_LABELS[f]}</button>)}
        {count>0 && draft.selected.length>0 && <div>{[true,false].map(top=><button key={String(top)} aria-pressed={draft.top===top} onClick={()=>patch({top})}>{top?'文字在上':'文字在下'}</button>)}</div>}
      </>}
      {last && <>
        {fields.filter(f=>draft.selected.includes(f)).map(f=><TextEntry key={f} label={FIELD_LABELS[f]} type={f==='date'?'date':'text'} multiline={f==='body'} value={draft.values[f]} onChange={v=>patch({values:{...draft.values,[f]:v}})}/>)}
        {overflowFields.length>0 && <p role="alert">文字可能显示不全，请缩短内容。</p>}
        <p>生成后可单独微调，不会修改普通模板的内容。</p>
      </>}
    </section>
    <footer><button className="secondary" disabled={busy||step===0} onClick={()=>advance(-1)}>上一步</button>
      <button disabled={busy} onClick={()=>last?finish(doc):advance(1)}>{last?'完成创建':'下一步'}</button></footer>
  </dialog>
}
