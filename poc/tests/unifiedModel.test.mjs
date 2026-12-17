import test from 'node:test'
import assert from 'node:assert/strict'
import { UNIFIED_TEMPLATES, generateUnified, materializeLayout, captureLayout, updateField, replaceAsset, resetLayout, boundField, restoreField, appendBlankPhotos } from '../src/unifiedModel.ts'
const assets = [0,1,2].map(n=>({id:'asset-'+n,file:{},image:{width:4000,height:3000}}))
const content = {title:'原始',date:'2026-12-17',location:'福冈',body:'正文',photos:assets}
const base = (c=content,i=0)=>generateUnified(c,UNIFIED_TEMPLATES[i]).document
const find = (d,key)=>d.elements.find(e=>e.sourceKey===key)

test('日期地点分别绑定且空字段仍可选中，日期校验统一',()=>{
  const d=base({...content,location:'',date:''})
  assert.equal(find(d,'text:date').text,'')
  assert.equal(find(d,'text:location').text,'')
  assert.equal(boundField(find(d,'text:date')),'date')
  assert.equal(updateField(content,'date','2026-12-32'),content)
  assert.equal(updateField(content,'date','2024-02-29').date,'2024-02-29')
})
test('共享文字反复改变不覆盖手动布局，不保存绑定内容',()=>{
  const b=base()
  const next=b.elements.map(e=>e.sourceKey==='text:title'?{...e,x:12,zoom:2,rotation:90}:e)
  const l=captureLayout(b,next)
  assert.ok(l.entries.every(e=>e.kind==='bound' && !('text' in e.layout.patch) && !('image' in e.layout.patch)))
  for (const title of ['新标题','原始','']) {
    const d=materializeLayout(base({...content,title}),l)
    assert.equal(find(d,'text:title').text,title)
    assert.equal(find(d,'text:title').x,12)
    assert.equal(find(d,'text:title').zoom,2)
  }
})
test('不同模板布局独立，复位只删除当前模板布局',()=>{
  const a=base(),b=base(content,1)
  const la=captureLayout(a,a.elements.map(e=>({...e,x:50})))
  const lb=captureLayout(b,b.elements.map(e=>({...e,x:80})))
  const layouts={postcard:la,scrapbook:lb}
  const changed=updateField(content,'title','新内容')
  assert.equal(find(materializeLayout(base(changed),la),'text:title').x,50)
  assert.equal(find(materializeLayout(base(changed,1),lb),'text:title').x,80)
  assert.equal(find(materializeLayout(base(changed,1),lb),'text:title').text,'新内容')
  assert.equal(resetLayout(layouts,'postcard').scrapbook,lb)
})
test('替换共享照片保留手动变换，其他模板同步',()=>{
  const b=base()
  const l=captureLayout(b,b.elements.map(e=>e.kind==='photo'?{...e,x:100,rotation:42}:e))
  const asset={...assets[0],id:'new',image:{width:2000,height:4000}}
  const c=replaceAsset(content,0,asset)
  const p=find(materializeLayout(base(c),l),'photo:0')
  assert.equal(p.image,asset.image)
  assert.equal(p.x,100)
  assert.equal(p.rotation,42)
  assert.equal(p.width/p.height,0.5)
  assert.equal(find(base(c,1),'photo:0').image,asset.image)
})
test('独立元素、删除状态、恢复字段及图层顺序保存',()=>{
  const b=base()
  const title=find(b,'text:title')
  const independent={...title,id:'element-999',sourceKey:undefined,text:'独立文字'}
  const list=[independent,...b.elements.filter(e=>e!==title).reverse()]
  const l=captureLayout(b,list)
  const d=materializeLayout(base({...content,title:'新'}),l)
  assert.equal(d.elements[0].text,'独立文字')
  assert.equal(find(d,'text:title'),undefined)
  assert.equal(find(materializeLayout(base({...content,title:'新'}),restoreField(l,'title')),'text:title').text,'新')
})
test('新素材进入未调整槽位的自动排版，已有手动变换保留',()=>{
  const c={...content,photos:assets.slice(0,1)}
  const b=base(c,1)
  const l=captureLayout(b,b.elements.map(e=>e.sourceKey==='text:title'?{...e,x:31}:e))
  const next=base(content,1)
  const d=materializeLayout(next,l)
  assert.equal(find(d,'photo:0').x,find(next,'photo:0').x)
  assert.equal(d.elements.filter(e=>e.kind==='photo').length,3)
  assert.equal(find(d,'text:title').x,31)
  assert.equal(new Set(d.elements.map(e=>e.id)).size,d.elements.length)
})

test('空白画布没有预置元素，可复用共享素材生成独立照片',()=>{
  const b=base(content,3)
  assert.equal(b.elements.length,0)
  const items=appendBlankPhotos([],assets)
  const l=captureLayout(b,items)
  assert.equal(materializeLayout(b,l).elements.length,3)
  assert.ok(items.every(e=>!e.sourceKey))
  assert.equal(new Set(appendBlankPhotos(items,assets).map(e=>e.id)).size,6)
})
