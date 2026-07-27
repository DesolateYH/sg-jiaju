import { DEFAULT_THRESHOLDS } from './levels.js'
import { MODES } from './solver.js'

export const STORAGE_KEY = 'sg-jiaju-state-v1'
export const MAX_COUNT = 99

export const DEFAULT_STATE = {
  owned: {},
  selectedSeeds: [],
  mode: MODES.MIN_BUY,
  altCount: 5,
  thresholds: { ...DEFAULT_THRESHOLDS },
}

export function clampCount(value) {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(n, MAX_COUNT)
}

function cleanOwned(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [name, value] of Object.entries(raw)) {
    const n = clampCount(value)
    if (n > 0) out[name] = n
  }
  return out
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
    altCount: Number.isInteger(altCount) && altCount >= 1 && altCount <= 5 ? altCount : 5,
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
        thresholds: state.thresholds,
      })
    )
  } catch {
    // 隐私模式、配额满等情况下静默失败，不能让页面白屏
  }
}
