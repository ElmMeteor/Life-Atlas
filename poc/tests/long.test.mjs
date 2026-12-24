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
test('长步骤分段不丢行不重画，所有页不超高',()=>{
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
