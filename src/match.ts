// 조각(띄어 쓴 낱말) 하나가 칸 하나에 맞는 정도를 매긴다.
//
// 단계 — 먼저 맞는 단계의 점수를 쓴다.
//   숫자          같은 값만 80 (「50」은 50·50% 에만, 150 에는 안 맞는다)
//   바로 포함     띄어쓰기를 무시하고 전체 100 · 앞 90 · 낱말 첫머리 85 · 가운데 80
//   초성·건너뜀   글자가 순서대로, 시작 뒤 (조각 길이 + 8) 글자 안에 — 65 − 건너뛴 글자 수
//   오타          한글은 자모, 그 밖은 글자 단위 근사 부분일치(Myers 비트 병렬) — 1개 40 · 2개 30
//                 영문 3글자는 낱말 하나와 편집 거리 1 이하일 때 35

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const FINALS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ' // 0번은 받침 없음
const IC = Array.from(INITIALS, (c) => c.charCodeAt(0))
const MC = Array.from(MEDIALS, (c) => c.charCodeAt(0))
const FC = Array.from(FINALS, (c) => c.charCodeAt(0))
const SYLLABLES = 11172

/** [오차 1을 허용하는 길이, 오차 2를 허용하는 길이] — 한글은 자모 수, 그 밖은 글자 수 */
const HANGUL_TYPO: readonly [number, number] = [4, 10]
const LATIN_TYPO: readonly [number, number] = [4, 8]
const MAX_PATTERN = 30
const SKIP_WINDOW = 8

export const SCORE = { exact: 100, prefix: 90, wordStart: 85, contains: 80, number: 80, skip: 65, typo1: 40, typo2: 30, word3: 35 } as const

export interface Field {
  /** 정규화한 글 */
  text: string
  /** 공백을 뺀 글 */
  compact: string
  /** compact 위치 → text 위치 */
  map: Uint16Array | Uint32Array
  hangul: boolean
  latin: boolean
}

export interface Token {
  t: string
  codes: number[]
  num: boolean
  hasDigit: boolean
  hangul: boolean
  /** 초성·글자 건너뜀 단계를 쓰는가 */
  skip: boolean
  /** 영문 3글자 — 낱말 단위 오타만 본다 */
  word3: boolean
  /** 허용 오차(0이면 오타 단계 없음) */
  k: number
  peq: Map<number, number> | null
  m: number
}

const HANGUL = /[가-힣]/
const LATIN = /[a-z]/
const JAMO = /[ㄱ-ㅣ]/
const NUMBER = /^-?\d+(?:\.\d+)?%?$/
const NUMBERS = /(?<!\d)-?\d+(?:\.\d+)?%?/g

function initialCode(code: number): number {
  const i = code - 0xac00
  return i >= 0 && i < SYLLABLES ? (IC[(i / 588) | 0] as number) : code
}

/** 한글 글자 하나를 자모 2~3개로 편다. 한글이 아니면 그대로 한 개. 반환값은 채운 개수. */
function units(code: number, out: number[]): number {
  const h = code - 0xac00
  if (h < 0 || h >= SYLLABLES) { out[0] = code; return 1 }
  out[0] = IC[(h / 588) | 0] as number
  out[1] = MC[((h % 588) / 28) | 0] as number
  if (h % 28) { out[2] = FC[h % 28] as number; return 3 }
  return 2
}

/** 정규화한 글 하나를 칸으로 편다. */
export function prepareField(text: string): Field {
  const compact = text.replace(/ /g, '')
  const map = text.length < 0x10000 ? new Uint16Array(compact.length) : new Uint32Array(compact.length)
  for (let i = 0, j = 0; i < text.length; i++) if (text.charCodeAt(i) !== 32) map[j++] = i
  return { text, compact, map, hangul: HANGUL.test(compact), latin: LATIN.test(compact) }
}

/** 정규화한 조각 하나를 편다(검색어마다 한 번). */
export function prepareToken(t: string): Token {
  const num = NUMBER.test(t)
  const hasDigit = /\d/.test(t)
  const hangul = HANGUL.test(t)
  // 초성·자모가 든 조각은 오타 단계를 쓰지 않는다 — 초성 단계가 맡는다.
  const jamo = JAMO.test(t)
  const codes: number[] = []
  for (let i = 0; i < t.length; i++) codes.push(t.charCodeAt(i))
  // 영문 3글자 이하는 글자 건너뜀을 쓰지 않는다 — 「orb」가 o…r…b 로 수백 줄에 걸렸다.
  const tok: Token = { t, codes, num, hasDigit, hangul, skip: hangul || jamo || t.length >= 4, word3: !hangul && t.length === 3, k: 0, peq: null, m: 0 }
  if (num || hasDigit || jamo) { tok.word3 = false; return tok }
  if (tok.word3) return tok
  const pat: number[] = []
  if (hangul) { const u = [0, 0, 0]; for (const c of codes) { const n = units(c, u); for (let i = 0; i < n; i++) pat.push(u[i] as number) } } else pat.push(...codes)
  const [one, two] = hangul ? HANGUL_TYPO : LATIN_TYPO
  const k = pat.length >= two ? 2 : pat.length >= one ? 1 : 0
  if (!k || pat.length > MAX_PATTERN) return tok
  const peq = new Map<number, number>()
  for (let i = 0; i < pat.length; i++) peq.set(pat[i] as number, (peq.get(pat[i] as number) ?? 0) | (1 << i))
  tok.k = k
  tok.m = pat.length
  tok.peq = peq
  return tok
}

/**
 * Myers 비트 병렬 근사 부분일치 — 가장 작은 편집 거리와 그 끝 글자(compact 위치).
 * 한글은 그 자리에서 자모로 펴서 먹인다(자모 배열을 미리 만들어 두면 큰 색인에서 메모리 대부분을 차지한다).
 */
function approx(tok: Token, compact: string): { dist: number; end: number } | null {
  const { m, k } = tok
  const peq = tok.peq as Map<number, number>
  const mask = (1 << m) - 1
  const last = 1 << (m - 1)
  let pv = mask
  let mv = 0
  let score = m
  let bestDist = k + 1
  let bestEnd = -1
  const u = [0, 0, 0]
  for (let ci = 0; ci < compact.length; ci++) {
    const n = units(compact.charCodeAt(ci), u)
    for (let x = 0; x < n; x++) {
      const eq = peq.get(u[x] as number) ?? 0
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
      if (score < bestDist) {
        bestDist = score
        bestEnd = ci
        if (!score) return { dist: 0, end: ci }
      }
    }
  }
  return bestEnd < 0 ? null : { dist: bestDist, end: bestEnd }
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] as number
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j] as number
      row[j] = Math.min(tmp + 1, (row[j - 1] as number) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length] as number
}

/** 강조 범위 — 정규화한 글(Field.text) 위치, [시작, 끝) */
export type Range = [number, number]

/**
 * 조각 하나가 칸 하나에 맞는 정도. 맞지 않으면 0.
 * ranges 를 주면 맞은 자리(Field.text 위치)를 채운다 — 검색할 때는 주지 않아 할당을 줄인다.
 */
export function scoreToken(tok: Token, field: Field, ranges: Range[] | null = null): number {
  const { text, compact, map } = field
  if (!text) return 0
  if (tok.num) {
    let hit = 0
    for (const m of text.matchAll(NUMBERS)) {
      if (m[0] === tok.t || m[0] === tok.t + '%') {
        hit = SCORE.number
        if (!ranges) break
        ranges.push([m.index as number, (m.index as number) + m[0].length])
      }
    }
    return hit
  }
  const t = tok.t
  const direct = compact.indexOf(t)
  if (direct >= 0) {
    let score: number = compact === t ? SCORE.exact : direct === 0 ? SCORE.prefix : SCORE.contains
    if (score === SCORE.contains) {
      for (let at = direct; at >= 0; at = compact.indexOf(t, at + 1)) {
        const p = map[at] as number
        if (p === 0 || text.charCodeAt(p - 1) === 32) { score = SCORE.wordStart; break }
      }
    }
    ranges?.push([map[direct] as number, (map[direct + t.length - 1] as number) + 1])
    return score
  }
  if (tok.hasDigit) return 0
  // 초성·글자 건너뜀
  const codes = tok.codes
  const n = tok.skip ? codes.length : 0
  let best = 0
  let bestIdx: number[] | null = null
  for (let start = 0; n && start <= compact.length - n; start++) {
    const c0 = compact.charCodeAt(start)
    if (codes[0] !== c0 && codes[0] !== initialCode(c0)) continue
    let got = 1
    let lastAt = start
    const idx = ranges ? [start] : null
    const end = Math.min(compact.length, start + n + SKIP_WINDOW)
    for (let i = start + 1; got < n && i < end; i++) {
      const c = compact.charCodeAt(i)
      if (codes[got] === c || codes[got] === initialCode(c)) {
        got++
        lastAt = i
        idx?.push(i)
      }
    }
    if (got !== n) continue
    const score = SCORE.skip - (lastAt - start + 1 - n)
    if (score <= best) continue
    best = score
    bestIdx = idx
    if (score === SCORE.skip) break
  }
  if (best) {
    if (ranges && bestIdx) for (const i of bestIdx) ranges.push([map[i] as number, (map[i] as number) + 1])
    return best
  }
  // 오타
  if (tok.word3) {
    for (const w of text.matchAll(/\S+/g)) {
      if (Math.abs(w[0].length - 3) <= 1 && editDistance(t, w[0]) <= 1) {
        ranges?.push([w.index as number, (w.index as number) + w[0].length])
        return SCORE.word3
      }
    }
    return 0
  }
  if (!tok.k || (tok.hangul ? !field.hangul : !field.latin)) return 0
  const hit = approx(tok, compact)
  if (!hit) return 0
  if (ranges) {
    const e = hit.end
    ranges.push([map[Math.max(0, e - t.length + 1)] as number, (map[e] as number) + 1])
  }
  return hit.dist <= 1 ? SCORE.typo1 : SCORE.typo2
}

/** 오타 단계 최고 점수(이름 칸 가산 포함). 조각 하나라도 이 이하면 「오타로 맞은 줄」이다. */
export const TYPO_MAX = SCORE.typo1 + 8
/** 이름 칸(앞쪽 primary 칸)에서 맞으면 더하는 점수 */
export const PRIMARY_BONUS = 8
