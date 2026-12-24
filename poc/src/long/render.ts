import { width } from './layout'
import type { Block } from './layout'

const font = (size:number) => (size===30?'400 ':'700 ')+size+'px "Segoe UI","Microsoft YaHei",sans-serif'
const ruler = document.createElement('canvas').getContext('2d')!
export function measure(text:string,size:number){
  ruler.font=font(size)
  return ruler.measureText(text).width
}
export function draw(canvas:HTMLCanvasElement,block:Block,scale:number){
  canvas.width=width*scale
  canvas.height=block.height*scale
  const ctx=canvas.getContext('2d')
  if(!ctx) throw new Error('画布分配失败')
  ctx.scale(scale,scale)
  ctx.fillStyle='#fffaf0'
  ctx.fillRect(0,0,width,block.height)
  ctx.textBaseline='middle'
  let y=0
  for(const row of block.rows){
    if(row.image && row.imageWidth) ctx.drawImage(row.image,(width-row.imageWidth)/2,y,row.imageWidth,row.height)
    if(row.size && row.text){
      ctx.font=font(row.size)
      ctx.fillStyle=row.accent?'#99502f':'#233f34'
      ctx.fillText(row.text,44,y+row.height/2,width-88)
    }
    y+=row.height
  }
}
export async function encode(block:Block,scale:number,jpeg:boolean){
  const canvas=document.createElement('canvas')
  let stage='画布绘制'
  try{
    draw(canvas,block,scale)
    // 无须回读单个像素。直接检查实际编码结果。
    stage='图片编码'
    const type=jpeg?'image/jpeg':'image/png'
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob?.size) resolve(blob)
      else reject(new Error('编码失败'))
    },type,0.94))
  } catch(err) {
    throw new Error(stage+'：'+(err instanceof Error?err.name+' '+err.message:String(err)),{cause:err})
  } finally {
    canvas.width=canvas.height=1
  }
}
