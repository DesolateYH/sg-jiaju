import solverLib from 'javascript-lp-solver'
import { ATTRS, DEFAULT_THRESHOLDS, levelToThreshold, valueToLevel } from './levels.js'

export const MODES = {
  MIN_BUY: 'minBuy',
  MIN_BUY_THEN_TOTAL: 'minBuyThenTotal',
  MIN_LEVEL: 'minLevel',
}

// 必须严格大于 Σ有_i 的理论上限（46 件 × 每件最多 99 = 4554），
// 否则「总件数最少」这个次要目标会把「补件最少」这个主要目标顶翻
const BIG = 100000
const DEFAULT_MAX_PER_ITEM = 30

export function combineNeeds(seeds) {
  if (seeds.length === 0) return [1, 1, 1, 1, 1, 1]
  return ATTRS.map((_, i) => Math.max(...seeds.map((s) => s.need[i])))
}

function buildModel({ furniture, owned, need, mode, thresholds, excluded, maxPerItem }) {
  const model = { optimize: 'cost', opType: 'min', constraints: {}, variables: {}, ints: {} }

  // 只对需求 > 1 级的属性建约束：1 级无下限，数值可以是负数
  const active = []
  ATTRS.forEach((attr, i) => {
    if (need[i] > 1) {
      model.constraints[attr] = { min: levelToThreshold(need[i], thresholds) }
      active.push(attr)
    }
  })

  for (const f of furniture) {
    const ownCount = owned[f.name] || 0
    if (ownCount > 0) {
      // 已有家具成本为 0，下界 0 上界为拥有量 —— 求解器自己决定摆几件、哪几件不摆
      const have = { cost: mode === MODES.MIN_BUY_THEN_TOTAL ? 1 : 0 }
      for (const attr of active) have[attr] = f[attr]
      have['cap:' + f.name] = 1
      model.constraints['cap:' + f.name] = { max: ownCount }
      model.variables['have:' + f.name] = have
      model.ints['have:' + f.name] = 1
    }

    const cost =
      mode === MODES.MIN_LEVEL ? f.level : mode === MODES.MIN_BUY_THEN_TOTAL ? BIG : 1
    const buy = { cost }
    for (const attr of active) buy[attr] = f[attr]
    buy['buycap:' + f.name] = 1
    model.constraints['buycap:' + f.name] = { max: maxPerItem }
    model.variables['buy:' + f.name] = buy
    model.ints['buy:' + f.name] = 1
  }

  excluded.forEach((cut, idx) => {
    const key = 'cut' + idx
    model.constraints[key] = { max: cut.total - 1 }
    for (const name of cut.names) model.variables['buy:' + name][key] = 1
  })

  return model
}

function readPlan(raw, { furniture, owned, need, thresholds }) {
  const buy = []
  const place = []
  for (const f of furniture) {
    const b = Math.round(raw['buy:' + f.name] || 0)
    const h = Math.round(raw['have:' + f.name] || 0)
    if (b > 0) buy.push({ name: f.name, count: b })
    if (h > 0) place.push({ name: f.name, count: h })
  }

  const skip = []
  for (const f of furniture) {
    const ownCount = owned[f.name] || 0
    const used = place.find((p) => p.name === f.name)?.count || 0
    if (ownCount - used > 0) skip.push({ name: f.name, count: ownCount - used })
  }

  const byName = new Map(furniture.map((f) => [f.name, f]))
  const totals = { 风水: 0 }
  for (const attr of ATTRS) totals[attr] = 0
  for (const { name, count } of [...buy, ...place]) {
    const f = byName.get(name)
    totals['风水'] += f['风水'] * count
    for (const attr of ATTRS) totals[attr] += f[attr] * count
  }

  const levels = {}
  ATTRS.forEach((attr, i) => {
    levels[attr] = {
      value: totals[attr],
      level: valueToLevel(totals[attr], thresholds),
      need: need[i],
    }
  })

  return {
    buy,
    place,
    skip,
    totals,
    levels,
    buyCount: buy.reduce((a, x) => a + x.count, 0),
    placeCount: place.reduce((a, x) => a + x.count, 0),
  }
}

export function solveOnce(opts) {
  const {
    furniture,
    owned = {},
    need,
    mode = MODES.MIN_BUY,
    thresholds = DEFAULT_THRESHOLDS,
    excluded = [],
    maxPerItem = DEFAULT_MAX_PER_ITEM,
  } = opts

  // 全 1 级不需要求解，直接返回空方案
  if (need.every((n) => n <= 1)) {
    return readPlan({}, { furniture, owned, need, thresholds })
  }

  const model = buildModel({ furniture, owned, need, mode, thresholds, excluded, maxPerItem })
  const raw = solverLib.Solve(model)
  if (!raw || !raw.feasible) return null
  return readPlan(raw, { furniture, owned, need, thresholds })
}

export function solve(opts) {
  const altCount = opts.altCount ?? 5
  const plans = []
  const excluded = []
  for (let i = 0; i < altCount; i++) {
    const plan = solveOnce({ ...opts, excluded })
    if (!plan) break
    plans.push(plan)
    // 补 0 件时没有可排除的东西，再解也是同一套
    if (plan.buy.length === 0) break
    excluded.push({ names: plan.buy.map((b) => b.name), total: plan.buyCount })
  }
  return plans
}
