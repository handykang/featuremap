# featuremap

A feature and screen flow map that **humans and AI agents read from the same JSON**.

Every screen is a card. Every card says who can see it, when, from where, what they do there, why it exists, how it is triggered and what happens when the conditions are not met (**5W1H**). Every card also knows the version it was introduced in. An agent can ask "which screens can an admin reach, and which files guard them?" without reading the whole document.

## Live demo

**https://handykang.github.io/featuremap/**

The demo opens the [PhotoSorter](examples/photosorter) dataset with real screenshots captured from the public app. It starts on the `1.0.0 → 1.1.0` diff, so one click on the *First screen* card opens the Before/After slider with the real images.

- **List and canvas views** of every screen card, grouped by flow.
- **Version diff** (`Added` / `Changed` / `Removed`) with per-field 5W1H changes.
- **Detail drawer** with 5W1H, agent bindings (routes, code refs, guards, tests) and a Before/After slider.
- **Dataset switcher** for PhotoSorter, Shopfront (multi-file) and Single-file, plus a *JSON* button to load your own files.
- Light and dark themes, command palette (`⌘K`).

The deploy workflow is [`deploy-pages.yml`](.github/workflows/deploy-pages.yml). To serve the app from a sub path locally, build with `VITE_BASE_PATH=/featuremap/ pnpm build` (default `/`).

> Phase 1 (schema, loaders, version diff, CLI) and Phase 2 (React viewer, Tailwind v4, Motion, beUI) are both in this repository.

한국어 요약은 [아래](#한국어-요약)에 있습니다. 라이브 데모: <https://handykang.github.io/featuremap/>

## For AI agents

Point an agent at [`llms.txt`](llms.txt) (also served at <https://handykang.github.io/featuremap/llms.txt>). It covers the schema, the CLI and how to write 5W1H cards.

## Share a view

The demo keeps its state in the URL, so you can send a teammate an exact screen or version diff. Use the **링크 복사 (Copy link)** button in the top bar, or build the link yourself:

`?dataset=photosorter|chulgang|shopfront|single&flow=<flowId>&card=<cardId>&view=list|canvas&v=<version>&diff=<fromVersion>`

Unknown `flow`, `card`, `v` or `diff` values fall back to the defaults. Example: <https://handykang.github.io/featuremap/?dataset=photosorter&view=canvas&v=1.1.0&diff=1.0.0>

JSON uploads in the demo are limited to 5MB per file, 50 files and 15MB in total.

## Design principles

1. **Strict by default.** Unknown fields are errors, so a typo like `titel` or `ifBlock` fails at once instead of silently disappearing.
2. **Do not guess.** Every 5W1H field is optional. An empty field means "not verified", which is better than a plausible sentence.
3. **One model, two layouts.** A single `featuremap.json` and a directory of many files load into the same normalized document.
4. **Two version axes.** `schemaVersion` is the format. `meta.currentVersion` and `versions[]` are the product.
5. **Agents read slices.** `featuremap query` returns only the matching cards with their 5W1H, routes and code references.

## Packages

| Package | Purpose |
| --- | --- |
| [`@featuremap/schema`](packages/schema) | Zod schemas, generated JSON Schema, `loadFeatureMap`, `diffFeatureMaps`, `queryFeatureMap` |
| [`@featuremap/cli`](packages/cli) | The `featuremap` binary: `validate`, `snapshot`, `diff`, `query` |

Requirements: Node 20+, pnpm.

```sh
pnpm install
pnpm build
node packages/cli/dist/bin.js validate examples/multi-file
```

## Layouts

### Single file

```text
featuremap.json
```

### Multiple files

```text
featuremap.config.json     meta + versions[]
flows/*.json               one flow per file, merged in filename order
versions/<version>.json    snapshots of released versions
```

`loadFeatureMap(path)` accepts either a file or a directory. Both produce the same `FeatureMapDocument`, with every snapshot resolved inline.

Snapshots are hybrid: a `versions[]` entry may carry an inline `snapshot: { flows }`, reference a file with `snapshot: "versions/1.1.0.json"`, or omit the field when `versions/<version>.json` exists next to the config.

See [`examples/single-file`](examples/single-file) and [`examples/multi-file`](examples/multi-file).

## Schema

JSON Schema files are generated from the Zod schemas and checked by a test, so they cannot drift:

| File | Describes |
| --- | --- |
| `packages/schema/schema/v1.json` | single `featuremap.json` |
| `packages/schema/schema/v1-config.json` | `featuremap.config.json` |
| `packages/schema/schema/v1-flow.json` | `flows/*.json` |
| `packages/schema/schema/v1-snapshot.json` | `versions/*.json` |

Point editors and agents at it with `"$schema": "./node_modules/@featuremap/schema/schema/v1.json"`. Regenerate with `pnpm schema:generate`.

```jsonc
{
  "schemaVersion": "1.0",
  "meta": {
    "name": "Shopfront",
    "lang": "en",
    "frame": "mobile",
    "currentVersion": "1.2.0",
    "columns": [{ "key": "web", "label": "Web", "kind": "web" }],
    "surfaces": ["web"],
    "audiences": { "guest": { "label": "Guest" }, "member": { "label": "Member", "tone": "sky" } },
    "staleAfterDays": 30
  },
  "versions": [
    { "version": "1.1.0", "releasedAt": "2026-11-20", "title": "Social login", "snapshot": "versions/1.1.0.json" }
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
          "views": { "web": { "path": "/checkout/payment", "image": "shots/payment.webp", "checkedAt": "2026-12-01" } },
          "agent": { "routes": ["/checkout/payment"], "codeRefs": ["src/pages/payment.tsx"], "guards": ["requireMember"], "testRefs": ["e2e/checkout.spec.ts"] }
        }
      ],
      "edges": []
    }
  ]
}
```

### Cross validation

Beyond field shapes, the loader reports:

- duplicate `flow.id`, duplicate `card.id` (unique across the whole document) and duplicate versions
- `edges[].from` / `to` that are not cards of the same flow
- `conditions.who` entries that are not keys of `meta.audiences`
- `views` keys that are not keys of `meta.columns`
- `meta.surfaces`, `card.surface` and `edge.surface` that do not match the columns and surfaces
- snapshot files whose `version` differs from their entry, files in `versions/` that no entry references, and snapshot paths that escape the directory

## CLI

`<path>` is a JSON file or a directory containing `featuremap.config.json`.

```sh
featuremap validate <path> [--json]
featuremap snapshot <path> --version <v> [--title <t>] [--summary <s>] [--released-at <YYYY-MM-DD>] [--force]
featuremap diff     <path> --from <v1> --to <v2|current> [--format md|json]
featuremap query    <path> [--who <audience>] [--route <path>] [--flow <id>] [--card <id>] [--keyword <q>] [--format json|md]
featuremap dev      <path> [--port <n>] [--host <addr>] [--open]
featuremap build    <path> [--out <dir>] [--base <path>] [--title <text>] [--json]
featuremap migrate  <flows.json> --out <path> [--split] [--version <v>] [--force]
```

- **validate** loads and validates. It exits with 1 when anything is wrong.
- **snapshot** writes the current flows to `versions/<v>.json`, sets `meta.currentVersion` and adds or completes the `versions[]` entry. It refuses to overwrite an existing snapshot without `--force`.
- **diff** compares two versions, or a version with `current`, and reports added, removed and changed flows, cards and edges. Changed cards list `conditions` per 5W1H field, `views` per column, `lifecycle` and `agent`.
- **query** combines its filters with AND. `--route` ignores query strings and treats `:id`, `[id]` and `*` segments as wildcards. `--keyword` searches titles, notes, keywords, 5W1H text, routes and code references.

- **dev** serves the viewer for `<path>` on `http://127.0.0.1:4173` (the next free port when `--port` is not given; an explicit busy `--port` is an error). It polls `featuremap.json`, `featuremap.config.json`, `flows/*.json` and `versions/*.json` and pushes changes to the browser over SSE. On a syntax or schema error the server keeps running, the browser keeps the last valid map and shows the issues, and the terminal prints them. Saving a fix recovers it. Endpoints: `/__featuremap/data.json`, `/__featuremap/events` (SSE), `/__featuremap/assets/*` (local images).
- **build** validates `<path>` (exit 1 on failure) and writes a standalone static site to `--out` (default `./featuremap-dist`): `index.html`, the viewer JS/CSS, `featuremap-bundle.json` (document plus every version snapshot) and `featuremap-assets/` (local images referenced by `views[col].image`, resolved relative to the featuremap directory). It runs on any static host with no server: `npx serve featuremap-dist`, GitHub Pages, Cloudflare Pages, S3. Paths are relative, so sub-path hosting works as is; `--base /docs/featuremap/` pins the base URL explicitly. `--out` must be empty or a previous featuremap build.
- **migrate** converts a [`flow-docs`](https://github.com/handykang/handy-skills) `flows.json` into a strict `featuremap` document. `meta.title` becomes `meta.name`, `cards[].access` becomes `cards[].conditions` (`state`→`when`, `from`→`where`, `task`→`what`, `blocked`→`ifBlocked`, `who` stays), column objects (`figma`, `web`, `app`, …) move into `cards[].views`, and `edges[]` are kept. The default output is one `featuremap.json`; `--split` writes a directory (`featuremap.config.json`, `flows/*.json`, `versions/<v>.json`). `--version` sets `meta.currentVersion` (default `1.0.0`). The result is re-validated before the command succeeds, and it prints a report with the converted counts and what to review by hand (dropped fields such as `meta.figma` or `cards[].same`, renamed duplicate card ids, dropped edges). It refuses to overwrite existing output without `--force`.

```sh
featuremap migrate flows.json --out featuremap.json
featuremap migrate flows.json --out docs/featuremap --split --version 1.0.0
```

```sh
featuremap dev examples/photosorter --open
featuremap build examples/photosorter -o dist-featuremap --base /docs/featuremap/
```

The viewer reads `window.__FEATUREMAP_DATA__` if present, otherwise `./featuremap-bundle.json` (or `/__featuremap/data.json` under `dev`).

```sh
featuremap diff examples/multi-file --from 1.1.0 --to current
featuremap query examples/multi-file --who admin --format md
```

## Library

```ts
import { loadFeatureMap, diffFeatureMaps, queryFeatureMap, resolveVersionFlows } from '@featuremap/schema'

const doc = await loadFeatureMap('examples/multi-file')
const from = resolveVersionFlows(doc, '1.1.0')
const diff = diffFeatureMaps({ flows: from.flows }, doc)
const admin = queryFeatureMap(doc, { who: 'admin' })
```

## Development

```sh
pnpm install
pnpm build       # schema -> react -> viewer -> cli (the CLI embeds apps/viewer/dist)
pnpm typecheck
pnpm test
```

## Roadmap

- **Phase 1** (done): schema, JSON Schema, single and multi file loaders, version diff, CLI.
- **Phase 2** (done): React viewer with Tailwind v4, Motion and beUI: canvas of cards, version switcher, 5W1H panel, stale `checkedAt` markers.
- **Phase 3**: live demo on GitHub Pages with real screenshots (PhotoSorter).
- **Later**: Figma sync, screenshot capture, MCP server for agents, migration tooling for future `schemaVersion`s.

## 한국어 요약

featuremap 은 화면 흐름 문서를 **사람과 AI 에이전트가 같은 JSON 으로** 읽게 하는 도구입니다.

- 카드마다 육하원칙(`conditions`: who / when / where / what / why / how / ifBlocked)과 버전 정보(`lifecycle`)를 담습니다. 모든 필드는 선택이므로 확인하지 못한 항목은 비워 둡니다.
- 미정의 필드와 오타는 즉시 에러입니다. `who` 의 audience 키, `views` 의 컬럼 키, 엣지의 카드 ID 는 교차 검증합니다.
- 단일 `featuremap.json` 과 `featuremap.config.json` + `flows/*.json` + `versions/*.json` 디렉터리를 같은 방식으로 불러옵니다.
- 라이브 데모(<https://handykang.github.io/featuremap/>)는 실제 앱 PhotoSorter 의 스크린샷으로 목록·캔버스·상세 드로어·Before/After 슬라이더를 보여 줍니다. 데이터는 [`examples/photosorter`](examples/photosorter) 입니다.
- `featuremap diff` 는 버전 간 변경을 카드·5W1H 필드 단위로 보여 주고, `featuremap query` 는 에이전트가 필요한 화면만 가져가도록 돕습니다.

## License

MIT
