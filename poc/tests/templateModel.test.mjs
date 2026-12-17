import test from 'node:test'
import assert from 'node:assert/strict'
import { TEMPLATES, createTemplateDocument, fitText, estimateLines, localDate, validRecordDate, saveTemplateDraft, resetTemplateDraft, mergeTemplateDraft } from '../src/templateModel.ts'
const photos = Array.from({ length: 5 }, (_, i) => ({ id: 'asset-' + i, file: {}, image: { width: 4000, height: 3000 } }))
const content = { title: '旅行记录', date: '2026.12.17', location: '福冈', body: '记录生活', photos }

test('模板各有不同尺寸和比例，所有素材框与文字框有效', () => {
  assert.deepEqual(TEMPLATES.map(t => [t.width, t.height]), [[560,760],[640,640],[760,560]])
  for (const t of TEMPLATES) {
    for (const s of [...t.photoLayouts.flat(), ...t.textSlots]) {
      assert.ok(s.width > 0 && s.height > 0 && s.x >= 0 && s.y >= 0)
      assert.ok(s.x + s.width <= t.width && s.y + s.height <= t.height)
    }
  }
})
test('切换模板不修改原始素材与文字，超量照片保留', () => {
  const before = JSON.stringify(content)
  for (const [i, t] of TEMPLATES.entries()) {
    const r = createTemplateDocument(content, t)
    assert.equal(r.usedPhotos, [1,4,2][i])
    assert.equal(r.unusedPhotos, 5 - r.usedPhotos)
    assert.equal(r.document.elements.find(e => e.kind === 'text').text, content.title)
    assert.equal(r.document.elements[0].image, content.photos[0].image)
    assert.equal(new Set(r.document.elements.map(e => e.id)).size, r.document.elements.length)
  }
  assert.equal(JSON.stringify(content), before)
})
test('照片数量不足时按实际数量生成，不造空素材', () => {
  for (const t of TEMPLATES) {
    for (let n = 0; n <= 5; n++) {
      const r = createTemplateDocument({ ...content, photos: photos.slice(0,n) }, t)
      assert.equal(r.document.elements.filter(e => e.kind === 'photo').length, Math.min(n,t.photoLayouts.length))
    }
  }
})
test('照片保持宽高比，交换原始照片顺序改变主图', () => {
  const portrait = { ...photos[0], image: { width: 2000, height: 4000 } }
  const r = createTemplateDocument({ ...content, photos: [portrait, ...photos] }, TEMPLATES[0])
  assert.equal(r.document.elements[0].width / r.document.elements[0].height, 0.5)
  assert.equal(r.document.elements[0].image, portrait.image)
})
test('长文缩小字号并提示超量，完整原文保留', () => {
  const short = fitText('标题', TEMPLATES[0].textSlots[0])
  const long = fitText('很长的标题'.repeat(100), TEMPLATES[0].textSlots[0])
  assert.ok(short.size > long.size)
  assert.equal(long.overflow, true)
  const text = '长文'.repeat(1000)
  const r = createTemplateDocument({ ...content, body: text }, TEMPLATES[0])
  assert.ok(r.overflowFields.includes('body'))
  assert.equal(r.document.elements.find(e => e.kind === 'text' && e.name === 'body').text, text)
  assert.equal(estimateLines('a\nb', 300, 20), 2)
})
test('生成元素的手动变换不污染内容，重新生成恢复模板', () => {
  const r = createTemplateDocument(content,TEMPLATES[0])
  r.document.elements[0].zoom = 2
  r.document.elements[0].x = -100
  const next = createTemplateDocument(content,TEMPLATES[0])
  assert.equal(next.document.elements[0].zoom,1)
  assert.notEqual(next.document.elements[0].x,-100)
  assert.equal(next.document.elements[0].image,content.photos[0].image)
})

test('各模板独立保存并可单独复位，原数据不被修改', () => {
  const a = createTemplateDocument(content, TEMPLATES[0]).document
  const b = createTemplateDocument(content, TEMPLATES[1]).document
  a.elements[0].zoom = 2
  b.elements[0].rotation = 45
  const base = createTemplateDocument(content, TEMPLATES[0]).document
  const first = saveTemplateDraft({}, 'postcard', a, base)
  const both = saveTemplateDraft(first, 'scrapbook', b, createTemplateDocument(content, TEMPLATES[1]).document)
  assert.equal(both.postcard.document.elements[0].zoom, 2)
  assert.equal(both.scrapbook.document.elements[0].rotation, 45)
  assert.equal(first.scrapbook, undefined)
  const reset = resetTemplateDraft(both, 'postcard')
  assert.equal(reset.postcard, undefined)
  assert.equal(reset.scrapbook, both.scrapbook)
  assert.equal(both.postcard.baseline, base)
})
test('日期合法性：真实日历、闰年、四位年份与空值', () => {
  for (const date of ['', '0001-01-01', '2024-02-29', '2026-12-17', '9999-12-31']) assert.equal(validRecordDate(date), true)
  for (const date of ['2025-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '0000-01-01', 'hello', '2026.12.17', '10000-01-01']) assert.equal(validRecordDate(date), false)
  assert.equal(localDate(new Date(2026, 11, 17, 13)), '2026-12-17')
})

test('原始文字变化实时合并，保持手动变换、层级及独立元素', () => {
  const base = createTemplateDocument(content,TEMPLATES[0]).document
  const title = base.elements.find(e => e.sourceKey === 'text:title')
  const photo = base.elements.find(e => e.kind === 'photo')
  const custom = { ...title, id: 'element-200', sourceKey: undefined, text: '独立文字' }
  const adjusted = { ...base, elements: [{ ...title, x: 77, zoom: 2, rotation: 50, text: '手动标题' }, photo, ...base.elements.filter(e => e !== title && e !== photo), custom] }
  const draft = { document: adjusted, baseline: base }
  const next = createTemplateDocument({ ...content, title: '新标题', date: '2026-12-29' },TEMPLATES[0]).document
  const merged = mergeTemplateDraft(draft,next)
  assert.equal(merged.elements[0].text,'新标题')
  assert.equal(merged.elements[0].x,77)
  assert.equal(merged.elements[0].zoom,2)
  assert.equal(merged.elements[0].rotation,50)
  assert.equal(merged.elements[1],photo)
  assert.equal(merged.elements.at(-1),custom)
  assert.match(merged.elements.find(e => e.sourceKey === 'text:meta').text,/2026\.12\.29/)
  assert.equal(mergeTemplateDraft(draft,base).elements[0].text,'手动标题')
})
test('照片换序更新槽位内容，保留手动位置；新增素材及移除素材正确', () => {
  const t = TEMPLATES[1]
  const original = { ...content, photos: photos.slice(0,1) }
  const base = createTemplateDocument(original,t).document
  const adjusted = { ...base, elements: base.elements.map(e => e.kind === 'photo' ? { ...e, x: 88, zoom: 3, rotation: 45 } : e) }
  const draft = { document: adjusted, baseline: base }
  const next = createTemplateDocument({ ...content, photos: [photos[1],photos[0]] },t).document
  const merged = mergeTemplateDraft(draft,next)
  const p = merged.elements.find(e => e.sourceKey === 'photo:0')
  assert.equal(p.image,photos[1].image)
  assert.equal(p.x,88)
  assert.equal(p.zoom,3)
  assert.equal(p.rotation,45)
  assert.equal(merged.elements.filter(e => e.kind === 'photo').length,2)
  assert.equal(mergeTemplateDraft(draft,createTemplateDocument({...content,photos:[]},t).document).elements.filter(e=>e.kind==='photo').length,0)
})
test('手动删除的绑定元素不自动复活，新字段 ID 不与独立元素冲突', () => {
  const t = TEMPLATES[0]
  const base = createTemplateDocument({...content,body:''},t).document
  const title = base.elements.find(e=>e.sourceKey==='text:title')
  const independent = {...title,id:'element-103',sourceKey:undefined}
  const draft = {baseline:base,document:{...base,elements:[...base.elements.filter(e=>e!==title),independent]}}
  const next = createTemplateDocument(content,t).document
  const merged = mergeTemplateDraft(draft,next)
  assert.equal(merged.elements.some(e=>e.sourceKey==='text:title'),false)
  assert.equal(merged.elements.some(e=>e.sourceKey==='text:body'),true)
  assert.equal(new Set(merged.elements.map(e=>e.id)).size,merged.elements.length)
})
