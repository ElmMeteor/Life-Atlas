import test from 'node:test'
import assert from 'node:assert/strict'
import { copyElement, focusOpacity, freePinchZoom, hitElement, initialCenter, isDoubleTap, isTapMovement, layerLabel, normalizeRotation, patchPose, photoSize, recoverCenter, removeElement, reorderElement, safeZoom, withFullOpacity } from '../src/editorModel.ts'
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

test('双击要求同一目标、同类触点、合理时间和距离；拖动不计点击', () => {
  const tap = { id: 'a', x: 10, y: 10, time: 100, pointerType: 'touch' }
  assert.equal(isDoubleTap(tap, { ...tap, time: 300, x: 20 }), true)
  assert.equal(isDoubleTap(tap, { ...tap, id: 'b', time: 300 }), false)
  assert.equal(isDoubleTap(tap, { ...tap, time: 500 }), false)
  assert.equal(isDoubleTap(tap, { ...tap, time: 300, x: 50 }), false)
  assert.equal(isDoubleTap(tap, { ...tap, time: 300, pointerType: 'mouse' }), false)
  assert.equal(isDoubleTap(null, tap), false)
  assert.equal(isTapMovement(tap, { x: 14, y: 14 }), true)
  assert.equal(isTapMovement(tap, { x: 30, y: 10 }), false)
})
test('图层名称不受原文件名长度和排序影响', () => {
  const a = { ...item('element-1'), kind: 'photo', name: 'x'.repeat(1000) }
  assert.equal(layerLabel(a), '照片 01')
  assert.equal(layerLabel(item('element-12')), '文字 12')
  assert.equal(layerLabel(copyElement(a, 'element-13')), '照片 13')
})
test('恢复中心只更新选中元素的位置，保留大小角度及顺序', () => {
  const a = { ...item('a', 1000, -200), zoom: 0.35, rotation: 24 }
  const b = item('b')
  const next = recoverCenter([a, b], 'a', 560, 760)
  assert.deepEqual(next[0], { ...a, x: 280, y: 380 })
  assert.equal(next[1], b)
  assert.equal(a.x, 1000)
})
test('非焦点元素淡化，普通模式及焦点元素不变', () => {
  assert.equal(focusOpacity('a', 'a'), 1)
  assert.equal(focusOpacity('b', 'a'), 0.3)
  assert.equal(focusOpacity('b', null), 1)
})
test('同步导出始终恢复全部不透明度，成功或异常后预览均还原', () => {
  const make = initial => {
    let opacity = initial
    return { opacity(value) { if (value !== undefined) opacity = value; return opacity } }
  }
  const nodes = [make(1), make(0.3)]
  assert.equal(withFullOpacity(nodes, () => {
    assert.deepEqual(nodes.map(node => node.opacity()), [1, 1])
    return 'image'
  }), 'image')
  assert.deepEqual(nodes.map(node => node.opacity()), [1, 0.3])
  assert.throws(() => withFullOpacity(nodes, () => { throw Error('模拟导出失败') }))
  assert.deepEqual(nodes.map(node => node.opacity()), [1, 0.3])
})

test('自由缩放跨越旧上限和下限，多次操作持续累乘', () => {
  const a = { x: 0, y: 0 }
  assert.equal(freePinchZoom(1, 100, a, { x: 500, y: 0 }), 5)
  assert.equal(freePinchZoom(5, 100, a, { x: 500, y: 0 }), 25)
  assert.equal(freePinchZoom(1, 100, a, { x: 10, y: 0 }), 0.1)
  assert.equal(freePinchZoom(0.1, 100, a, { x: 10, y: 0 }), 0.01)
  assert.equal(freePinchZoom(1, 100, a, { x: 0, y: 100 }), 1)
})
test('自由缩放数值保护不允许零、负值或非有限数，触点重合不产生零缩放', () => {
  for (const v of [0, -1, Infinity, NaN]) assert.equal(safeZoom(v, 2), 2)
  assert.equal(safeZoom(50, 1), 50)
  assert.equal(safeZoom(0.001, 1), 0.001)
  assert.equal(safeZoom(1e100, 1), 10000)
  assert.equal(safeZoom(1e-100, 1), 0.000001)
  assert.equal(freePinchZoom(1, 100, { x: 0, y: 0 }, { x: 0, y: 0 }), 0.000001)
  assert.equal(freePinchZoom(2, 0, { x: 0, y: 0 }, { x: 50, y: 0 }), 2)
})
test('角度可以反复正反旋转，取模保持等效角度', () => {
  assert.equal(normalizeRotation(450), 90)
  assert.equal(normalizeRotation(-90), 270)
  assert.equal(normalizeRotation(720), 0)
  assert.equal(normalizeRotation(-721), 359)
  assert.equal(normalizeRotation(NaN, 35), 35)
})
test('缩放及角度独立复位，不修改位置和其他元素', () => {
  const a = { ...item('a'), zoom: 25, rotation: 270 }
  const b = item('b')
  const sizeReset = patchPose([a, b], 'a', { zoom: 1 })
  assert.deepEqual(sizeReset[0], { ...a, zoom: 1 })
  const angleReset = patchPose(sizeReset, 'a', { rotation: 0 })
  assert.deepEqual(angleReset[0], { ...a, zoom: 1, rotation: 0 })
  assert.equal(angleReset[1], b)
})
