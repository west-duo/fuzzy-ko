// 정규화 — 검색 색인·검색어·강조가 모두 이 함수 하나를 거친다(셋이 어긋나면 강조 위치가 틀린다).
//
// 1) NFC — 조합형으로 들어온 한글을 완성형으로 모은다.
//    NFKC 는 쓰지 않는다: 호환 자모(ㅋ U+314B)를 조합용 자모(U+110F)로 바꿔 초성 검색이 모두 깨진다.
// 2) 전각 영숫자·기호(U+FF01–FF5E)와 전각 공백(U+3000)만 반각으로 옮긴다.
// 3) 소문자로 바꾼다.
// 4) ' ’ - . _ 는 지운다 — 「Rogue's」= 「rogues」, 「Gem-Cutter」= 「gemcutter」.
// 5) 공백 여러 개는 하나로, 앞뒤 공백은 지운다.

const STRIP = new Set(["'", '’', '-', '.', '_'])

function isSpace(c: number): boolean {
  return c === 32 || (c >= 9 && c <= 13) || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff
}

/** 대소문자가 없는 한글(완성형·호환 자모)은 toLowerCase 를 건너뛴다 — 색인 시간이 줄어든다. */
function lower(c: number, ch: string): string {
  if (c >= 65 && c <= 90) return String.fromCharCode(c + 32)
  if (c < 128 || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3131 && c <= 0x318e)) return ch
  return ch.toLowerCase()
}

/**
 * 정규화한 글을 돌려준다. from 을 주면 정규화한 글의 각 글자가 온 원문(NFC) 위치를 채운다.
 * 원문은 `String(value ?? '').normalize('NFC')` 이다.
 */
export function normalizeInto(value: string | null | undefined, from: number[] | null): string {
  const src = String(value ?? '').normalize('NFC')
  let out = ''
  let space = -1 // 내보내지 않은 공백이 시작된 원문 위치
  for (let i = 0; i < src.length; i++) {
    let c = src.charCodeAt(i)
    let ch = src[i] as string
    if (c === 0x3000) { c = 32; ch = ' ' } else if (c >= 0xff01 && c <= 0xff5e) { c -= 0xfee0; ch = String.fromCharCode(c) }
    const low = lower(c, ch)
    for (let j = 0; j < low.length; j++) {
      const l = low[j] as string
      if (STRIP.has(l)) continue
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
      from?.push(i)
    }
  }
  return out
}

/** 검색에 쓰는 정규화. `normalize('Ｃｈａｏｓ  Orb')` → `'chaos orb'`. */
export function normalize(value: string | null | undefined): string {
  return normalizeInto(value, null)
}
