import fs from 'node:fs'
import esbuild from 'esbuild'
import { generate } from './build/gen-data.mjs'

const stat = generate()
console.log(`生成 src/data.js: ${stat.furniture} 件家具, ${stat.seeds} 个种子`)

async function bundle(entry, define = {}) {
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
    charset: 'utf8',
    define,
  })
  return result.outputFiles[0].text
}

const workerSrc = await bundle('src/worker.js')
const appSrc = await bundle('src/app.js', { __WORKER_SRC__: JSON.stringify(workerSrc) })
const css = fs.readFileSync('src/styles.css', 'utf8')

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>家园家具规划器</title>
<style>${css}</style>
</head>
<body>
<div id="app">
  <section id="left">
    <header>
      <h2>我的家具</h2>
      <input id="search" type="search" placeholder="搜索家具名" autocomplete="off">
      <button type="button" id="clear-owned">清空</button>
    </header>
    <div id="furniture"></div>
  </section>
  <section id="right">
    <header><h2>要种什么</h2></header>
    <div id="seeds"></div>
    <div id="controls">
      <label><input type="radio" name="mode" value="minBuy"> 补件最少</label>
      <label><input type="radio" name="mode" value="minBuyThenTotal"> 补件最少，其次总件数最少</label>
      <label><input type="radio" name="mode" value="minLevel"> 补的家具总等级最低</label>
      <label><input type="radio" name="mode" value="maxItems"> 尽量摆满（9 装饰 + 6 设施，每件属性可以低一些）</label>
      <div id="ban-levels"></div>
      <label class="alt">备选方案 <input type="number" id="alt-count" min="1" max="20" step="1"> 套</label>
      <details id="advanced">
        <summary>高级设置：等级阈值</summary>
        <p class="note">默认 10/50/100/200，来自实测反推。严格可行区间分别是 1~10、46~50、91~100、171~200。</p>
        <label>2 级 <input type="number" class="th" data-level="2" step="1"></label>
        <label>3 级 <input type="number" class="th" data-level="3" step="1"></label>
        <label>4 级 <input type="number" class="th" data-level="4" step="1"></label>
        <label>5 级 <input type="number" class="th" data-level="5" step="1"></label>
        <button type="button" id="reset-thresholds">恢复默认</button>
      </details>
    </div>
    <div id="result"></div>
  </section>
</div>
<script>${appSrc}</script>
</body>
</html>
`

fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/index.html', html)
const kb = (n) => (n / 1024).toFixed(0) + 'KB'
console.log(`worker ${kb(workerSrc.length)} | app ${kb(appSrc.length)} | dist/index.html ${kb(html.length)}`)
