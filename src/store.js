import { DEFAULT_THRESHOLDS } from './levels.js'
import { MODES, MAX_ALT_COUNT } from './solver.js'
import { FURNITURE_LEVELS } from './data.js'

export const STORAGE_KEY = 'sg-jiaju-state-v1'

export const DEFAULT_STATE = {
  owned: [],
  selectedSeeds: [],
  mode: MODES.MIN_BUY,
  altCount: 5,
  banLevels: [],
  thresholds: { ...DEFAULT_THRESHOLDS },
}

/**
 * owned 现在是家具名数组——同一件家具摆两个第二个不生效，所以没有数量概念。
 * 旧存档是 { 家具名: 数量 } 的形式，这里一并接住，取数量 > 0 的名字。
 */
function cleanOwned(raw) {
  if (Array.isArray(raw)) return [...new Set(raw.filter((n) => typeof n === 'string'))]
  if (raw && typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, v]) => Number(v) > 0)
      .map(([name]) => name)
  }
  return []
}

/**
 * banLevels 是「不去做这些等级的家具」。只保留数据里真实存在的等级，
 * 顺带去重并升序——界面上的提示文案直接 join 出来，顺序乱了不好看。
 */
function cleanBanLevels(raw) {
  if (!Array.isArray(raw)) return []
  const set = new Set()
  for (const v of raw) {
    const n = Number(v)
    if (Number.isInteger(n) && FURNITURE_LEVELS.includes(n)) set.add(n)
  }
  return [...set].sort((a, b) => a - b)
}

function cleanThresholds(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_THRESHOLDS }
  const out = {}
  for (const level of [2, 3, 4, 5]) {
    const n = Number(raw[level])
    if (!Number.isInteger(n)) return { ...DEFAULT_THRESHOLDS }
    out[level] = n
  }
  // 阈值必须递增，否则等级判定会乱套
  if (!(out[2] < out[3] && out[3] < out[4] && out[4] < out[5])) return { ...DEFAULT_THRESHOLDS }
  return out
}

export function loadState(storage) {
  let parsed
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STATE }
    parsed = JSON.parse(raw)
  } catch {
    return { ...DEFAULT_STATE }
  }
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_STATE }

  const altCount = Number(parsed.altCount)
  return {
    owned: cleanOwned(parsed.owned),
    selectedSeeds: Array.isArray(parsed.selectedSeeds)
      ? parsed.selectedSeeds.filter((s) => typeof s === 'string')
      : [],
    mode: Object.values(MODES).includes(parsed.mode) ? parsed.mode : DEFAULT_STATE.mode,
    altCount:
      Number.isInteger(altCount) && altCount >= 1 && altCount <= MAX_ALT_COUNT
        ? altCount
        : DEFAULT_STATE.altCount,
    banLevels: cleanBanLevels(parsed.banLevels),
    thresholds: cleanThresholds(parsed.thresholds),
  }
}

export function saveState(storage, state) {
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        owned: state.owned,
        selectedSeeds: state.selectedSeeds,
        mode: state.mode,
        altCount: state.altCount,
        banLevels: state.banLevels,
        thresholds: state.thresholds,
      })
    )
  } catch {
    // 隐私模式、配额满等情况下静默失败，不能让页面白屏
  }
}
