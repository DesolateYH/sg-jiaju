import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ATTRS, DEFAULT_THRESHOLDS, valueToLevel, levelToThreshold } from '../src/levels.js'

test('六项属性顺序与种子表一致', () => {
  assert.deepEqual(ATTRS, ['华丽', '简约', '精致', '粗狂', '人气', '禅意'])
})

test('默认阈值为 10/50/100/200', () => {
  assert.deepEqual(DEFAULT_THRESHOLDS, { 2: 10, 3: 50, 4: 100, 5: 200 })
})

test('1 级无下限，负数也是 1 级', () => {
  assert.equal(valueToLevel(-55), 1)
  assert.equal(valueToLevel(0), 1)
  assert.equal(valueToLevel(9), 1)
})

test('数值恰好等于阈值算达标', () => {
  assert.equal(valueToLevel(10), 2)
  assert.equal(valueToLevel(50), 3)
  assert.equal(valueToLevel(100), 4)
  assert.equal(valueToLevel(200), 5)
})

test('阈值之间取低档', () => {
  assert.equal(valueToLevel(49), 2)
  assert.equal(valueToLevel(99), 3)
  assert.equal(valueToLevel(199), 4)
  assert.equal(valueToLevel(999), 5)
})

test('levelToThreshold 对 1 级返回 -Infinity', () => {
  assert.equal(levelToThreshold(1), -Infinity)
  assert.equal(levelToThreshold(4), 100)
})

test('支持自定义阈值', () => {
  const t = { 2: 5, 3: 40, 4: 90, 5: 180 }
  assert.equal(valueToLevel(5, t), 2)
  assert.equal(valueToLevel(95, t), 4)
  assert.equal(levelToThreshold(3, t), 40)
})
