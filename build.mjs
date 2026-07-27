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
<div id="app"></div>
<script>${appSrc}</script>
</body>
</html>
`

fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/index.html', html)
const kb = (n) => (n / 1024).toFixed(0) + 'KB'
console.log(`worker ${kb(workerSrc.length)} | app ${kb(appSrc.length)} | dist/index.html ${kb(html.length)}`)
