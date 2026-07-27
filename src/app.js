import { FURNITURE, SEEDS } from './data.js'

const worker = new Worker(
  URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' }))
)

document.getElementById('app').textContent =
  `${FURNITURE.length} 件家具 / ${SEEDS.length} 个种子 — 界面待实现`
window.__worker = worker
