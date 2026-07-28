import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { FURNITURE, SEEDS } from '../src/data.js'
import { STORAGE_KEY } from '../src/store.js'

const SEED_NAMES = SEEDS.map((s) => s.name)

const html = fs.readFileSync('dist/index.html', 'utf8')

function fakeEl() {
  return {
    value: '',
    checked: false,
    innerHTML: '',
    textContent: '',
    dataset: {},
    addEventListener() {},
    querySelectorAll: () => [],
  }
}

// 在沙箱里真正启动 dist/index.html 里的 app 脚本，并让它跑出一次求解请求。
// 这样既能抓到内嵌的 worker 源码，又顺带验证了 app.js 能正常 boot。
function bootApp(storedState) {
  const appSrc = html.match(/<script>([\s\S]*?)<\/script>\n<\/body>/)[1]
  const captured = { workerSrc: null, posted: null, worker: null }

  class FakeWorker {
    constructor() {
      captured.worker = this
    }
    postMessage(msg) {
      captured.posted = msg
    }
    terminate() {}
  }

  const store = new Map()
  if (storedState) store.set(STORAGE_KEY, JSON.stringify(storedState))

  const ctx = {
    Blob: class {
      constructor(parts) {
        captured.workerSrc = parts[0]
      }
    },
    URL: { createObjectURL: () => 'blob:stub' },
    Worker: FakeWorker,
    document: { getElementById: () => fakeEl() },
    window: {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      },
    },
    // debounce（300ms）直接同步执行省得等；20 秒的超时定时器不能执行，
    // 否则会在 postMessage 之前就把刚建好的 worker 干掉
    setTimeout: (fn, ms) => {
      if (ms < 1000) fn()
      return 0
    },
    clearTimeout: () => {},
    console,
  }
  vm.createContext(ctx)
  vm.runInContext(appSrc, ctx)
  return captured
}

function runWorker(src) {
  const messages = []
  const wctx = { self: { postMessage: (m) => messages.push(m) }, console }
  wctx.self.self = wctx.self
  vm.createContext(wctx)
  vm.runInContext(src, wctx)
  return { post: (data) => wctx.self.onmessage({ data }), messages }
}

test('app 能在无存档时启动，且不发起求解', () => {
  const app = bootApp(null)
  assert.equal(app.posted, null, '没勾树苗不应该调用求解器')
})

test('有存档时 app 启动就发起求解，并内嵌了 worker 源码', () => {
  const app = bootApp({ owned: ['惊鹿'], selectedSeeds: ['柳树苗'], mode: 'minBuy', altCount: 5 })
  assert.ok(app.workerSrc && app.workerSrc.length > 10000, 'worker 源码太小，八成没打进去')
  assert.ok(app.posted, 'app 没有向 worker 发消息')
  // 沙箱里的对象来自另一个 realm，原型不同，deepStrictEqual 会误判，先拷回来
  assert.deepEqual([...app.posted.payload.owned], ['惊鹿'])
  assert.deepEqual([...app.posted.payload.need], [1, 2, 1, 2, 1, 1])
  assert.equal(app.posted.payload.furniture.length, 46)
})

test('中文家具名没有被转义', () => {
  assert.ok(html.includes('惊鹿'), '产物里找不到「惊鹿」，检查 esbuild 的 charset 配置')
})

test('打包后的 worker 能算出正确结果', () => {
  const { workerSrc } = bootApp({ selectedSeeds: ['柳树苗'] })
  const w = runWorker(workerSrc)
  w.post({
    id: 1,
    payload: {
      furniture: FURNITURE,
      owned: ['惊鹿', '枯山水', '苔藓石'],
      need: [2, 4, 1, 4, 1, 4],
      mode: 'minBuy',
      altCount: 3,
    },
  })
  const out = w.messages[0]
  assert.ok(out, 'worker 没有回消息')
  assert.equal(out.ok, true)
  assert.equal(out.id, 1)
  assert.equal(out.plans[0].buyCount, 6)
  assert.equal(out.plans[0].totalCount, 9)
  assert.ok(out.plans[0].totals['简约'] >= 100)
})

test('打包后的 worker 端到端跑通 app 发出的那条真实消息', () => {
  const app = bootApp({ owned: ['惊鹿'], selectedSeeds: ['面包树幼苗'], mode: 'minBuy', altCount: 2 })
  const w = runWorker(app.workerSrc)
  w.post(app.posted)
  const out = w.messages[0]
  assert.equal(out.ok, true)
  for (const [attr, info] of Object.entries(out.plans[0].levels)) {
    assert.ok(info.level >= info.need, `${attr} 未达标`)
  }
})

test('worker 出错时回 ok:false', () => {
  const { workerSrc } = bootApp({ selectedSeeds: ['柳树苗'] })
  const w = runWorker(workerSrc)
  w.post({ id: 2, payload: null })
  const out = w.messages[0]
  assert.equal(out.ok, false)
  assert.equal(typeof out.error, 'string')
})

// 端到端场景：从存档状态启动 app，把它真实发出的那条消息喂给打包后的 worker，
// 断言补件数。这些数字来自 spec 的锚点，其中面包树 8 件、补 5 件两处经独立穷举复核。
const SCENARIOS = [
  { seeds: ['面包树幼苗'], owned: [], expect: 9 },
  { seeds: ['太极草幼苗'], owned: [], expect: 7 },
  { seeds: ['高级灵蕴树苗'], owned: [], expect: 4 },
  { seeds: ['棉花糖幼苗'], owned: [], expect: 2 },
  { seeds: ['柳树苗'], owned: [], expect: 1 },
  { seeds: ['面包树幼苗'], owned: ['惊鹿', '枯山水', '苔藓石'], expect: 6 },
  { seeds: ['雏菊苗', '薰衣草苗'], owned: [], expect: 3 },
]
for (const { seeds, owned, expect } of SCENARIOS) {
  const label = owned.length ? `${seeds.join('+')}（带已有家具）` : seeds.join('+')
  test(`端到端 ${label} → 补 ${expect} 件`, () => {
    const app = bootApp({ owned, selectedSeeds: seeds, mode: 'minBuy', altCount: 1 })
    const w = runWorker(app.workerSrc)
    w.post(app.posted)
    const out = w.messages[0]
    assert.equal(out.ok, true)
    assert.equal(out.plans[0].buyCount, expect)
  })
}

test('端到端 勾全部 20 个种子返回最接近方案并标出缺口', () => {
  const app = bootApp({
    owned: [],
    selectedSeeds: SEED_NAMES,
    mode: 'minBuy',
    altCount: 1,
  })
  const w = runWorker(app.workerSrc)
  const started = process.hrtime.bigint()
  w.post(app.posted)
  const ms = Number(process.hrtime.bigint() - started) / 1e6
  const out = w.messages[0]
  assert.equal(out.ok, true)
  assert.equal(out.plans[0].feasible, false, '20 个种子凑不出一套通吃的布局')
  assert.ok(out.plans[0].totalCount <= 15)
  assert.ok(
    Object.values(out.plans[0].levels).some((v) => v.gap > 0),
    '应该标出缺口'
  )
  assert.ok(ms < 20000, `耗时 ${ms.toFixed(0)}ms，超过了页面 20 秒的超时上限`)
})

test('app 把禁用等级一起发给 worker，端到端算出补 13 件', () => {
  const app = bootApp({
    owned: [],
    selectedSeeds: ['面包树幼苗'],
    mode: 'minBuy',
    altCount: 1,
    banLevels: [4],
  })
  assert.deepEqual([...app.posted.payload.banLevels], [4])
  const w = runWorker(app.workerSrc)
  w.post(app.posted)
  const out = w.messages[0]
  assert.equal(out.ok, true)
  assert.equal(out.plans[0].buyCount, 13, '禁 4 级后面包树要补 13 件')
  for (const b of out.plans[0].buy) {
    const f = FURNITURE.find((x) => x.name === b.name)
    assert.notEqual(f.level, 4)
  }
})

test('端到端方案带上分类统计', () => {
  const app = bootApp({ owned: [], selectedSeeds: ['面包树幼苗'], mode: 'minBuy', altCount: 1 })
  const w = runWorker(app.workerSrc)
  w.post(app.posted)
  const p = w.messages[0].plans[0]
  assert.equal(p.byCategory['室外装饰'], 6)
  assert.equal(p.byCategory['室外设施'], 3)
})
