import { createTemplateDocument } from '../templateModel.ts'
import type { Asset, RecordContent, Template, Palette } from '../templateModel.ts'
import { sizes, fields } from './options.ts'

export type Draft = {
  size: number
  palette: Palette
  photos: Asset[]
  arrangement: number
  selected: (typeof fields[number])[]
  top: boolean
  values: Omit<RecordContent,'photos'>
}

// 按照文字区域的实际高度分配照片空间，照片等比适配。
export function generate(d: Draft) {
  const { width, height } = sizes[d.size]
  const n = d.photos.length
  const w = width - 48
  const heights = { title: 62, date: 36, location: 36, body: n ? 100 : 220 }
  const active = fields.filter(f => d.selected.includes(f))
  const total = active.reduce((sum,f) => sum + heights[f],0)
  let y = !n ? (height-total)/2 : d.top ? 24 : height-24-total
  const textSlots: Template['textSlots'] = active.map(field => {
    const h = heights[field]
    const slot = { field, x:24, y, width:w, height:h, size:field==='title'?38:23, min:16,
      bold:field==='title', align:'center' as const }
    y += h
    return slot
  })
  const reserved = total ? total + 16 : 0
  const start = 24 + (d.top ? reserved : 0)
  const h = height - 48 - reserved
  const boxes: Template['photoLayouts'][number] = []
  function strip(count:number,x:number,y:number,a:number,b:number,vertical=false) {
    const dx = vertical ? a+12 : (a+12)/count
    const dy = vertical ? (b+12)/count : b+12
    for (let i=0;i<count;i++) boxes.push({ x:x+(vertical?0:i*dx), y:y+(vertical?i*dy:0), width:dx-12, height:dy-12 })
  }
  if (n>1 && d.arrangement===1) {
    strip(1,24,start,w*0.6-6,h)
    strip(n-1,30+w*0.6,start,w*0.4-6,h,true)
  } else if (n>1 && d.arrangement===2) {
    strip(1,24,start,w,h*0.6-6)
    strip(n-1,24,start+h*0.6+6,w,h*0.4-6)
  } else if (n===4) {
    strip(2,24,start,w,h/2-6)
    strip(2,24,start+h/2+6,w,h/2-6)
  } else if (n) strip(n,24,start,w,h,h>w)
  const template: Template = { id:'blank', name:'自定义创作', description:'', width,height,
    palette:d.palette, textSlots, photoLayouts:Array.from({length:n},()=>boxes) }
  const result = createTemplateDocument({...d.values,photos:d.photos},template,true)
  // 作品采用独立元素，后续改动不会写回普通模板。
  result.document.elements = result.document.elements.map(e => ({
    ...e, sourceKey:undefined, origin:{x:e.x,y:e.y}
  }))
  return result
}
