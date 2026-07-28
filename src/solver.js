import solverLib from 'javascript-lp-solver'
import { ATTRS, DEFAULT_THRESHOLDS, levelToThreshold, valueToLevel } from './levels.js'

export const MODES = {
  MIN_BUY: 'minBuy',
  MIN_BUY_THEN_TOTAL: 'minBuyThenTotal',
  MIN_LEVEL: 'minLevel',
  MAX_ITEMS: 'maxItems',
}

// 摆放上限按分类算，已有的和补的一起算
export const CATEGORY_CAPS = { 室外装饰: 9, 室外设施: 6 }

// 总件数上限是两条分类配额之和，不是一条独立规则。只用于展示与测试断言。
export const MAX_PLACED = Object.values(CATEGORY_CAPS).reduce((a, b) => a + b, 0)

// 备选方案最多算几套
export const MAX_ALT_COUNT = 20

// 「补件最少」优先于「总件数最少」。系数只需严格大于总件数上限即可。
const BIG = 1000
// 无解降级时，缺口的权重必须压过件数：单件成本最大 1，最多 MAX_PLACED 件
const SLACK_WEIGHT = 1000

export function combineNeeds(seeds) {
  if (seeds.length === 0) return [1, 1, 1, 1, 1, 1]
  return ATTRS.map((_, i) => Math.max(...seeds.map((s) => s.need[i])))
}

function itemCost(f, isOwned, mode) {
  if (mode === MODES.MIN_BUY_THEN_TOTAL) return isOwned ? 1 : BIG
  if (mode === MODES.MIN_LEVEL) return isOwned ? 0 : f.level
  // 尽量摆满：每多摆一件都是一大笔负成本，所以会一路顶到件数上限；
  // 再用家具等级做次要项，同样件数下优先挑低级好做的。
  // −BIG 远大于等级项的上限（4 × 15 = 60），不会被翻转。
  if (mode === MODES.MAX_ITEMS) return -BIG + (isOwned ? 0 : f.level)
  return isOwned ? 0 : 1
}

/**
 * 每件家具一个 0/1 变量：同一件摆两个第二个不生效，所以没有数量概念。
 * 属性相同但名字不同的家具（石灯/荷盆等）是两件不同家具，各自生效。
 *
 * relax=true 时给每个属性加一个缺口变量，用于需求凑不出来时求「最接近的方案」。
 */
function buildModel({ furniture, ownedSet, need, mode, thresholds, excluded, caps, relax }) {
  const model = { optimize: 'cost', opType: 'min', constraints: {}, variables: {}, ints: {} }

  // 只对需求 > 1 级的属性建约束：1 级无下限，数值可以是负数
  const active = []
  ATTRS.forEach((attr, i) => {
    if (need[i] > 1) {
      model.constraints[attr] = { min: levelToThreshold(need[i], thresholds) }
      active.push(attr)
    }
  })

  for (const [category, cap] of Object.entries(caps)) {
    model.constraints['cat:' + category] = { max: cap }
  }

  for (const f of furniture) {
    const isOwned = ownedSet.has(f.name)
    const v = {
      cost: relax ? (isOwned ? 0 : 1) : itemCost(f, isOwned, mode),
      ['cat:' + f.category]: 1,
    }
    for (const attr of active) v[attr] = f[attr]
    v['pick:' + f.name] = 1
    model.constraints['pick:' + f.name] = { max: 1 }
    model.variables['pick:' + f.name] = v
    model.ints['pick:' + f.name] = 1
  }

  if (relax) {
    for (const attr of active) {
      model.variables['slack:' + attr] = { cost: SLACK_WEIGHT, [attr]: 1 }
    }
  }

  excluded.forEach((cut, idx) => {
    const key = 'cut' + idx
    model.constraints[key] = { max: cut.names.length - 1 }
    for (const name of cut.names) {
      // cut 里的家具可能已经被 banLevels 过滤出池子了
      const v = model.variables['pick:' + name]
      if (v) v[key] = 1
    }
  })

  return model
}

function readPlan(raw, { furniture, ownedSet, need, thresholds, banLevels }) {
  const buy = []
  const place = []
  for (const f of furniture) {
    if (Math.round(raw['pick:' + f.name] || 0) <= 0) continue
    if (ownedSet.has(f.name)) place.push({ name: f.name })
    else buy.push({ name: f.name })
  }
  const picked = new Set([...buy, ...place].map((x) => x.name))
  const skip = [...ownedSet].filter((name) => !picked.has(name)).map((name) => ({ name }))

  const byName = new Map(furniture.map((f) => [f.name, f]))
  const totals = { 风水: 0 }
  for (const attr of ATTRS) totals[attr] = 0
  // 键固定成全部分类，界面才能稳定地显示「0/6」这样的配额
  const byCategory = {}
  for (const category of Object.keys(CATEGORY_CAPS)) byCategory[category] = 0
  for (const name of picked) {
    const f = byName.get(name)
    byCategory[f.category] = (byCategory[f.category] || 0) + 1
    totals['风水'] += f['风水']
    for (const attr of ATTRS) totals[attr] += f[attr]
  }

  let feasible = true
  const levels = {}
  ATTRS.forEach((attr, i) => {
    const level = valueToLevel(totals[attr], thresholds)
    const threshold = levelToThreshold(need[i], thresholds)
    const gap = need[i] > 1 ? Math.max(0, threshold - totals[attr]) : 0
    if (level < need[i]) feasible = false
    levels[attr] = { value: totals[attr], level, need: need[i], gap }
  })

  return {
    feasible,
    banLevels,
    buy,
    place,
    skip,
    totals,
    levels,
    byCategory,
    buyCount: buy.length,
    placeCount: place.length,
    totalCount: picked.size,
  }
}

export function solveOnce(opts) {
  const {
    furniture,
    owned = [],
    need,
    mode = MODES.MIN_BUY,
    thresholds = DEFAULT_THRESHOLDS,
    excluded = [],
    caps = CATEGORY_CAPS,
    banLevels = [],
    relaxFallback = true,
  } = opts
  const ownedSet = new Set(owned)
  // 「不做某个等级」只挡补货：已有的照样留在池子里，摆得出来。
  // 用过滤而不是加「Σ 被禁家具 = 0」的约束——模型更小，而且被禁家具压根不在
  // 模型里，不可能因为求解器的数值误差混进结果。
  const pool = furniture.filter((f) => !banLevels.includes(f.level) || ownedSet.has(f.name))
  const ctx = { furniture: pool, ownedSet, need, thresholds, banLevels }

  // 全 1 级不需要求解，什么都不用摆
  if (need.every((n) => n <= 1)) return readPlan({}, ctx)

  const args = { furniture: pool, ownedSet, need, mode, thresholds, excluded, caps }
  const strict = solverLib.Solve(buildModel({ ...args, relax: false }))
  if (strict && strict.feasible) return readPlan(strict, ctx)

  // 求备选方案时无解只意味着「没有更多不同的方案了」，不是「需求凑不出来」，
  // 这时候不能降级，否则会吐出一份假的缺口报告
  if (!relaxFallback) return null

  // 凑不出来：退而求其次，在件数上限内让总缺口最小，好让页面指出差多少
  const relaxed = solverLib.Solve(buildModel({ ...args, relax: true }))
  if (!relaxed || !relaxed.feasible) return null
  return readPlan(relaxed, ctx)
}

export function solve(opts) {
  const altCount = Math.min(opts.altCount ?? 5, MAX_ALT_COUNT)
  const plans = []
  const excluded = []
  for (let i = 0; i < altCount; i++) {
    // 只有第一次求解可以降级成「最接近的方案」，后续无解只代表备选用完了
    const plan = solveOnce({ ...opts, excluded, relaxFallback: excluded.length === 0 })
    if (!plan) break
    plans.push(plan)
    // 凑不出来时不再给备选：后续解只会更差
    if (!plan.feasible) break
    if (plan.buy.length === 0) break
    excluded.push({ names: plan.buy.map((b) => b.name) })
  }
  return plans
}
