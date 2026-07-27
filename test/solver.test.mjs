import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS } from '../src/data.js'
import { solveOnce, combineNeeds } from '../src/solver.js'

const seed = (n) => {
  const s = SEEDS.find((x) => x.name === n)
  if (!s) throw new Error('没有这个种子: ' + n)
  return s
}
const buyCount = (names, owned = {}, mode) =>
  solveOnce({ furniture: FURNITURE, owned, need: combineNeeds(names.map(seed)), mode }).buyCount

test('combineNeeds 逐项取最大值', () => {
  assert.deepEqual(combineNeeds([seed('雏菊苗'), seed('薰衣草苗')]), [1, 1, 3, 1, 2, 1])
})

test('combineNeeds 空数组返回全 1', () => {
  assert.deepEqual(combineNeeds([]), [1, 1, 1, 1, 1, 1])
})

// spec 中的 10 个最优解锚点：无已有家具、允许重复购买时的最少补件数
const ANCHORS = [
  [['柳树苗'], 1],
  [['雏菊苗'], 1],
  [['彩虹糖树苗'], 1],
  [['棉花糖幼苗'], 2],
  [['橡胶树苗'], 2],
  [['土豆苗'], 2],
  [['雏菊苗', '薰衣草苗'], 3],
  [['高级灵蕴树苗'], 3],
  [['太极草幼苗'], 6],
  [['面包树幼苗'], 8],
]
for (const [names, expected] of ANCHORS) {
  test(`锚点 ${names.join('+')} 最少补 ${expected} 件`, () => {
    assert.equal(buyCount(names), expected)
  })
}

test('三叶草苗六项全 1 级，补 0 件', () => {
  assert.equal(buyCount(['三叶草苗']), 0)
})

test('达成的等级不低于需求', () => {
  const need = combineNeeds([seed('面包树幼苗')])
  const plan = solveOnce({ furniture: FURNITURE, need })
  for (const [attr, info] of Object.entries(plan.levels)) {
    assert.ok(info.level >= info.need, `${attr}: ${info.value} 只有 ${info.level} 级，需 ${info.need} 级`)
  }
})

test('面包树的属性合计满足阈值', () => {
  const plan = solveOnce({ furniture: FURNITURE, need: combineNeeds([seed('面包树幼苗')]) })
  assert.ok(plan.totals['华丽'] >= 10)
  assert.ok(plan.totals['简约'] >= 100)
  assert.ok(plan.totals['粗狂'] >= 100)
  assert.ok(plan.totals['禅意'] >= 100)
})

test('结果里包含风水合计', () => {
  const plan = solveOnce({ furniture: FURNITURE, need: combineNeeds([seed('柳树苗')]) })
  assert.equal(typeof plan.totals['风水'], 'number')
})
