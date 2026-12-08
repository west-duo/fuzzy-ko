// 같은 입력으로 네 엔진의 결과·순위를 나란히 뽑는다 → results.json
import fs from 'node:fs'
import { corpora } from './corpus.mjs'
import { engines } from './adapters.mjs'
import { cases, realQueries } from './cases.mjs'

const out = { corpora: {}, cases: [], real: [], summary: {} }
for (const [key, items] of Object.entries(corpora)) out.corpora[key] = items.length

// 1) 정답 이름이 코퍼스에 그대로 있는지(손 번역 방지)
const missing = []
for (const cs of cases) for (const name of [...cs.want, ...(cs.not ?? [])]) {
  if (!corpora[cs.c].some((it) => it.name === name)) missing.push(`${cs.c}: ${name}`)
}
if (missing.length) { console.error('코퍼스에 없는 정답 이름:', missing); process.exit(1) }

const searchers = {}
for (const c of ['n1', 'n2', 'a1', 'a2']) {
  searchers[c] = {}
  for (const [e, eng] of Object.entries(engines)) searchers[c][e] = eng.build(corpora[c])
}

for (const cs of cases) {
  const row = { ...cs, engines: {} }
  for (const e of Object.keys(engines)) {
    const res = searchers[cs.c][e](cs.q)
    const names = res.map((it) => it.name)
    const ranks = cs.want.map((w) => { const i = names.indexOf(w); return i < 0 ? null : i + 1 })
    let pass = ranks.every((r) => r !== null && r <= cs.k)
    if (cs.not) pass = pass && cs.not.every((n) => !names.includes(n))
    if (cs.maxCount !== undefined) pass = pass && names.length <= cs.maxCount
    row.engines[e] = { pass, ranks, count: names.length, top: names.slice(0, 5) }
  }
  out.cases.push(row)
}

for (const [c, qs] of Object.entries(realQueries)) {
  for (const q of qs) {
    const row = { c, q, engines: {} }
    for (const e of Object.keys(engines)) {
      const names = searchers[c][e](q).map((it) => it.name)
      row.engines[e] = { count: names.length, top: names.slice(0, 5) }
    }
    out.real.push(row)
  }
}

for (const e of Object.keys(engines)) {
  const byKind = {}
  for (const r of out.cases) {
    byKind[r.kind] ??= [0, 0]
    byKind[r.kind][1]++
    if (r.engines[e].pass) byKind[r.kind][0]++
  }
  out.summary[e] = { label: engines[e].label, pass: out.cases.filter((r) => r.engines[e].pass).length, total: out.cases.length, byKind }
}

fs.writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(out, null, 1))
for (const [e, s] of Object.entries(out.summary)) console.log(e, s.pass + '/' + s.total, JSON.stringify(s.byKind))
console.log('\n실패 사례:')
for (const r of out.cases) {
  const fails = Object.entries(r.engines).filter(([, v]) => !v.pass).map(([e, v]) => `${e}(${v.ranks.map((x) => x ?? '×').join(',')}|${v.count}건)`)
  if (fails.length) console.log(`[${r.c} ${r.kind}] ${r.q} → ${fails.join(' ')}`)
}
