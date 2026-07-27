import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { FURNITURE } from '../src/data.js'

const html = fs.readFileSync('dist/index.html', 'utf8')

function extractWorkerSource() {
  const appSrc = html.match(/<script>([\s\S]*?)<\/script>\n<\/body>/)[1]
  let captured = null
  const ctx = {
    Blob: class {
      constructor(parts) {
        captured = parts[0]
      }
    },
    URL: { createObjectURL: () => 'blob:stub' },
    Worker: class {},
    document: {
      getElementById: () => ({ textContent: '', innerHTML: '', addEventListener() {}, querySelectorAll: () => [] }),
    },
    window: { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } },
    setTimeout: () => 0,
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

test('产物里内嵌了 worker 源码', () => {
  const src = extractWorkerSource()
  assert.ok(src && src.length > 10000, 'worker 源码太小，八成没打进去')
})

test('中文家具名没有被转义', () => {
  assert.ok(html.includes('惊鹿'), '产物里找不到「惊鹿」，检查 esbuild 的 charset 配置')
})

test('打包后的 worker 能算出正确结果', () => {
  const w = runWorker(extractWorkerSource())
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

test('worker 出错时回 ok:false', () => {
  const w = runWorker(extractWorkerSource())
  w.post({ id: 2, payload: null })
  const out = w.messages[0]
  assert.equal(out.ok, false)
  assert.equal(typeof out.error, 'string')
})
