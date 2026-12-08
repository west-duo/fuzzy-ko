// 네 엔진을 같은 모양(items → search(query) → 정렬된 item 배열)으로 감싼다.
import * as F from './engines/f-src.mjs'
import * as L from './engines/l-src.mjs'
import * as S from './engines/s-src.mjs'
import * as U from './engines/u.mjs'

export const engines = {
  F: {
    label: 'Fuse 계열 (seominugi-com · exile.kr)',
    build(items) {
      const recs = items.map((it) => ({ id: it.id, enName: it.en ?? '', koName: it.name, altName: it.effects.length ? it.effects.join(' / ') : null, it }))
      const index = F.createSearchIndex(recs)
      return (q) => F.multiTermSearch(recs, q, index).map((r) => r.it)
    },
  },
  L: {
    label: '레벤슈타인·초성 계열 (미러 아틀라스 · 북마크 아틀라스)',
    build(items) {
      return (q) => {
        const alts = L.fuzzyAlternatives(q)
        if (!alts.length) return []
        return items.map((it, i) => ({ it, i, s: L.fuzzyBestScore(alts, [it.name, it.en, ...it.effects], 2) }))
          .filter((r) => r.s >= 0).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.it)
      }
    },
  },
  S: {
    label: '부분수열 밀도 계열 (필터 아틀라스)',
    build(items) {
      const norm = items.map((it) => [it.name, it.en, ...it.effects].map(S.normalizeText))
      return (q) => {
        const nq = S.normalizeText(q)
        if (!nq) return []
        return items.map((it, i) => ({ it, i, s: Math.max(0, ...norm[i].map((t) => S.evaluateFuzzyMatch(nq, t))) }))
          .filter((r) => r.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.it)
      }
    },
  },
  U: {
    label: '통합안 (후보)',
    build(items) {
      const index = U.createIndex(items, { fields: (it) => [it.name, it.en, ...it.effects], primary: 2 })
      return (q) => index.search(q).map((r) => r.item)
    },
  },
}
