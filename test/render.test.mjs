import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FURNITURE, SEEDS } from '../src/data.js'
import { solveOnce, combineNeeds } from '../src/solver.js'
import { esc, renderFurnitureList, renderSeedChips, renderResult } from '../src/render.js'

const seed = (n) => SEEDS.find((s) => s.name === n)
const planFor = (name, owned = {}) =>
  solveOnce({ furniture: FURNITURE, owned, need: combineNeeds([seed(name)]) })

test('esc 转义 HTML 特殊字符', () => {
  assert.equal(esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;')
  assert.equal(esc('小地灯·白'), '小地灯·白')
})

test('家具列表列出全部 46 件', () => {
  const html = renderFurnitureList(FURNITURE, {}, '')
  for (const f of FURNITURE) assert.ok(html.includes(f.name), `缺 ${f.name}`)
})

test('家具列表按类别分组', () => {
  const html = renderFurnitureList(FURNITURE, {}, '')
  assert.ok(html.includes('室外装饰'))
  assert.ok(html.includes('室外设施'))
})

test('搜索过滤生效', () => {
  const html = renderFurnitureList(FURNITURE, {}, '花圃')
  assert.ok(html.includes('牡丹花圃'))
  assert.ok(!html.includes('惊鹿'))
})

test('搜索无结果时给提示', () => {
  const html = renderFurnitureList(FURNITURE, {}, '不存在的家具')
  assert.ok(html.includes('没有匹配'))
})

test('已拥有的家具置顶并标记数量', () => {
  const html = renderFurnitureList(FURNITURE, { 惊鹿: 2 }, '')
  assert.ok(html.indexOf('惊鹿') < html.indexOf('室外装饰'), '拥有的家具应该在分组之前')
  assert.ok(html.includes('value="2"'))
})

test('家具行带 data-name 供事件委托使用', () => {
  const html = renderFurnitureList(FURNITURE, {}, '')
  assert.ok(html.includes('data-name="惊鹿"'))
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
  const html = renderResult({ status: 'timeout', plans: [], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('超时'))
})

test('错误显示错误文案且被转义', () => {
  const html = renderResult({ status: 'error', plans: [], activeAlt: 0, error: '<boom>' }, FURNITURE)
  assert.ok(html.includes('&lt;boom&gt;'))
})

test('求不出方案时给提示', () => {
  const html = renderResult({ status: 'done', plans: [], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('算不出'))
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

test('补货清单带家具等级徽章', () => {
  const plan = planFor('柳树苗')
  const html = renderResult({ status: 'done', plans: [plan], activeAlt: 0, error: '' }, FURNITURE)
  const bought = FURNITURE.find((f) => f.name === plan.buy[0].name)
  assert.ok(html.includes(`lv lv${bought.level}`))
})

test('结果渲染补货清单、摆放清单与六维表', () => {
  const plan = planFor('面包树幼苗', { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 })
  const html = renderResult({ status: 'done', plans: [plan], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('补货清单'))
  assert.ok(html.includes('最终摆放'))
  for (const b of plan.buy) assert.ok(html.includes(b.name), `补货清单缺 ${b.name}`)
  for (const a of ['华丽', '简约', '精致', '粗狂', '人气', '禅意', '风水']) {
    assert.ok(html.includes(a), `六维表缺 ${a}`)
  }
  assert.ok(html.includes('100'), '应显示简约合计 100')
})

test('不用补时给出正面反馈', () => {
  const html = renderResult({ status: 'done', plans: [planFor('柳树苗', { 惊鹿: 1 })], activeAlt: 0, error: '' }, FURNITURE)
  assert.ok(html.includes('不用补'))
})

test('多套方案渲染出可切换的 tab，每套各自显示补件数', () => {
  const need = combineNeeds([seed('棉花糖幼苗')])
  const plans = [
    solveOnce({ furniture: FURNITURE, need }),
    solveOnce({ furniture: FURNITURE, need, excluded: [{ names: ['惊鹿'], total: 2 }] }),
  ]
  const html = renderResult({ status: 'done', plans, activeAlt: 1, error: '' }, FURNITURE)
  assert.ok(html.includes('data-alt="0"'))
  assert.ok(html.includes('data-alt="1"'))
  assert.ok(html.includes(`补 ${plans[0].buyCount} 件`))
  assert.ok(html.includes(`补 ${plans[1].buyCount} 件`))
})

test('activeAlt 越界时回落到最后一套', () => {
  const plan = planFor('柳树苗')
  const html = renderResult({ status: 'done', plans: [plan], activeAlt: 9, error: '' }, FURNITURE)
  assert.ok(html.includes('补货清单'))
})

test('不摆的已有家具会被列出来', () => {
  const plan = planFor('柳树苗', { 惊鹿: 1, 木马装饰: 3 })
  const html = renderResult({ status: 'done', plans: [plan], activeAlt: 0, error: '' }, FURNITURE)
  if (plan.skip.length > 0) assert.ok(html.includes('不用摆'))
})
