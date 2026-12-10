import { halfwidth, normalize, normalizeInto } from './normalize.js'
import { PRIMARY_BONUS, TYPO_MAX, prepareField, prepareToken, scoreToken, type Field, type Range, type Token } from './match.js'

export { normalize } from './normalize.js'

/** 기본 구분자 — 쉼표와 `|` 는 「또는」이다. */
export const DEFAULT_SEPARATORS = /[|,]/

export interface FuzzyOptions<T> {
  /** 항목에서 찾을 칸들. 앞쪽 primary 개가 이름 칸이다. */
  fields: (item: T) => readonly (string | null | undefined)[]
  /** 앞쪽 몇 칸이 이름인가 — 이름 칸에서 맞으면 +8. 기본 1 */
  primary?: number
  /** 「또는」 구분자. 기본 /[|,]/ · null 이면 나누지 않는다 */
  separators?: RegExp | null
  /** 덩어리마다 오타로만 맞은 결과를 몇 개까지 붙이나. 기본 20 */
  typoLimit?: number
  /** 그 덩어리의 정확 일치가 이보다 적을 때만 오타 결과를 붙인다. 기본 10 */
  typoBelow?: number
  /** 점수가 같을 때 앞세울 값(인기도 등) — 클수록 앞 */
  boost?: (item: T) => number
}

export interface Hit<T> {
  item: T
  /** 조각 점수의 합. 입력 전체가 이름과 같아 맨 위에 고정한 줄은 Infinity */
  score: number
  /** 오타 단계로만 맞은 조각이 있다 */
  typo: boolean
  /** 맞은 「또는」 덩어리 번호(0부터). 입력 전체가 이름과 같아 고정한 줄은 -1 */
  alt: number
}

export interface SearchOptions {
  /** 결과 최대 개수. 기본 무제한 */
  limit?: number
}

export interface FuzzyIndex<T> {
  search(query: string, options?: SearchOptions): Hit<T>[]
  /** 오타 결과를 뺀 일치 수 — 「모두 추가 (N건)」 */
  count(query: string): number
  /** 항목을 바꾼다(색인을 다시 만든다) */
  update(items: readonly T[]): void
}

export interface HighlightPart {
  text: string
  match: boolean
}

export interface HighlightOptions {
  separators?: RegExp | null
}

/** 검색어 → 「또는」 덩어리마다 조각. 조각 앞의 `~` 는 지운다(북마크 아틀라스의 옛 입력 습관). */
export function parseQuery(query: string, separators: RegExp | null = DEFAULT_SEPARATORS): string[][] {
  const parts = separators ? halfwidth(String(query ?? '')).split(separators) : [String(query ?? '')]
  return parts
    .map((part) => normalize(part).split(' ').map((t) => t.replace(/^~+/, '')).filter(Boolean))
    .filter((tokens) => tokens.length > 0)
}

interface Row<T> {
  item: T
  index: number
  len: number
  boost: number
  score: number
  typo: boolean
  alt: number
}

export function createFuzzyIndex<T>(items: readonly T[], options: FuzzyOptions<T>): FuzzyIndex<T> {
  const primary = options.primary ?? 1
  const separators = options.separators === undefined ? DEFAULT_SEPARATORS : options.separators
  const typoLimit = options.typoLimit ?? 20
  const typoBelow = options.typoBelow ?? 10
  const boost = options.boost
  let list: readonly T[] = []
  let prepared: Field[][] = []

  const update = (next: readonly T[]): void => {
    list = next
    prepared = next.map((item) => options.fields(item).map((raw) => prepareField(normalize(raw))))
  }
  update(items)

  const row = (index: number, score: number, typo: boolean, alt: number): Row<T> => {
    const item = list[index] as T
    return { item, index, len: prepared[index]?.[0]?.text.length ?? 0, boost: boost ? boost(item) : 0, score, typo, alt }
  }

  /** 입력에 구분자가 있고 입력 전체가 어떤 이름과 똑같으면 그 줄을 맨 위에 둔다 — 「Jack, the Axe」 */
  const pinned = (query: string): Row<T>[] => {
    if (!separators || halfwidth(String(query ?? '')).split(separators).length < 2) return []
    const whole = normalize(query).replace(/ /g, '')
    if (!whole) return []
    const out: Row<T>[] = []
    for (let index = 0; index < prepared.length; index++) {
      const pf = prepared[index] as Field[]
      for (let f = 0; f < Math.min(primary, pf.length); f++) {
        if ((pf[f] as Field).compact === whole) { out.push(row(index, Infinity, false, -1)); break }
      }
    }
    return out
  }

  const collect = (query: string): { pin: Row<T>[]; exact: Row<T>[][]; typo: Row<T>[][] } => {
    const alts: Token[][] = parseQuery(query, separators).map((tokens) => tokens.map(prepareToken))
    const exact: Row<T>[][] = alts.map(() => [])
    const typo: Row<T>[][] = alts.map(() => [])
    if (!alts.length) return { pin: [], exact, typo }
    for (let index = 0; index < prepared.length; index++) {
      const pf = prepared[index] as Field[]
      for (let a = 0; a < alts.length; a++) {
        let total = 0
        let isTypo = false
        for (const tok of alts[a] as Token[]) {
          let s = 0
          for (let f = 0; f < pf.length; f++) {
            const v = scoreToken(tok, pf[f] as Field)
            if (v) s = Math.max(s, f < primary ? v + PRIMARY_BONUS : v)
          }
          if (!s) { total = -1; break }
          if (s <= TYPO_MAX) isTypo = true
          total += s
        }
        if (total >= 0) (isTypo ? typo : exact)[a]?.push(row(index, total, isTypo, a))
      }
    }
    return { pin: pinned(query), exact, typo }
  }

  const order = (a: Row<T>, b: Row<T>): number => b.score - a.score || b.boost - a.boost || a.len - b.len || a.index - b.index

  return {
    search(query, searchOptions = {}) {
      const { pin, exact, typo } = collect(query)
      const seen = new Set<number>()
      const out: Row<T>[] = []
      const take = (r: Row<T>): void => {
        if (seen.has(r.index)) return
        seen.add(r.index)
        out.push(r)
      }
      // 덩어리마다 1위, 2위 … 를 번갈아 놓는다 — 한 덩어리가 다른 덩어리를 묻지 않게.
      const interleave = (lists: Row<T>[][]): void => {
        for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) take(l[i] as Row<T>)
      }
      pin.sort(order).forEach(take)
      interleave(exact.map((l) => l.sort(order)))
      interleave(typo.map((l, a) => ((exact[a]?.length ?? 0) < typoBelow ? l.sort(order).slice(0, typoLimit) : [])))
      const limit = searchOptions.limit ?? Infinity
      return out.slice(0, limit).map(({ item, score, typo: t, alt }) => ({ item, score, typo: t, alt }))
    },
    count(query) {
      const { pin, exact } = collect(query)
      const seen = new Set<number>()
      for (const r of pin) seen.add(r.index)
      for (const l of exact) for (const r of l) seen.add(r.index)
      return seen.size
    },
    update,
  }
}

/**
 * 화면에 그릴 줄 하나의 강조 조각. 조각을 이으면 `text.normalize('NFC')` 와 같다(원문 위치 그대로 — 「Rogue's」는 「Rogue's」로 나온다).
 */
export function highlight(text: string, query: string, options: HighlightOptions = {}): HighlightPart[] {
  const separators = options.separators === undefined ? DEFAULT_SEPARATORS : options.separators
  const source = String(text ?? '').normalize('NFC')
  const from: number[] = []
  const field = prepareField(normalizeInto(source, from))
  const ranges: Range[] = []
  for (const tokens of parseQuery(query, separators)) for (const t of tokens) scoreToken(prepareToken(t), field, ranges)
  const spans: Range[] = ranges
    .filter(([a, b]) => b > a)
    .map(([a, b]): Range => [from[a] as number, (from[b - 1] as number) + 1])
    .sort((x, y) => x[0] - y[0])
  const parts: HighlightPart[] = []
  let end = 0
  for (const [a, b] of spans) {
    if (b <= end) continue
    const start = Math.max(end, a)
    if (start > end) parts.push({ text: source.slice(end, start), match: false })
    const last = parts[parts.length - 1]
    if (last?.match && start === end) last.text += source.slice(start, b)
    else parts.push({ text: source.slice(start, b), match: true })
    end = b
  }
  if (end < source.length) parts.push({ text: source.slice(end), match: false })
  return parts
}
