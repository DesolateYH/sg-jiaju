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
const stored = (obj) => fakeStorage({ [STORAGE_KEY]: JSON.stringify(obj) })

test('空存储返回默认状态', () => {
  assert.deepEqual(loadState(fakeStorage()), DEFAULT_STATE)
})

test('默认 owned 是空数组', () => {
  assert.deepEqual(DEFAULT_STATE.owned, [])
})

test('损坏的 JSON 返回默认状态且不抛异常', () => {
  assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: '{不是 json' })), DEFAULT_STATE)
})

test('存进去能读出来', () => {
  const s = fakeStorage()
  saveState(s, {
    owned: ['惊鹿', '枯山水'],
    selectedSeeds: ['面包树幼苗'],
    mode: 'minLevel',
    altCount: 3,
    thresholds: { 2: 10, 3: 50, 4: 100, 5: 200 },
  })
  const loaded = loadState(s)
  assert.deepEqual(loaded.owned, ['惊鹿', '枯山水'])
  assert.deepEqual(loaded.selectedSeeds, ['面包树幼苗'])
  assert.equal(loaded.mode, 'minLevel')
  assert.equal(loaded.altCount, 3)
})

test('旧存档的数量形式会迁移成名称数组', () => {
  const loaded = loadState(stored({ owned: { 惊鹿: 2, 枯山水: 1, 苔藓石: 0 } }))
  assert.deepEqual(loaded.owned, ['惊鹿', '枯山水'])
})

test('旧存档里数量非法的条目被丢掉', () => {
  const loaded = loadState(stored({ owned: { 惊鹿: -3, 枯山水: 'abc', 石灯: 1 } }))
  assert.deepEqual(loaded.owned, ['石灯'])
})

test('owned 数组里的重复名字会被去掉', () => {
  assert.deepEqual(loadState(stored({ owned: ['惊鹿', '惊鹿', '枯山水'] })).owned, ['惊鹿', '枯山水'])
})

test('owned 里的非字符串被过滤', () => {
  assert.deepEqual(loadState(stored({ owned: ['惊鹿', 42, null] })).owned, ['惊鹿'])
})

test('owned 是别的类型时回落成空数组', () => {
  assert.deepEqual(loadState(stored({ owned: '惊鹿' })).owned, [])
})

test('未知模式回落到默认值', () => {
  assert.equal(loadState(stored({ mode: '瞎写的' })).mode, DEFAULT_STATE.mode)
})

test('selectedSeeds 不是数组时回落', () => {
  assert.deepEqual(loadState(stored({ selectedSeeds: '面包树幼苗' })).selectedSeeds, [])
})

test('阈值非法时回落到默认阈值', () => {
  assert.deepEqual(loadState(stored({ thresholds: { 2: 'x', 3: 50, 4: 100, 5: 200 } })).thresholds, DEFAULT_STATE.thresholds)
})

test('阈值不递增时回落到默认阈值', () => {
  assert.deepEqual(loadState(stored({ thresholds: { 2: 100, 3: 50, 4: 10, 5: 200 } })).thresholds, DEFAULT_STATE.thresholds)
})

test('altCount 接受到 20', () => {
  assert.equal(loadState(stored({ altCount: 20 })).altCount, 20)
  assert.equal(loadState(stored({ altCount: 12 })).altCount, 12)
})

test('altCount 越界或非整数时回落到默认值', () => {
  for (const v of [0, -1, 21, 999, 2.5, 'x', null]) {
    assert.equal(loadState(stored({ altCount: v })).altCount, DEFAULT_STATE.altCount, `altCount=${v}`)
  }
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

test('默认 banLevels 是空数组', () => {
  assert.deepEqual(DEFAULT_STATE.banLevels, [])
})

test('banLevels 存进去能读出来', () => {
  const s = fakeStorage()
  saveState(s, { ...DEFAULT_STATE, banLevels: [4] })
  assert.deepEqual(loadState(s).banLevels, [4])
})

test('旧存档没有 banLevels 时读成空数组', () => {
  assert.deepEqual(loadState(stored({ owned: ['惊鹿'] })).banLevels, [])
})

test('banLevels 不是数组时回落成空数组', () => {
  assert.deepEqual(loadState(stored({ banLevels: 4 })).banLevels, [])
  assert.deepEqual(loadState(stored({ banLevels: '4' })).banLevels, [])
})

test('banLevels 里的非法值被丢掉', () => {
  // 0 和 9 不在数据的等级集合里，2.5 不是整数，'x' 不是数字
  assert.deepEqual(loadState(stored({ banLevels: [0, 2, 9, 2.5, 'x', 4] })).banLevels, [2, 4])
})

test('banLevels 去重并升序', () => {
  assert.deepEqual(loadState(stored({ banLevels: [4, 2, 4, 2] })).banLevels, [2, 4])
})
