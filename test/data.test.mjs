import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS, FURNITURE_LEVELS } from '../src/data.js'
import { ATTRS } from '../src/levels.js'
import { CATEGORY_CAPS } from '../src/solver.js'

test('46 件家具，名称唯一', () => {
  assert.equal(FURNITURE.length, 46)
  assert.equal(new Set(FURNITURE.map((f) => f.name)).size, 46)
})

test('石灯与荷盆属性相同但保留为两条记录', () => {
  const 石灯 = FURNITURE.find((f) => f.name === '石灯')
  const 荷盆 = FURNITURE.find((f) => f.name === '荷盆')
  assert.ok(石灯 && 荷盆)
  for (const a of ATTRS) assert.equal(石灯[a], 荷盆[a])
})

test('等级是数字不是「4级」字符串', () => {
  const 惊鹿 = FURNITURE.find((f) => f.name === '惊鹿')
  assert.equal(惊鹿.level, 4)
  assert.equal(惊鹿.category, '室外装饰')
  assert.equal(惊鹿['风水'], 14)
})

test('惊鹿六项属性数值正确', () => {
  const f = FURNITURE.find((x) => x.name === '惊鹿')
  assert.deepEqual(ATTRS.map((a) => f[a]), [-5, 10, -20, 40, -10, 20])
})

test('null 属性转成 0', () => {
  const f = FURNITURE.find((x) => x.name === '山茶花圃')
  assert.equal(f['人气'], 0)
  assert.equal(f['禅意'], 0)
})

test('每件家具六项属性都是数字', () => {
  for (const f of FURNITURE) {
    for (const a of ATTRS) assert.equal(typeof f[a], 'number', `${f.name} 的 ${a}`)
    assert.equal(typeof f['风水'], 'number', `${f.name} 的风水`)
    assert.ok(f.level >= 1 && f.level <= 4, `${f.name} 等级越界`)
  }
})

test('两个类别的件数', () => {
  const c = {}
  for (const f of FURNITURE) c[f.category] = (c[f.category] || 0) + 1
  assert.deepEqual(c, { 室外装饰: 30, 室外设施: 16 })
})

test('20 个种子，需求是 6 个 1~5 的数字', () => {
  assert.equal(SEEDS.length, 20)
  for (const s of SEEDS) {
    assert.equal(s.need.length, 6)
    for (const n of s.need) assert.ok(Number.isInteger(n) && n >= 1 && n <= 5)
  }
})

test('面包树幼苗需求为 2,4,1,4,1,4', () => {
  assert.deepEqual(SEEDS.find((s) => s.name === '面包树幼苗').need, [2, 4, 1, 4, 1, 4])
})

test('每个分类都有对应的摆放配额', () => {
  for (const f of FURNITURE) {
    assert.ok(f.category in CATEGORY_CAPS, `分类「${f.category}」没有配额，会静默不受限`)
  }
})

test('FURNITURE_LEVELS 覆盖数据里全部等级且升序去重', () => {
  assert.deepEqual(FURNITURE_LEVELS, [1, 2, 3, 4])
  assert.deepEqual(FURNITURE_LEVELS, [...new Set(FURNITURE.map((f) => f.level))].sort((a, b) => a - b))
})
