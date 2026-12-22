<div align="center">

# featuremap

**사람의 _화면 흐름 리뷰_ 와 AI 에이전트의 _컨텍스트_ 를 하나의 JSON 으로 — 버전 관리, 육하원칙 진입 조건, React + beUI 뷰어.**

[![CI](https://github.com/handykang/featuremap/actions/workflows/ci.yml/badge.svg)](https://github.com/handykang/featuremap/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/live%20demo-handykang.github.io%2Ffeaturemap-6366f1)](https://handykang.github.io/featuremap/)
[![English README](https://img.shields.io/badge/README-English-lightgrey)](README.md)

[**라이브 데모**](https://handykang.github.io/featuremap/) · [빠른 시작](#빠른-시작-60초) · [CLI](#cli-레퍼런스) · [AI 에이전트용](#ai-에이전트용) · [English](README.md)

<img src="docs/assets/viewer-canvas-dark.webp" alt="featuremap 뷰어: PhotoSorter 화면 카드 캔버스와 1.0.0 → 1.1.0 버전 diff (다크 테마)" width="900">

</div>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/viewer-detail-diff.webp" alt="Before/After 슬라이더, 5W1H 필드 diff, 에이전트 바인딩이 있는 상세 드로어"></td>
    <td width="50%"><img src="docs/assets/viewer-canvas-chulgang.webp" alt="추가·변경 카드가 보이는 출강이오 샘플 캔버스"></td>
  </tr>
  <tr>
    <td align="center"><sub>상세 드로어: Before/After 슬라이더, 5W1H 필드 diff, 에이전트 바인딩</sub></td>
    <td align="center"><sub>출강이오(Chulgang) 샘플의 분기 캔버스</sub></td>
  </tr>
</table>

## 왜 featuremap 인가요?

| 지금의 화면 정의서·Figma | featuremap |
| --- | --- |
| 버전이 파일명과 채팅 속에 흩어져 1.1.0 에서 무엇이 바뀌었는지 아무도 모릅니다. | **버전이 기본 기능.** `versions[]` 와 버전별 스냅샷으로 5W1H 필드 단위의 하이브리드 diff 를 냅니다. |
| 화면은 보여도 **언제** 뜨는지는 빠져 있고, 조건은 누군가의 머릿속에만 있습니다. | 모든 카드에 **5W1H `conditions`**: `who`, `when`, `where`, `what`, `why`, `how`, `ifBlocked`. |
| AI 에이전트는 스크린샷·Figma 프레임을 읽지 못해 라우트와 가드를 추측합니다. | **`agent` 바인딩**(`routes`, `codeRefs`, `guards`, `testRefs`)과 `featuremap query` 가 필요한 조각만 돌려줍니다. |
| 리뷰어는 PDF 나 프레임 더미를 받습니다. | 목록·캔버스·Before/After 슬라이더·URL 딥링크를 갖춘 **React + beUI 인터랙티브 뷰어**. |

같은 JSON 을 사람은 뷰어로, 에이전트는 CLI 로 읽습니다. 둘 사이에 복사본이 없습니다.

## 핵심 기능

| | 기능 | 내용 |
| --- | --- | --- |
| 🧠 | **Dual-Readable Schema** | 사람에게는 시각 카드, AI 에게는 `agent` 컨텍스트를 주는 하나의 엄격한 문서. 미정의 필드는 에러라 오타가 바로 잡힙니다. |
| 📁 | **단일/복수 파일 JSON** | `featuremap.json` 하나, 또는 `featuremap.config.json` + `flows/*.json` + `versions/*.json`. 둘 다 같은 문서로 정규화됩니다. |
| ⏱️ | **버전 관리 & 시각적 Diff** | `featuremap snapshot` / `featuremap diff`, 뷰어의 Before/After 슬라이더와 5W1H 필드별 diff. |
| 🎯 | **5W1H 진입 조건** | `who`, `when`, `where`, `what`, `why`, `how`, `ifBlocked`. 모든 필드는 선택이며 비어 있으면 "확인 못 함"입니다. |
| ⚛️ | **React 19 + Tailwind CSS v4 + Motion + beUI** | [beUI](https://beui.dev) 로 만든 임베드용 `<FeatureMapViewer />`. `featuremap dev` 가 서빙하고 `featuremap build` 가 정적 사이트로 내보냅니다. |

## 빠른 시작 (60초)

필요: Node 20+, pnpm. 패키지는 아직 npm 에 배포되지 않아 소스에서 빌드합니다.

```sh
git clone https://github.com/handykang/featuremap.git
cd featuremap
pnpm install && pnpm build

alias featuremap="node $PWD/packages/cli/dist/bin.js"

featuremap validate examples/photosorter
featuremap dev examples/photosorter --open
```

`featuremap dev` 는 `http://127.0.0.1:4173` 에서 뷰어를 띄우고 JSON 이 바뀌면 자동으로 갱신합니다.

첫 맵: 아래 내용을 `featuremap.json` 으로 저장하고 `featuremap validate featuremap.json` 을 실행하세요.

```json
{
  "$schema": "./node_modules/@featuremap/schema/schema/v1.json",
  "schemaVersion": "1.0",
  "meta": {
    "name": "Shopfront",
    "frame": "desktop",
    "currentVersion": "1.1.0",
    "columns": [{ "key": "web", "label": "Web", "kind": "web" }],
    "audiences": { "guest": { "label": "Guest" }, "member": { "label": "Member" } }
  },
  "versions": [
    { "version": "1.0.0", "releasedAt": "2026-10-01", "title": "Launch" },
    { "version": "1.1.0", "releasedAt": "2026-11-20", "title": "Social login" }
  ],
  "flows": [
    {
      "id": "checkout",
      "title": "Checkout",
      "cards": [
        {
          "id": "payment",
          "title": "Payment",
          "lifecycle": { "since": "1.0.0", "updatedIn": "1.1.0", "status": "active" },
          "conditions": {
            "who": ["member"],
            "when": "Signed in and the cart is not empty.",
            "where": "The 「Checkout」 button on the cart.",
            "what": "Enter card details and press 「Pay」.",
            "why": "Completes the purchase and creates the order.",
            "how": "Full page with a payment sheet.",
            "ifBlocked": "Guests are sent to /login and return here after sign-in."
          },
          "views": { "web": { "path": "/checkout/payment" } },
          "agent": {
            "routes": ["/checkout/payment"],
            "codeRefs": ["src/pages/payment.tsx"],
            "guards": ["requireMember"],
            "testRefs": ["e2e/checkout.spec.ts"]
          }
        }
      ],
      "edges": []
    }
  ]
}
```

버전을 고정하고, 맵을 고친 뒤 비교합니다.

```sh
featuremap snapshot featuremap.json --version 1.1.0
featuremap diff featuremap.json --from 1.1.0 --to current
featuremap query featuremap.json --who member --format md
```

내 React 앱에 뷰어 임베드:

```tsx
import { FeatureMapViewer } from '@featuremap/react'
import '@featuremap/react/styles.css'
import { parseFeatureMap } from '@featuremap/schema/browser'
import raw from './featuremap.json'

const document = parseFeatureMap(raw)

export function Flows() {
  return <FeatureMapViewer document={document} defaultView="canvas" defaultTheme="dark" />
}
```

## CLI 레퍼런스

`<path>` 는 JSON 파일 또는 `featuremap.config.json` 이 있는 디렉터리입니다.

```sh
featuremap validate <path> [--json]
featuremap snapshot <path> --version <v> [--title <t>] [--summary <s>] [--released-at <YYYY-MM-DD>] [--force]
featuremap diff     <path> --from <v1> --to <v2|current> [--format md|json]
featuremap query    <path> [--who <audience>] [--route <path>] [--flow <id>] [--card <id>] [--keyword <q>] [--format json|md]
featuremap dev      <path> [--port <n>] [--host <addr>] [--open]
featuremap build    <path> [--out <dir>] [--base <path>] [--title <text>] [--json]
featuremap migrate  <flows.json> --out <path> [--split] [--version <v>] [--force]
```

- **validate**: 불러와서 검증합니다. 문제가 있으면 종료 코드 1.
- **snapshot**: 현재 flows 를 `versions/<v>.json` 에 쓰고 `meta.currentVersion` 을 갱신하며 `versions[]` 항목을 추가·보완합니다. `--force` 없이는 기존 스냅샷을 덮어쓰지 않습니다.
- **diff**: 두 버전(또는 버전과 `current`)을 비교해 추가·삭제·변경된 flow, 카드, 엣지를 보고합니다. 변경 카드는 `conditions` 5W1H 필드별, `views` 컬럼별, `lifecycle`, `agent` 변경을 나열합니다.
- **query**: 필터는 AND 로 결합됩니다. `--route` 는 쿼리스트링을 무시하고 `:id`, `[id]`, `*` 세그먼트를 와일드카드로 취급합니다. `--keyword` 는 제목, 노트, 키워드, 5W1H 텍스트, 라우트, 코드 참조를 검색합니다.
- **dev**: `<path>` 의 뷰어를 `http://127.0.0.1:4173` 에 띄웁니다(`--port` 가 없으면 비어 있는 다음 포트, 명시한 포트가 사용 중이면 에러). `featuremap.json`, `featuremap.config.json`, `flows/*.json`, `versions/*.json` 을 폴링해 SSE 로 브라우저에 밀어 줍니다. 문법·스키마 에러가 나도 서버는 유지되고 브라우저는 마지막 유효 맵과 이슈 목록을 보여 주며, 고쳐 저장하면 복구됩니다.
- **build**: `<path>` 를 검증(실패 시 종료 코드 1)하고 `--out`(기본 `./featuremap-dist`)에 독립 실행형 정적 사이트(`index.html`, 뷰어 JS/CSS, `featuremap-bundle.json`, `featuremap-assets/`)를 만듭니다. 서버 없이 `npx serve featuremap-dist`, GitHub Pages, Cloudflare Pages, S3 어디서나 동작합니다. 경로가 상대 경로라 하위 경로 호스팅도 그대로 되며 `--base /docs/featuremap/` 로 고정할 수도 있습니다. `--out` 은 비어 있거나 이전 featuremap 빌드여야 합니다.
- **migrate**: [`flow-docs`](https://github.com/handykang/handy-skills) 의 `flows.json` 을 엄격한 featuremap 문서로 변환합니다. 기본 출력은 `featuremap.json` 하나이고 `--split` 이면 디렉터리(`featuremap.config.json`, `flows/*.json`, `versions/<v>.json`)를 씁니다. 변환 뒤 다시 검증하며, 손으로 확인할 항목을 리포트로 출력합니다. `--force` 없이는 기존 출력을 덮어쓰지 않습니다.

```sh
featuremap dev examples/photosorter --open
featuremap build examples/photosorter -o dist-featuremap --base /docs/featuremap/
featuremap migrate flows.json --out featuremap.json
featuremap diff examples/multi-file --from 1.1.0 --to current
featuremap query examples/multi-file --who admin --format md
```

뷰어는 `window.__FEATUREMAP_DATA__` 가 있으면 그것을, 없으면 `./featuremap-bundle.json`(`dev` 에서는 `/__featuremap/data.json`)을 읽습니다.

## 라이브러리

```ts
import { loadFeatureMap, diffFeatureMaps, queryFeatureMap, resolveVersionFlows } from '@featuremap/schema'

const doc = await loadFeatureMap('examples/multi-file')
const from = resolveVersionFlows(doc, '1.1.0')
const diff = diffFeatureMaps({ flows: from.flows }, doc)
const admin = queryFeatureMap(doc, { who: 'admin' })
```

## 파일 구조

```text
featuremap.json                 단일 파일

featuremap.config.json          복수 파일: meta + versions[]
flows/*.json                    파일당 flow 하나, 파일명 순으로 병합
versions/<version>.json         배포된 버전의 스냅샷
```

`loadFeatureMap(path)` 는 파일과 디렉터리를 모두 받습니다. `versions[]` 항목은 인라인 `snapshot: { flows }` 를 가지거나, `snapshot: "versions/1.1.0.json"` 으로 파일을 가리키거나, 필드를 생략하고 설정 파일 옆의 `versions/<version>.json` 을 쓸 수 있습니다.

JSON Schema 는 Zod 스키마에서 생성하고 테스트로 일치를 확인합니다: `packages/schema/schema/v1.json`(단일 파일), `v1-config.json`, `v1-flow.json`, `v1-snapshot.json`. 재생성은 `pnpm schema:generate`.

필드 형태 외에도 중복 id, 없는 카드를 가리키는 엣지, `meta.audiences` 에 없는 `conditions.who`, `meta.columns` 에 없는 `views` 키, `versions[]` 항목과 맞지 않거나 디렉터리를 벗어나는 스냅샷 파일을 교차 검증합니다.

## AI 에이전트용

에이전트에게 [`llms.txt`](llms.txt)(<https://handykang.github.io/featuremap/llms.txt> 에서도 제공)를 알려 주세요. 스키마, CLI, 5W1H 카드 작성법이 들어 있습니다. 에이전트는 문서 전체 대신 `featuremap query` 로 필요한 조각만 가져가야 합니다.

## 뷰 공유

데모는 상태를 URL 에 담습니다. 상단 바의 **링크 복사** 버튼을 쓰거나 직접 만드세요.

`?dataset=photosorter|chulgang|shopfront|single&flow=<flowId>&card=<cardId>&view=list|canvas&v=<version>&diff=<fromVersion>`

값을 넣지 않으면 현재 버전을 캔버스로, Diff 는 끈 상태로 엽니다.

예: <https://handykang.github.io/featuremap/?dataset=photosorter&view=canvas&v=1.1.0&diff=1.0.0>. 데모의 JSON 업로드는 파일당 5MB, 50개, 총 15MB 로 제한됩니다.

## 모노레포 패키지

| 경로 | 역할 |
| --- | --- |
| [`packages/schema`](packages/schema) | `@featuremap/schema`: Zod 스키마, 생성된 JSON Schema, `loadFeatureMap`, `diffFeatureMaps`, `queryFeatureMap` |
| [`packages/cli`](packages/cli) | `@featuremap/cli`: `featuremap` 바이너리. `dev`/`build` 를 위해 빌드된 뷰어를 내장 |
| [`packages/react`](packages/react) | `@featuremap/react`: 임베드용 `<FeatureMapViewer />` (React 19, Tailwind CSS v4, Motion, beUI) |
| [`apps/web`](apps/web) | <https://handykang.github.io/featuremap/> 라이브 데모. [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) 로 배포 |
| [`apps/viewer`](apps/viewer) | CLI 가 내장해 서빙하는 독립 실행형 뷰어 번들 |

## 예제 데이터셋

| 경로 | 내용 |
| --- | --- |
| [`examples/photosorter`](examples/photosorter) | 공개 앱 PhotoSorter 의 실제 스크린샷, 두 버전(1.0.0 → 1.1.0) |
| [`examples/chulgang`](examples/chulgang) | 한국어 샘플(출강이오): 분기 캔버스, 2.0.0 → 2.1.0 diff |
| [`examples/multi-file`](examples/multi-file) | `featuremap.config.json` + `flows/*.json` + `versions/*.json` |
| [`examples/single-file`](examples/single-file) | `featuremap.json` 하나 |

## 설계 원칙

1. **기본은 엄격하게.** `titel`, `ifBlock` 같은 오타는 조용히 사라지지 않고 즉시 실패합니다.
2. **추측하지 않는다.** 비어 있는 5W1H 필드는 "확인 못 함"이며, 그럴듯한 문장보다 낫습니다.
3. **모델은 하나, 레이아웃은 둘.** 단일 파일과 디렉터리가 같은 문서로 로드됩니다.
4. **버전 축은 둘.** `schemaVersion` 은 포맷, `meta.currentVersion` 과 `versions[]` 는 제품입니다.
5. **에이전트는 조각을 읽는다.** `featuremap query` 는 일치하는 카드만 돌려줍니다.

## 개발

```sh
pnpm install
pnpm build       # schema -> react -> viewer -> cli (CLI 가 apps/viewer/dist 를 내장)
pnpm typecheck
pnpm test
```

데모를 하위 경로로 서빙하려면 `VITE_BASE_PATH=/featuremap/ pnpm build` 로 빌드하세요(기본 `/`).

## 로드맵

완료: 스키마와 로더, 버전 diff, CLI(`dev`, `build`, `migrate`), React 뷰어, 실제 스크린샷 라이브 데모. 예정: Figma 동기화, 스크린샷 캡처, 에이전트용 MCP 서버, 이후 `schemaVersion` 마이그레이션 도구.

## 라이선스

[MIT](LICENSE)
