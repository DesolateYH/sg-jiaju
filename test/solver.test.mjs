import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS } from '../src/data.js'
import { solve, solveOnce, combineNeeds, MODES } from '../src/solver.js'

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

test('已有 惊鹿×2+枯山水+苔藓石 种面包树，补 5 件', () => {
  assert.equal(buyCount(['面包树幼苗'], { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 }), 5)
})

test('已有一件惊鹿就够种柳树苗，补 0 件', () => {
  assert.equal(buyCount(['柳树苗'], { 惊鹿: 1 }), 0)
})

test('已有家具越多，补件数不增加', () => {
  const none = buyCount(['面包树幼苗'])
  const some = buyCount(['面包树幼苗'], { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 })
  assert.ok(some <= none)
})

test('用不上的已有家具进 skip', () => {
  const plan = solveOnce({
    furniture: FURNITURE,
    owned: { 惊鹿: 1, 木马装饰: 3 },
    need: combineNeeds([seed('柳树苗')]),
  })
  const total = (list, name) => list.find((x) => x.name === name)?.count || 0
  assert.equal(total(plan.place, '惊鹿') + total(plan.skip, '惊鹿'), 1)
  assert.equal(total(plan.place, '木马装饰') + total(plan.skip, '木马装饰'), 3)
})

test('place 数量不超过拥有量', () => {
  const owned = { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 }
  const plan = solveOnce({
    furniture: FURNITURE,
    owned,
    need: combineNeeds([seed('面包树幼苗')]),
  })
  for (const p of plan.place) assert.ok(p.count <= (owned[p.name] || 0), `${p.name} 摆超了`)
})

test('totals 同时算上买的和摆出来的已有家具', () => {
  const plan = solveOnce({
    furniture: FURNITURE,
    owned: { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 },
    need: combineNeeds([seed('面包树幼苗')]),
  })
  const byName = new Map(FURNITURE.map((f) => [f.name, f]))
  let 简约 = 0
  for (const { name, count } of [...plan.buy, ...plan.place]) 简约 += byName.get(name)['简约'] * count
  assert.equal(plan.totals['简约'], 简约)
  assert.ok(plan.totals['简约'] >= 100)
})

test('三种模式都能解出面包树', () => {
  for (const mode of Object.values(MODES)) {
    const plan = solveOnce({ furniture: FURNITURE, need: combineNeeds([seed('面包树幼苗')]), mode })
    assert.ok(plan, `${mode} 无解`)
    for (const info of Object.values(plan.levels)) assert.ok(info.level >= info.need)
  }
})

test('minBuy 的补件数不多于另外两个模式', () => {
  const n = ['面包树幼苗']
  assert.ok(buyCount(n) <= buyCount(n, {}, MODES.MIN_BUY_THEN_TOTAL))
  assert.ok(buyCount(n) <= buyCount(n, {}, MODES.MIN_LEVEL))
})

test('minBuyThenTotal 的补件数与 minBuy 相同', () => {
  const n = ['面包树幼苗']
  assert.equal(buyCount(n, {}, MODES.MIN_BUY_THEN_TOTAL), buyCount(n))
})

test('minBuyThenTotal 在有大量已有家具时不会被次要目标顶翻', () => {
  // Σ有_i 的量级越大，越能暴露 BIG 系数取太小的问题
  const owned = {}
  for (const f of FURNITURE) owned[f.name] = 99
  const plan = solveOnce({
    furniture: FURNITURE,
    owned,
    need: combineNeeds([seed('面包树幼苗')]),
    mode: MODES.MIN_BUY_THEN_TOTAL,
  })
  assert.equal(plan.buyCount, 0)
})

test('minLevel 补的家具总等级不高于 minBuy', () => {
  const byName = new Map(FURNITURE.map((f) => [f.name, f]))
  const totalLevel = (mode) => {
    const plan = solveOnce({ furniture: FURNITURE, need: combineNeeds([seed('面包树幼苗')]), mode })
    return plan.buy.reduce((a, b) => a + byName.get(b.name).level * b.count, 0)
  }
  assert.ok(totalLevel(MODES.MIN_LEVEL) <= totalLevel(MODES.MIN_BUY))
})

const planKey = (p) => p.buy.map((b) => `${b.name}×${b.count}`).sort().join('|')

test('备选方案互不相同', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: 5 })
  assert.ok(plans.length >= 2, '至少应该出 2 套')
  const keys = plans.map(planKey)
  assert.equal(new Set(keys).size, keys.length)
})

test('备选方案的补件数单调不减', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: 5 })
  for (let i = 1; i < plans.length; i++) {
    assert.ok(plans[i].buyCount >= plans[i - 1].buyCount)
  }
})

test('每套备选方案都真的达标', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('高级灵蕴树苗')]), altCount: 4 })
  for (const plan of plans) {
    for (const [attr, info] of Object.entries(plan.levels)) {
      assert.ok(info.level >= info.need, `${attr} 未达标`)
    }
  }
})

test('altCount 限制方案数量', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: 2 })
  assert.ok(plans.length <= 2)
})

test('补 0 件时只返回一套方案', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('三叶草苗')]), altCount: 5 })
  assert.equal(plans.length, 1)
})
