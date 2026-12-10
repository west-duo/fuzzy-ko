// 엔진 하나 × 코퍼스 하나 — 따로 뜬 프로세스에서 잰다(앞 엔진의 쓰레기가 메모리 값을 흐리지 않게). node --expose-gc perf1.mjs <엔진> <코퍼스>
import { corpora } from './corpus.mjs'
import { engines } from './adapters.mjs'

const [e, c] = process.argv.slice(2)
const queries = ['카오스', '카오스 오브', 'ㅋㅇㅅ', '카오스오부', 'chaos orv', 'divne', '피해 증가', '생명력 재생', 'ㅍㅎ ㅈㄱ', '최대 생명력', '화염 저항', 'crit',
  '치명타 확률|치명타 피해', '감전, 점화', '공격 속도', '마나 회복', '에너지 보호막', '오', '생명력 재샹', '에너지 보호막 최대치']
const items = corpora[c]
for (const k of Object.keys(corpora)) if (k !== c) delete corpora[k]
const gc = () => { globalThis.gc(); globalThis.gc() }
gc()
const before = process.memoryUsage().heapUsed
const t0 = performance.now()
const search = engines[e].build(items)
const buildMs = performance.now() - t0
for (const q of queries) search(q) // 예열 — 지연 캐시(자모)까지 채운다
gc()
const heapMB = (process.memoryUsage().heapUsed - before) / 1048576
const times = []
for (let r = 0; r < 5; r++) for (const q of queries) { const t = performance.now(); search(q); times.push(performance.now() - t) }
times.sort((a, b) => a - b)
const pick = (p) => +times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(2)
const slow = {}
for (const q of queries) { const t = performance.now(); search(q); slow[q] = +(performance.now() - t).toFixed(1) }
console.log(JSON.stringify({ e, c, items: items.length, buildMs: +buildMs.toFixed(1), heapMB: +heapMB.toFixed(2), p50: pick(0.5), p95: pick(0.95), max: +times.at(-1).toFixed(2), slow }))
