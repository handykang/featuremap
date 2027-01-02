<div align="center">

# featuremap

**사람의 _화면 흐름 리뷰_ 와 AI 에이전트의 _컨텍스트_ 를 하나의 JSON 으로 — 버전 관리, 육하원칙 진입 조건, React + beUI 뷰어.**

[![CI](https://github.com/handykang/featuremap/actions/workflows/ci.yml/badge.svg)](https://github.com/handykang/featuremap/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/live%20demo-featuremap.handykang.com-6366f1)](https://featuremap.handykang.com/demo/)
[![English README](https://img.shields.io/badge/README-English-lightgrey)](README.md)

[**소개**](https://featuremap.handykang.com/ko/) · [**라이브 데모**](https://featuremap.handykang.com/demo/) · [빠른 시작](#빠른-시작-60초) · [CLI](#cli-레퍼런스) · [커스터마이징](#설정--커스터마이징-가이드) · [AI 에이전트용](#ai-에이전트용) · [English](README.md)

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
| 🎞️ | **스토리라인** | 원하는 화면만 순서대로 골라 나란히 보거나 한 장씩 넘겨 보고, PNG 한 장, 마크다운 표, GIF, 영상으로 PR 에 붙여넣습니다. |
| ▶️ | **흐름 재생** | 앱을 실제로 조작한 녹화가 카드를 따라 지도 위에서 재생됩니다. 클릭과 입력 값이 보이고 mp4 로 내보낼 수 있습니다. |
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

뷰어는 부모 요소를 가득 채웁니다. 전체 화면으로 쓸 때는 부모 높이를 `100vh` 대신 `100dvh` 로 주세요. 그래야 휴대폰 주소창 때문에 아래 막대가 잘리지 않습니다.

## 특정 버전 쓰기

빠른 시작은 `main` 의 최신 코드를 받습니다. 프로젝트에서는 릴리스를 쓰세요. 직접 올리기 전에는 아무것도 바뀌지 않습니다.

```sh
git clone --branch v0.11.1 https://github.com/handykang/featuremap.git
cd featuremap
pnpm install && pnpm build
node packages/cli/dist/bin.js --version
```

이때 Git 이 "detached HEAD" 라고 알리는 것은 정상입니다. 올릴 때는 [바뀐 점](CHANGELOG.ko.md)의 "올릴 때 주의할 점"을 읽고, 같은 폴더에서 실행하세요.

```sh
git fetch --tags
git checkout <새 태그>
pnpm install && pnpm build
node packages/cli/dist/bin.js validate <내 지도>
```

[PR 댓글 액션](#pr-에-바뀐-화면-댓글-달기)도 고정해 두고 CLI 와 함께 올리세요.

이 번호는 도구의 버전입니다. `schemaVersion`(지도 파일의 형식)이나 `meta.currentVersion`(내 제품의 버전, `featuremap snapshot --version` 이 정하는 값)과는 다릅니다.

## 캔버스에서 이동하기

카드는 화면을 자르지 않고 전체를 보여 줍니다(아주 긴 페이지만 위쪽을 보여 줍니다). 대상과 주소는 고른 카드에만 나오고, 축소하면 이미지와 큰 제목, 연결선, 그리고 카드를 줄이지 않고도 읽을 수 있는 크기로 들어갈 자리가 있는 동작 이름이 남습니다. 나머지 이름은 확대하거나 그 선이 나가는 카드에 마우스를 올리면 보입니다. 흐름의 첫 화면에는 **시작** 이라고 적힙니다. 들어오는 선이 없는 카드를 자동으로 고르고, 직접 정하려면 흐름에 `starts` 를 적습니다(`"starts": ["login"]`). 카드를 고르면 그 카드 앞뒤로 이어진 길만 또렷해집니다. 좁은 화면에서는 흐름이 위에서 아래로 놓이며, 지도 파일의 위치는 바뀌지 않습니다.

아래 막대에는 카드마다 눈금이 하나씩 흐름 순서대로 있습니다. 눈금 위를 움직이면 화면을 미리 보고, 누르거나 손을 떼면 그 카드로 이동합니다. Diff 를 켜면 눈금에 상태 색이 붙고 미리보기에 상태 이름이 나옵니다. 위쪽 현재 위치를 누르면 흐름을 바꿀 수 있습니다.

| 키 | 동작 |
| --- | --- |
| `←` `→` | 이전 / 다음 카드 |
| `F` | 카드 하나에 집중. 다시 누르거나 `Esc` 로 원래 보기 |
| `0` 또는 `Shift+1` | 전체 보기 |
| `+` `-` | 확대 / 축소 |
| `S` | 스토리라인에 넣을 카드 고르기 |
| `⌘K` | 검색 |

글을 입력하거나 패널이 열려 있을 때는 단축키가 멈춥니다. 다른 앱에 넣은 뷰어에서는 `keyboardShortcuts={false}` 로 캔버스 단축키를 끌 수 있습니다(`⌘K` 는 유지).

모든 카드가 보이지 않을 때는 오른쪽 아래에 미니맵이 나옵니다. 카드를 가리게 되면 작은 버튼으로 접히고, 누르면 다시 펼쳐집니다. 카드에서 잘린 제목은 마우스를 올리거나 키보드로 옮겨 가면 전체가 보입니다.

연결선은 직각으로 꺾입니다. 곡선을 쓰려면 `edgeStyle="curved"` 를 넘기세요.

### 카드 옮기기

카드를 고르거나 마우스를 올리면 위쪽에 손잡이가 나옵니다. 그 손잡이를 끌면 카드가 움직입니다. 휴대폰에서는 카드를 길게 누르면 상세를 열지 않고 고를 수 있습니다. 카드 자체를 끌면 지도가 움직입니다.

- 카드는 격자 칸에 놓이고, 흐름 바깥으로는 한 줄까지 나갈 수 있습니다. 그 칸에 있던 카드는 비게 된 자리로 갑니다. 연결선은 다시 그려집니다.
- 한 흐름의 카드 여러 장을 옮기려면 손잡이 옆 단추를 누르고 다른 카드를 누르세요. `Shift`+클릭이나 빈 곳에서 `Shift`+끌기도 됩니다.
- 키보드로는 손잡이에서 `Enter` 나 `Space` 를 누르고 방향키로 옮긴 뒤 `Enter` 로 놓습니다. `Esc` 는 취소입니다.
- [다시 쓴 흐름](#이미-있는-흐름을-다른-흐름에서-다시-쓰기)은 묶음 하나로 움직입니다.

옮긴 자리는 지도마다 **이 브라우저에만** 저장됩니다. 지도 파일, 링크, 내보낸 파일, 목록 순서는 바뀌지 않습니다. 옮긴 카드가 있으면 도구 막대 옆에 **처음 배치로** 가 나옵니다. 보고 있는 흐름만 되돌리고, 전체 흐름을 볼 때는 모두 되돌립니다.

### 보기 설정

상단 줄 오른쪽 끝의 **보기 설정** 버튼으로 내가 보는 모습을 바꿉니다.

- **이미지 크기**는 50%부터 400%까지입니다. 화면 그림의 크기만 바뀌고 글자, 배지, 연결선 이름은 그대로이며, 작은 카드도 제목을 읽을 만큼의 폭은 남습니다. 지도 배율과 화면 가운데에 있던 카드도 그대로입니다.
- **이미지 맞춤**의 **자동**은 그림 전체를 보여 주고, 긴 페이지는 윗부분만 보여 줍니다. **꽉 채우기**는 언제나 칸을 채웁니다.
- 화면 번호, 사용자와 주소, 연결선의 동작 이름을 숨길 수 있습니다. 선은 남습니다.
- 테마, 처음 열 때 캔버스로 볼지 목록으로 볼지, 움직임 줄이기, 그리고 지도에 언어가 둘 이상이면 언어를 고릅니다.

설정은 **이 브라우저에만** 저장되고, 테마와 언어처럼 이 브라우저에서 여는 모든 지도에 함께 적용됩니다. 지도 파일, 복사한 링크, 내보낸 파일, 스토리라인 이미지는 바뀌지 않습니다. 주소에 보기 방식이 있으면 **처음 열 때** 보다 주소가 먼저입니다. **기본값으로** 를 누르면 설정만 돌아가고 옮긴 카드는 그대로입니다. 읽기 모드에는 읽는 데 필요한 설정만 나옵니다.

내 앱에 넣은 뷰어에서는 props 가 먼저입니다. `theme` 을 주면 테마가 고정되어 설정 창에서 빠지고, `defaultTheme` 과 `defaultView` 는 뷰어를 열 때마다 적용됩니다. 보는 사람이 저장한 값을 쓰려면 이 props 를 빼세요.

## 흐름 하나를 이미지로 저장하기

캔버스에서 흐름 이름 옆의 이미지 버튼을 누르고 **PNG 저장** 이나 **PNG 복사** 를 고르세요. 화면 밖에 있는 부분까지 흐름 전체가 한 장에 담깁니다. 흐름 이름, 카드, 연결선, 연결선 이름, [다시 쓴 흐름](#이미-있는-흐름을-다른-흐름에서-다시-쓰기)이 들어가고 버튼, 손잡이, 선택 표시, 다른 흐름은 빠집니다.

- 지금 보고 있는 모습을 따릅니다. 언어, 테마, [보기 설정](#보기-설정), 옮긴 카드, 버전 비교가 그대로 나옵니다. 확대 비율은 상관없습니다. 찍어 둔 원본 화면으로 캔버스의 최대 4배까지 선명하게 그립니다.
- 아주 큰 흐름은 한 장에 들어가도록 선명도를 낮춥니다. 그래도 안 들어가면 저장하지 않고 알려 줍니다. **이미지 크기** 를 줄이고 다시 해 보세요.
- **PNG 복사** 는 브라우저가 이미지를 복사할 수 있을 때만 나옵니다. 브라우저가 막으면 파일로 저장합니다.
- 모두 브라우저 안에서 만들고 이미지를 밖으로 보내지 않습니다. [파일 하나로 만든 지도](#지도를-파일-하나로-보내기)에서도 됩니다. 다른 사이트의 이미지는 그 사이트가 허용할 때만(CORS) 들어가고, 빠진 수를 알려 줍니다.
- 읽기 모드에는 이 버튼이 없습니다.

문서나 PR 에 넣을 때는 명령으로 같은 그림을 만듭니다. `build` 처럼 `--flow` 로 흐름을 고릅니다.

```sh
featuremap image featuremap --flow checkout --out docs/checkout.png --theme dark
```

[`capture`](#화면-다시-찍기) 처럼 Playwright 가 필요하고, 보기 설정은 새로 연 브라우저의 기본값입니다. `--out` 이 없으면 `<흐름 id>.png` 로 저장합니다.

## CLI 레퍼런스

`<path>` 는 JSON 파일 또는 `featuremap.config.json` 이 있는 디렉터리입니다.

```sh
featuremap validate <path> [--repo <folder>] [--coverage [--config <file>]] [--checks <file>]... [checks options] [--json]
featuremap translate <path> [--lang ko|en|ja]... [--reviewed <item>|all]... [--json]
featuremap snapshot <path> --version <v> [--title <t>] [--summary <s>] [--released-at <YYYY-MM-DD>] [--force]
featuremap diff     <path> --from <v1> --to <v2|current> [--lang <language>] [--format md|json]
featuremap query    <path> [--who <audience>] [--route <path>] [--flow <id>] [--card <id>] [--story <id>] [--keyword <q>] [--lang <language>] [--checks <file>]... [checks options] [--format json|md]
featuremap add-run  <path> --checks <file> --scenario <id> --result passed|failed|blocked --actual <text> [--reason <text>] [--environment <name>] [--build <label>] [--id <run id>] [--repo <folder>] [--from <card> --to <card> --action <text> --expected <text> [--given <text>]]
featuremap dev      <path> [--port <n>] [--host <addr>] [--open] [--checks <file>]... [checks options] [reader options]
featuremap build    <path> [--out <dir>] [--flow <id>]... [--base <path>] [--title <text>] [--json] [--checks <file>]... [checks options] [reader options]
featuremap build    <path> --single-file [--out <file.html>] [--flow <id>]... [--title <text>] [--json] [--checks <file>]... [checks options] [reader options]
featuremap capture  <path> [--base-url <url>] [--card <id>]... [--flow <id>]... [--column <key>]... [--lang <language>]... [--affected [affected options]] [--environment <name>] [--build <label>] [--concurrency <n>] [--config <file>] [--json]
featuremap image    <path> --flow <id> [--out <file.png>] [--theme light|dark] [--lang <language>] [--column <key>]
featuremap webp     <path> [--dry-run] [--lossless] [--delete-originals] [--config <file>] [--json]
featuremap affected <path> [affected options] [--config <file>] [--json]
featuremap pr-table <path> [--since <ref> | --before <earlier map>] [--image-url <url with {file}>] [--out <dir>] [--config <file>]
featuremap record   <path> [--base-url <url>] [--replay <id>]... [--config <file>]
featuremap video    <path> [--replay <id>] [--out <file.mp4>] [--size <WxH>] [--fps <n>] [--theme light|dark] [--lang <language>] [--ffmpeg <path>]
featuremap migrate  <flows.json> --out <path> [--split] [--version <v>] [--force]
featuremap --version

affected options: [--since <ref>] [--repo <folder>] [--ignore <pattern>]... [--shared <pattern>]...
checks options: [--repo <folder>] [--ignore <pattern>]... [--shared <pattern>]... [--config <file>]
reader options: --reader [--home <url>] [--logo <image file>] [--button "<text>=<url>"] [--accent <#hex>] [--theme light|dark|system]
```

- **validate**: 불러와서 검증합니다. 문제가 있으면 종료 코드 1. `--repo` 를 붙이면 맞는 파일이 없는 `codeRefs` 도 알려 줍니다. `--coverage` 를 붙이면 촬영한 화면도 셉니다. [촬영률](#촬영률)을 보세요. `--checks` 를 붙이면 해 본 동작을 적은 파일도 검사합니다. [화면에서 해 본 동작 기록하기](#화면에서-해-본-동작-기록하기)를 보세요.
- **translate**: 다른 언어의 번역 파일을 만들고 원문에 맞춰 갱신합니다. [지도 하나를 여러 언어로 보기](#지도-하나를-여러-언어로-보기)를 보세요. 번역이 있는 지도는 `validate` 가 번역 개수도 셉니다.
- **snapshot**: 현재 flows 를 `versions/<v>.json` 에 쓰고 `meta.currentVersion` 을 갱신하며 `versions[]` 항목을 추가·보완합니다. `--force` 없이는 기존 스냅샷을 덮어쓰지 않습니다.
- **diff**: 두 버전(또는 버전과 `current`)을 비교해 추가·삭제·변경된 flow, 카드, 엣지를 보고합니다. 변경 카드는 `conditions` 5W1H 필드별, `views` 컬럼별, `lifecycle`, `agent` 변경을 나열합니다.
- **query**: 필터는 AND 로 결합됩니다. `--route` 는 쿼리스트링을 무시하고 `:id`, `[id]`, `*` 세그먼트를 와일드카드로 취급합니다. `--keyword` 는 제목, 노트, 키워드, 5W1H 텍스트, 라우트, 코드 참조를 검색합니다. `--story` 는 저장한 스토리의 카드를 단계 순서대로, 단계 번호와 컬럼을 붙여 보여 줍니다.
- **dev**: `<path>` 의 뷰어를 `http://127.0.0.1:4173` 에 띄웁니다(`--port` 가 없으면 비어 있는 다음 포트, 명시한 포트가 사용 중이면 에러). `featuremap.json`, `featuremap.config.json`, `flows/*.json`, `versions/*.json`, `replays/*.json`, `stories/*.json`, `locales/<언어>/*.json` 을 폴링해 SSE 로 브라우저에 밀어 줍니다. 문법·스키마 에러가 나도 서버는 유지되고 브라우저는 마지막 유효 맵과 이슈 목록을 보여 주며, 고쳐 저장하면 복구됩니다. 기본으로는 이 컴퓨터에서만, 출력된 포트의 `127.0.0.1`, `localhost`, `[::1]` 로 열 수 있습니다. 휴대폰에서 열려면 `--host 0.0.0.0` 을 붙이고 이 컴퓨터의 IP 주소로 들어오세요. 이름으로 열려면 `--host <이름>` 을 붙이세요. 그 밖의 `Host` 는 403 으로 거절해, 외부 사이트가 DNS 리바인딩으로 지도를 읽지 못합니다.
- **build**: `<path>` 를 검증(실패 시 종료 코드 1)하고 `--out`(기본 `./featuremap-dist`)에 독립 실행형 정적 사이트(`index.html`, 뷰어 JS/CSS, `featuremap-bundle.json`, `featuremap-assets/`)를 만듭니다. `--checks` 를 붙이면 [화면마다 해 본 동작](#뷰어에서-기록-보기)도 보여 줍니다. 서버 없이 `npx serve featuremap-dist`, GitHub Pages, Cloudflare Pages, S3 어디서나 동작합니다. 경로가 상대 경로라 하위 경로 호스팅도 그대로 되며 `--base /docs/featuremap/` 로 고정할 수도 있습니다. `--out` 은 비어 있거나 이전 featuremap 빌드여야 합니다. `--flow <id>` 를 붙이면 고른 흐름만 만듭니다. `--single-file` 은 폴더 대신 HTML 파일 하나를 만듭니다. [지도를 파일 하나로 보내기](#지도를-파일-하나로-보내기)를 보세요.
- **add-run**: 방금 화면에서 해 본 결과를 확인 기록 파일에 더합니다. [기록 더하기](#기록-더하기)를 보세요.
- **capture**: 스크린샷을 다시 찍습니다. [화면 다시 찍기](#화면-다시-찍기)를 보세요.
- **image**: 흐름 하나를 PNG 로 저장합니다. [흐름 하나를 이미지로 저장하기](#흐름-하나를-이미지로-저장하기)를 보세요.
- **webp**: 지도의 그림을 용량이 작은 WebP 로 바꿉니다. [그림 용량 줄이기](#그림-용량-줄이기)를 보세요.
- **affected**, **pr-table**: 브랜치가 바꾼 화면을 찾아 PR 에 넣을 표를 만듭니다. [PR 을 열기 전에](#pr-을-열기-전에)를 보세요.
- **record**, **video**: 흐름을 지도 위에서 재생합니다. [흐름 재생하기](#흐름-재생하기)를 보세요.
- 어느 명령이든 `head` 로 넘기거나 출력을 일찍 닫아도 됩니다. 오류 없이 하던 일을 마치고 종료 코드도 그대로입니다.
- **migrate**: [`flow-docs`](https://github.com/handykang/handy-skills) 의 `flows.json` 을 엄격한 featuremap 문서로 변환합니다. 기본 출력은 `featuremap.json` 하나이고 `--split` 이면 디렉터리(`featuremap.config.json`, `flows/*.json`, `versions/<v>.json`)를 씁니다. 변환 뒤 다시 검증하며, 손으로 확인할 항목을 리포트로 출력합니다. `--force` 없이는 기존 출력을 덮어쓰지 않습니다.

```sh
featuremap dev examples/photosorter --open
featuremap build examples/photosorter -o dist-featuremap --base /docs/featuremap/
featuremap migrate flows.json --out featuremap.json
featuremap diff examples/multi-file --from 1.1.0 --to current
featuremap query examples/multi-file --who admin --format md
```

뷰어는 `window.__FEATUREMAP_DATA__` 가 있으면 그것을, 없으면 `./featuremap-bundle.json`(`dev` 에서는 `/__featuremap/data.json`)을 읽습니다.

## 지도를 파일 하나로 보내기

```sh
featuremap build featuremap --single-file --out map.html
featuremap build featuremap --single-file --flow checkout --flow login --out checkout.html
```

뷰어, 이미지, 녹화가 모두 `map.html` 안에 들어갑니다. 받은 사람은 파일을 두 번 누르기만 하면 됩니다. 서버도 설치도 인터넷도 필요 없습니다. 이름을 정하지 않으면 `featuremap.html` 입니다. 같은 이름의 예전 내보내기는 바꿔 쓰고, 다른 파일이면 멈춥니다.

- **`--reader` 가 없으면 코드 경로, 조건, 예전 버전 같은 내부 정보가 파일에 들어갑니다.** 팀 밖으로 보낼 때는 `--reader` 를 붙이세요. 이때 `--home` 과 `--button` 에는 `https://…` 로 시작하는 전체 주소를 적습니다.
- `--flow <id>` 는 고른 흐름만 남깁니다. 고르지 않은 흐름은 예전 버전과 이미지에서도 빠집니다. 고른 흐름이 [다시 쓰는 흐름](#이미-있는-흐름을-다른-흐름에서-다시-쓰기)은 함께 들어갑니다. 다른 흐름도 지나가는 스토리라인, 재생, 확인 기록은 통째로 빠지고, 무엇이 빠졌는지 알려 줍니다. 버전의 제목과 요약, 컬럼 이름, 사용자 종류는 지도 전체의 것이라 남습니다.
- 끝나면 파일 크기를 알려 줍니다. 같은 이미지는 한 번만 담습니다. 100MB 를 넘으면 여는 데 오래 걸려서 `--flow` 를 권합니다. 메일은 훨씬 작은 크기에서도 막힐 수 있습니다.
- 지도에 웹 주소로 적은 이미지는 파일에 담지 않습니다. 목록으로 알려 주며, 보려면 인터넷이 필요합니다.
- 디스크에서 연 파일에는 **링크 복사**가 없습니다. 그 컴퓨터에서만 열리는 주소이기 때문입니다. 스토리라인 미리보기의 **마크다운 복사**도 파일 안의 이미지에는 쓸 수 없으니 PNG 를 쓰세요.
- 메일이나 메신저의 미리 보기는 스크립트를 실행하지 않을 때가 많습니다. 브라우저에서 여세요.

## 읽기 모드: 사용자에게 지도 보여 주기

뷰어의 기본 화면은 개발자용입니다. `--reader` 를 붙이면 같은 지도를 제품을 쓰는 사람이 보는 페이지로 만듭니다.

```sh
featuremap build featuremap --reader --home / --theme dark --base /featuremap/ -o dist/featuremap
```

| 옵션 | 하는 일 |
| --- | --- |
| `--reader` | 지도, 카드 설명, 흐름 재생, 목록, 확대, 검색만 남깁니다. "순서대로 보기" 버튼은 첫 번째 재생을 틀고, 재생이 없으면 카드를 하나씩 넘깁니다. |
| `--home <url>` | 상단의 제품 이름(`meta.name`)을 내 사이트로 연결합니다. |
| `--logo <이미지 파일>` | 제품 이름 앞에 로고를 넣습니다. 이름이 옆에 나오므로 정사각형 심볼이 잘 맞습니다. 파비콘으로도 씁니다. |
| `--button "<글자>=<url>"` | 상단에 내 앱으로 가는 버튼을 하나 둡니다. 예: `--button "내 영상 분석=/analysis"`. 휴대폰에서는 이때 로고가 제품 이름을 대신합니다. |
| `--accent <#hex>` | 버튼과 강조 표시에 제품 색을 씁니다. 그 위의 글자는 흰색과 검은색 중 잘 읽히는 쪽(4.5:1)이 됩니다. 색이 배경에서 흐리면 선과 포커스 테두리는 더 진하거나 밝은 색(3:1)으로 바꾸고 `build` 가 알려 줍니다. |
| `--theme light\|dark\|system` | 테마를 고정하거나 기기 설정을 따릅니다(기본값 `system`). |

카드에는 이미지, `conditions.what`("이 화면에서 하는 일"), `conditions.when`("언제 보이나요"), `conditions.where`("어디서 여나요"), 여기서 갈 수 있는 화면이 나옵니다. 내용이 없는 항목은 제목도 나오지 않습니다. 적어 두었지만 읽기 모드에 나오지 않는 필드는 `build` 가 알려 줍니다. 지도에 [스크린샷의 출처](#스크린샷의-출처)가 적혀 있으면, 공개되는 이미지 중 `rejected` 이거나 `verified` 가 아닌 것의 수도 알려 줍니다. 빌드를 막지는 않습니다.

휴대폰에서는 지도 전체가 너무 작아 읽을 수 없어서 목록으로 시작하고, 목록과 카드 모두 휴대폰 컬럼의 이미지를 먼저 보여 줍니다(카드에 `cover` 가 있으면 그 이미지). 지도 탭은 첫 카드부터 보여 줍니다. 주소에 `view=list` 나 `view=canvas` 를 붙이면 시작 화면을 정할 수 있습니다.

페이지 설명과 `theme-color` 는 지도에서 가져옵니다. 사이트가 [문서 간 화면 전환 효과](https://developer.mozilla.org/docs/Web/CSS/@view-transition)를 쓰면 사이트와 지도 사이에서도 동작합니다.

읽기 모드 빌드에는 코드 색칠 파일이 들어가지 않습니다. 이미지와 영상은 파일 이름에 내용 해시가 붙어서(`home-1a2b3c4d.webp`) `featuremap-assets/` 를 오래 캐시해도 됩니다.

**개발자 정보는 공개 파일에 들어가지 않습니다.** 허용한 필드만 골라 JSON 을 쓰기 때문에 `agent`, `code`, `note`, `keywords`, `lifecycle`, 나머지 `conditions`(`who`, `why`, `how`, `ifBlocked`), 화면 경로, Figma 노드, 스크린샷의 출처(`shot`), `kind`, 버전 기록, 예전 스크린샷이 남지 않습니다. 카드·흐름·컬럼·재생·스토리의 id 는 링크에 쓰여서 남습니다. 지도에서 읽을 수 있는 글(제목, 연결선 이름, 재생에서 입력한 글자)과 이미지·재생 파일 이름도 공개됩니다. 저장한 스토리의 제목, 부제, 단계도 공개됩니다.

버튼 같은 화면 문구는 `meta.lang`(`ko`, `en`, `ja`)을 따릅니다. 개발자용 뷰어도 같습니다. 번역이 있는 지도에서는 [고른 언어](#지도-하나를-여러-언어로-보기)를 따릅니다.

React 에서는 `isReader`, `brandLink`, `logoUrl`, `theme`, `language` prop 을 씁니다. `isReader` 는 그리는 방식만 바꾸므로, 서버나 빌드 단계에서 `toReaderDocument` 를 거친 문서를 넘기세요.

```tsx
import { toReaderDocument } from '@featuremap/schema/browser'

const publicDocument = toReaderDocument(document)
<FeatureMapViewer document={publicDocument} isReader theme="system" brandLink={{ href: '/', label: '홈으로' }} />
```

## 지도 하나를 여러 언어로 보기

지도는 하나만 관리합니다. 카드, 연결선, 위치, 코드 경로는 한 곳에 두고 글만 언어별로 나눕니다. 한국어(`ko`), 영어(`en`), 일본어(`ja`)를 쓸 수 있습니다. 지도에 원래 적힌 글은 `meta.lang`, 즉 기본 언어의 글입니다.

**번역을 시작하는 법**

```sh
featuremap translate featuremap --lang ja    # 글마다 빈칸을 만들어 locales/ja/ 에 저장
featuremap validate featuremap               # 번역한 개수와 빠진 항목 보기
```

빈칸을 채우면 됩니다. 원문이 같은 파일의 `source` 에 있어서 지도를 열지 않고도 번역할 수 있습니다. 빈칸은 번역으로 세지 않습니다. 번역 서비스를 부르지 않습니다.

```json
{
  "flows": { "checkout": { "title": "お支払い", "edges": { "cart": { "payment": { "주문하기": "注文する" } } } } },
  "cards": { "payment": { "title": "お支払い", "views": { "web": { "image": "shots/ja/payment.webp" } } } }
}
```

- 연결선에는 id 가 없어서 양쪽 카드와 원문으로 번역을 찾습니다. 그룹과 재생 단계도 원문으로 찾습니다.
- `views.<컬럼>.image` 에는 그 언어로 찍은 화면을 적을 수 있고, `checkedAt` 과 `shot` 도 따로 남길 수 있습니다. 없으면 기본 이미지가 나옵니다. `"sameAsDefault": true` 는 기본 이미지와 같아서 따로 둘 필요가 없다는 뜻입니다. [`capture --lang`](#언어마다-화면-찍기) 이 모두 대신 적어 줍니다.
- `agent.guards` 는 번역할 수 있습니다. 원문과 같은 개수로 목록 전체를 적으세요. `requireMember` 같은 함수 이름만 있으면 번역하지 않아도 됩니다.
- id, 위치, `routes`, `codeRefs`, `testRefs`, `lifecycle` 은 번역하지 않습니다. 번역 파일에 적으면 오류입니다. 지도에 없는 카드나 흐름을 적어도 오류입니다.
- 파일 하나로 된 지도는 같은 내용을 `locales.<언어>` 아래에 둡니다.

**원문을 고쳤을 때 할 일**

1. `featuremap validate` 가 원문이 바뀐 번역을 파일과 항목으로 알려 줍니다. 경고일 뿐이고, 화면에는 이전 번역이 계속 나옵니다.
2. `featuremap translate <path>` 를 실행하면 `source` 에 새 원문이, `previous` 에 번역할 때의 원문이 남고, 새로 생긴 글의 빈칸이 더해집니다. 이미 쓴 번역은 고치거나 지우지 않습니다.
3. 번역을 고친 뒤 확인했다고 표시합니다: `featuremap translate <path> --lang ja --reviewed cards.payment.title`. 이전 번역이 그대로 맞을 때도 똑같이 표시합니다. `--reviewed cards.payment` 는 카드 전체, `--reviewed all` 은 모든 항목입니다.

연결선이나 그룹의 글을 바꾸면 `translate` 가 빈칸을 새로 만듭니다. 번역을 그 자리로 옮기고 예전 것을 지우세요.

**뷰어**에는 번역이 있는 지도일 때 언어 메뉴가 나옵니다. 카드 내용과 버튼이 함께 바뀌고, 보던 흐름, 카드, 버전, 확대 정도는 그대로입니다. 고른 언어는 주소(`lang=ja`)에 담기고 다음에 열 때도 기억합니다. 둘 다 없으면 `meta.lang` 으로 엽니다. 번역이 빠진 글은 기본 언어로 나옵니다. 읽기 모드도 같고, 공개 파일에는 읽는 사람에게 보이는 항목의 번역만 들어갑니다.

`query`, `diff`, `video` 에는 `--lang` 을 붙일 수 있습니다. diff 는 원문끼리 비교하므로 번역만 고친 것은 화면 변경으로 세지 않습니다. 예전 버전은 원문이 지금과 같은 글만 번역해 보여 줍니다.

React 에서는 메뉴가 저절로 나옵니다. `language` 로 언어를 정하고, `onLanguageChange` 로 고른 언어를 받습니다.

## 이미 있는 흐름을 다른 흐름에서 다시 쓰기

결제하다가 회원가입을 거쳐야 할 때 회원가입 카드를 복사하지 마세요. 이미 있는 흐름을 가리키면 됩니다. 회원가입 흐름을 고치면 그 흐름을 쓰는 곳이 모두 함께 바뀝니다.

```json
{
  "id": "checkout",
  "title": "결제",
  "cards": [{ "id": "cart", "title": "장바구니" }, { "id": "payment", "title": "결제하기" }],
  "uses": [{ "id": "sign-in", "flow": "login", "subtitle": "비회원만 거쳐요" }],
  "edges": [
    { "from": "cart", "to": "sign-in", "label": "로그인 안 함" },
    { "from": "sign-in", "to": "payment", "label": "로그인 완료" }
  ]
}
```

- `id` 는 이 자리의 이름입니다. 같은 흐름의 다른 자리나 카드와 겹치면 안 되고, 연결선에서 카드 id 처럼 씁니다. `flow` 는 다시 쓸 흐름입니다.
- 필요할 때만 씁니다: `subtitle` 은 이 자리에만 나오는 설명이고 번역할 수 있습니다. `position` 은 `{ "col", "row" }` 입니다. `enter` 와 `exit` 는 선이 들어가고 나오는 원본 카드입니다. `enter` 가 없으면 원본 흐름의 시작 카드로, `exit` 가 없으면 마지막 카드가 하나일 때 그 카드로 정합니다.
- 흐름 하나를 여러 흐름에서, 한 흐름 안에서도 여러 번 쓸 수 있습니다.
- `validate` 는 없는 흐름, 자기 자신, 원본 흐름에 없는 `enter`·`exit` 카드를 오류로 알립니다. 두 흐름이 서로를 쓰는 것은 괜찮습니다.

**뷰어**에서는 테두리 안의 작은 카드 묶음으로 나오고 **재사용** 표시와 원본 흐름 이름이 붙습니다. 작은 카드를 누르면 원본 카드의 내용이, 이름을 누르면 원본 흐름이 열립니다. 원본 흐름에는 쓰이는 곳이 나옵니다. 다시 쓴 흐름 안에서 또 다시 쓴 흐름은 이름만 보여 줍니다. 카드와 흐름 수는 원본만 세고, 바뀐 카드도 diff 에서 한 번만 셉니다.

`build --flow checkout` 은 checkout 이 다시 쓰는 흐름도 함께 넣고 그 이름을 알려 줍니다. 한 단계만 넣습니다. 함께 들어간 흐름만 다시 쓰는 흐름은 빼고, 무엇을 뺐는지 알려 줍니다. `query` 결과의 `uses` 에는 원본 흐름의 제목과 들어가는 카드가 나옵니다.

featuremap 0.6.0 까지는 `uses` 가 있는 지도를 거부합니다. 쓰는 곳을 모두 먼저 올리세요.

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
stories/*.json                  파일당 저장한 스토리 하나 (선택)
locales/<언어>/*.json           번역. 파일은 원하는 대로 나눔 (선택)
```

`loadFeatureMap(path)` 는 파일과 디렉터리를 모두 받습니다. `versions[]` 항목은 인라인 `snapshot: { flows }` 를 가지거나, `snapshot: "versions/1.1.0.json"` 으로 파일을 가리키거나, 필드를 생략하고 설정 파일 옆의 `versions/<version>.json` 을 쓸 수 있습니다.

JSON Schema 는 Zod 스키마에서 생성하고 테스트로 일치를 확인합니다: `packages/schema/schema/v1.json`(단일 파일), `v1-config.json`, `v1-flow.json`, `v1-replay.json`, `v1-story.json`, `v1-locale.json`, `v1-snapshot.json`, `v1-checks.json`(확인 기록 파일. 지도에는 들어가지 않습니다). 재생성은 `pnpm schema:generate`.

필드 형태 외에도 중복 id, 없는 카드를 가리키는 엣지와 `starts`, `meta.audiences` 에 없는 `conditions.who`, `meta.columns` 에 없는 `views` 키와 `cover`, 없는 카드나 컬럼을 가리키는 스토리 단계, `versions[]` 항목과 맞지 않거나 디렉터리를 벗어나는 스냅샷 파일을 교차 검증합니다.

## 화면 다시 찍기

`featuremap capture` 는 카드의 `views.<column>.path` 를 열어 스크린샷을 새로 찍고, 바뀐 것만 저장합니다.

```sh
npm i -D playwright && npx playwright install chromium
featuremap capture featuremap --base-url http://localhost:3000
featuremap capture featuremap --card login --card cart --column mobile
```

Playwright 는 선택 설치라 이 명령을 쓰지 않으면 아무것도 내려받지 않습니다. 앱은 먼저 띄워 두세요. `web` 종류의 열을 찍고, 크기는 `frame` 을 따릅니다(데스크톱 1280×800, 태블릿 820×1180, 모바일 390×844 2배).

- **바뀐 화면:** 이미지를 바꾸고 `checkedAt` 을 내 컴퓨터 시계의 오늘 날짜로 적습니다. 배포된 버전이나 다른 카드가 함께 쓰는 이미지는 덮어쓰지 않고 새 파일을 만듭니다.
- **그대로인 화면:** 아무것도 쓰지 않습니다. 두 번 돌려도 Git 변경이 없습니다. `checkedAt` 이 비어 있던 카드에만 첫 날짜를 적습니다. GPU 때문에 색이 1단계 흔들리는 것처럼 눈에 보이지 않는 차이는 같은 화면으로 보고, 글자 하나나 가는 선이 바뀐 것은 바뀐 화면으로 봅니다.
- **실패한 화면:** 이유를 알려 주고 기존 이미지는 그대로 두며 다음 카드로 넘어갑니다. 종료 코드는 1입니다. HTTP 오류, 다른 화면으로 이동(로그인 등), 계속 바뀌는 화면은 실패입니다.

설정과 준비 단계는 맵 옆의 `featuremap.capture.mjs` 에 적습니다.

```js
// featuremap/featuremap.capture.mjs
/** @type {import('@featuremap/cli').CaptureConfig} */
export default {
  baseUrl: 'http://localhost:3000',
  locale: 'ko-KR',
  theme: 'light',
  hide: ['.toast'],
  columns: {
    'web-dark': { theme: 'dark' },
  },
  cards: {
    'photo-result': {
      path: '/',
      afterOpen: async ({ page }) => {
        await page.locator('input[type=file]').setInputFiles('featuremap/sample.jpg')
        await page.getByText('완료').waitFor()
      },
    },
    payment: { skip: '실제 카드가 필요함' },
  },
}
```

| 설정 | 뜻 |
| --- | --- |
| `baseUrl`, `viewport`, `deviceScaleFactor`, `isMobile`, `locale`, `timezone`, `theme` | 화면을 여는 방법. `locale` 과 `timezone` 의 기본값은 `meta.lang` 을 따릅니다. |
| `userAgent` | 화면과 서버가 보는 브라우저 이름. 적지 않으면 Chromium 의 이름을 씁니다. 화면 크기나 터치는 바뀌지 않으니 `viewport` 와 `isMobile` 로 정하세요. |
| `now` | 화면이 보는 현재 시각. 기본값 `2026-01-01T03:00:00Z` |
| `imageFormat` | 새 그림의 형식. `'webp'`(기본값, 작은 용량), `'webp-lossless'`(무손실), `'png'`. 이미 적힌 경로는 확장자를 그대로 따릅니다. [그림 용량 줄이기](#그림-용량-줄이기)를 보세요. |
| `languages` | 언어별 설정. `languages.<언어>` 로 적고 카드마다 적을 수도 있습니다. [언어마다 화면 찍기](#언어마다-화면-찍기)를 보세요. |
| `environment`, `build` | `shot` 에 적을 값. [스크린샷의 출처](#스크린샷의-출처)를 보세요. `environment` 는 전체나 열마다, `build` 는 설정 맨 위에만 적습니다. |
| `beforeOpen`, `afterOpen` | 주소를 열기 전후의 준비 단계. Playwright 의 `page`, `context` 로 API 흉내, 로그인, 파일 고르기를 합니다. |
| `waitFor` | 먼저 보여야 하는 요소 |
| `mask`, `hide` | 회색으로 덮거나 숨길 요소. 지도, 광고, 알림, 자동으로 넘어가는 배너에 씁니다. |
| `maxDiffPixels` | 이만큼의 픽셀까지는 달라도 같은 화면으로 봅니다. 기본값 0. [흔들리는 픽셀 몇 개 넘기기](#흔들리는-픽셀-몇-개-넘기기)를 보세요. |
| `allowRedirect` | 다른 화면으로 옮겨 가도 허용. `/` → `/ko/` 같은 언어 주소는 항상 허용합니다. |
| `stepTimeout` | Playwright 단계 하나를 기다리는 시간(밀리초). 기본값 10000, `record` 는 20000 |
| `reducedMotion` | `'reduce'` 또는 `'no-preference'`. 정하지 않으면 `capture` 는 `reduce`, `record` 는 `no-preference` |
| `concurrency` | 동시에 여는 카드 수. 기본값 3. 파일이나 DB 하나를 함께 쓰는 앱이면 1로 두세요. 설정 맨 위에만 적으며 `--concurrency` 가 이깁니다. |
| `launchOptions` | Playwright 에 그대로 전달. 예: `{ channel: 'chrome' }`. 설정 맨 위에만 적습니다. |
| `affected` | `--affected` 가 뺄 파일(`ignore`)과 공용 파일(`shared`). [PR 을 열기 전에](#pr-을-열기-전에)를 보세요. 설정 맨 위에만 적습니다. |
| `coverage` | `validate --coverage` 가 볼 화면 파일의 위치. [카드가 없는 화면 찾기](#카드가-없는-화면-찾기)를 보세요. 설정 맨 위에만 적습니다. |

지도 하나에 `capture` 를 여러 개 동시에 돌려도 됩니다. JSON 은 차례대로 씁니다.

전체, `columns.<key>`, `cards.<id>` 에 적을 수 있고 더 자세한 쪽이 이깁니다. 준비 단계와 `mask`, `hide` 는 더해집니다. `cards.<id>` 에는 `path` 와 `skip` 도 쓸 수 있습니다. 다른 사이트 주소는 맵이 아니라 여기에 적었을 때만 엽니다.

CSS 애니메이션, `Math.random`, 글자 커서는 고정되고 시계는 `now` 부터 시작합니다. 초까지 보여 주는 화면은 `mask` 로 가리세요. 글꼴은 운영체제마다 달라서 같은 종류의 컴퓨터에서 찍어야 합니다. 새 이미지는 카드의 `image` 에 적은 경로에 `.png` 나 `.webp` 로 저장하고, 다른 확장자면 오류를 냅니다. 경로를 적지 않으면 `shots/` 에 WebP 로 저장합니다. GitHub 모바일 앱에서는 WebP 가 안 보일 수 있으니, 거기서 [PR 댓글](#pr-에-바뀐-화면-댓글-달기)을 본다면 `imageFormat: 'png'` 로 두세요. `pr-table` 은 언제나 PNG 를 만듭니다. 링크된 폴더를 거치더라도 저장소 밖으로 나가는 경로에는 쓰지 않습니다. 잘려서 보이지 않는 지연 로딩 그림은 기다리지 않습니다. 설정 파일은 코드로 실행되니 믿을 수 없는 브랜치에서는 이 명령을 돌리지 마세요.

### 언어마다 화면 찍기

```sh
featuremap capture featuremap --lang ko --lang en --lang ja
```

언어마다 그 언어의 브라우저로 화면을 엽니다. 그림은 `shots/<언어>/` 에 저장하고, 경로와 `checkedAt`, `shot` 은 번역 파일에 적습니다. 기본 이미지와 똑같은 화면은 파일을 만들지 않고 `"sameAsDefault": true` 만 적습니다. 기본 언어를 먼저 찍으며, 기본 이미지가 없는 카드는 다른 언어에서 건너뜁니다. `--lang` 이 없으면 기본 언어만 찍습니다.

사이트가 브라우저 언어를 따르지 않으면 바꾸는 방법을 적습니다.

```js
export default {
  languages: {
    en: { path: (path) => `/en${path}` },
    ja: { baseUrl: 'https://ja.shop.example', beforeOpen: ({ context }) => context.addCookies([{ name: 'lang', value: 'ja', url: 'https://ja.shop.example' }]) },
  },
  cards: {
    settings: { languages: { en: { path: '/en/preferences' }, ja: { skip: '아직 번역 전' } } },
  },
}
```

언어 자리에는 `afterOpen`, `waitFor`, `mask` 처럼 열이나 카드에 쓰는 설정을 똑같이 적습니다. 전체, 열, 언어, 카드, 카드의 언어 순서로 적용해 뒤쪽이 이기고, 준비 단계는 더해집니다. `baseUrl` 만은 열에 적은 것이 언어보다 먼저입니다. 그 열은 다른 앱이기 때문입니다. `path` 는 `languages` 아래에서는 함수, 카드 아래에서는 주소입니다.

### 흔들리는 픽셀 몇 개 넘기기

화면은 그대로인데 글자 테두리의 픽셀 몇 개가 달라질 때가 있습니다. `maxDiffPixels` 를 적으면 그런 화면을 바뀌지 않은 것으로 봅니다. 전체, 열, 카드마다 정할 수 있습니다.

```js
export default {
  maxDiffPixels: 20,
  cards: { chart: { maxDiffPixels: 200 } },
}
```

```
= home · web: unchanged, ignored 12 different pixels (0.0012% of the image, by up to 37 of 255)
0 saved, 1 unchanged (1 with small differences that maxDiffPixels ignored), 0 skipped, 0 failed
```

- **작게 잡으세요.** 글자 하나가 바뀌어도 몇십 픽셀뿐일 수 있어서, 수를 크게 잡으면 진짜 변화가 가려집니다. 넘긴 차이는 모두 출력하고 `--json` 의 `ignored` 에도 넣습니다. 움직이는 부분을 알면 `mask` 를 먼저 쓰세요.
- 언제나 저장된 그림과 비교하므로 작은 차이가 쌓이지 않습니다.
- **AVIF, JPG, 손실 WebP 도 같은 기준입니다.** 압축하면 많은 픽셀이 달라져서 바로 비교할 수 없습니다. 그래서 `capture` 가 압축하기 전 스크린샷을 지도 옆 `.featuremap-cache/` 에 둡니다. 이 폴더는 Git 에 올라가지 않고 내 컴퓨터에만 있으며 지워도 됩니다. 다른 컴퓨터처럼 원본이 없으면, 지문이 같지 않은 압축 이미지는 다시 찍습니다.

### 스크린샷의 출처

새 이미지를 저장할 때마다 `views.<column>.shot` 을 새로 적습니다. 통째로 바꾸므로 예전 이미지의 정보가 남지 않습니다. 그대로인 화면은 적힌 내용을 건드리지 않습니다.

| 필드 | `capture` 가 적는 것 |
| --- | --- |
| `source`, `capturedAt` | `capture` 와 오늘 날짜 |
| `environment`, `build` | `--environment staging`, `--build 1.4.0-rc2` 또는 설정 파일의 `environment`, `build`(`environment` 는 열마다 다르게 적을 수 있습니다). 정하지 않으면 적지 않고, Git 에서 추측하지도 않습니다. |
| `verification` | `unchecked`. 이미지를 직접 본 뒤 `verified` 나 `rejected` 로 고치세요. |
| `masked` | `mask` 나 `hide` 선택자가 화면에 보이는 것을 실제로 찾았을 때만 `true`. iframe 안은 세지 않습니다. 가린 부분이 있다는 뜻이지 **공개해도 안전하다는 보증이 아닙니다**. |
| `fingerprint` | 압축하기 전 픽셀의 지문(해시) |

**다시 찍기 전에 [PR 댓글 액션](#pr-에-바뀐-화면-댓글-달기)과 다른 곳에 설치한 featuremap 을 먼저 올리세요.** `shot` 을 모르는 버전은 지도 전체를 거부합니다.

**이미지를 직접 다른 그림으로 바꿨다면 `shot` 을 지우세요.** 남겨 두면 손실 이미지는 예전 지문 때문에 바뀌지 않은 화면으로 볼 수 있습니다.

### 그림 용량 줄이기

새로 찍은 화면은 처음부터 WebP 입니다. `capture` 는 무손실과 화질 0.9 를 둘 다 만들어 더 작은 쪽을 저장합니다. 작은 글자는 또렷하고, 색이 있는 가는 글자는 색이 조금 옅어 보일 수 있습니다. 바뀌지 않은 화면은 다시 압축하지 않습니다. 픽셀을 그대로 지키려면 `imageFormat: 'webp-lossless'` 를 쓰세요.

지도에 이미 있는 PNG, JPG, 무손실 WebP 는 명령 하나로 바꿉니다. 손으로 넣은 그림도 됩니다.

```sh
featuremap webp featuremap --dry-run             # 얼마나 줄어드는지만 보여 줌
featuremap webp featuremap                       # WebP 를 만들고 모든 경로를 고침
featuremap webp featuremap --delete-originals    # 아무 데서도 쓰지 않는 원본도 지움
```

```
✓ shots/home.png → shots/home.webp: 246 KB → 62 KB, 75% smaller, 3 places
- shots/logo.png: left as it is, WebP would not be smaller
1 converted: 246 KB → 62 KB, 75% smaller
```

- `capture` 가 쓰는 브라우저만 있으면 됩니다. `--lossless` 를 붙이면 불투명한 그림의 픽셀을 그대로 지킵니다. 반투명한 색은 몇 단계 달라질 수 있습니다.
- 카드, 번역, 예전 버전의 경로를 함께 고칩니다. 움직이는 그림과 다른 사이트의 그림은 그대로 둡니다.
- 원본은 `--delete-originals` 를 붙일 때만 지웁니다. 변환한 뒤 나중에 붙여도 되고, Git 저장소여야 합니다. 지도가 쓰는 파일, 저장소의 다른 파일에 이름이 나오는 파일, 변환 뒤에 바뀐 파일은 이유를 알려 주고 남깁니다.
- 다음 `capture` 는 변환한 화면을 알아보고 건드리지 않습니다. `pr-table` 도 변환만 한 화면은 표에 넣지 않습니다.
- 직접 만든 AVIF 나 JPG 도 쓸 수 있습니다. `image` 경로만 고치고 `shot` 은 그대로 두세요. 화면이 바뀌면 `capture` 가 새 WebP 를 저장하고 예전 파일 이름을 알려 줍니다.

## 촬영률

현재 버전의 화면 중 몇 개에 이미지가 있고, 어떤 화면에 없는지 봅니다.

```sh
featuremap validate ./map --coverage
```

```
✓ valid: Shop (current 1.0.0) — 1 flows, 5 cards, 4 edges, 0 versions
screens: 2/4 captured (50%) · 1 guide card
columns: Web 1/2 · Phone app 1/2
images: 2 files used in 2 places, 2 with different content
screens not captured: 2
  checkout  pay-fail  Payment failed  (phone)
  checkout  receipt  Receipt  (no views, no kind)
1 card with no views and no kind: set "kind" to "guide" if the card has no screen, or to "screen" if it is not captured yet
```

- **화면**은 안내 카드(`kind: "guide"`)와 모든 컬럼이 `null` 인 카드를 뺀 카드입니다. 어느 컬럼이든 이미지가 하나 있고 그 파일이 실제로 있으면 촬영한 화면입니다.
- 컬럼은 `views` 에 그 컬럼을 `null` 이 아닌 값으로 적은 카드만 셉니다. `Web 1/2` 는 적은 두 곳 중 한 곳에 이미지가 있다는 뜻입니다. 적지 않은 카드는 JSON 의 `unset` 에 나옵니다. 안내 카드는 이미지를 적었을 때만 여기에 셉니다.
- 외부 주소의 이미지는 촬영한 것으로 셉니다. 내려받아 확인하지는 않습니다.
- **언어:** 언어별 그림을 쓰기 시작하면 `ja images: 5/8 · 2 the same as the default` 처럼 언어마다 세고, 아직 기본 이미지가 나오는 화면을 알려 줍니다. 그 언어의 그림이 있는 컬럼만 셉니다. 글만 번역한 지도에는 아무것도 나오지 않습니다.
- 촬영률이 낮아도 오류가 아니므로 종료 코드는 0 입니다.

`--json` 을 함께 쓰면 `coverage` 가 더해집니다: `cards`, `columns`, `images`(`files` 는 경로 기준, `distinct` 는 내용 기준, `reused`, `missingFiles`), `verification`(`shot.verification` 의 값), `missing`, 언어별 그림이 있으면 `languages`. `rate` 는 0~1 이고 화면이 없으면 `null` 입니다.

### 카드가 없는 화면 찾기

`--coverage` 는 카드를 세므로, 앱에는 있는데 카드가 없는 화면은 모릅니다. 화면 파일이 어디 있는지 적어 두면 어느 카드의 `agent.codeRefs` 에도 없는 파일을 알려 줍니다.

```js
// featuremap.capture.mjs
export default {
  coverage: { screens: ['src/pages/**/*.tsx'], ignore: ['**/*.test.tsx'] },
}
```

```
screen files: 11/12 named by the codeRefs of a card
screen files that no card names: 1
  src/pages/help.tsx
```

패턴은 [`codeRefs`](#pr-을-열기-전에) 와 같은 방식으로 적고, 새 파일도 봅니다. 프레임워크를 보고 짐작하지 않으므로 적지 않으면 결과가 전과 같습니다. 맞는 파일이 없는 패턴도 알려 줍니다. `--json` 에서는 `coverage.screenFiles`(`total`, `unlisted`, `unmatchedPatterns`)이고 종료 코드는 0 입니다. 코드가 다른 저장소에 있으면 `--repo <folder>` 를 붙이세요.

`validate --coverage` 는 이 설정을 읽으려고 촬영 설정 파일을 코드로 실행하니 믿을 수 없는 브랜치에서는 쓰지 마세요. 설정을 읽지 못하면 그렇다고 알리고 이미지는 그대로 셉니다.

## 화면에서 해 본 동작 기록하기

`shot.verification` 은 **그림**이 맞는 화면인지 알려 줍니다. 그 화면의 **동작**이 되는지는 알려 주지 않습니다. 동작은 별도의 확인 기록 파일에 적습니다. 카드에서 무엇을 하는지(`scenarios`)와 할 때마다 어떻게 됐는지(`runs`)를 적습니다.

```json
{
  "schemaVersion": 1,
  "scenarios": [
    {
      "id": "pay-with-saved-card",
      "version": 1,
      "from": "payment",
      "to": "order-complete",
      "given": "A card is saved",
      "action": "Press Pay",
      "expected": "The receipt opens"
    },
    { "id": "back-to-cart", "version": 1, "from": "payment", "to": "cart", "action": "Press Back", "expected": "The cart keeps its items" }
  ],
  "runs": [
    {
      "id": "2026-01-02-pay",
      "scenarioId": "pay-with-saved-card",
      "scenarioVersion": 1,
      "ranAt": "2026-01-02T09:00:00Z",
      "actual": "The receipt opened",
      "result": "passed",
      "environment": "staging",
      "commit": "0f1e2d3c4b5a69788796a5b4c3d2e1f001234567"
    }
  ]
}
```

```sh
featuremap validate examples/multi-file --checks checks.json
featuremap query examples/multi-file --card payment --checks checks.json --format md
featuremap dev examples/multi-file --checks checks.json
```

```
scenarios with a run of their current version: 1/2 (1 passed, 0 failed, 0 blocked)
```

- `result` 는 `passed`, `failed`, `blocked`(해 볼 수 없었음. `reason` 필수) 중 하나입니다. **`unverified` 는 파일에 적지 않습니다.** 시나리오의 현재 버전을 실행한 기록이 없을 때 `query` 가 보여 줍니다.
- 시나리오의 가장 높은 `version` 이 현재 버전입니다. **시나리오의 내용(카드, `given`, 동작, 기대 결과)이 하나라도 바뀌면 예전 항목을 그대로 두고 `version` 을 올린 항목을 더하세요.** 그래야 예전 실행을 무엇으로 판정했는지 남습니다. 예전 버전의 실행만 있으면 `unverified` 이고, 마지막 예전 결과는 `earlierRun` 으로 따로 나옵니다.
- `ranAt` 이 가장 늦은 실행으로 판정합니다. `ranAt` 에는 시간대가 있어야 합니다. 같은 시각이면 `failed`, `blocked`, `passed` 순으로 앞의 것을 고르고, 그래도 같으면 `id` 가 앞서는 실행을 보여 줍니다.
- `--checks` 는 여러 번 쓸 수 있고, 여러 파일을 하나로 읽습니다. 실행의 `id` 와 내용이 같으면 한 번만 세고, `id` 는 같은데 내용이 다르면 오류입니다. 같은 시나리오 버전이 두 파일에 똑같이 있으면 한 번만 세고, 한 파일에 두 번 있으면 항상 오류입니다.
- `validate --checks` 는 없는 카드, 없는 시나리오, 없는 시나리오 버전도 오류로 알립니다. 카드는 시나리오의 현재 버전만 검사합니다. 카드가 지도에서 없어지면 그 시나리오와 실행을 `--checks` 로 넘기지 않는 파일로 옮기세요.
- 연결선에는 id 가 없어서 `from` 과 `to` 로 찾습니다. 연결선이 없거나 여러 개면 후보의 이름과 함께 경고합니다. 기록은 그대로 읽고 종료 코드는 0 입니다. 같은 카드에 머무는 시나리오는 연결선이 없어도 됩니다.
- `query --checks` 는 카드마다 `checks` 를, 결과에 합계를 더합니다. `validate --checks --json` 은 개수와 `unlinkedScenarios`, `staleScenarios`, `unknownFreshness` 가 든 `checks` 를 더합니다.

이 파일은 `validate`, `query`, `dev`, `build` 가 `--checks` 를 받았을 때만 읽습니다. 지도 옆에 두어도 되지만 `flows/`, `versions/`, `replays/`, `stories/` 안에는 두지 마세요. 그 안의 JSON 은 모두 지도의 일부로 읽습니다. 사람 이름이나 개인정보는 적지 마세요.

### 기록 더하기

JSON 을 손으로 쓰지 않아도 됩니다. 해 본 바로 뒤에 실행하세요.

```sh
featuremap add-run examples/multi-file --checks checks.json --scenario pay-with-saved-card --result passed --actual "The receipt opened"
```

- 시나리오의 현재 버전에 실행 기록을 더합니다. 시각, 새 `id`, 지금 커밋의 전체 SHA 를 자동으로 채웁니다. 예전 기록은 바꾸지 않고, 이미 있는 `--id` 는 거절합니다.
- **커밋하지 않은 변경이 있으면 파일 이름을 알려 줍니다.** 기록은 더하지만, 적힌 커밋에는 그 변경이 없습니다.
- `passed`, `failed`, `blocked` 가 아닌 결과, `--reason` 없는 `blocked`, 없는 카드나 시나리오는 거절하고 아무것도 쓰지 않습니다.
- 새 시나리오면 `--from`, `--to`, `--action`, `--expected` 와 필요하면 `--given` 을 함께 적으세요. `--to` 가 없으면 같은 카드에 머무는 시나리오입니다. 파일이 없으면 만듭니다. 이미 있는 시나리오를 바꾸려면 `version` 을 올린 항목을 직접 더하세요.
- 코드가 다른 저장소에 있으면 `--repo <folder>` 를 붙이세요. Git 커밋을 찾지 못하면 `commit` 없이 더하고 알려 줍니다. `--checks` 를 여러 번 쓰면 첫 파일에 적습니다.

### 해 본 뒤에 코드가 바뀌었는지

지난달에 통과했어도 지난주에 코드가 바뀌었다면 믿기 어렵습니다. 실행에 그때의 커밋을 `commit` 으로 적으세요. 짧은 값이 아니라 `git rev-parse HEAD` 의 전체 값입니다. 커밋한 뒤에 해 보세요. 커밋하지 않은 코드로 해 보면 그 내용이 기록에 남지 않습니다.

그러면 `--checks` 가 그 커밋과 지금 코드를 비교합니다. 아직 커밋하지 않은 파일도 봅니다. 기대한 결과는 보통 도착한 화면에 나타나므로 시나리오의 두 카드(`from`, `to`)의 `agent.codeRefs` 를 모두 봅니다. 낡음 표시는 읽을 때마다 계산하고 파일에 적지 않습니다. `passed`, `failed`, `blocked` 옆에 따로 붙고 그 결과를 바꾸지 않습니다. 종료 코드도 그대로입니다.

- **낡음:** 두 카드 중 하나의 파일이 바뀌었습니다. 바뀐 파일을 함께 보여 줍니다. 변경을 되돌리면 표시도 없어집니다.
- **알 수 없음:** 최신이라고 하지 않고 이유를 보여 줍니다.

| `reason` | 뜻 |
| --- | --- |
| `no-commit` | 실행에 `commit` 이 없습니다. 해 본 앱이 더 예전 코드로 만든 것일 수 있어 `ranAt` 으로 짐작하지 않습니다. |
| `commit-not-found` | 이 저장소에 없는 커밋입니다. 얕은 복제(CI 의 기본값)라면 전체 기록을 받으세요. |
| `no-repository` | 코드가 Git 저장소에 없거나 Git 이 열지 못했습니다(Git 이 없음, 다른 사용자가 소유한 폴더). |
| `no-code-refs` | 두 카드 중 하나에 `agent.codeRefs` 가 없습니다. |
| `unmatched-code-refs` | `agent.codeRefs` 중 맞는 파일이 없는 것이 있습니다. |

코드가 다른 저장소에 있으면 `--repo <폴더>` 를 붙이세요. `--ignore`, `--shared` 와 `featuremap.capture.mjs` 의 `affected` 설정은 [`affected`](#pr-을-열기-전에) 와 똑같이 동작합니다. 설정 파일은 코드로 실행됩니다. import 를 따라가지 않는 점도 같으니 공용 코드는 `--shared` 로 알려 주세요.

### 뷰어에서 기록 보기

`dev --checks` 와 `build --checks` 는 기록을 지도 위에 보여 줍니다.

- 캔버스 카드에 통과, 실패, 막힘, 기록 없음, 낡음의 개수가 나옵니다. 표시마다 아이콘이 달라 색을 몰라도 구분됩니다. 축소하면 문제가 있는 카드에만 가장 급한 문제의 아이콘이 크게 남습니다.
- 카드를 열면 시나리오마다 기대한 결과와 실제 결과, 시각, 막힌 이유, 예전 버전의 마지막 결과가 나옵니다.
- 사이드바의 **문제 있는 화면만** 은 실패, 막힘, 기록 없음, 낡음이 있는 카드만 남깁니다. 낡았는지 알 수 없는 기록은 표시만 하고 문제로 세지 않습니다.

표시는 현재 버전의 것이라 예전 버전을 보는 동안에는 숨깁니다. `dev` 는 확인 기록 파일이 바뀌면 바로 갱신합니다. 코드를 바꾼 뒤에는 페이지를 새로 고치세요.

**`--checks` 로 만든 페이지에는 적은 내용이 들어 있습니다.** 팀만 볼 내용이라면 공개하지 마세요. `--reader` 페이지는 공개용이라 `--reader` 와 `--checks` 를 함께 쓰면 오류를 내고 아무것도 만들지 않습니다.

## PR 을 열기 전에

카드마다 `agent.codeRefs` 에 소스 파일을 적어 두세요. 그러면 명령 두 개로 이 브랜치가 건드린 화면만 다시 찍고 전후 비교를 준비합니다.

```sh
featuremap capture featuremap --affected --base-url http://localhost:3000
featuremap pr-table featuremap --image-url 'https://github.com/me/shop/blob/pr-screenshots/my-branch/{file}?raw=true' --out /tmp/pr-table
```

- **`capture --affected`** 는 브랜치가 main 에서 갈라진 뒤 `codeRefs` 파일이 바뀐 카드만 찍습니다. 커밋하지 않은 파일과 새 파일도 봅니다. 지도 파일과 지도의 그림(그 지점에서 쓰던 그림도)은 세지 않습니다. 브라우저 없이 목록만 보려면 `featuremap affected featuremap` 을 쓰세요. 기준 브랜치 이름이 다르면 `--since <ref>` 를 넣습니다.
- **`pr-table`** 은 같은 지점의 스크린샷과 비교해 전후 이미지(PNG), PR 본문에 붙일 `table.md`, 표 전체를 한 장에 담은 `table.png` 를 만듭니다. 넓은 화면에서는 전후가 나란히, 휴대폰에서는 위아래로 놓입니다. 다시 저장했을 뿐 픽셀이 같은 이미지는 빼고, 바뀐 화면이 없으면 표를 만들지 않습니다.
- **`pr-table --before <이전 지도>`** 는 Git 대신 지도의 다른 사본(이미지가 함께 있는 파일이나 폴더)과 비교합니다. 저장소 밖에 있는 지도에 쓰세요. `--since` 와 함께 쓸 수 없습니다.
- **이미지는 직접 올립니다.** GitHub 이 읽을 수 있는 곳이면 어디든 됩니다. `--image-url` 에 올릴 주소를 적고 파일 이름 자리에 `{file}` 을 넣으세요.

`codeRefs` 에는 파일, 폴더, `src/cart/*.tsx` 같은 패턴을 저장소 맨 위나 지도보다 위에 있는 폴더 기준으로 적습니다. `src/cart.ts:42`, `src/cart.ts#Cart` 도 됩니다. `*` 는 이름 하나 안의 아무 글자, `**` 는 여러 단계의 폴더입니다. `{a,b}` 는 지원하지 않습니다.

**놓칠 수 있는 것:** import 는 따라가지 않습니다. 그래서 `codeRefs` 가 없는 카드, 맞는 파일이 없는 `codeRefs`, 어느 카드에도 적히지 않은 바뀐 파일을 결과에 함께 알려 줍니다. 그중 공용 코드가 있으면 `--shared` 로 적거나 `--card` 로 직접 고르세요.

**공용 파일과 상관없는 파일:** `--shared 'src/styles/**'` 는 그 파일이 바뀌면 모든 카드를 다시 찍고, `--ignore '**/*.test.ts'` 는 그 파일을 결과에서 뺍니다. 둘 다 여러 번 쓸 수 있고 `codeRefs` 와 같은 방식으로 적습니다. 뺀 파일은 공용이어도 세지 않습니다. 계속 쓰려면 촬영 설정에 적으세요. 명령줄 값은 여기에 더해집니다. `flows` 를 적으면 그 흐름의 카드만 대상이 됩니다.

```js
// featuremap.capture.mjs
export default {
  affected: {
    ignore: ['**/*.test.ts', 'docs/**'],
    shared: [{ files: ['src/styles/**'] }, { files: ['src/checkout/**'], flows: ['checkout'] }],
  },
}
```

**지도가 코드와 다른 저장소에 있을 때:** `--repo` 에 코드 폴더를 적으세요. `--since` 와 `codeRefs` 를 그 저장소에서 읽습니다. 저장소 안의 하위 폴더도 됩니다.

```sh
featuremap affected ./map --repo ../shop --since origin/main
featuremap capture ./map --affected --repo ../shop/packages/web --base-url http://localhost:3000
featuremap validate ./map --repo ../shop
```

`validate --repo` 는 맞는 파일이 없는 `codeRefs` 를 알려 주며 종료 코드는 0 입니다. 폴더 위치는 컴퓨터마다 달라서 `--repo` 는 설정 파일에 적지 않습니다. `pr-table` 에는 `--repo` 가 없습니다. 비교할 스크린샷이 지도 옆에 있기 때문입니다.

`affected` 도 촬영 설정 파일을 코드로 실행하니 믿을 수 없는 브랜치에서는 돌리지 마세요.

## 흐름 재생하기

`featuremap record` 는 적어 둔 단계대로 앱을 조작하면서 녹화합니다. 녹화가 있으면 뷰어에 **Replay** 버튼이 생깁니다. 점이 연결선을 따라 움직이고, 현재 카드가 밝아지고, 그 위에서 녹화가 클릭과 입력 값과 함께 재생됩니다.

```sh
npm i -D playwright && npx playwright install chromium
featuremap record featuremap --base-url http://localhost:3000
featuremap dev featuremap --open
featuremap video featuremap --replay signup --out signup.mp4
```

단계는 `featuremap.capture.mjs` 의 `replays` 에 적습니다.

```js
export default {
  baseUrl: 'http://localhost:3000',
  replays: {
    signup: {
      title: 'Sign up',
      path: '/signup',
      steps: [
        { card: 'signup', title: '이메일 쓰기', type: (page) => page.getByLabel('Email'), value: 'kim@example.com' },
        { card: 'signup', title: '사진 넣기', chooseFiles: (page) => page.getByText('Add photo'), files: ['fixtures/me.png'] },
        { card: 'home', title: '시작하기', click: (page) => page.getByRole('button', { name: 'Start' }) },
      ],
    },
  },
}
```

단계마다 카드 하나와 `click`, `type`(+`value`), `chooseFiles`(+`files`) 중 하나를 적습니다. `type` 은 가리킨 요소(입력칸, 편집기 전체, 편집기 안의 문단 하나)에 있던 글을 지우고 씁니다. 그 요소의 끝에 이어 쓰려면 `append: true` 를 넣으세요. 써도 글자가 그대로면 그 단계는 실패하고 아무것도 저장하지 않습니다. `after` 는 동작이 끝난 뒤 실행되며 스크롤 같은 데 씁니다. `viewport`, `theme`, `hide` 같은 촬영 설정도 그대로 쓸 수 있습니다. 이어지는 두 카드 사이에 연결선이 없으면 `record` 가 알려 줍니다. 브라우저가 답하지 않으면 무엇을 기다리다 멈췄는지 알리고 끝냅니다. 직접 적은 `beforeOpen`, `afterOpen`, `files`, `after` 는 5분까지, `stepTimeout` 이 더 길면 그만큼 기다립니다.

결과는 `replays/<id>.webm` 과 `replays/<id>.json` 입니다. JSON 에는 단계별 카드, 시각, 위치, 값이 들어갑니다. 화면에 보이는 것과 입력한 값이 모두 파일에 남으니 예시 데이터를 쓰세요. 비밀번호 칸에 입력한 값은 점으로 저장합니다.

| 키 | 재생 중 동작 |
| --- | --- |
| `Space` 또는 `K` | 재생 / 일시정지 |
| `←` `→` | 이전 / 다음 단계 |
| `Home` | 처음부터 |
| `<` `>` | 느리게 / 빠르게 |
| `Esc` | 닫기 |

움직임 줄이기를 켜면 화면과 점이 미끄러지지 않고 바로 옮겨 갑니다. 주소에 `?replay=<id>` 를 넣으면 재생 화면이 열립니다.

`featuremap video` 는 재생되는 지도를 찍어 H.264 mp4 로 저장합니다. X, 인스타그램, 링크드인, GitHub 에 올릴 수 있는 형식입니다. 기본은 1920×1080, 30fps 이고 세로 영상은 `--size 1080x1920`, 다크는 `--theme dark` 를 씁니다.

녹화에는 Playwright 1.64 이상이(`{ channel: 'chrome' }` 을 쓰면 `npx playwright install ffmpeg` 도 한 번), 내보내기에는 libx264 가 든 [ffmpeg](https://ffmpeg.org) 도 필요합니다(`brew install ffmpeg`, `apt install ffmpeg`). 브라우저는 WebM 과 AV1 만 만들 수 있기 때문입니다. 둘 다 무료이고 선택 설치입니다. featuremap 은 설치된 ffmpeg 를 실행만 하고 함께 배포하지 않습니다. libx264 가 든 빌드는 GPL 입니다.

## PR 에 붙이는 스토리라인

`S` 나 **Canvas** 옆 스토리라인 버튼을 누르고 원하는 순서로 카드를 누르세요. 캔버스와 목록 모두에서, 다른 흐름의 카드도 고를 수 있습니다. 순서는 작은 그림을 끌거나 그림 위에서 화살표 키로 바꿉니다.

- **여기부터 여기까지:** `Shift` 를 누른 채 카드를 누르거나, 경로 버튼을 누른 뒤 카드를 누르면 마지막에 고른 카드부터 연결선을 따라 사이 카드가 모두 들어갑니다.
- **Preview** 는 번호, 제목, 화살표의 이동 조건과 함께 화면을 나란히 보여줍니다. 점선 화살표는 두 카드 사이에 직접 연결선이 없다는 뜻입니다. 화면마다 [카드에 나오는 이미지](#카드에-나오는-이미지)를 쓰고, 한 열만 고를 수도 있습니다. Diff 를 켜면 변경 표시와 전후 나란히 보기를 쓸 수 있습니다.
- **Copy PNG** 는 이미지 한 장을 복사합니다. GitHub 글쓰기 칸에 바로 붙여넣으세요. 브라우저가 막으면 파일로 저장합니다.
- **Copy Markdown** 은 배포된 이미지 주소로 만든 표와, 그 스토리라인을 다시 여는 링크를 복사합니다.
- **순서대로** 는 화면을 한 장씩 넘겨 보여 주고 GIF 나 영상으로 저장합니다. [스토리라인을 GIF 나 영상으로 저장하기](#스토리라인을-gif-나-영상으로-저장하기)를 보세요.

고른 카드는 URL 에 담기므로 **링크 복사** 로도 공유됩니다.

한계:

- 마크다운에는 누구나 열 수 있는 이미지가 필요합니다. `localhost`, 사설 주소, 로그인이 필요한 이미지라면 PNG 를 쓰세요. 주소는 공개된 것 같지만 VPN 에서만 열리는 곳은 구분하지 못합니다.
- 마크다운은 이미지 사본이 아니라 주소를 가리킵니다. 나중에 배포하면서 같은 주소의 파일이 바뀌면 예전 PR 의 그림도 바뀝니다. 표에 버전이 적히지만 그림이 그대로 남는 것은 PNG 뿐입니다. 마크다운 그림을 고정하려면 파일 이름에 버전을 넣으세요(`login-v1.1.webp`).
- 다른 사이트의 이미지는 그 사이트가 허용할 때만(CORS) PNG 에 들어갑니다. 아니면 "Image unavailable" 로 표시됩니다.

### 스토리라인을 GIF 나 영상으로 저장하기

미리보기 위쪽에서 **순서대로** 를 고르세요. 화면이 번호, 제목과 함께 한 장씩 크게 나오고, 다음 화면으로 넘어가기 직전에 화살표의 이동 조건이 보입니다. 그림 아래 막대를 누르면 그 화면으로 갑니다. 시스템에서 움직임 줄이기를 켰다면 **재생** 을 누를 때까지 기다립니다.

- **내용 확대** 는 처음부터 켜져 있습니다. 빈 배경을 빼고 팝업처럼 내용이 있는 부분을 키웁니다. 사진이나 꽉 찬 화면처럼 그 부분이 뚜렷하지 않으면 전체 화면을 보여 줍니다. **영역 고치기** 로 키울 부분을 직접 고를 수도 있습니다. 고른 영역은 미리보기를 닫을 때까지만 남고 지도 파일에는 쓰지 않습니다.
- **GIF 저장** 은 모든 브라우저에서 되고 PR 에 바로 붙여넣을 수 있습니다. 버튼 옆에 예상 크기가 나옵니다.
- **영상 저장** 은 메신저와 발표 도구에서 열리는 MP4(H.264)를 만듭니다. 브라우저가 H.264 를 만들지 못하면 버튼이 꺼지고 GIF 를 안내합니다.

모두 브라우저 안에서 만들고 이미지를 밖으로 보내지 않습니다. [파일 하나로 만든 지도](#지도를-파일-하나로-보내기)에서도 인터넷 없이 됩니다. 저장한 파일은 속도, 테마, 전후 함께 보기까지 미리보기와 같습니다. 사진이 많으면 GIF 가 많이 커지니 영상이 나을 때가 많습니다.

## 저장된 스토리라인

여정에 이름을 붙여 지도에 저장합니다. 단계는 카드를 가리키기만 하므로 같은 카드가 여러 스토리라인에 나오거나 한 스토리라인에 두 번 나와도 됩니다. **카드를 복제할 필요가 없습니다.**

1. 위에서처럼 카드를 고르고 아래 막대의 **{ }** 를 누르면 스토리라인이 JSON 으로 복사됩니다.
2. `id` 와 `title` 을 원하는 이름으로 고쳐 `featuremap.json` 의 `stories` 에 넣거나, 폴더 지도라면 `stories/<id>.json` 으로 저장합니다.
3. 단계에 `column` 을 적으면 [그 단계의 이미지](#카드에-나오는-이미지)를 고를 수 있습니다.

그러면 사이드바에 **화면 / 스토리라인** 탭이 생기고, 캔버스의 흐름 메뉴에도 스토리라인이 나옵니다. 캔버스와 목록 모두에서 단계 번호와 함께 볼 수 있습니다. 상세, 버전 비교, 주소는 모두 원래 카드를 가리킵니다. 눈 모양 버튼은 위와 같은 미리보기를 엽니다. 읽기 모드에서는 **이전**, **다음** 이 스토리라인 순서를 따릅니다.

- 두 카드 사이에 지도의 연결선이 없으면 점선 화살표입니다. 연결선은 한 흐름 안에만 있으므로 다른 흐름으로 넘어가는 단계는 늘 점선입니다.
- 카드 하나라도 없는 버전에서는 그 스토리라인을 숨깁니다.
- `stories` 가 없는 지도의 화면은 전과 같습니다.
- 이미 복제한 카드를 자동으로 합치지는 않습니다. 정말 같은 화면인지 확인하고 하나만 남긴 뒤 스토리라인이 그 카드를 가리키게 하세요.

## PR 에 바뀐 화면 댓글 달기

파일 하나만 넣으면 됩니다. PR 이 카드를 추가·변경·삭제하면 전후 화면을 표로 댓글에 달아 줍니다.

```yaml
# .github/workflows/featuremap.yml
name: featuremap
on: pull_request
permissions:
  contents: read
  pull-requests: write
concurrency:
  group: featuremap-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  screens:
    runs-on: ubuntu-latest
    steps:
      - uses: handykang/featuremap/actions/pr-comment@<커밋 SHA>
        with:
          path: featuremap
```

액션은 릴리스의 전체 커밋 SHA 로 고정하세요: `gh api repos/handykang/featuremap/commits/v0.11.1 --jq .sha`. `@v0.11.1` 도 되지만, 태그는 옮겨질 수 있고 커밋은 그렇지 않습니다. `path` 는 `featuremap.config.json` 이 있는 폴더나 JSON 파일입니다. 댓글 언어는 `meta.lang` 을 따릅니다.

- **댓글은 하나입니다.** 다시 푸시하면 같은 댓글을 고칩니다. 변경을 되돌리면 "바뀐 화면 없음"으로 바뀌고, 카드를 건드리지 않은 PR 에는 달지 않습니다. `paths` 조건은 넣지 마세요. 되돌린 것을 알아채지 못합니다.
- **비교 기준:** 브랜치가 갈라진 지점과 비교합니다. 파일 이름이 같아도 그림이 바뀌면 변경입니다. `checkedAt`, `shot`, `cover`, 캔버스 위치는 보지 않습니다. 설명만 바뀐 카드는 그림 없이 이름만 적습니다.
- **그림은 나중에 바뀌지 않습니다.** 주소에 커밋 SHA 가 들어갑니다.
- **포크와 Dependabot PR:** GitHub 이 읽기 전용 토큰을 주기 때문에 댓글 대신 실행 결과 요약(job summary)에 같은 표를 남깁니다. `pull_request_target` 에서는 실행을 거부합니다.
- **안전:** GitHub API 로 JSON 과 파일 목록만 읽습니다. PR 의 코드를 받거나 실행하지 않고, 카드 글로 사람을 부르거나 이슈를 연결할 수 없습니다.

한계:

- 비공개 저장소의 그림은 그 저장소를 볼 수 있는 계정으로 로그인한 브라우저에서만 보입니다. 알림 메일에서는 보이지 않고, 모바일 앱에서도 안 보일 수 있습니다.
- 다른 사이트의 그림은 표시하지 않습니다. GitHub 모바일 앱에서는 WebP 가 안 보일 수 있으니 PNG 를 권합니다.
- 강제 푸시로 사라진 커밋의 그림은 언젠가 안 보일 수 있지만, 댓글은 항상 마지막 푸시를 가리킵니다.

## AI 에이전트용

에이전트에게 [`llms.txt`](llms.txt)(<https://featuremap.handykang.com/llms.txt> 에서도 제공)를 알려 주세요. 스키마, CLI, 5W1H 카드 작성법이 들어 있습니다. 에이전트는 문서 전체 대신 `featuremap query` 로 필요한 조각만 가져가야 합니다.

## 뷰 공유

데모는 상태를 URL 에 담습니다. 상단 바의 **링크 복사** 버튼을 쓰거나 직접 만드세요.

`?dataset=photosorter|chulgang|shopfront|single&flow=<flowId>&card=<cardId>&view=list|canvas&v=<version>&diff=<fromVersion>&story=<cardId>&story=<cardId>&storyview=1&storyline=<storyId>&step=<n>&storylineview=1&replay=<replayId>&lang=ko|en|ja`

`story` 는 고른 카드마다 순서대로 반복하고, `storyview=1` 은 미리보기를 엽니다. 다른 앱에 넣은 뷰어에서는 `defaultStory` 와 `defaultStoryOpen` 으로 같은 값을 줍니다.

`storyline` 은 [저장된 스토리라인](#저장된-스토리라인)을 엽니다. 같은 카드가 두 번 나올 때 `card` 와 함께 쓰는 `step` 이 몇 번째 단계인지 정하고, `storylineview=1` 은 미리보기를 엽니다. 다른 앱에 넣은 뷰어에서는 `defaultStorylineId`, `defaultStorylineStep`, `defaultStorylineOpen` 입니다.

값을 넣지 않으면 현재 버전을 캔버스로, Diff 는 끈 상태로 엽니다.

예: <https://featuremap.handykang.com/demo/?dataset=photosorter&view=canvas&v=1.1.0&diff=1.0.0>. 데모의 JSON 업로드는 파일당 5MB, 50개, 총 15MB 로 제한됩니다.

## 설정 & 커스터마이징 가이드

[English version](README.md#configuration--customization-guide)

뷰어의 모든 화면 요소는 JSON 이 결정합니다. 아래 표는 어떤 필드가 UI 의 어느 영역을 제어하는지 보여 줍니다. 필드 이름은 [`packages/schema/src/schema.ts`](packages/schema/src/schema.ts) 와 같습니다.

### UI ↔ JSON 매핑

| UI 영역 | JSON 필드 | 제어하는 것 |
| --- | --- | --- |
| 상단 헤더 | `meta.name` | `featuremap \| <meta.name> / <group> / <flow>` 에서 프로젝트명. 그룹 구간은 넓은 화면(`2xl`)에서만 보입니다. |
| 좌측 사이드바 그룹 헤더 | `flows[].group` | `group` 이 같은 플로우를 한 헤더 아래에 모읍니다. |
| 좌측 사이드바 플로우 행 | `flows[].title`, `flows[].cards` | 플로우 이름과 카드 수. 카드 수는 `cards.length` 로 자동 계산하니 직접 적지 않습니다. 이름 앞 점은 diff 를 켰을 때 변경 상태를 나타냅니다. |
| 카드의 신선도 표시(목록 뷰) | `cards[].views.<column>.checkedAt`, `meta.staleAfterDays` | 가장 최근 `checkedAt` 날짜를 시계 칩으로 보여 줍니다. 날짜가 `meta.staleAfterDays`(기본 `30`) 보다 오래되면 호박색으로 바뀝니다. |
| 사이드바 **AUDIENCE (WHO)** 필터 칩 | `meta.audiences.<key>.label`, `meta.audiences.<key>.tone` | 대상별 칩 하나. `label` 은 글자, `tone` 은 색(`neutral`, `sky`, `violet`, `emerald`, `amber`, `rose`)입니다. |
| 카드의 대상 배지와 필터 결과 | `cards[].conditions.who` | `meta.audiences` 에 있는 키여야 합니다. 칩을 고르면 `who` 에 그 키가 들어 있는 카드만 남습니다. |
| 화면 미리보기 모양 | `meta.frame`, `meta.columns[].frame` | `desktop`, `tablet`, `mobile`, `phone`. 컬럼의 `frame` 이 `meta.frame` 보다 우선합니다. 컴팩트 카드가 해당 기기 비율로 그려집니다. |
| 화면 미리보기 컬럼 | `meta.columns[]`, `cards[].views` | 컬럼(`kind`: `figma`, `web`, `app`, `image`) 하나가 미리보기 하나입니다. `views` 의 키는 `meta.columns` 에 있어야 합니다. |
| 캔버스 카드의 이미지 | `cards[].cover`, `cards[].views.<column>.image` | [카드에 나오는 이미지](#카드에-나오는-이미지) 참고. |
| 스크린샷 아래 줄(목록 뷰) | `cards[].views.<column>.shot` | 검증 상태, 환경, 빌드, 찍은 날. |
| 상세 패널: 5W1H | `cards[].conditions` | `who`, `when`, `where`, `what`, `why`, `how`, `ifBlocked`. |
| 상세 패널: 에이전트 바인딩 | `cards[].agent` | `routes`, `codeRefs`, `guards`, `testRefs`. |
| 버전 선택, diff 배지, Before/After | `meta.currentVersion`, `versions[]` | [버전 관리와 diff](#버전-관리와-diff) 참고. |

### 카드에 나오는 이미지

캔버스 카드에는 이미지가 한 장 나옵니다. 위에서부터 이미지가 있는 규칙을 씁니다.

1. 상단 막대에서 고른 컬럼. 이미지가 있는 컬럼이 두 개 이상이면 고르는 단추가 나오고, 고른 값은 링크에 남습니다(`column=<key>`). 그 컬럼에 이미지가 없는 카드는 다른 이미지로 바꾸지 않고 없다고 알려 줍니다.
2. [저장된 스토리라인](#저장된-스토리라인)에서는 단계에 적은 `column`.
3. 카드의 `cover`.
4. 휴대폰에서 연 [읽기 모드](#읽기-모드-사용자에게-지도-보여-주기)라면 휴대폰 컬럼.
5. `web` 컬럼, 그다음 `meta.columns` 순서에서 이미지가 있는 첫 컬럼.

이미지가 없으면 **아직 안 찍음**, **이 열에는 없음**, **안내**(`kind: "guide"`), **해당 없음**(모든 컬럼이 `null`) 중 하나가 나옵니다. **이미지를 불러오지 못함**은 지도에 적힌 파일을 열 수 없다는 뜻이니 경로를 확인하세요.

### 카드 작성 원칙: 추측하지 않기

- **`conditions`:** 확인한 내용만 5W1H 로 적습니다. **모르는 항목은 그럴듯하게 쓰지 말고 생략합니다.** 비어 있으면 "미확인"으로 표시되고, diff 와 `featuremap query` 도 같은 방식으로 다룹니다.
- **`ifBlocked`:** 진입 조건을 만족하지 못했을 때 사용자가 보는 것(리다이렉트, 에러, 빈 상태)을 적습니다.
- **`agent`:** `routes` 는 URL 경로나 딥링크, `codeRefs` 는 소스 파일, `guards` 는 권한·피처 플래그 검사, `testRefs` 는 그 화면을 다루는 테스트입니다. 저장소에 실제로 있는 것만 적습니다.
- **`who`:** 라벨이 아니라 audience 키를 씁니다. `meta.audiences` 에 없는 키는 검증에서 실패합니다.

### 안내 카드, 대표 이미지, 스크린샷 출처, 저장한 스토리

모두 선택 필드입니다. 모두 뷰어에 나오고, 스토리는 `featuremap query --story` 로 단계 순서대로 읽을 수도 있습니다.

| JSON 필드 | 적는 것 |
| --- | --- |
| `cards[].kind` | 화면 없이 설명만 하는 카드에 `guide` 를 적습니다. 보통 화면(`screen`)이면 생략합니다. |
| `cards[].cover` | 카드를 대표할 이미지가 있는 컬럼. `meta.columns` 에 있는 키여야 합니다. |
| `cards[].views.<column>.shot` | 스크린샷의 출처: `source`(`capture`, `manual`, `design`), `environment`(`staging` 같은 이름. 주소는 안 됩니다), `build`, `capturedAt`(`YYYY-MM-DD`), `verification`(`unchecked`, `verified`, `rejected`), `masked`(개인정보를 가렸으면 `true`), `fingerprint`(`sha256:` 과 16진수 64자리). |
| `stories[]` 또는 `stories/*.json` | 이름을 붙인 카드 순서: `id`, `title`, `subtitle`, 그리고 `card` 와 선택 항목 `column` 을 가진 `steps`. 같은 카드가 여러 번 나와도 됩니다. |

```json
{
  "id": "first-order",
  "title": "첫 주문하기",
  "steps": [{ "card": "home" }, { "card": "checkout", "column": "web" }]
}
```

`shot` 은 `featuremap capture` 가 [새 이미지마다](#스크린샷의-출처) 채웁니다. `featuremap diff` 는 `shot` 을 보지 않으므로 다시 찍은 것만으로는 변경이 되지 않습니다. 예전 버전은 이 필드를 쓴 지도를 거부합니다. 쓰기 전에 CLI, 뷰어, [PR 댓글 액션](#pr-에-바뀐-화면-댓글-달기)의 커밋 SHA 를 먼저 올리세요.

### 버전 관리와 diff

버전 관리는 하이브리드입니다. 설정의 `versions[]` 가 릴리스 목록이고, 각 릴리스는 고정된 스냅샷을 가리킬 수 있습니다.

1. 맵을 수정합니다. 문서는 항상 `meta.currentVersion` 의 상태를 나타냅니다.
2. `featuremap snapshot featuremap.json --version 1.1.0` 으로 릴리스를 고정합니다. `versions/<version>.json` 을 만들고 `versions[]` 에 버전을 등록합니다. `versions[]` 항목에 `snapshot` 을 인라인으로 넣을 수도 있습니다.
3. 뷰어 상단에서 버전을 고르고 diff 를 켭니다. 카드와 플로우를 기준 버전과 비교해 `added`, `changed`, `removed` 로 표시하고, 바뀐 카드는 달라진 5W1H 필드를 보여 줍니다.
4. 터미널에서는 `featuremap diff <path> --from 1.1.0 --to current` 가 같은 비교를 출력합니다.

`lifecycle.since`, `updatedIn`, `deprecatedIn`, `status` 는 카드에 붙는 별도 라벨이며 diff 계산에는 쓰이지 않습니다.

## 데모 앱 vs 내 프로젝트

<https://featuremap.handykang.com/demo/> 라이브 데모는 [`apps/web`](apps/web) 앱입니다. 프로젝트에 featuremap 을 붙여 쓸 때 보이는 화면과는 다릅니다.

| | 라이브 데모 (`apps/web`) | 내 프로젝트 (`<FeatureMapViewer />`, `featuremap dev`, `featuremap build`) |
| --- | --- | --- |
| 샘플 전환 버튼: `PhotoSorter`, `Shopfront`, `Single`, `출강이오` | 보임 | **보이지 않음.** 내 데이터만 렌더링됩니다. |
| **JSON** 업로드 버튼 | 보임 | **보이지 않음.** |
| 상단 바에 들어가는 방식 | 데모가 `<FeatureMapViewer />` 의 선택 prop `headerExtra` 로 넘깁니다 | 직접 넘기지 않으면 `headerExtra` 는 비어 있습니다 |
| `featuremap` 로고 | 선택 prop `brandLink`(`{ href, label }`)로 소개 페이지에 연결됩니다 | `brandLink` 를 넘기지 않으면 링크가 아닌 글자로만 보입니다 |
| 데이터 | 내장 샘플, 또는 업로드한 파일(파일당 5MB, 50개, 합계 15MB) | 내가 로드한 JSON |
| URL 상태 | `?dataset=...` 로 샘플 선택 | `dataset` 파라미터 없음. 나머지 링크 파라미터는 동일 |

즉 샘플 4개 전환 버튼과 업로드 버튼은 데모 앱의 장식입니다. 내 앱에서 `<FeatureMapViewer document={document} />` 는 내 문서만 렌더링하고, `featuremap dev` 와 `featuremap build` 도 지정한 디렉터리만 보여 줍니다. 상단 바에 직접 만든 컨트롤을 넣고 싶다면 `headerExtra` 로 넘기세요.

## 모노레포 패키지

| 경로 | 역할 |
| --- | --- |
| [`packages/schema`](packages/schema) | `@featuremap/schema`: Zod 스키마, 생성된 JSON Schema, `loadFeatureMap`, `diffFeatureMaps`, `queryFeatureMap` |
| [`packages/cli`](packages/cli) | `@featuremap/cli`: `featuremap` 바이너리. `dev`/`build` 를 위해 빌드된 뷰어를 내장 |
| [`packages/react`](packages/react) | `@featuremap/react`: 임베드용 `<FeatureMapViewer />` (React 19, Tailwind CSS v4, Motion, beUI) |
| [`packages/pr-comment`](packages/pr-comment) | [`actions/pr-comment`](actions/pr-comment) GitHub Action 의 소스. `pnpm build` 가 커밋된 `index.mjs` 를 다시 만듭니다 |
| [`apps/web`](apps/web) | <https://featuremap.handykang.com/> 소개 페이지와 <https://featuremap.handykang.com/demo/> 라이브 데모. Cloudflare Pages 가 빌드하고 배포 |
| [`apps/viewer`](apps/viewer) | CLI 가 내장해 서빙하는 독립 실행형 뷰어 번들 |

## 예제 데이터셋

| 경로 | 내용 |
| --- | --- |
| [`examples/photosorter`](examples/photosorter) | 공개 앱 PhotoSorter 의 실제 스크린샷, 세 버전(1.0.0 → 1.2.0)과 재생 하나 |
| [`examples/chulgang`](examples/chulgang) | 한국어 샘플(출강이오): 분기 캔버스, 2.0.0 → 2.1.0 diff |
| [`examples/multi-file`](examples/multi-file) | `featuremap.config.json` + `flows/*.json` + `versions/*.json`, 한국어와 일본어 번역 |
| [`examples/single-file`](examples/single-file) | `featuremap.json` 하나 |

## 설계 원칙

1. **기본은 엄격하게.** `titel`, `ifBlock` 같은 오타는 조용히 사라지지 않고 즉시 실패합니다.
2. **추측하지 않는다.** 비어 있는 5W1H 필드는 "확인 못 함"이며, 그럴듯한 문장보다 낫습니다.
3. **모델은 하나, 레이아웃은 둘.** 단일 파일과 디렉터리가 같은 문서로 로드됩니다.
4. **버전 번호는 따로.** `schemaVersion` 은 포맷, `meta.currentVersion` 과 `versions[]` 는 제품, `featuremap --version` 은 도구입니다.
5. **에이전트는 조각을 읽는다.** `featuremap query` 는 일치하는 카드만 돌려줍니다.

## 개발

```sh
pnpm install
pnpm build       # schema -> react -> viewer -> cli (CLI 가 apps/viewer/dist 를 내장)
pnpm typecheck
pnpm test
pnpm test:e2e    # 실제 브라우저로 촬영과 재생 확인: npx playwright install chromium
pnpm viewer:table --since origin/main --out /tmp/viewer-table    # 뷰어 자체의 전후 비교
```

`pnpm viewer:table` 은 뷰어를 바꾸는 PR 에 씁니다. 브랜치가 갈라진 지점의 뷰어는 임시 worktree 에서, 지금 뷰어는 작업 폴더에서 빌드해 같은 샘플 지도를 열고, 찍은 화면을 `pr-table --before` 에 넘깁니다. 1분쯤 걸리고 `--image-url` 도 받습니다. 찍을 화면은 [`tools/viewer-map`](tools/viewer-map) 에 있으니 뷰어에 새 화면이 생기면 카드를 추가하세요. 이전 뷰어가 지금의 샘플 지도를 열지 못하면 그때의 샘플을 보여 줍니다.

새 버전을 내는 순서는 [docs/releasing.md](docs/releasing.md) 에 있습니다.

소개 페이지와 데모를 하위 경로로 서빙하려면 `VITE_BASE_PATH=/docs/ pnpm build` 로 빌드하세요(기본 `/`).

소개 페이지의 그림과 영상은 CLI 로 만듭니다. `pnpm --filter @featuremap/web run home:media` 로 다시 만들 수 있습니다(먼저 빌드해야 하고 Chrome, ffmpeg, cwebp 가 필요합니다).

## 로드맵

완료: 스키마와 로더, 버전 diff, CLI(`dev`, `build`, `capture`, `record`, `video`, `migrate`), React 뷰어, 실제 스크린샷 라이브 데모. 예정: Figma 동기화, 에이전트용 MCP 서버, 이후 `schemaVersion` 마이그레이션 도구.

## 라이선스

[MIT](LICENSE)
