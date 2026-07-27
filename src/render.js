import { ATTRS } from './levels.js'

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const sign = (n) => (n > 0 ? '+' + n : String(n))

function furnitureRow(f, count) {
  const attrs = ATTRS.map((a) =>
    f[a] === 0 ? '' : `<span class="a ${f[a] > 0 ? 'pos' : 'neg'}">${a}${sign(f[a])}</span>`
  ).join('')
  return `<div class="row${count > 0 ? ' owned' : ''}" data-name="${esc(f.name)}">
<div class="row-main"><span class="lv lv${f.level}">${f.level}</span><span class="nm">${esc(f.name)}</span></div>
<div class="row-attrs">${attrs}</div>
<div class="stepper">
<button type="button" data-action="dec" data-name="${esc(f.name)}">−</button>
<input type="number" min="0" max="99" step="1" value="${count}" data-action="set" data-name="${esc(f.name)}">
<button type="button" data-action="inc" data-name="${esc(f.name)}">+</button>
</div></div>`
}

export function renderFurnitureList(furniture, owned, search) {
  const q = (search || '').trim()
  const visible = q ? furniture.filter((f) => f.name.includes(q)) : furniture

  const ownedRows = visible.filter((f) => (owned[f.name] || 0) > 0)
  const rest = visible.filter((f) => (owned[f.name] || 0) === 0)

  let html = ''
  if (ownedRows.length > 0) {
    html += `<h3 class="group">已有 ${ownedRows.length} 种</h3>`
    html += ownedRows.map((f) => furnitureRow(f, owned[f.name])).join('')
  }
  const byCategory = new Map()
  for (const f of rest) {
    if (!byCategory.has(f.category)) byCategory.set(f.category, [])
    byCategory.get(f.category).push(f)
  }
  for (const [category, list] of byCategory) {
    html += `<h3 class="group">${esc(category)}</h3>`
    html += list.map((f) => furnitureRow(f, 0)).join('')
  }
  if (visible.length === 0) html = `<p class="empty">没有匹配「${esc(q)}」的家具</p>`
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

function listBlock(title, items, extraClass, byName) {
  if (items.length === 0) return ''
  const body = items
    .map((x) => {
      const f = byName.get(x.name)
      const badge = f ? `<span class="lv lv${f.level}">${f.level}</span> ` : ''
      return `<span class="pill ${extraClass}">${badge}${esc(x.name)} <b>×${x.count}</b></span>`
    })
    .join('')
  return `<div class="block"><h4>${esc(title)}</h4><div class="pills">${body}</div></div>`
}

function levelTable(plan) {
  const rows = ATTRS.map((a) => {
    const info = plan.levels[a]
    const ok = info.level >= info.need
    return `<tr class="${ok ? 'ok' : 'bad'}">
<td>${a}</td><td class="num">${info.value}</td>
<td>${info.level} 级</td><td>需 ${info.need} 级</td>
<td>${ok ? '达标' : '未达标'}</td></tr>`
  }).join('')
  return `<div class="block"><h4>属性达成</h4>
<table class="levels"><thead><tr><th>属性</th><th>合计</th><th>当前</th><th>需求</th><th></th></tr></thead>
<tbody>${rows}</tbody></table>
<p class="fengshui">风水合计 <b>${plan.totals['风水']}</b></p></div>`
}

export function renderResult(result, furniture) {
  if (result.status === 'idle') {
    return `<p class="hint">在右上角勾选要种的树苗，左边填上你已经有的家具，结果会自动算出来。</p>`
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
    tabs +
    buy +
    listBlock(`最终摆放 · 已有的 ${plan.placeCount} 件`, plan.place, 'place', byName) +
    listBlock('这些不用摆（摆了反而拉低属性）', plan.skip, 'skip', byName) +
    levelTable(plan)
  )
}
