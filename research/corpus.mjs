// 비교용 코퍼스 — 모두 게임 데이터(poe-game-data 사전 · 오버레이 속성 자료)에서 그대로 읽는다. 손으로 쓴 게임 문구 없음.
import fs from 'node:fs'
const G = 'D:/github/poe-game-data'
const O = 'D:/github/poe-loot-overlay/.claude/worktrees/wonderful-darwin-7929a4/src/shared/data'
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

function names(game) {
  const seen = new Set()
  const out = []
  for (const f of ['currency', 'uniques', 'items']) {
    for (const [ko, raw] of Object.entries(read(`${G}/${game}/dict/${f}.json`))) {
      if (seen.has(ko)) continue
      seen.add(ko)
      out.push({ id: `${game}:${f}:${out.length}`, name: ko, en: Array.isArray(raw) ? raw[0] : String(raw), effects: [], src: f })
    }
  }
  return out
}

function affixes(game) {
  if (game === 'poe1') {
    return read(`${O}/poe1-map-affixes.json`).affixes.map((a, i) => ({ id: 'm1:' + i, name: a.name, en: a.en, effects: a.effects['전체'] ?? [], src: 'map' }))
  }
  const w = read(`${O}/poe2-map-affixes.json`).affixes.map((a, i) => ({ id: 'w:' + i, name: a.name, en: a.en, effects: a.effects['상위'] ?? Object.values(a.effects)[0] ?? [], src: 'waystone' }))
  const t = read(`${O}/poe2-tablet-affixes.json`).affixes.map((a, i) => ({ id: 't:' + i, name: a.name ?? a.effects[0] ?? '', en: a.en ?? '', effects: a.name ? a.effects : a.effects.slice(1), src: 'tablet' }))
  return [...w, ...t]
}

/** PoE2 능력치 문구 1만 4천여 줄 — 성능 측정용(북마크 아틀라스 속성 목록 규모). */
function stats(game) {
  return Object.entries(read(`${G}/${game}/dict/stats.json`)).map(([ko, en], i) => ({ id: 's:' + i, name: ko, en: String(en), effects: [], src: 'stat' }))
}

export const corpora = {
  n1: names('poe1'), n2: names('poe2'), a1: affixes('poe1'), a2: affixes('poe2'), s2: stats('poe2'),
}
