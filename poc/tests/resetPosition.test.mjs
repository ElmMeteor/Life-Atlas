import test from 'node:test'
import assert from 'node:assert/strict'
import { resetPosition, moveWithOrigin, copyElement } from '../src/editorModel.ts'
const a = { id: 'a', kind: 'text', name: '标题', text: '新', x: 80, y: 100, zoom: 2, rotation: 20 }
test('复位使用当前模板槽位，仅修改位置', () => {
  const item = {...a, sourceKey:'text:title'}
  assert.deepEqual(resetPosition([item],'a',[{...item,id:'other',x:15,y:25,text:'旧'}],560,760), [{...item,x:15,y:25}])
})
test('独立元素与副本分别保留首次移动前的位置', () => {
  const moved = moveWithOrigin([a],'a',{x:90,y:100})
  const copy = copyElement(moved[0],'b')
  for (const item of [moved[0],copy]) {
    const again = moveWithOrigin([item],item.id,{x:200,y:130})
    assert.equal(resetPosition(again,item.id,[],560,760)[0].x,item.id==='a'?80:110)
  }
})
