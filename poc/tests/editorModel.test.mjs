import test from 'node:test'
import assert from 'node:assert/strict'
import { copyElement, hitElement, initialCenter, patchPose, photoSize, removeElement, reorderElement } from '../src/editorModel.ts'
import { movePhoto, pinchZoom } from '../src/photoGesture.ts'

const item = (id, x = 100, y = 100) => ({ id, name: id, kind: 'text', text: id, x, y, width: 80, height: 60, zoom: 1, rotation: 0 })
const ids = items => items.map(el => el.id)

test('重叠时命中最上层；空白不命中', () => {
  const items = [item('a'), item('b')]
  assert.equal(hitElement(items, { x: 100, y: 100 }).id, 'b')
  assert.equal(hitElement(items, { x: 0, y: 0 }), undefined)
})
test('旋转、缩放后仍可命中', () => {
  const el = { ...item('a'), rotation: 90, zoom: 1.4 }
  assert.equal(hitElement([el], { x: 100, y: 150 }).id, 'a')
  assert.equal(hitElement([el], { x: 150, y: 100 }), undefined)
})
test('上移、下移、置顶、置底与边界，不改变原数组', () => {
  const items = [item('a'), item('b'), item('c')]
  assert.deepEqual(ids(reorderElement(items, 'a', 'up')), ['b', 'a', 'c'])
  assert.deepEqual(ids(reorderElement(items, 'c', 'down')), ['a', 'c', 'b'])
  assert.deepEqual(ids(reorderElement(items, 'a', 'top')), ['b', 'c', 'a'])
  assert.deepEqual(ids(reorderElement(items, 'c', 'bottom')), ['c', 'a', 'b'])
  assert.equal(reorderElement(items, 'a', 'bottom'), items)
  assert.equal(reorderElement(items, 'missing', 'up'), items)
  assert.deepEqual(ids(items), ['a', 'b', 'c'])
})
test('只更新目标元素，保持其他元素引用', () => {
  const items = [item('a'), item('b')]
  const next = patchPose(items, 'b', { x: 140, zoom: 1.2 })
  assert.equal(next[0], items[0])
  assert.equal(next[1].x, 140)
  assert.equal(next[1].zoom, 1.2)
  assert.equal(items[1].x, 100)
})
test('复制有独立 ID 与偏移；删除只移除目标', () => {
  const a = item('a')
  const copy = copyElement(a, 'b')
  assert.equal(copy.id, 'b')
  assert.equal(copy.x, 120)
  assert.equal(copy.text, a.text)
  assert.deepEqual(ids(removeElement([a, copy], 'a')), ['b'])
})
test('照片复制复用同一位图', () => {
  const image = {}
  const a = { ...item('a'), kind: 'photo', image, frame: true }
  assert.equal(copyElement(a, 'b').image, image)
})
test('横竖照片保持宽高比及画布内初始尺寸', () => {
  assert.deepEqual(photoSize(4000, 2000), { width: 320, height: 160 })
  const portrait = photoSize(2000, 4000)
  assert.equal(portrait.width / portrait.height, 0.5)
  assert.equal(portrait.height, 230)
  assert.notDeepEqual(initialCenter(0), initialCenter(1))
})
test('移动只改变坐标；缩放不计算角度和中点', () => {
  const a = item('a')
  const moved = movePhoto(a, { x: 0, y: 0 }, { x: 20, y: 30 })
  assert.equal(moved.x, 120)
  assert.equal(moved.y, 130)
  assert.equal(moved.zoom, 1)
  assert.equal(moved.rotation, 0)
  assert.equal(pinchZoom(1, 100, { x: 30, y: 30 }, { x: 130, y: 30 }), 1)
  assert.equal(pinchZoom(1, 100, { x: 0, y: 0 }, { x: 0, y: 100 }), 1)
  assert.equal(pinchZoom(1, 100, { x: 0, y: 0 }, { x: 200, y: 0 }), 1.4)
})
