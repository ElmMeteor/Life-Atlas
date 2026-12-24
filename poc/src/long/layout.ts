export const width = 720
export type Step = { id: string; body: string; image?: HTMLImageElement | HTMLCanvasElement }
export type Row = { height: number; text?: string; size?: number; accent?: boolean; image?: Step['image']; imageWidth?: number }
export type Block = { id: string; rows: Row[]; height: number }
export type Measure = (text: string, size: number) => number

// 每行和每张照片都是分页不可拆分的单位。正文支持手动换行。
export function wrap(text: string, size: number, measure: Measure) {
  const lines: string[] = []
  for (const paragraph of text.replaceAll('\r','').split('\n')) {
    let line = ''
    for (const char of paragraph) {
      if (line && measure(line+char,size)>width-88) {
        lines.push(line)
        line = ''
      }
      line += char
    }
    lines.push(line)
  }
  return lines
}
export function layout(title:string, ingredients:string, steps:Step[], measure:Measure) {
  const words = (s:string,size:number):Row[] => wrap(s,size,measure).map(text=>({text,size,height:Math.ceil(size*1.55)}))
  const block = (id:string,rows:Row[]):Block => ({
    id,rows,height:rows.reduce((n,r)=>n+r.height,0)
  })
  const heading = (text:string):Row => ({text,size:26,accent:true,height:56})
  return [
    block('intro',[{height:32},heading('LIFE ATLAS    /    食谱'),...words(title,46),
      ...(ingredients ? [{height:24},heading('食材'),...words(ingredients,30)] : []),{height:36}]),
    ...steps.map(({id,image,body},i)=>{
      const rows:Row[] = [{height:16},heading('步骤  '+String(i+1).padStart(2,'0'))]
      if (image) {
        const k = Math.min((width-88)/image.width,680/image.height)
        rows.push({image,imageWidth:Math.max(1,Math.round(image.width*k)),height:Math.max(1,Math.round(image.height*k))},{height:16})
      }
      if(body) rows.push(...words(body,30))
      rows.push({height:34})
      return block(id,rows)
    })
  ]
}

// 仅供连续预览分片，分片边界不能作为导出分页依据。
export function split(blocks:Block[],limit:number):Block[] {
  const pages:Block[]=[]
  let page:Block={id:'',height:0,rows:[]}
  function flush(){
    if(page.height) pages.push(page)
    page={id:'',height:0,rows:[]}
  }
  for(const b of blocks){
    if(page.height+b.height>limit) flush()
    // 将首尾留白与相邻内容一起分页，避免纯间距形成独立页。
    const groups: Row[][]=[]
    let space: Row[]=[]
    for(const row of b.rows){
      if(!row.size && !row.image){space.push(row);continue}
      groups.push([...space,row])
      space=[]
    }
    if(groups.length) groups[groups.length-1].push(...space)
    else groups.push(space)
    for(const group of groups){
      const amount=group.reduce((n,r)=>n+r.height,0)
      if(page.height+amount>limit) flush()
      for(const row of group){
      if(row.height>limit) throw new Error('单行超出页面')
      if(page.height+row.height>limit) flush()
      if(!page.height) page.id=b.id
      page.rows.push(row)
      page.height+=row.height
      }
    }
  }
  flush()
  return pages
}

export function fits(height:number,scale:number) {
  return height*scale<=16384 && width*height*scale*scale<=12000000
}

// 导出以完整步骤为单位。3600 是建议高度，超长步骤独占一页。
export type RecipePage = Block & { first:number; last:number }
export function paginate(blocks:Block[],scale:number) {
  const pages:RecipePage[]=[]
  blocks.forEach((block,i)=>{
    const prior=pages[pages.length-1]
    if(!prior || (prior.height+block.height)*scale>3600){
      pages.push({...block, rows:[...block.rows],first:i,last:i})
    }else{
      prior.height+=block.height
      prior.last=i
      for(const row of block.rows) prior.rows.push(row)
    }
  })
  return pages
}
export function pageRange({first,last}:RecipePage, hasIngredients:boolean){
  const intro=hasIngredients?'标题、食材':'标题'
  if(!last) return intro
  const start=Math.max(first,1)
  return (first===0?intro+'、':'')+'第'+start+(start===last?'':'～'+last)+'步'
}
export function warning(page:RecipePage,scale:number,hasIngredients:boolean) {
  if(fits(page.height,scale)) return ''
  const lower=[3,2,1].find(n=>n<scale && fits(page.height,n))
  return pageRange(page,hasIngredients)+'超过单页限制，'+(lower?'请切换至 '+lower+'× 后重新导出。':'请手动拆分或缩短内容。')
}
