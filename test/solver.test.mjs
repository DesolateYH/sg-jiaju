import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS } from '../src/data.js'
import { solve, solveOnce, combineNeeds, MODES, MAX_PLACED, MAX_ALT_COUNT, CATEGORY_CAPS } from '../src/solver.js'
import { ATTRS } from '../src/levels.js'

const seed = (n) => {
  const s = SEEDS.find((x) => x.name === n)
  if (!s) throw new Error('没有这个种子: ' + n)
  return s
}
const plan = (names, owned = [], extra = {}) =>
  solveOnce({ furniture: FURNITURE, owned, need: combineNeeds(names.map(seed)), ...extra })
const buyCount = (names, owned = [], mode) => plan(names, owned, { mode }).buyCount

test('combineNeeds 逐项取最大值', () => {
  assert.deepEqual(combineNeeds([seed('雏菊苗'), seed('薰衣草苗')]), [1, 1, 3, 1, 2, 1])
})

test('combineNeeds 空数组返回全 1', () => {
  assert.deepEqual(combineNeeds([]), [1, 1, 1, 1, 1, 1])
})

// 锚点全部来自实测：这 10 组就是玩家实际用过的家具套数
const ANCHORS = [
  [['柳树苗'], 1],
  [['雏菊苗'], 1],
  [['彩虹糖树苗'], 1],
  [['棉花糖幼苗'], 2],
  [['橡胶树苗'], 2],
  [['土豆苗'], 2],
  [['雏菊苗', '薰衣草苗'], 3],
  [['高级灵蕴树苗'], 4],
  [['太极草幼苗'], 7],
  [['面包树幼苗'], 9],
]
for (const [names, expected] of ANCHORS) {
  test(`锚点 ${names.join('+')} 最少补 ${expected} 件`, () => {
    assert.equal(buyCount(names), expected)
  })
}

test('三叶草苗六项全 1 级，补 0 件', () => {
  assert.equal(buyCount(['三叶草苗']), 0)
})

test('同一件家具不会被摆两个', () => {
  for (const s of SEEDS) {
    const p = plan([s.name])
    const names = [...p.buy, ...p.place].map((x) => x.name)
    assert.equal(new Set(names).size, names.length, `${s.name} 的方案里有重复家具`)
  }
})

test('属性相同但名字不同的家具各自生效', () => {
  // 太极草的实测解里同时用了石灯和荷盆，两者六项属性完全相同
  const names = plan(['太极草幼苗']).buy.map((b) => b.name)
  assert.ok(names.includes('石灯') && names.includes('荷盆'), '石灯和荷盆应该都能上场')
})

test('总件数不超过上限', () => {
  for (const s of SEEDS) {
    assert.ok(plan([s.name]).totalCount <= MAX_PLACED, `${s.name} 超过 ${MAX_PLACED} 件`)
  }
})

test('分类配额可以调低，调低后解会变差或无解', () => {
  const p = plan(['面包树幼苗'], [], { caps: { 室外装饰: 3, 室外设施: 2 } })
  assert.equal(p.feasible, false)
  assert.deepEqual(p.byCategory, { 室外装饰: 3, 室外设施: 2 })
})

test('达成的等级不低于需求', () => {
  const p = plan(['面包树幼苗'])
  assert.equal(p.feasible, true)
  for (const [attr, info] of Object.entries(p.levels)) {
    assert.ok(info.level >= info.need, `${attr}: ${info.value} 只有 ${info.level} 级，需 ${info.need} 级`)
    assert.equal(info.gap, 0)
  }
})

test('面包树的属性合计满足阈值', () => {
  const p = plan(['面包树幼苗'])
  assert.ok(p.totals['华丽'] >= 10)
  assert.ok(p.totals['简约'] >= 100)
  assert.ok(p.totals['粗狂'] >= 100)
  assert.ok(p.totals['禅意'] >= 100)
})

test('结果里包含风水合计', () => {
  assert.equal(typeof plan(['柳树苗']).totals['风水'], 'number')
})

test('已有 惊鹿+枯山水+苔藓石 种面包树，补 6 件共 9 件', () => {
  const p = plan(['面包树幼苗'], ['惊鹿', '枯山水', '苔藓石'])
  assert.equal(p.buyCount, 6)
  assert.equal(p.placeCount, 3)
  assert.equal(p.totalCount, 9)
})

test('已有一件惊鹿就够种柳树苗，补 0 件', () => {
  assert.equal(buyCount(['柳树苗'], ['惊鹿']), 0)
})

test('已有家具越多，补件数不增加', () => {
  assert.ok(buyCount(['面包树幼苗'], ['惊鹿', '枯山水', '苔藓石']) <= buyCount(['面包树幼苗']))
})

test('用不上的已有家具进 skip，且 place+skip 等于全部已有', () => {
  const owned = ['惊鹿', '木马装饰', '泥塑盆栽']
  const p = plan(['柳树苗'], owned)
  const covered = [...p.place, ...p.skip].map((x) => x.name).sort()
  assert.deepEqual(covered, [...owned].sort())
})

test('已有家具不会同时出现在 buy 里', () => {
  const owned = ['惊鹿', '枯山水', '苔藓石']
  const p = plan(['面包树幼苗'], owned)
  for (const b of p.buy) assert.ok(!owned.includes(b.name), `${b.name} 已经有了不该再买`)
})

test('totals 只算摆出来的（买的 + 已有里要摆的）', () => {
  const p = plan(['面包树幼苗'], ['惊鹿', '枯山水', '苔藓石'])
  const byName = new Map(FURNITURE.map((f) => [f.name, f]))
  for (const attr of ATTRS) {
    const sum = [...p.buy, ...p.place].reduce((a, x) => a + byName.get(x.name)[attr], 0)
    assert.equal(p.totals[attr], sum, attr)
  }
})

test('每种模式都能解出面包树', () => {
  for (const mode of Object.values(MODES)) {
    const p = plan(['面包树幼苗'], [], { mode })
    assert.ok(p && p.feasible, `${mode} 没解出来`)
  }
})

test('minBuy 的补件数不多于其他任何模式', () => {
  const n = ['面包树幼苗']
  for (const mode of Object.values(MODES)) {
    assert.ok(buyCount(n) <= buyCount(n, [], mode), mode)
  }
})

test('minBuyThenTotal 的补件数与 minBuy 相同', () => {
  const n = ['面包树幼苗']
  assert.equal(buyCount(n, [], MODES.MIN_BUY_THEN_TOTAL), buyCount(n))
})

test('minBuyThenTotal 在拥有全部家具时补 0 件且总件数最少', () => {
  const all = FURNITURE.map((f) => f.name)
  const p = plan(['面包树幼苗'], all, { mode: MODES.MIN_BUY_THEN_TOTAL })
  assert.equal(p.buyCount, 0)
  assert.equal(p.totalCount, buyCount(['面包树幼苗']))
})

test('minLevel 补的家具总等级不高于 minBuy', () => {
  const byName = new Map(FURNITURE.map((f) => [f.name, f]))
  const totalLevel = (mode) =>
    plan(['面包树幼苗'], [], { mode }).buy.reduce((a, b) => a + byName.get(b.name).level, 0)
  assert.ok(totalLevel(MODES.MIN_LEVEL) <= totalLevel(MODES.MIN_BUY))
})

const levelOf = new Map(FURNITURE.map((f) => [f.name, f.level]))
const avgLevel = (p) =>
  [...p.buy, ...p.place].reduce((a, x) => a + levelOf.get(x.name), 0) / p.totalCount

test('maxItems 会把件数顶到上限', () => {
  for (const name of ['面包树幼苗', '太极草幼苗', '珍珠蚌', '高级灵蕴树苗', '柳树苗']) {
    const p = plan([name], [], { mode: MODES.MAX_ITEMS })
    assert.equal(p.totalCount, MAX_PLACED, `${name} 没摆满`)
    assert.equal(p.feasible, true, `${name} 摆满后反而不达标`)
  }
})

test('maxItems 的件数不少于其他任何模式', () => {
  const n = ['面包树幼苗']
  const maxi = plan(n, [], { mode: MODES.MAX_ITEMS }).totalCount
  for (const mode of Object.values(MODES)) {
    assert.ok(maxi >= plan(n, [], { mode }).totalCount, mode)
  }
})

test('maxItems 摊薄了单件家具的等级', () => {
  for (const name of ['面包树幼苗', '太极草幼苗', '珍珠蚌', '高级灵蕴树苗', '柳树苗']) {
    const lean = plan([name], [], { mode: MODES.MIN_BUY })
    const full = plan([name], [], { mode: MODES.MAX_ITEMS })
    assert.ok(
      avgLevel(full) < avgLevel(lean),
      `${name}: 摆满后单件平均等级 ${avgLevel(full).toFixed(2)} 没低于 ${avgLevel(lean).toFixed(2)}`
    )
  }
})

test('maxItems 优先用已有家具', () => {
  const owned = ['木马装饰', '泥塑盆栽', '大象摆饰']
  const p = plan(['柳树苗'], owned, { mode: MODES.MAX_ITEMS })
  assert.equal(p.placeCount, owned.length, '已有的低级家具都该被摆上')
})

test('maxItems 凑不出来时仍然走降级', () => {
  const p = plan(['面包树幼苗', '太极草幼苗'], [], { mode: MODES.MAX_ITEMS })
  assert.equal(p.feasible, false)
  assert.ok(Object.values(p.levels).some((v) => v.gap > 0))
})

test('需求全是 1 级时 maxItems 也不摆东西', () => {
  // 没有任何要求，摆满 15 件毫无意义，直接短路返回空方案
  const p = plan(['三叶草苗'], [], { mode: MODES.MAX_ITEMS })
  assert.equal(p.totalCount, 0)
})

test('maxItems 也能出多套备选', () => {
  const plans = solve({
    furniture: FURNITURE,
    need: combineNeeds([seed('高级灵蕴树苗')]),
    mode: MODES.MAX_ITEMS,
    altCount: 5,
  })
  assert.ok(plans.length >= 2)
  for (const p of plans) {
    assert.equal(p.feasible, true)
    assert.ok(p.totalCount <= MAX_PLACED)
  }
})

test('凑不出来时返回最接近的方案并标出缺口', () => {
  const p = plan(['面包树幼苗', '太极草幼苗'])
  assert.equal(p.feasible, false)
  assert.equal(p.totalCount, MAX_PLACED, '应该把 15 件用满')
  const short = Object.entries(p.levels).filter(([, v]) => v.gap > 0)
  assert.ok(short.length > 0, '应该至少有一项有缺口')
  for (const [attr, info] of short) {
    assert.ok(info.level < info.need, `${attr} 有缺口就不该达标`)
  }
})

test('缺口等于阈值减去实际值', () => {
  const p = plan(['面包树幼苗', '太极草幼苗'])
  // 简约需 5 级 = 200
  assert.equal(p.levels['简约'].gap, Math.max(0, 200 - p.levels['简约'].value))
})

test('达标的属性缺口为 0', () => {
  const p = plan(['面包树幼苗', '太极草幼苗'])
  for (const info of Object.values(p.levels)) {
    if (info.level >= info.need) assert.equal(info.gap, 0)
  }
})

test('全部 20 个种子一起也能返回最接近方案而不是崩掉', () => {
  const p = plan(SEEDS.map((s) => s.name))
  assert.ok(p)
  assert.equal(p.feasible, false)
  assert.ok(p.totalCount <= MAX_PLACED)
})

const planKey = (p) => p.buy.map((b) => b.name).sort().join('|')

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
  for (const p of plans) assert.equal(p.feasible, true)
})

test('altCount 限制方案数量', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: 2 })
  assert.ok(plans.length <= 2)
})

test('补 0 件时只返回一套方案', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('三叶草苗')]), altCount: 5 })
  assert.equal(plans.length, 1)
})

test('凑不出来时只返回一套方案', () => {
  const plans = solve({
    furniture: FURNITURE,
    need: combineNeeds([seed('面包树幼苗'), seed('太极草幼苗')]),
    altCount: 5,
  })
  assert.equal(plans.length, 1)
  assert.equal(plans[0].feasible, false)
})

test(`最多能算 ${MAX_ALT_COUNT} 套备选`, () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: MAX_ALT_COUNT })
  assert.equal(plans.length, MAX_ALT_COUNT)
  const keys = plans.map(planKey)
  assert.equal(new Set(keys).size, keys.length, '20 套之间不能有重复')
  for (const p of plans) assert.equal(p.feasible, true)
})

test('altCount 超过上限时被截断，不会无限算下去', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('棉花糖幼苗')]), altCount: 999 })
  assert.ok(plans.length <= MAX_ALT_COUNT)
})

test('面包树要 9 件时也能出满 20 套且套套达标', () => {
  const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed('面包树幼苗')]), altCount: MAX_ALT_COUNT })
  assert.equal(plans.length, MAX_ALT_COUNT)
  for (const p of plans) {
    assert.equal(p.feasible, true)
    assert.ok(p.totalCount <= MAX_PLACED)
  }
})

test('备选方案用完时不会吐出假的「凑不出来」', () => {
  // 把所有家具都排除掉，严格模型必然无解
  const banAll = FURNITURE.map((f) => ({ names: [f.name] }))
  const need = combineNeeds([seed('柳树苗')])
  const withFallback = solveOnce({ furniture: FURNITURE, need, excluded: banAll })
  assert.ok(withFallback && withFallback.feasible === false, '第一次求解仍应降级出缺口报告')
  const asAlternative = solveOnce({ furniture: FURNITURE, need, excluded: banAll, relaxFallback: false })
  assert.equal(asAlternative, null, '求备选时无解应该直接停，而不是降级')
})

test('备选列表里不会混进未达标的方案', () => {
  for (const name of ['柳树苗', '棉花糖幼苗', '高级灵蕴树苗']) {
    const plans = solve({ furniture: FURNITURE, need: combineNeeds([seed(name)]), altCount: MAX_ALT_COUNT })
    for (const [i, p] of plans.entries()) {
      assert.equal(p.feasible, true, `${name} 的第 ${i + 1} 套是假方案`)
    }
  }
})

test('MAX_PLACED 是两条分类上限之和', () => {
  assert.equal(MAX_PLACED, 15)
  assert.equal(MAX_PLACED, Object.values(CATEGORY_CAPS).reduce((a, b) => a + b, 0))
})

test('每个分类的件数都不超过它的配额', () => {
  for (const s of SEEDS) {
    const p = plan([s.name])
    for (const [category, cap] of Object.entries(CATEGORY_CAPS)) {
      assert.ok(p.byCategory[category] <= cap, `${s.name} 的${category}摆了 ${p.byCategory[category]} 件，配额 ${cap}`)
    }
  }
})

test('byCategory 的键固定，没摆的分类是 0', () => {
  const p = plan(['柳树苗'])
  assert.deepEqual(p.byCategory, { 室外装饰: 1, 室外设施: 0 })
})

test('byCategory 合计等于总件数', () => {
  const p = plan(['面包树幼苗'], ['惊鹿'])
  assert.equal(Object.values(p.byCategory).reduce((a, b) => a + b, 0), p.totalCount)
})

test('面包树的 9 件是 6 装饰 + 3 设施', () => {
  assert.deepEqual(plan(['面包树幼苗']).byCategory, { 室外装饰: 6, 室外设施: 3 })
})

test('凑不出来时两个分类都顶满配额', () => {
  const p = plan(['面包树幼苗', '太极草幼苗'])
  assert.equal(p.feasible, false)
  assert.deepEqual(p.byCategory, { 室外装饰: 9, 室外设施: 6 })
  assert.equal(p.levels['华丽'].gap, 10)
  assert.equal(p.levels['简约'].gap, 20)
})

test('maxItems 会把两个分类各自顶满', () => {
  for (const name of ['面包树幼苗', '太极草幼苗', '珍珠蚌', '高级灵蕴树苗', '柳树苗']) {
    assert.deepEqual(plan([name], [], { mode: MODES.MAX_ITEMS }).byCategory, { 室外装饰: 9, 室外设施: 6 }, name)
  }
})

test('禁 4 级后补货清单里不会出现 4 级家具', () => {
  const p = plan(['面包树幼苗'], [], { banLevels: [4] })
  for (const b of p.buy) assert.notEqual(levelOf.get(b.name), 4, `${b.name} 是 4 级，不该被推荐去做`)
})

test('禁 4 级后面包树要补 13 件', () => {
  assert.equal(plan(['面包树幼苗'], [], { banLevels: [4] }).buyCount, 13)
})

test('禁 4 级只挡补货，已有的 4 级家具照样摆得出来', () => {
  const owned = ['惊鹿', '枯山水', '苔藓石'] // 三件都是 4 级
  const p = plan(['面包树幼苗'], owned, { banLevels: [4] })
  assert.equal(p.buyCount, 7)
  assert.equal(p.totalCount, 10)
  assert.deepEqual(p.place.map((x) => x.name).sort(), [...owned].sort())
  assert.deepEqual(p.byCategory, { 室外装饰: 7, 室外设施: 3 })
})

test('禁 4 级后太极草和太阳花都凑不出来，各差简约 5', () => {
  for (const name of ['太极草幼苗', '太阳花苗']) {
    const p = plan([name], [], { banLevels: [4] })
    assert.equal(p.feasible, false, `${name} 禁 4 级后应该凑不出来`)
    assert.equal(p.levels['简约'].gap, 5, `${name} 的简约缺口`)
  }
})

test('banLevels 传空数组与不传结果一致', () => {
  const withEmpty = plan(['面包树幼苗'], [], { banLevels: [] }).buy.map((x) => x.name).sort()
  const without = plan(['面包树幼苗']).buy.map((x) => x.name).sort()
  assert.deepEqual(withEmpty, without)
})

test('禁满全部等级且没有已有家具时返回 0 件加全额缺口', () => {
  const p = plan(['面包树幼苗'], [], { banLevels: [1, 2, 3, 4] })
  assert.equal(p.feasible, false)
  assert.equal(p.totalCount, 0)
  assert.equal(p.levels['简约'].gap, 100)
})

test('方案里原样回带 banLevels 供界面提示', () => {
  assert.deepEqual(plan(['面包树幼苗'], [], { banLevels: [4] }).banLevels, [4])
})

test('禁 4 级时备选方案里也不含 4 级家具', () => {
  const plans = solve({
    furniture: FURNITURE,
    need: combineNeeds([seed('高级灵蕴树苗')]),
    banLevels: [4],
    altCount: 5,
  })
  assert.equal(plans.length, 5)
  for (const p of plans) {
    for (const b of p.buy) assert.notEqual(levelOf.get(b.name), 4)
  }
})
