import { ATTRS } from './levels.js'
import { CATEGORY_CAPS } from './solver.js'

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const sign = (n) => (n > 0 ? '+' + n : String(n))

function furnitureRow(f, isOwned) {
  const attrs = ATTRS.map((a) =>
    f[a] === 0 ? '' : `<span class="a ${f[a] > 0 ? 'pos' : 'neg'}">${a}${sign(f[a])}</span>`
  ).join('')
  return `<label class="row${isOwned ? ' owned' : ''}">
<input type="checkbox" data-name="${esc(f.name)}"${isOwned ? ' checked' : ''}>
<span class="row-main"><span class="lv lv${f.level}">${f.level}</span><span class="nm">${esc(f.name)}</span></span>
<span class="row-attrs">${attrs}</span>
</label>`
}

export function renderFurnitureList(furniture, owned, search) {
  const ownedSet = new Set(owned)
  const q = (search || '').trim()
  const visible = q ? furniture.filter((f) => f.name.includes(q)) : furniture
  if (visible.length === 0) return `<p class="empty">没有匹配「${esc(q)}」的家具</p>`

  const ownedRows = visible.filter((f) => ownedSet.has(f.name))
  const rest = visible.filter((f) => !ownedSet.has(f.name))

  let html = ''
  if (ownedRows.length > 0) {
    html += `<h3 class="group">已有 ${ownedRows.length} 件</h3>`
    html += ownedRows.map((f) => furnitureRow(f, true)).join('')
  }
  const byCategory = new Map()
  for (const f of rest) {
    if (!byCategory.has(f.category)) byCategory.set(f.category, [])
    byCategory.get(f.category).push(f)
  }
  for (const [category, list] of byCategory) {
    html += `<h3 class="group">${esc(category)}</h3>`
    html += list.map((f) => furnitureRow(f, false)).join('')
  }
  return html
}

export function renderSeedChips(seeds, selected) {
  const set = new Set(selected)
  return seeds
    .map((s) => {
      const on = set.has(s.name)
      const need = ATTRS.map((a, i) => `${a}${s.need[i]}`).join(' ')
      return `<button type="button" class="chip${on ? ' chip-on' : ''}" data-seed="${esc(s.name)}" title="${esc(need)}">${esc(s.name)}</button>`
    })
    .join('')
}

// 分类顺序跟 CATEGORY_CAPS 的键走；数据里万一冒出没配额的分类，兜到「其他」组
function groupByCategory(items, byName) {
  const groups = new Map(Object.keys(CATEGORY_CAPS).map((c) => [c, []]))
  for (const x of items) {
    const category = byName.get(x.name)?.category || '其他'
    if (!groups.has(category)) groups.set(category, [])
    groups.get(category).push(x)
  }
  return [...groups].filter(([, list]) => list.length > 0)
}

function listBlock(title, items, extraClass, byName) {
  if (items.length === 0) return ''
  const groups = groupByCategory(items, byName)
    .map(([category, list]) => {
      const body = list
        .map((x) => {
          const f = byName.get(x.name)
          const badge = f ? `<span class="lv lv${f.level}">${f.level}</span> ` : ''
          return `<span class="pill ${extraClass}">${badge}${esc(x.name)}</span>`
        })
        .join('')
      return `<h5 class="cat">${esc(category)} ${list.length} 件</h5><div class="pills">${body}</div>`
    })
    .join('')
  return `<div class="block"><h4>${esc(title)}</h4>${groups}</div>`
}

function shortfallBlock(plan) {
  const short = ATTRS.filter((a) => plan.levels[a].gap > 0)
  if (short.length === 0) return ''
  const items = short
    .map((a) => `<li>${a}：还差 <b>${plan.levels[a].gap}</b>（需 ${plan.levels[a].need} 级，现在 ${plan.levels[a].level} 级）</li>`)
    .join('')
  const quota = Object.entries(CATEGORY_CAPS)
    .map(([category, cap]) => `${esc(category)} ${plan.byCategory[category] || 0}/${cap}`)
    .join(' · ')
  // 禁用等级是很容易造成无解的原因，得点出来，否则用户会以为是树苗选多了
  const banned =
    plan.banLevels && plan.banLevels.length > 0
      ? `<p class="note">当前禁用了 ${plan.banLevels.join('、')} 级家具，取消试试。</p>`
      : ''
  return `<div class="block infeasible">
<h4>这些树苗没法用一套布局同时满足</h4>
<p class="warn">已经摆到 ${quota}，仍然差：</p>
<ul class="gaps">${items}</ul>
${banned}<p class="note">试试少勾几个树苗，或者分批种。</p></div>`
}

function levelTable(plan) {
  const rows = ATTRS.map((a) => {
    const info = plan.levels[a]
    const ok = info.level >= info.need
    return `<tr class="${ok ? 'ok' : 'bad'}">
<td>${a}</td><td class="num">${info.value}</td>
<td>${info.level} 级</td><td>需 ${info.need} 级</td>
<td>${ok ? '达标' : `差 ${info.gap}`}</td></tr>`
  }).join('')
  const quota = Object.entries(CATEGORY_CAPS)
    .map(([category, cap]) => `${esc(category)} <b>${plan.byCategory[category] || 0}/${cap}</b>`)
    .join(' · ')
  return `<div class="block"><h4>属性达成</h4>
<table class="levels"><thead><tr><th>属性</th><th>合计</th><th>当前</th><th>需求</th><th></th></tr></thead>
<tbody>${rows}</tbody></table>
<p class="fengshui">风水合计 <b>${plan.totals['风水']}</b> · ${quota}</p></div>`
}

export function renderResult(result, furniture) {
  if (result.status === 'idle') {
    return `<p class="hint">在右上角勾选要种的树苗，左边勾上你已经有的家具，结果会自动算出来。</p>`
  }

  const stale = result.plans.length > 0 ? '下面是上一次的结果。' : ''
  let banner = ''
  if (result.status === 'computing') {
    banner = `<p class="hint">计算中…<button type="button" data-action="cancel">取消</button>${stale}</p>`
  } else if (result.status === 'timeout') {
    banner = `<p class="warn">计算超时，试试少勾几个树苗。${stale}</p>`
  } else if (result.status === 'error') {
    banner = `<p class="warn">出错了：${esc(result.error)}${stale}</p>`
  } else if (result.plans.length === 0) {
    return `<p class="warn">这套需求算不出方案。</p>`
  }

  // 超时/出错/重算时保留上一次的方案不清空，只在上面加一条提示
  if (result.plans.length === 0) return banner

  const byName = new Map(furniture.map((f) => [f.name, f]))
  const idx = Math.min(result.activeAlt, result.plans.length - 1)
  const plan = result.plans[idx]

  const tabs =
    result.plans.length > 1
      ? `<div class="tabs">${result.plans
          .map(
            (p, i) =>
              `<button type="button" class="tab${i === idx ? ' tab-on' : ''}" data-alt="${i}">方案 ${i + 1} · 补 ${p.buyCount} 件</button>`
          )
          .join('')}</div>`
      : ''

  const buy =
    plan.buy.length > 0
      ? listBlock(`补货清单 · 共 ${plan.buyCount} 件`, plan.buy, 'buy', byName)
      : `<div class="block"><h4>补货清单</h4><p class="good">现有家具就够了，不用补。</p></div>`

  return (
    banner +
    shortfallBlock(plan) +
    tabs +
    buy +
    listBlock(`最终摆放 · 已有的 ${plan.placeCount} 件`, plan.place, 'place', byName) +
    listBlock('这些不用摆（摆了反而拉低属性）', plan.skip, 'skip', byName) +
    levelTable(plan)
  )
}

export function renderBanLevels(levels, banned) {
  const set = new Set(banned)
  const boxes = levels
    .map(
      (l) =>
        `<label><input type="checkbox" class="ban" data-level="${l}"${set.has(l) ? ' checked' : ''}> ${l} 级</label>`
    )
    .join('')
  return `<span class="ban-title">不做这些等级：</span>${boxes}<span class="ban-hint">已有的该等级家具照样会摆出来，只是不会让你去做新的。</span>`
}
