import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ATTRS = ['华丽', '简约', '精致', '粗狂', '人气', '禅意']

export function generate() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw.json'), 'utf8')).data
  const seedRows = JSON.parse(fs.readFileSync(path.join(ROOT, '1.json'), 'utf8')).data[0].json_array

  // 按属性值去重会丢家具（石灯/荷盆属性相同但是两件），这里逐条保留，只做重名校验
  const names = raw.map((r) => r['0'])
  if (new Set(names).size !== names.length) throw new Error('raw.json 存在重名家具')

  const furniture = raw.map((r) => {
    const f = {
      name: r['0'],
      level: Number(String(r['1']).replace('级', '')),
      category: r['2'],
      风水: r['风水'] ?? 0,
    }
    for (const a of ATTRS) f[a] = r[a] ?? 0
    if (!Number.isInteger(f.level)) throw new Error(`家具 ${f.name} 等级解析失败: ${r['1']}`)
    return f
  })

  // 界面上的「不做这些等级」复选框据此渲染，不写死 1~4
  const levels = [...new Set(furniture.map((f) => f.level))].sort((a, b) => a - b)

  const seeds = seedRows.map((row) => ({ name: row[0], need: row.slice(1).map(Number) }))
  for (const s of seeds) {
    if (s.need.length !== 6 || s.need.some((n) => !Number.isInteger(n))) {
      throw new Error(`种子 ${s.name} 需求解析失败`)
    }
  }

  const body =
    '// 本文件由 build/gen-data.mjs 生成，不要手工编辑\n' +
    `export const FURNITURE = ${JSON.stringify(furniture, null, 2)}\n\n` +
    `export const FURNITURE_LEVELS = ${JSON.stringify(levels)}\n\n` +
    `export const SEEDS = ${JSON.stringify(seeds, null, 2)}\n`
  fs.writeFileSync(path.join(ROOT, 'src/data.js'), body)
  return { furniture: furniture.length, seeds: seeds.length }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = generate()
  console.log(`生成 src/data.js: ${r.furniture} 件家具, ${r.seeds} 个种子`)
}
