import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,wrap,split,fits} from '../src/long/layout.ts'
const measure=(text,size)=>Array.from(text).length*size
const step={id:'a',body:'煮熟',image:{width:800,height:2400}}
test('增加和删除后高度与编号同步',()=>{
 const one=layout('菜','',[step],measure)
 const two=layout('菜','',[{id:'b',body:'备料'},step],measure)
 assert.equal(two[2].height,one[1].height)
 assert.equal(two[2].rows[1].text,'步骤  02')
 assert.equal(one[1].rows[1].text,'步骤  01')
 assert.ok(one[1].rows[2].height<=680)
})
test('多行及换行保留文字',()=>{
 const str='食材🍅'.repeat(150)
 assert.equal(wrap(str,30,measure).join(''),str)
 assert.deepEqual(wrap('甲\n\n乙',30,measure),['甲','','乙'])
})
test('连续预览分片不丢行不重画，所有片段不超高',()=>{
 const blocks=layout('菜','材料',Array.from({length:30},(_,i)=>({...step,id:String(i),body:'步骤'.repeat(i*40)})),measure)
 for(const scale of [1,2,3]){
  const pages=split(blocks,Math.floor(3600/scale))
  assert.ok(pages.length>1)
  assert.ok(pages.every(p=>p.height*scale<=3600 && p.height>0 && fits(p.height,scale)))
  assert.deepEqual(pages.flatMap(p=>p.rows),blocks.flatMap(b=>b.rows))
 }
})
test('整图像素及边长阈值',()=>{
 assert.ok(fits(4000,2))
 assert.ok(!fits(5000,2))
 assert.ok(!fits(16400,1))
})

import {paginate,pageRange,warning} from '../src/long/layout.ts'
import {archive} from '../src/long/archive.ts'
const blocksOf = heights=>heights.map((height,i)=>({height,id:String(i),rows:[{text:String(i),height}]}))
test('整步换页，超过建议高度独占一页，后续编号连续',()=>{
 const blocks=blocksOf([300,900,1400,500,500])
 const pages=paginate(blocks,3)
 assert.deepEqual(pages.map(p=>p.height),[1200,1400,1000])
 assert.deepEqual(pages.map(p=>pageRange(p,true)),['标题、食材、第1步','第2步','第3～4步'])
 assert.deepEqual(pages.flatMap(p=>p.rows),blocks.flatMap(b=>b.rows))
 assert.equal(warning(pages[1],3,true),'')
})
test('单步超过保护上限不裁切，按实际可用倍率给出建议',()=>{
 const pages=paginate(blocksOf([400,2000,18000]),3)
 assert.equal(pages.length,3)
 assert.match(warning(pages[1],3,false),/第1步.*2×/)
 assert.match(warning(pages[2],3,false),/第2步.*手动/)
 assert.equal(pageRange(pages[0],false),'标题')
})
test('大量真实文字与照片组成的步骤在所有倍率下都完整保留',()=>{
 const blocks=layout('食谱','食材',Array.from({length:12},(_,i)=>({...step,id:String(i),body:'说明'.repeat(30*i)})),measure)
 for(const scale of [1,2,3]){
  const pages=paginate(blocks,scale)
  for(const page of pages) assert.deepEqual(page.rows,blocks.slice(page.first,page.last+1).flatMap(b=>b.rows))
  assert.deepEqual(pages.flatMap(p=>p.rows),blocks.flatMap(b=>b.rows))
 }
})
test('ZIP 内文件顺序、CRC32、中央目录与原始字节',async()=>{
 const zip=await archive([new File(['123456789'],'001.png'),new File(['abc'],'002.png')])
 const view=new DataView(await zip.arrayBuffer())
 const end=view.byteLength-22
 assert.equal(view.getUint32(14,true),0xcbf43926)
 assert.equal(view.getUint16(end+10,true),2)
 const dir=view.getUint32(end+16,true)
 assert.equal(view.getUint32(dir,true),0x02014b50)
 const second=view.getUint32(dir+53+42,true)
 assert.equal(second,46)
 assert.equal(new TextDecoder().decode(new Uint8Array(view.buffer,second+30,10)),'002.pngabc')
})
