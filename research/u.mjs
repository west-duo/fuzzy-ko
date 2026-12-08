// 통합안(U) — 두 갈래의 장점을 합친 후보. 의존성 없음.
//
// L(레벤슈타인·초성) 갈래의 단계식 점수를 뼈대로 쓰고, F(Fuse) 갈래에서 이것을 가져왔다:
//   - 낱말을 넘는 오타 보정(붙여 쓴 「카오스오부」, 긴 영문 오타) → 자모 단위 근사 부분일치(Myers 비트 병렬, 오차 1~2)
//   - 오타로만 맞은 줄은 정확 일치 아래, 덩어리마다 20개까지(F 의 「부분일치 먼저 · 오타 보정 20개」)
//   - 같은 점수면 짧은 이름 먼저 · 특수문자(' - . _) 무시
// 그리고 전각 → 반각·`~` 접두사 무시·낱말 첫머리 가산·덩어리별 결과 번갈아 놓기를 더했다.
//
// 단계(조각 하나 × 칸 하나): 숫자 같은 값 80 → 붙여 쓴 전체 100 · 앞 90 · 낱말 첫머리 85 · 가운데 80
//   → 초성·글자 건너뜀 65 − 건너뛴 수 → 오타(자모·글자 근사) 1개 40 · 2개 30 (영문 3글자는 낱말 하나와 오타 1개 35).
// 조각은 모두 어딘가 맞아야 하고(AND, 칸이 달라도 됨), 쉼표·`|` 덩어리는 「또는」.
//
// 검색(search)은 점수만 계산하고, 강조 범위는 화면에 그릴 줄에만 highlight() 로 따로 구한다(할당을 줄인다).

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const FINALS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ' // 0번은 받침 없음
const IC = [...INITIALS].map((c) => c.charCodeAt(0))
const MC = [...MEDIALS].map((c) => c.charCodeAt(0))
const FC = [...FINALS].map((c) => c.charCodeAt(0))

export const SEPARATOR = /[|,]/
const STRIP = /['’\-._]/g
// NFKC 를 쓰지 않는다 — 호환 자모(ㅋ U+314B)를 조합용 자모(U+110F)로 바꿔 초성 검색이 모두 깨진다(2026-12-08 실측).
// 전각 영숫자·기호(FF01–FF5E)와 전각 공백만 반각으로 옮긴다.
const FULLWIDTH = /[！-～　]/g
const halfwidth = (ch) => ch === '　' ? ' ' : String.fromCharCode(ch.charCodeAt(0) - 0xfee0)

export function normalize(value) {
  return String(value ?? '').normalize('NFC').replace(FULLWIDTH, halfwidth).toLowerCase().replace(STRIP, '').replace(/\s+/g, ' ').trim()
}

const initialCode = (code) => { const i = code - 0xac00; return i >= 0 && i < 11172 ? IC[(i / 588) | 0] : code }

/** 글자 → 자모 코드(호환 자모)와 각 자모가 온 글자 위치. 한글이 아니면 글자 코드 그대로. */
function jamo(text) {
  const codes = []
  const from = []
  for (let k = 0; k < text.length; k++) {
    const c = text.charCodeAt(k)
    const i = c - 0xac00
    if (i >= 0 && i < 11172) {
      codes.push(IC[(i / 588) | 0], MC[((i % 588) / 28) | 0]); from.push(k, k)
      if (i % 28) { codes.push(FC[i % 28]); from.push(k) }
    } else { codes.push(c); from.push(k) }
  }
  return { codes: Uint16Array.from(codes), from: Uint16Array.from(from) }
}

/** 칸 하나를 미리 펴 둔다. compact = 공백을 뺀 글, map = compact 위치 → text 위치. 자모는 오타 단계에서 처음 쓸 때 만든다. */
export function prepareField(raw) {
  const text = normalize(raw)
  const compact = text.replace(/ /g, '')
  const map = new Uint16Array(compact.length)
  for (let i = 0, j = 0; i < text.length; i++) if (text[i] !== ' ') map[j++] = i
  return { text, compact, map, hangul: /[가-힣]/.test(compact), latin: /[a-z]/.test(compact) }
}

const OPTIONS = { hangulTypo: [4, 10], latinTypo: [4, 8] } // [오차 1을 허용하는 길이, 2를 허용하는 길이] — 한글은 자모 수

/** 조각을 한 번만 편다(검색어마다). */
export function prepareToken(t) {
  const num = /^\d+(?:\.\d+)?%?$/.test(t)
  const hasDigit = /\d/.test(t)
  const hangul = /[가-힣]/.test(t)
  const initials = /[ㄱ-ㅣ]/.test(t) // 초성·자모가 든 조각 — 오타 단계를 쓰지 않는다(초성 단계가 맡는다)
  const codes = []
  for (let i = 0; i < t.length; i++) codes.push(t.charCodeAt(i))
  // 영문 3글자 이하는 글자 건너뜀을 쓰지 않는다 — 「orb」가 o…r…b 로 수백 줄에 걸렸다(258건 → 부분일치만)
  const tok = { t, codes, num, hasDigit, hangul, skip: hangul || initials || t.length >= 4, word3: !hangul && t.length === 3, k: 0, peq: null, m: 0 }
  if (num || hasDigit || initials) { tok.word3 = false; return tok }
  if (tok.word3) return tok
  const pat = hangul ? jamo(t).codes : Uint16Array.from(codes)
  const [one, two] = hangul ? OPTIONS.hangulTypo : OPTIONS.latinTypo
  tok.k = pat.length >= two ? 2 : pat.length >= one ? 1 : 0
  if (tok.k && pat.length <= 30) {
    tok.m = pat.length
    tok.peq = new Map()
    for (let i = 0; i < pat.length; i++) tok.peq.set(pat[i], (tok.peq.get(pat[i]) ?? 0) | (1 << i))
  } else tok.k = 0
  return tok
}

/**
 * Myers 비트 병렬 근사 부분일치 — 가장 작은 편집 거리와 끝 글자 위치. 한글 글자는 그 자리에서 자모 2~3개로 펴서 먹인다
 * (자모 배열을 만들어 두지 않는다 — 1만 4천 줄 색인에서 메모리 대부분이 그 캐시였다).
 */
function approx(tok, compact) {
  const { m, peq, k } = tok
  const mask = m === 31 ? 0x7fffffff : (1 << m) - 1
  const last = 1 << (m - 1)
  let pv = mask, mv = 0, score = m, bestDist = k + 1, bestEnd = -1
  const units = [0, 0, 0]
  for (let ci = 0; ci < compact.length; ci++) {
    const c = compact.charCodeAt(ci)
    const h = c - 0xac00
    let nu = 1
    if (h >= 0 && h < 11172) { units[0] = IC[(h / 588) | 0]; units[1] = MC[((h % 588) / 28) | 0]; nu = 2; if (h % 28) { units[2] = FC[h % 28]; nu = 3 } } else units[0] = c
    for (let u = 0; u < nu; u++) {
    const eq = peq.get(units[u]) ?? 0
    const xv = eq | mv
    const xh = ((((eq & pv) + pv) & mask) ^ pv) | eq
    let ph = (mv | ~(xh | pv)) & mask
    let mh = pv & xh
    if (ph & last) score++
    else if (mh & last) score--
    ph = (ph << 1) & mask
    mh = (mh << 1) & mask
    pv = (mh | ~(xv | ph)) & mask
    mv = ph & xv
    if (score < bestDist) { bestDist = score; bestEnd = ci; if (!score) return { dist: 0, end: ci } }
    }
  }
  return bestEnd < 0 ? null : { dist: bestDist, end: bestEnd }
}

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

/**
 * 조각 하나가 칸 하나에 맞는 정도. 맞지 않으면 0. ranges 배열을 주면 강조 범위([시작, 끝) — text 위치)를 채운다.
 */
export function scoreToken(tok, field, ranges = null) {
  const { text, compact, map } = field
  if (!text) return 0
  if (tok.num) {
    let hit = 0
    for (const m of text.matchAll(/\d+(?:\.\d+)?%?/g)) {
      if (m[0] === tok.t || m[0] === tok.t + '%') { hit = 80; if (!ranges) break; ranges.push([m.index, m.index + m[0].length]) }
    }
    return hit
  }
  const t = tok.t
  const direct = compact.indexOf(t)
  if (direct >= 0) {
    let score = compact === t ? 100 : direct === 0 ? 90 : 80
    if (score === 80) {
      for (let at = direct; at >= 0; at = compact.indexOf(t, at + 1)) {
        const p = map[at]
        if (p === 0 || text.charCodeAt(p - 1) === 32) { score = 85; break }
      }
    }
    ranges?.push([map[direct], map[direct + t.length - 1] + 1])
    return score
  }
  if (tok.hasDigit) return 0
  // 초성·글자 건너뜀 — 조각 글자가 순서대로, 시작 뒤 (조각 길이 + 8) 글자 안에 있어야 한다
  const codes = tok.skip ? tok.codes : []
  const n = codes.length
  let best = 0
  let bestIdx = null
  for (let start = 0; n && start <= compact.length - n; start++) {
    const c0 = compact.charCodeAt(start)
    if (codes[0] !== c0 && codes[0] !== initialCode(c0)) continue
    let got = 1
    let lastAt = start
    const idx = ranges ? [start] : null
    const end = Math.min(compact.length, start + n + 8)
    for (let i = start + 1; got < n && i < end; i++) {
      const c = compact.charCodeAt(i)
      if (codes[got] === c || codes[got] === initialCode(c)) { got++; lastAt = i; idx?.push(i) }
    }
    if (got !== n) continue
    const score = 65 - (lastAt - start + 1 - n)
    if (score <= best) continue
    best = score
    bestIdx = idx
    if (score === 65) break
  }
  if (best) { if (ranges) for (const i of bestIdx) ranges.push([map[i], map[i] + 1]); return best }
  // 오타 — 영문 3글자는 낱말 하나와 오차 1, 그 밖은 자모(한글)·글자 근사 부분일치
  if (tok.word3) {
    for (const w of text.matchAll(/\S+/g)) {
      if (Math.abs(w[0].length - 3) <= 1 && editDistance(t, w[0]) <= 1) { ranges?.push([w.index, w.index + w[0].length]); return 35 }
    }
    return 0
  }
  if (!tok.k || (tok.hangul ? !field.hangul : !field.latin)) return 0
  const hit = approx(tok, compact)
  if (!hit) return 0
  if (ranges) { const e = hit.end; ranges.push([map[Math.max(0, e - t.length + 1)], map[e] + 1]) }
  return hit.dist === 1 ? 40 : 30
}

/** 검색어 → 「또는」 덩어리마다 조각. */
export function parseQuery(query) {
  return String(query ?? '').split(SEPARATOR)
    .map((part) => normalize(part).split(' ').map((t) => t.replace(/^~+/, '')).filter(Boolean))
    .filter((tokens) => tokens.length)
}

const TYPO_MAX = 40 + 8 // 오타 단계 최고 점수(이름 칸 가산 포함) — 이 이하인 조각이 하나라도 있으면 「오타로 맞은 줄」

/**
 * 색인 — items 와 칸 뽑는 함수(fields), 앞쪽 몇 칸이 이름인지(primary)를 받는다.
 * search(query, { limit, typoLimit, typoBelow }) → [{ item, score, index, typo, alt }]
 *   - 덩어리(쉼표·|) 안: 점수 높은 순 · 같으면 이름 짧은 순 · 같으면 원래 순서
 *   - 덩어리 사이: 각 덩어리의 1위, 2위 … 를 번갈아 놓는다(한 덩어리가 다른 덩어리를 묻지 않게). 두 덩어리에 걸린 줄은 처음 나온 자리에 한 번만
 *   - 오타로만 맞은 줄은 정확·초성 일치 뒤에, 그 덩어리의 정확 일치가 typoBelow(기본 10)개 미만일 때 typoLimit(기본 20)개까지만
 *     (이미 많이 찾았으면 오타 후보는 소음이다 — 「omen」→ Garment)
 */
export function createIndex(items, { fields, primary = 1 } = {}) {
  const prepared = items.map((item) => fields(item).map(prepareField))
  return {
    search(query, { limit = Infinity, typoLimit = 20, typoBelow = 10 } = {}) {
      const alts = parseQuery(query).map((tokens) => tokens.map(prepareToken))
      if (!alts.length) return []
      const groups = alts.map(() => ({ exact: [], typo: [] }))
      for (let index = 0; index < prepared.length; index++) {
        const pf = prepared[index]
        for (let a = 0; a < alts.length; a++) {
          let total = 0
          let typo = false
          for (const tok of alts[a]) {
            let s = 0
            for (let f = 0; f < pf.length; f++) {
              const v = scoreToken(tok, pf[f])
              if (v) s = Math.max(s, f < primary ? v + 8 : v)
            }
            if (!s) { total = -1; break }
            if (s <= TYPO_MAX) typo = true
            total += s
          }
          if (total >= 0) (typo ? groups[a].typo : groups[a].exact).push({ item: items[index], index, len: pf[0]?.text.length ?? 0, score: total, typo, alt: a })
        }
      }
      const order = (a, b) => b.score - a.score || a.len - b.len || a.index - b.index
      const seen = new Set()
      const interleave = (lists) => {
        const out = []
        for (let i = 0; lists.some((l) => i < l.length); i++) {
          for (const l of lists) if (i < l.length && !seen.has(l[i].index)) { seen.add(l[i].index); out.push(l[i]) }
        }
        return out
      }
      const exact = interleave(groups.map((g) => g.exact.sort(order)))
      const typo = interleave(groups.map((g) => g.exact.length < typoBelow ? g.typo.sort(order).slice(0, typoLimit) : []))
      return [...exact, ...typo].slice(0, limit)
    },
  }
}

/** 화면에 그릴 줄 하나의 강조 조각 — [{ text, match }]. 원문(정규화 전) 위치와 어긋나지 않게 NFC 만 거친 글에 쓴다. */
export function highlight(text, query) {
  const field = prepareField(text)
  const ranges = []
  for (const tokens of parseQuery(query)) for (const t of tokens) scoreToken(prepareToken(t), field, ranges)
  ranges.sort((a, b) => a[0] - b[0])
  const parts = []
  let end = 0
  for (const [from, to] of ranges) {
    if (to <= end) continue
    if (from > end) parts.push({ text: field.text.slice(end, from), match: false })
    parts.push({ text: field.text.slice(Math.max(end, from), to), match: true })
    end = to
  }
  if (end < field.text.length) parts.push({ text: field.text.slice(end), match: false })
  return parts
}
