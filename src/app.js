import { FURNITURE, SEEDS } from './data.js'
import { DEFAULT_THRESHOLDS } from './levels.js'
import { loadState, saveState, clampCount } from './store.js'
import { combineNeeds } from './solver.js'
import { renderFurnitureList, renderSeedChips, renderResult } from './render.js'

const WORKER_SRC = __WORKER_SRC__
const DEBOUNCE_MS = 300
const TIMEOUT_MS = 20000

const $ = (id) => document.getElementById(id)
const els = {
  search: $('search'),
  clearOwned: $('clear-owned'),
  furniture: $('furniture'),
  seeds: $('seeds'),
  controls: $('controls'),
  altCount: $('alt-count'),
  advanced: $('advanced'),
  resetThresholds: $('reset-thresholds'),
  result: $('result'),
}

const state = {
  ...loadState(window.localStorage),
  search: '',
  result: { status: 'idle', plans: [], activeAlt: 0, error: '' },
}

// ---- worker 调度 ----
let worker = null
let reqId = 0
let timeoutTimer = null
let debounceTimer = null

function createWorker() {
  const w = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })))
  w.onmessage = (e) => {
    const { id, ok, plans, error } = e.data
    if (id !== reqId) return // 过期结果，丢掉
    clearTimeout(timeoutTimer)
    // 出错时保留上一次的方案，只把状态改掉
    state.result = ok
      ? { status: 'done', plans, activeAlt: 0, error: '' }
      : { ...state.result, status: 'error', error }
    paintResult()
  }
  w.onerror = () => {
    clearTimeout(timeoutTimer)
    state.result = { ...state.result, status: 'error', error: 'worker 崩溃了' }
    paintResult()
  }
  return w
}

function killWorker() {
  if (worker) worker.terminate()
  worker = null
  clearTimeout(timeoutTimer)
}

function requestSolve() {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(runSolve, DEBOUNCE_MS)
}

function runSolve() {
  if (state.selectedSeeds.length === 0) {
    killWorker()
    state.result = { status: 'idle', plans: [], activeAlt: 0, error: '' }
    paintResult()
    return
  }
  const seeds = SEEDS.filter((s) => state.selectedSeeds.includes(s.name))
  const need = combineNeeds(seeds)

  killWorker()
  worker = createWorker()
  reqId += 1
  const id = reqId

  // 重算期间保留上一次的方案，页面不会闪空
  state.result = { ...state.result, status: 'computing', error: '' }
  paintResult()

  // 求解是同步的，worker 内部无法自己中断，只能由主线程超时后终止
  timeoutTimer = setTimeout(() => {
    killWorker()
    state.result = { ...state.result, status: 'timeout' }
    paintResult()
  }, TIMEOUT_MS)

  worker.postMessage({
    id,
    payload: {
      furniture: FURNITURE,
      owned: state.owned,
      need,
      mode: state.mode,
      altCount: state.altCount,
      thresholds: state.thresholds,
    },
  })
}

// ---- 渲染 ----
function paintFurniture() {
  els.furniture.innerHTML = renderFurnitureList(FURNITURE, state.owned, state.search)
}
function paintSeeds() {
  els.seeds.innerHTML = renderSeedChips(SEEDS, state.selectedSeeds)
}
function paintResult() {
  els.result.innerHTML = renderResult(state.result, FURNITURE)
}
function paintControls() {
  for (const radio of els.controls.querySelectorAll('input[name="mode"]')) {
    radio.checked = radio.value === state.mode
  }
  els.altCount.value = state.altCount
  for (const input of els.advanced.querySelectorAll('.th')) {
    input.value = state.thresholds[input.dataset.level]
  }
}

function persist() {
  saveState(window.localStorage, state)
}

// ---- 事件 ----
function setCount(name, value) {
  const n = clampCount(value)
  if (n > 0) state.owned[name] = n
  else delete state.owned[name]
  persist()
  requestSolve()
}

els.furniture.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]')
  if (!btn) return
  const name = btn.dataset.name
  const current = state.owned[name] || 0
  setCount(name, btn.dataset.action === 'inc' ? current + 1 : current - 1)
  paintFurniture()
})

els.furniture.addEventListener('change', (e) => {
  const input = e.target.closest('input[data-action="set"]')
  if (!input) return
  setCount(input.dataset.name, input.value)
  paintFurniture()
})

els.search.addEventListener('input', () => {
  state.search = els.search.value
  paintFurniture()
})

els.clearOwned.addEventListener('click', () => {
  state.owned = {}
  persist()
  paintFurniture()
  requestSolve()
})

els.seeds.addEventListener('click', (e) => {
  const chip = e.target.closest('button[data-seed]')
  if (!chip) return
  const name = chip.dataset.seed
  state.selectedSeeds = state.selectedSeeds.includes(name)
    ? state.selectedSeeds.filter((s) => s !== name)
    : [...state.selectedSeeds, name]
  persist()
  paintSeeds()
  requestSolve()
})

els.controls.addEventListener('change', (e) => {
  if (e.target.name === 'mode') {
    state.mode = e.target.value
  } else if (e.target === els.altCount) {
    const n = Math.floor(Number(els.altCount.value))
    state.altCount = Number.isFinite(n) ? Math.min(Math.max(n, 1), 5) : 5
    els.altCount.value = state.altCount
  } else if (e.target.classList.contains('th')) {
    const next = { ...state.thresholds, [e.target.dataset.level]: Math.floor(Number(e.target.value)) }
    const ok =
      [2, 3, 4, 5].every((l) => Number.isInteger(next[l])) &&
      next[2] < next[3] && next[3] < next[4] && next[4] < next[5]
    if (ok) state.thresholds = next
    else paintControls() // 非法输入回滚显示
  } else {
    return
  }
  persist()
  requestSolve()
})

els.resetThresholds.addEventListener('click', () => {
  state.thresholds = { ...DEFAULT_THRESHOLDS }
  persist()
  paintControls()
  requestSolve()
})

els.result.addEventListener('click', (e) => {
  const cancel = e.target.closest('button[data-action="cancel"]')
  if (cancel) {
    killWorker()
    state.result = { status: 'idle', plans: [], activeAlt: 0, error: '' }
    paintResult()
    return
  }
  const tab = e.target.closest('button[data-alt]')
  if (tab) {
    state.result = { ...state.result, activeAlt: Number(tab.dataset.alt) }
    paintResult()
  }
})

// ---- 启动 ----
paintFurniture()
paintSeeds()
paintControls()
paintResult()
requestSolve()
