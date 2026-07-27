import { solve } from './solver.js'

self.onmessage = (e) => {
  const { id, payload } = e.data
  try {
    self.postMessage({ id, ok: true, plans: solve(payload) })
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) })
  }
}
