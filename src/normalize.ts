// 정규화 — 검색 색인·검색어·강조가 모두 이 함수 하나를 거친다(셋이 어긋나면 강조 위치가 틀린다).
//
// 1) NFC — 조합형으로 들어온 한글을 완성형으로 모은다.
//    NFKC 는 쓰지 않는다: 호환 자모(ㅋ U+314B)를 조합용 자모(U+110F)로 바꿔 초성 검색이 모두 깨진다.
// 2) 전각 영숫자·기호(U+FF01–FF5E)와 전각 공백(U+3000)만 반각으로 옮긴다.
// 3) 소문자로 바꾼다.
// 4) ' ’ - . _ 는 지운다(숫자의 소수점·부호·범위 하이픈은 보존) — 「Rogue's」= 「rogues」, 「Gem-Cutter」= 「gemcutter」.
// 5) 공백 여러 개는 하나로, 앞뒤 공백은 지운다.

const STRIP = new Set(["'", '’', '-', '.', '_'])

function isSpace(c: number): boolean {
  return c === 32 || (c >= 9 && c <= 13) || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff
}

function halfCode(c: number): number {
  return c === 0x3000 ? 32 : c >= 0xff01 && c <= 0xff5e ? c - 0xfee0 : c
}

function digit(c: number): boolean { return c >= 48 && c <= 57 }
/** 구분자가 전각이어도 ASCII 구분자와 동일하게 처리한다. */
export function halfwidth(value: string): string {
  return value.replace(/[！-～　]/g, ch => String.fromCharCode(halfCode(ch.charCodeAt(0))))
}

/**
 * 정규화한 글을 돌려준다. from 을 주면 정규화한 글의 각 글자가 온 원문(NFC) 위치를 채운다.
 * 원문은 `String(value ?? '').normalize('NFC')` 이다.
 */
export function normalizeInto(value: string | null | undefined, from: number[] | null): string {
  const src = String(value ?? '').normalize('NFC')
  const half = halfwidth(src)
  // Whole-string case conversion preserves contextual casing (e.g. Greek final sigma).
  const lowered = half.toLowerCase()
  let offset = 0
  let out = ''
  let space = -1 // 내보내지 않은 공백이 시작된 원문 위치
  for (let i = 0; i < src.length; i++) {
    const cp = half.codePointAt(i) as number
    const ch = String.fromCodePoint(cp)
    const low = lowered.slice(offset, offset + ch.toLowerCase().length)
    offset += low.length
    for (let j = 0; j < low.length; j++) {
      const l = low[j] as string
      if (STRIP.has(l)) {
        const after = half.charCodeAt(i + 1)
        const before = half.charCodeAt(i - 1)
        if (!(l === '.' && digit(before) && digit(after)) && !(l === '-' && digit(after))) continue
      }
      if (isSpace(l.charCodeAt(0))) {
        if (out && space < 0) space = i
        continue
      }
      if (space >= 0) {
        out += ' '
        from?.push(space)
        space = -1
      }
      out += l
      from?.push(i + Math.min(j, ch.length - 1))
    }
    i += ch.length - 1
  }
  return out
}

/** 검색에 쓰는 정규화. `normalize('Ｃｈａｏｓ  Orb')` → `'chaos orb'`. */
export function normalize(value: string | null | undefined): string {
  return normalizeInto(value, null)
}
