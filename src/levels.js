export const ATTRS = ['华丽', '简约', '精致', '粗狂', '人气', '禅意']

export const DEFAULT_THRESHOLDS = { 2: 10, 3: 50, 4: 100, 5: 200 }

export function levelToThreshold(level, thresholds = DEFAULT_THRESHOLDS) {
  if (level <= 1) return -Infinity
  return thresholds[level]
}

export function valueToLevel(value, thresholds = DEFAULT_THRESHOLDS) {
  let level = 1
  for (const l of [2, 3, 4, 5]) {
    if (value >= thresholds[l]) level = l
  }
  return level
}
