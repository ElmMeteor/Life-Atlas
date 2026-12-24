import { useEffect, useMemo, useRef, useState } from 'react'
import { TextEntry } from '../TextEntry'
import { ExportPreview } from '../ExportPreview'
import type { ExportResult } from '../ExportPreview'
import { downloadImage, isMobileExport, loadPhoto } from '../imageIO'
import { layout, split, fits, width, paginate, pageRange, warning } from './layout'
import type { Block, Step } from './layout'
import { draw, measure, encode } from './render'
import { archive } from './archive'
import './recipe.css'

function Slice({block}:{block:Block}){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const el=ref.current!
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting) draw(el,block,1)
      else el.width=el.height=1
    },{rootMargin:'600px'})
    observer.observe(el)
    return ()=>{observer.disconnect();el.width=el.height=1}
  },[block])
  return <canvas ref={ref} width={1} height={1} style={{aspectRatio:width+'/'+block.height}}/>
}

const sample=['番茄切块，鸡蛋加少许盐打散。','热锅加油，倒入蛋液。轻推至凝固后盛出。','翻炒番茄至出汁，加入鸡蛋拌匀，撒上葱花。']
export default function LongRecipe(){
  const [title,setTitle]=useState('番茄炒蛋')
  const [ingredients,setIngredients]=useState('番茄 2 个 · 鸡蛋 3 个\n葱花、盐、食用油适量')
  const [steps,setSteps]=useState<Step[]>(()=>sample.map((body,i)=>({body,id:String(i)})))
  const [preview,setPreview]=useState(false)
  const [scale,setScale]=useState(2)
  const [jpeg,setJpeg]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [result,setResult]=useState<ExportResult>()
  const [batch,setBatch]=useState<File[]>([])
  const [diagnostic,setDiagnostic]=useState('')
  const [page,setPage]=useState(0)
  const blocks=useMemo(()=>layout(title,ingredients,steps,measure),[title,ingredients,steps])
  const height=blocks.reduce((n,b)=>n+b.height,0)
  const pages=useMemo(()=>paginate(blocks,scale),[blocks,scale])
  const index=Math.min(page,pages.length-1)
  const canExport=fits(height,scale)
  const warnings=pages.map(b=>warning(b,scale,!!ingredients))
  const blocked=warnings.findIndex(Boolean)
  const range=(i:number)=>'第'+(i+1)+'页（'+pageRange(pages[i],!!ingredients)+'）'
  useEffect(()=>()=>{if(result) URL.revokeObjectURL(result.url)},[result])
  function changed(){
    setMessage('')
    setPage(0)
    setBatch([])
    setDiagnostic('')
  }
  function jump(id:string){
    requestAnimationFrame(()=>document.getElementById('recipe-'+id)?.scrollIntoView({block:'start'}))
  }
  function edit(id:string,patch:Partial<Step>){
    changed()
    setSteps(old=>old.map(s=>s.id===id?{...s,...patch}:s))
  }
  function add(at:number,count=1){
    setPreview(false)
    const items=Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),body:count===1?'':sample[i%3].repeat(3)}))
    changed()
    setSteps([...steps.slice(0,at),...items,...steps.slice(at)])
    jump(items[0].id)
  }
  async function attach(id:string,file:File){
    setBusy(true)
    try{edit(id,{image:await loadPhoto(file)})}
    catch{setMessage('照片读取失败，请换一张图片。')}
    finally{setBusy(false)}
  }
  async function save(mode:'full'|'page'|'all'){
    const single=mode==='full'
    const all=mode==='all'
    if(busy || (single?!canExport:all?blocked>=0:!!warnings[index])) return
    setBusy(true)
    setBatch([])
    setDiagnostic('')
    let stage='准备'
    try{
      const files:File[]=[]
      const start=all?0:index
      const end=all?pages.length:start+1
      for(let i=start;i<end;i++){
        const block=single?{id:'all',height,rows:blocks.flatMap(b=>b.rows)}:pages[i]
        const label=single?'整图':range(i)
        stage=label+' · '+width*scale+' × '+block.height*scale
        setMessage(all?'正在生成 '+(i+1)+' / '+pages.length+' 页':'正在生成图片…')
        const blob=await encode(block,scale,jpeg)
        stage=label+' · 创建文件'
        const suffix=single?'full':'page-'+String(i+1).padStart(3,'0')+'-of-'+pages.length
        const file=new File([blob],'recipe-'+suffix+(jpeg?'.jpg':'.png'),{type:blob.type})
        if(all){
          files.push(file)
          continue
        }
        stage=label+' · 打开预览或下载'
        if(isMobileExport()) setResult({file,url:URL.createObjectURL(file),width:width*scale,height:block.height*scale})
        else downloadImage(file)
        setMessage('已生成'+label)
      }
      if(all){
        if(isMobileExport()){
          setBatch(files)
          setMessage('已生成 '+files.length+' 页，请选择保存方式。')
        }else{
          stage='打包 ZIP'
          downloadImage(await archive(files))
          setMessage('已生成 ZIP，共 '+files.length+' 页。')
        }
      }
    }catch(error){
      const reason=error instanceof Error?error.name+' '+error.message:String(error)
      setDiagnostic(stage+' · '+reason)
      setMessage(stage+'失败：'+reason)
    }finally{setBusy(false)}
  }
  async function shareBatch(){
    setBusy(true)
    try{
      if(!navigator.canShare?.({files:batch})) {
        setMessage('当前设备不支持这组图片分享，可保存 ZIP 或逐页导出。')
        return
      }
      await navigator.share({files:batch})
      setMessage('分享菜单已关闭，请确认保存结果。')
    }catch(e){
      setMessage(e instanceof Error && e.name==='AbortError'?'已取消分享。':'分享未完成，可保存 ZIP 或逐页导出。')
    }finally{setBusy(false)}
  }
  async function zipBatch(){
    setBusy(true)
    try{
      downloadImage(await archive(batch))
      setMessage('已请求下载 ZIP，请在文件中确认。')
    }catch{setMessage('ZIP 打包失败，请逐页导出。')}
    finally{setBusy(false)}
  }
  return <main className={preview?"recipe continuous":"recipe"}>
    <header><span>Life Atlas · PoC-04B</span><h1>食谱长图</h1>
      <p>示例可编辑。仅在本页临时保存，刷新或关闭前请导出。</p></header>
    <nav>
      <select aria-label="跳至步骤" value="" onChange={e=>jump(e.target.value)}>
        <option value="" disabled>定位 · {steps.length} 步</option><option value="intro">标题与食材</option>
        {steps.map((s,i)=><option key={s.id} value={s.id}>步骤 {i+1}</option>)}
      </select>
      <button disabled={busy} onClick={()=>add(steps.length)}>加一步</button>
      <button onClick={()=>{setPreview(!preview);jump('intro')}}>{preview?'编辑':'预览'}</button>
      <button onClick={()=>jump('output')}>导出</button>
    </nav>
    <fieldset disabled={busy}>
      {blocks.map((block,i)=>{
        const step=steps[i-1]
        return <article key={block.id} id={'recipe-'+block.id}>
          <div className="recipe-paper" aria-label={'预览 '+(i?'步骤 '+i:'食材')}>
            {split([block],1100).map((piece,j)=><Slice key={j} block={piece}/>)}
          </div>
          <div className="recipe-edit">
            {!step ? <>
              <TextEntry label="标题" value={title} onChange={v=>{changed();setTitle(v)}}/>
              <TextEntry label="食材" multiline value={ingredients} onChange={v=>{changed();setIngredients(v)}}/>
              <button className="secondary" onClick={()=>add(0)}>在开头插入</button>
            </> : <>
              <TextEntry label={'步骤 '+i} multiline value={step.body} onChange={v=>edit(step.id,{body:v})}/>
              <div className="recipe-row">
                <label className="file-button">{step.image?'替换照片':'添加照片'}<input type="file" accept="image/*" onChange={e=>{
                  const file=e.target.files?.[0]
                  e.target.value=''
                  if(file) void attach(step.id,file)
                }}/></label>
                {step.image && <button className="secondary" onClick={()=>edit(step.id,{image:undefined})}>移除照片</button>}
                <button className="secondary" onClick={()=>add(i)}>下方插入</button>
                <button className="secondary" onClick={()=>{
                  if(window.confirm('删除步骤 '+i+' 及其照片？')){
                    changed()
                    setSteps(steps.filter(s=>s!==step))
                    jump(steps[i]?.id??steps[i-2]?.id??'intro')
                  }
                }}>删除</button>
              </div>
            </>}
          </div>
        </article>
      })}
      <section id="recipe-output">
        <h2>长图导出</h2>
        <div className="recipe-row">
          <select aria-label="输出倍率" value={scale} onChange={e=>{changed();setScale(Number(e.target.value))}}>
            {[1,2,3].map(n=><option key={n} value={n}>{['标准','高清','超清'][n-1]}（{n}×）</option>)}
          </select>
          <select aria-label="图片格式" value={Number(jpeg)} onChange={e=>{changed();setJpeg(e.target.value==='1')}}>
            <option value="0">PNG</option><option value="1">JPG</option>
          </select>
        </div>
        {canExport?<button onClick={()=>save('full')}>导出整图</button>:<p>超过整图限制，请分页导出或降低倍率。</p>}
        {pages.length>1 && <>
          <button disabled={blocked>=0} onClick={()=>save('all')}>一键分页导出（共{pages.length}页）</button>
          {blocked>=0 && <p role="alert">{warnings[blocked]}</p>}
        </>}
        {batch.length>0 && <div className="recipe-row">
          <button onClick={shareBatch}>保存或分享全部 {batch.length} 张</button>
          <button className="secondary" onClick={zipBatch}>保存 ZIP</button>
        </div>}
        <div className="recipe-row">
          <select aria-label="选择导出页" value={index} onChange={e=>{setPage(Number(e.target.value));setMessage('')}}>
            {pages.map((_,i)=><option key={i} value={i}>{range(i)}</option>)}
          </select>
          <button disabled={!!warnings[index]} onClick={()=>save('page')}>导出本页</button>
        </div>
        {warnings[index] && (pages.length===1 || index!==blocked) && <p role="alert">{warnings[index]}</p>}
        <details><summary>技术信息</summary>
          <p>整图 {width*scale} × {height*scale} px · 单层约 {(width*height*scale*scale*4/1048576).toFixed(1)} MiB</p>
          <p>当前页 {width*scale} × {pages[index].height*scale} px</p>
          {diagnostic && <p>{diagnostic}</p>}
        </details>
        <button className="secondary" onClick={()=>add(steps.length,10)}>测试用 · 追加 10 步示例</button>
      </section>
    </fieldset>
    {message && <div role="status">{message}</div>}
    {result && <ExportPreview result={result} onDismiss={()=>setResult(undefined)}/>}
  </main>
}
