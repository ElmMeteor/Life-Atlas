import test from 'node:test'
import assert from 'node:assert/strict'
import { generate } from '../src/customCreation/layoutGenerator.ts'
import { fields, sizes } from '../src/customCreation/options.ts'
import { captureLayout, materializeLayout } from '../src/unifiedModel.ts'
import { moveWithOrigin, resetPosition } from '../src/editorModel.ts'
const draft = {size:0,palette:{bg:'#eee',fg:'#333'},photos:[],arrangement:0,selected:fields,top:true,
  values:{title:'周末',date:'2026-12-23',body:'正文',location:'福冈'}}
for (const [size,format] of sizes.entries()) test(format.name+' 图文组合无越界、重叠或重复 ID',()=>{
  for(let n=0;n<=4;n++) for(const arrangement of [0,1,2]) for(const top of [true,false]) for(let mask=0;mask<16;mask++){
    const photos = Array.from({length:n},(_,i)=>({image:{width:i%2?300:800,height:500}}))
    const selected = fields.filter((_,i)=>mask & (1<<i))
    const {document:d}=generate({...draft,size,arrangement,top,photos,selected})
    assert.equal(new Set(d.elements.map(e=>e.id)).size,n+selected.length)
    for(const [i,e] of d.elements.entries()){
      assert.ok(!e.sourceKey && e.width>0 && e.height>0)
      assert.ok(e.x>=e.width/2 && e.y>=e.height/2 && e.x+e.width/2<=d.width && e.y+e.height/2<=d.height)
      for(const other of d.elements.slice(0,i)) assert.ok(
        Math.abs(e.x-other.x)>=(e.width+other.width)/2 || Math.abs(e.y-other.y)>=(e.height+other.height)/2)
    }
  }
})
test('切换布局后仍可恢复向导生成的初始位置',()=>{
  const d=generate(draft).document
  const base={...d,elements:[]}
  const first=d.elements[0]
  const layout=captureLayout(base,moveWithOrigin(d.elements,first.id,{x:30,y:80}))
  const saved=materializeLayout(base,layout)
  assert.deepEqual(resetPosition(saved.elements,first.id,[],d.width,d.height),d.elements)
})
