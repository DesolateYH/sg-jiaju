import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { FURNITURE } from '../src/data.js'
import { STORAGE_KEY } from '../src/store.js'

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
  const app = bootApp({ owned: { 惊鹿: 2 }, selectedSeeds: ['柳树苗'], mode: 'minBuy', altCount: 5 })
  assert.ok(app.workerSrc && app.workerSrc.length > 10000, 'worker 源码太小，八成没打进去')
  assert.ok(app.posted, 'app 没有向 worker 发消息')
  // 沙箱里的对象来自另一个 realm，原型不同，deepStrictEqual 会误判，先拷回来
  assert.deepEqual({ ...app.posted.payload.owned }, { 惊鹿: 2 })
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
      owned: { 惊鹿: 2, 枯山水: 1, 苔藓石: 1 },
      need: [2, 4, 1, 4, 1, 4],
      mode: 'minBuy',
      altCount: 3,
    },
  })
  const out = w.messages[0]
  assert.ok(out, 'worker 没有回消息')
  assert.equal(out.ok, true)
  assert.equal(out.id, 1)
  assert.equal(out.plans[0].buyCount, 5)
  assert.ok(out.plans[0].totals['简约'] >= 100)
})

test('打包后的 worker 端到端跑通 app 发出的那条真实消息', () => {
  const app = bootApp({ owned: { 惊鹿: 1 }, selectedSeeds: ['面包树幼苗'], mode: 'minBuy', altCount: 2 })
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
