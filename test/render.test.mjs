import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS } from '../src/data.js'
import { solveOnce, combineNeeds, CATEGORY_CAPS } from '../src/solver.js'
import { esc, renderFurnitureList, renderSeedChips, renderResult, renderBanLevels } from '../src/render.js'

const seed = (n) => SEEDS.find((s) => s.name === n)
const planFor = (names, owned = []) =>
  solveOnce({ furniture: FURNITURE, owned, need: combineNeeds([].concat(names).map(seed)) })
const done = (plans, activeAlt = 0) => ({ status: 'done', plans, activeAlt, error: '' })

test('esc 转义 HTML 特殊字符', () => {
  assert.equal(esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;')
  assert.equal(esc('小地灯·白'), '小地灯·白')
})

test('家具列表列出全部 46 件', () => {
  const html = renderFurnitureList(FURNITURE, [], '')
  for (const f of FURNITURE) assert.ok(html.includes(f.name), `缺 ${f.name}`)
})

test('家具列表按类别分组', () => {
  const html = renderFurnitureList(FURNITURE, [], '')
  assert.ok(html.includes('室外装饰'))
  assert.ok(html.includes('室外设施'))
})

test('家具行是勾选框，不是数量输入', () => {
  const html = renderFurnitureList(FURNITURE, [], '')
  assert.ok(html.includes('type="checkbox"'))
  assert.ok(!html.includes('data-action="inc"'), '不该再有数量步进器')
  assert.ok(!html.includes('type="number"'))
})

test('搜索过滤生效', () => {
  const html = renderFurnitureList(FURNITURE, [], '花圃')
  assert.ok(html.includes('牡丹花圃'))
  assert.ok(!html.includes('惊鹿'))
})

test('搜索无结果时给提示', () => {
  assert.ok(renderFurnitureList(FURNITURE, [], '不存在的家具').includes('没有匹配'))
})

test('已拥有的家具置顶并处于勾选态', () => {
  const html = renderFurnitureList(FURNITURE, ['惊鹿'], '')
  assert.ok(html.indexOf('惊鹿') < html.indexOf('室外装饰'), '拥有的家具应该在分组之前')
  assert.ok(/data-name="惊鹿" checked/.test(html))
})

test('家具行带 data-name 供事件委托使用', () => {
  assert.ok(renderFurnitureList(FURNITURE, [], '').includes('data-name="惊鹿"'))
})

test('种子 chips 标出选中态', () => {
  const html = renderSeedChips(SEEDS, ['面包树幼苗'])
  assert.ok(html.includes('data-seed="面包树幼苗"'))
  assert.ok(/class="[^"]*chip-on[^"]*"[^>]*data-seed="面包树幼苗"/.test(html))
})

test('未选种子时结果区给引导文案', () => {
  const html = renderResult({ status: 'idle', plans: [], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('勾选'))
})

test('计算中显示进度与取消', () => {
  const html = renderResult({ status: 'computing', plans: [], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('计算中'))
  assert.ok(html.includes('data-action="cancel"'))
})

test('超时显示提示', () => {
  assert.ok(renderResult({ status: 'timeout', plans: [], activeAlt: 0, error: '' }, FURNITURE).includes('超时'))
})

test('错误显示错误文案且被转义', () => {
  const html = renderResult({ status: 'error', plans: [], activeAlt: 0, error: '<boom>' }, FURNITURE)
  assert.ok(html.includes('&lt;boom&gt;'))
})

test('求不出方案时给提示', () => {
  assert.ok(renderResult(done([]), FURNITURE).includes('算不出'))
})

test('超时时保留并展示上一次的结果', () => {
  const html = renderResult({ status: 'timeout', plans: [planFor('柳树苗')], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('超时'))
  assert.ok(html.includes('补货清单'), '上一次的结果应该还在')
  assert.ok(html.includes('上一次'))
})

test('计算中时上一次的结果仍然可见', () => {
  const html = renderResult({ status: 'computing', plans: [planFor('柳树苗')], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('计算中'))
  assert.ok(html.includes('补货清单'))
})

test('补货清单带家具等级徽章，且不带数量后缀', () => {
  const plan = planFor('柳树苗')
  const html = renderResult(done([plan]), FURNITURE)
  const bought = FURNITURE.find((f) => f.name === plan.buy[0].name)
  assert.ok(html.includes(`lv lv${bought.level}`))
  assert.ok(!html.includes('×2'), '每件最多 1 个，不该出现 ×N')
})

test('结果渲染补货清单、摆放清单与六维表', () => {
  const plan = planFor('面包树幼苗', ['惊鹿', '枯山水', '苔藓石'])
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes('补货清单'))
  assert.ok(html.includes('最终摆放'))
  for (const b of plan.buy) assert.ok(html.includes(b.name), `补货清单缺 ${b.name}`)
  for (const a of ['华丽', '简约', '精致', '粗狂', '人气', '禅意', '风水']) {
    assert.ok(html.includes(a), `六维表缺 ${a}`)
  }
})

test('合计行显示两个分类各自的配额占用', () => {
  const plan = planFor('面包树幼苗')
  const html = renderResult(done([plan]), FURNITURE)
  for (const [category, cap] of Object.entries(CATEGORY_CAPS)) {
    assert.ok(
      html.includes(`${category} <b>${plan.byCategory[category]}/${cap}</b>`),
      `缺${category}的配额，应该是 ${plan.byCategory[category]}/${cap}`
    )
  }
})

test('不用补时给出正面反馈', () => {
  assert.ok(renderResult(done([planFor('柳树苗', ['惊鹿'])]), FURNITURE).includes('不用补'))
})

test('凑不出来时列出每项缺口并报实际配额', () => {
  const plan = planFor(['面包树幼苗', '太极草幼苗'])
  assert.equal(plan.feasible, false)
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes('没法用一套布局同时满足'))
  assert.ok(html.includes('室外装饰 9/9'))
  assert.ok(html.includes('室外设施 6/6'))
  for (const a of ['华丽', '简约', '精致', '粗狂', '人气', '禅意']) {
    if (plan.levels[a].gap > 0) assert.ok(html.includes(`还差 <b>${plan.levels[a].gap}</b>`), `${a} 的缺口没显示`)
  }
})

test('达标时不显示缺口区块', () => {
  const html = renderResult(done([planFor('柳树苗')]), FURNITURE)
  assert.ok(!html.includes('没法用一套布局同时满足'))
})

test('属性表里未达标的行显示差多少', () => {
  const plan = planFor(['面包树幼苗', '太极草幼苗'])
  const html = renderResult(done([plan]), FURNITURE)
  const short = Object.entries(plan.levels).find(([, v]) => v.gap > 0)
  assert.ok(html.includes(`差 ${short[1].gap}`))
})

test('多套方案渲染出可切换的 tab，每套各自显示补件数', () => {
  const need = combineNeeds([seed('棉花糖幼苗')])
  const plans = [
    solveOnce({ furniture: FURNITURE, need }),
    solveOnce({ furniture: FURNITURE, need, excluded: [{ names: ['惊鹿'] }] }),
  ]
  const html = renderResult(done(plans, 1), FURNITURE)
  assert.ok(html.includes('data-alt="0"'))
  assert.ok(html.includes('data-alt="1"'))
  assert.ok(html.includes(`补 ${plans[0].buyCount} 件`))
  assert.ok(html.includes(`补 ${plans[1].buyCount} 件`))
})

test('activeAlt 越界时回落到最后一套', () => {
  assert.ok(renderResult(done([planFor('柳树苗')], 9), FURNITURE).includes('补货清单'))
})

test('不摆的已有家具会被列出来', () => {
  const plan = planFor('柳树苗', ['惊鹿', '木马装饰', '泥塑盆栽'])
  const html = renderResult(done([plan]), FURNITURE)
  if (plan.skip.length > 0) assert.ok(html.includes('不用摆'))
})

test('补货清单按分类分组，组标题带件数', () => {
  const plan = planFor('面包树幼苗')
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes(`室外装饰 ${plan.byCategory['室外装饰']} 件`))
  assert.ok(html.includes(`室外设施 ${plan.byCategory['室外设施']} 件`))
})

test('空的分类组不渲染', () => {
  const plan = planFor('柳树苗') // 只补 1 件室外装饰
  assert.equal(plan.byCategory['室外设施'], 0)
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(!html.includes('室外设施 0 件'), '设施一件都没有就不该出现这个组')
})

test('分组顺序跟 CATEGORY_CAPS 的键顺序走', () => {
  const html = renderResult(done([planFor('面包树幼苗')]), FURNITURE)
  assert.ok(html.indexOf('室外装饰 6 件') < html.indexOf('室外设施 3 件'))
})

test('已有家具的摆放清单也分组', () => {
  const plan = planFor('面包树幼苗', ['惊鹿', '枯山水', '苔藓石'])
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes('最终摆放'))
  assert.ok(html.includes('室外装饰 3 件'), '已有的三件都是室外装饰')
})

test('无解且禁用了等级时，提示可以取消禁用', () => {
  const plan = solveOnce({
    furniture: FURNITURE,
    need: combineNeeds([seed('太极草幼苗')]),
    banLevels: [4],
  })
  assert.equal(plan.feasible, false)
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes('当前禁用了 4 级家具'))
})

test('没禁用等级时不出现禁用提示', () => {
  const html = renderResult(done([planFor(['面包树幼苗', '太极草幼苗'])]), FURNITURE)
  assert.ok(html.includes('没法用一套布局同时满足'))
  assert.ok(!html.includes('当前禁用了'))
})

test('禁用多个等级时提示里都列出来', () => {
  const plan = solveOnce({
    furniture: FURNITURE,
    need: combineNeeds([seed('面包树幼苗')]),
    banLevels: [3, 4],
  })
  assert.equal(plan.feasible, false)
  const html = renderResult(done([plan]), FURNITURE)
  assert.ok(html.includes('当前禁用了 3、4 级家具'))
})

test('禁用等级控件按传入的等级列表渲染', () => {
  const html = renderBanLevels([1, 2, 3, 4], [])
  for (const l of [1, 2, 3, 4]) {
    assert.ok(html.includes(`data-level="${l}"`), `缺 ${l} 级的复选框`)
  }
  assert.ok(!html.includes('checked'), '没禁用任何等级时不该有勾')
})

test('禁用等级控件标出已勾选的等级', () => {
  const html = renderBanLevels([1, 2, 3, 4], [4])
  assert.ok(/data-level="4" checked/.test(html))
  assert.ok(!/data-level="3" checked/.test(html))
})

test('禁用等级控件带上「只挡补货」的说明', () => {
  assert.ok(renderBanLevels([1, 2, 3, 4], []).includes('已有的'))
})
