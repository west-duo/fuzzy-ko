// 앱마다 지금 매처 → 통합안으로 바꿀 때 바뀌는 결과 목록(상위 5개 기준) → diff.json
import fs from 'node:fs'
import { corpora } from './corpus.mjs'
import { engines } from './adapters.mjs'
import { cases, realQueries } from './cases.mjs'

// 앱 → 지금 엔진 · 대표 코퍼스 · 입력 묶음
const apps = [
  { app: 'exile.kr · seominugi-com 시세/스태시', from: 'F', c: 'n2', queries: [...realQueries.n2, ...cases.filter((x) => x.c === 'n2').map((x) => x.q)] },
  { app: '미러 아틀라스 보관함 팔레트(PoE2)', from: 'L', c: 'a2', queries: cases.filter((x) => x.c === 'a2').map((x) => x.q) },
  { app: '미러 아틀라스 지도 속성(PoE1)', from: 'L', c: 'a1', queries: cases.filter((x) => x.c === 'a1').map((x) => x.q) },
  { app: '북마크 아틀라스 고유·목록(이름)', from: 'L', c: 'n1', queries: cases.filter((x) => x.c === 'n1').map((x) => x.q) },
  { app: '필터 아틀라스 아이템 고르기', from: 'S', c: 'n1', queries: cases.filter((x) => x.c === 'n1').map((x) => x.q) },
]
const out = []
for (const a of apps) {
  const before = engines[a.from].build(corpora[a.c])
  const after = engines.U.build(corpora[a.c])
  const rows = []
  for (const q of [...new Set(a.queries)]) {
    const b = before(q).map((it) => it.name)
    const u = after(q).map((it) => it.name)
    const b5 = b.slice(0, 5), u5 = u.slice(0, 5)
    const same = b5.length === u5.length && b5.every((n, i) => n === u5[i])
    if (!same) rows.push({ q, before: { count: b.length, top: b5 }, after: { count: u.length, top: u5 }, top1Changed: b5[0] !== u5[0] })
  }
  out.push({ app: a.app, from: a.from, total: new Set(a.queries).size, changed: rows.length, top1Changed: rows.filter((r) => r.top1Changed).length, rows })
  console.log(a.app, `${rows.length}/${new Set(a.queries).size} 바뀜 · 1위 바뀜 ${rows.filter((r) => r.top1Changed).length}`)
}
fs.writeFileSync(new URL('./diff.json', import.meta.url), JSON.stringify(out, null, 1))
