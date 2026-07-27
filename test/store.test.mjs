import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadState, saveState, DEFAULT_STATE, STORAGE_KEY } from '../src/store.js'

const fakeStorage = (initial) => {
  const map = new Map(Object.entries(initial || {}))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  }
}

test('空存储返回默认状态', () => {
  assert.deepEqual(loadState(fakeStorage()), DEFAULT_STATE)
})

test('损坏的 JSON 返回默认状态且不抛异常', () => {
  assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: '{不是 json' })), DEFAULT_STATE)
})

test('存进去能读出来', () => {
  const s = fakeStorage()
  saveState(s, {
    owned: { 惊鹿: 2 },
    selectedSeeds: ['面包树幼苗'],
    mode: 'minLevel',
    altCount: 3,
    thresholds: { 2: 10, 3: 50, 4: 100, 5: 200 },
  })
  const loaded = loadState(s)
  assert.deepEqual(loaded.owned, { 惊鹿: 2 })
  assert.deepEqual(loaded.selectedSeeds, ['面包树幼苗'])
  assert.equal(loaded.mode, 'minLevel')
  assert.equal(loaded.altCount, 3)
})

test('数量非法值被清洗掉', () => {
  const s = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({ owned: { 惊鹿: -3, 枯山水: 2.7, 苔藓石: 'abc', 石灯: 500, 荷盆: 2 } }),
  })
  assert.deepEqual(loadState(s).owned, { 枯山水: 2, 石灯: 99, 荷盆: 2 })
})

test('数量为 0 的条目不保留', () => {
  const s = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ owned: { 惊鹿: 0 } }) })
  assert.deepEqual(loadState(s).owned, {})
})

test('未知模式回落到默认值', () => {
  const s = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ mode: '瞎写的' }) })
  assert.equal(loadState(s).mode, DEFAULT_STATE.mode)
})

test('selectedSeeds 不是数组时回落', () => {
  const s = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ selectedSeeds: '面包树幼苗' }) })
  assert.deepEqual(loadState(s).selectedSeeds, [])
})

test('阈值非法时回落到默认阈值', () => {
  const s = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ thresholds: { 2: 'x', 3: 50, 4: 100, 5: 200 } }) })
  assert.deepEqual(loadState(s).thresholds, DEFAULT_STATE.thresholds)
})

test('阈值不递增时回落到默认阈值', () => {
  const s = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ thresholds: { 2: 100, 3: 50, 4: 10, 5: 200 } }) })
  assert.deepEqual(loadState(s).thresholds, DEFAULT_STATE.thresholds)
})

test('storage 抛异常时 saveState 不炸', () => {
  const boom = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota')
    },
    removeItem: () => {},
  }
  assert.doesNotThrow(() => saveState(boom, DEFAULT_STATE))
})
