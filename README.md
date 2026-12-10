# @west-duo/fuzzy-ko

한국어 초성·자모 오타, 띄어쓰기 무시, 영문 오타, 다중 검색을 위한 의존성 없는 TypeScript/ESM 검색 패키지. Node.js 18+ 및 현대 브라우저 번들러용입니다.

## 설치

npm 공개 배포 이후:

```sh
npm install @west-duo/fuzzy-ko
```

```ts
import { createFuzzyIndex, highlight } from '@west-duo/fuzzy-ko'

const items = [
  { name: '푸른 수정', en: 'Blue Crystal', effects: ['재료'] },
  { name: '붉은 수정', en: 'Red Crystal', effects: ['재료'] },
]
const index = createFuzzyIndex(items, {
  fields: item => [item.name, item.en, ...item.effects],
  primary: 2,
})
index.search('ㅍㄹ ㅅㅈ', { limit: 5 })
index.search('blue | red')
index.count('수정')
index.update(items)
highlight("Rogue's Mark", 'rogues')
// [{text: "Rogue's", match: true}, {text: ' Mark', match: false}]
```

## 공개 API

- `createFuzzyIndex(items, options)`: 재사용 가능한 검색 인덱스. `fields`는 필수이며 `primary`는 이름에 해당하는 앞쪽 필드 수(기본 1)입니다. `search(query, {limit})`은 `{item, score, typo, alt}` 배열을 반환합니다. 빈 검색은 빈 배열입니다.
- `count(query)`: 정규화·초성·건너뜀·정확 전체 이름 매치의 중복 없는 수. 오타 후보 제외. 검색 결과 총수와 다를 수 있습니다.
- `update(items)`: 필드 인덱스를 재생성합니다. 항목이나 검색 필드를 바꾸면 호출하십시오.
- `highlight(text, query, {separators})`: NFC 형태 원문을 `{text, match}` 조각으로 분할합니다. 오타 강조 구간은 근사치입니다.
- `normalize(value)`: NFC, 전각 ASCII/공백 반각화, 소문자, 일부 문장부호 제거(수치의 소수점·음수 부호 보존), 공백 정리. 호환 자모를 보존하며 NFKC를 쓰지 않습니다.
- `parseQuery(query, separators)`: AND 토큰 배열의 OR 목록. 기본 구분자는 쉼표와 파이프(전각도 동일)이며, 사용자 지정 정규식 또는 `null`(분할 없음) 선택 가능. 앞의 `~` 제거.
- `typoBelow`(10), `typoLimit`(20): 대안별 정확/초성 결과가 적을 때 오타 결과 추가. `boost`: 점수 동률에서 우선순위 가산; 이후 짧은 첫 필드, 원래 순서. 오타 결과는 비오타 결과 뒤. OR 대안은 번갈아 정렬하며 중복 제거.
- 구분자가 포함된 입력과 기본 이름 필드 전체가 일치하면 고정 1순위 그룹(`score: Infinity, alt: -1, typo: false`). JSON 직렬화 시 Infinity는 null이므로 별도 표현이 필요합니다.

## 검증 및 개발

```sh
npm ci
npm run typecheck
npm test
# maintainer only (local game text fixture required)
npm run test:golden
npm run bench
npm pack --dry-run
```

골든 정답 78개, 실사용 입력 37개 U 원본 동등성 및 상위 5개 스냅샷, API·성능 회귀 시험. 쉼표 포함 전체 이름 고정의 의도적 차이(점수/alt) 1개는 별도 검증합니다. 연구 원본 `research/u.mjs`는 비교 기준으로 유지합니다. 독립 검토에서 확인한 소수점/음수 혼동, 전각 구분자 분리, 고정 이름 동률 boost, Unicode 대소문자 회귀는 좁게 수정하고 별도 시험으로 고정했습니다. 조사 코퍼스와 동일하게 PoE2 경로석의 상위 속성 문구를 선택합니다. 공개 저장소에는 합성 데이터 기반 기본 시험만 포함합니다. 실제 게임 원문 6개 코퍼스, U 스냅샷 및 실제 사례 입력은 Git에서 제외합니다. 유지보수자는 적법하게 보유한 로컬 사례 파일 test/cases.mjs를 준비하고 manifest에 고정된 정확한 커밋의 clean checkout에서 코퍼스를 생성할 수 있습니다(overlay는 권한 있는 작업자만 접근 가능). 공개 저장소의 기본 시험은 이 파일 없이 동작하며, 실제 골든 시험이 누락되면 test:golden 및 배포 전 검사는 명시적으로 실패합니다.

```sh
npm run fixtures -- /path/to/poe-game-data /path/to/poe-loot-overlay
node scripts/make-u-snapshot.mjs
```

출처 커밋은 test/fixtures/manifest.json, 라이선스 범위는 test/fixtures/DATA-NOTICE.md 참조. snapshot 갱신은 반드시 차이를 검토한 후 수행하십시오.

## English

Zero-runtime-dependency Korean-aware fuzzy search for ESM. It supports Hangul initial consonants, jamo and Latin typo matching, whitespace-insensitive matching, OR alternatives separated by comma or pipe, ranked and deduplicated results, and NFC-preserving highlights. Use `createFuzzyIndex` with a field extractor; choose `primary` for the number of name fields. See the example above. Game-text fixtures and recorded queries are local-only and excluded from the current public tree and npm tarball. Public tests use invented examples; local golden tests require authorized inputs. The previous repository history is not rewritten by this change.

License: MIT for code; game content belongs to Grinding Gear Games.
