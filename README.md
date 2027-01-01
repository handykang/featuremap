<div align="center">

# featuremap

**One source-of-truth JSON for both _human visual flow reviews_ and _AI agent context_ — versioned, 5W1H entry conditions, built with React + beUI.**

[![CI](https://github.com/handykang/featuremap/actions/workflows/ci.yml/badge.svg)](https://github.com/handykang/featuremap/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/live%20demo-featuremap.handykang.com-6366f1)](https://featuremap.handykang.com/demo/?lang=en)
[![한국어 README](https://img.shields.io/badge/README-한국어-lightgrey)](README.ko.md)

[**Website**](https://featuremap.handykang.com/) · [**Live Demo**](https://featuremap.handykang.com/demo/?lang=en) · [Quick Start](#quick-start-60-seconds) · [CLI](#cli-reference) · [Customize](#configuration--customization-guide) · [For AI agents](#for-ai-agents) · [한국어](README.ko.md)

<img src="docs/assets/viewer-canvas-dark.webp" alt="featuremap viewer: canvas of whole PhotoSorter screens with a 1.0.0 to 1.1.0 version diff (dark theme)" width="900">

</div>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/viewer-detail-diff.webp" alt="Detail drawer with Before/After slider, 5W1H field diff and agent bindings"></td>
    <td width="50%"><img src="docs/assets/viewer-canvas-chulgang.webp" alt="Canvas view of the 출강이오 sample with Added and Changed cards"></td>
  </tr>
  <tr>
    <td align="center"><sub>Detail drawer: Before/After slider, 5W1H field diff, agent bindings</sub></td>
    <td align="center"><sub>Canvas branches for the 출강이오 (Chulgang) sample</sub></td>
  </tr>
</table>

## Why featuremap?

| Screen specs and Figma files today | featuremap |
| --- | --- |
| Versions live in file names and chat threads. Nobody can say what changed in 1.1.0. | **Versioned by design.** `versions[]` and per-version snapshots give a hybrid diff down to the 5W1H field. |
| The spec shows a screen but not **when** it appears. Conditions live in someone's head. | **5W1H `conditions`** on every card: `who`, `when`, `where`, `what`, `why`, `how`, `ifBlocked`. |
| AI agents cannot read screenshots or Figma frames, so they guess routes and guards. | **`agent` bindings** (`routes`, `codeRefs`, `guards`, `testRefs`) and `featuremap query` return only the slice an agent needs. |
| Reviewers get a PDF or a wall of frames. | **Interactive React + beUI viewer** with list, canvas, Before/After slider and shareable URL deep links. |

The same JSON feeds the viewer for humans and the CLI for agents. Nothing is copied between them.

## Features

| | Feature | What you get |
| --- | --- | --- |
| 🧠 | **Dual-Readable Schema** | One strict document: a visual card for people, `agent` context for AI. Unknown fields are errors, so typos fail fast. |
| 📁 | **Single-File or Multi-File JSON** | `featuremap.json`, or `featuremap.config.json` + `flows/*.json` + `versions/*.json`. Both load into the same normalized document. |
| ⏱️ | **First-Class Versioning & Visual Diff** | `featuremap snapshot` / `featuremap diff`, plus a Before/After slider and per-field 5W1H diff in the viewer. |
| 🎞️ | **Storylines** | Pick screens in order, see them side by side or one after another, and paste them into a pull request as one PNG, a Markdown table, a GIF or a video. |
| ▶️ | **Flow replay** | Record a real run of your app, watch it move from card to card on the map with every click and typed value, and export it as an mp4. |
| 🌐 | **One Map, Several Languages** | Translate the texts into Korean, English or Japanese next to the map and switch in the viewer. The CLI tells you what is missing and what changed. |
| 🎯 | **5W1H Entry Conditions** | `who`, `when`, `where`, `what`, `why`, `how` and `ifBlocked`. Every field is optional: empty means "not verified". |
| ⚛️ | **React 19 + Tailwind CSS v4 + Motion + beUI** | An embeddable `<FeatureMapViewer />` built with [beUI](https://beui.dev), also served by `featuremap dev` and exported by `featuremap build`. |

## Quick Start (60 seconds)

Requirements: Node 20+ and pnpm. The packages are not published to npm yet, so build from source.

```sh
git clone https://github.com/handykang/featuremap.git
cd featuremap
pnpm install && pnpm build

alias featuremap="node $PWD/packages/cli/dist/bin.js"

featuremap validate examples/photosorter
featuremap dev examples/photosorter --open
```

`featuremap dev` serves the viewer on `http://127.0.0.1:4173` and live-reloads when the JSON changes.

Your first map: save this as `featuremap.json` and run `featuremap validate featuremap.json`.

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

Then freeze a version, change the map and compare:

```sh
featuremap snapshot featuremap.json --version 1.1.0
featuremap diff featuremap.json --from 1.1.0 --to current
featuremap query featuremap.json --who member --format md
```

Embed the viewer in your own React app:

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

The viewer fills its parent. For a full-screen page, give the parent `height: 100dvh` rather than `100vh`, so the phone address bar does not cover the bottom bar.

## Use a specific version

The Quick Start takes the newest code from `main`. For a project, use a release, so that nothing changes until you upgrade:

```sh
git clone --branch v0.11.0 https://github.com/handykang/featuremap.git
cd featuremap
pnpm install && pnpm build
node packages/cli/dist/bin.js --version
```

Git says "detached HEAD" here, which is expected. To upgrade, read "Before you upgrade" in the [changelog](CHANGELOG.md), then run this in the same folder:

```sh
git fetch --tags
git checkout <new tag>
pnpm install && pnpm build
node packages/cli/dist/bin.js validate <your map>
```

Pin the [pull request comment action](#comment-changed-screens-on-a-pull-request) too, and upgrade it together with the CLI.

This is the version of the tool. It is separate from `schemaVersion` (the format of a map) and `meta.currentVersion` (the version of your product, which `featuremap snapshot --version` sets).

## Move around the canvas

A card shows the whole screen without cropping it (only a very long page shows its top). Who it is for and its address appear on the picked card, and zooming out leaves the picture, a large title, the lines and the action names that have room to stay readable without making the cards smaller. The other names show up when you zoom in or point at the card they leave from. The first screen of a flow says **Start**: a card no line leads into, or the ones you list in the flow's optional `starts` (`"starts": ["login"]`). Picking a card brings out the path before and after it. On a narrow screen the flow goes from top to bottom; the positions in the map file stay the same.

The bar at the bottom has one tick per card, in flow order. Slide over the ticks to preview screens, then click (or lift your finger) to fly there. With Diff on, ticks are colored by status and the preview names it. The location at the top switches flows.

| Key | Action |
| --- | --- |
| `←` `→` | Previous / next card |
| `F` | Focus on one card; again or `Esc` returns to the earlier view |
| `0` or `Shift+1` | Fit everything |
| `+` `-` | Zoom |
| `S` | Pick cards for a storyline |
| `⌘K` | Search |

Shortcuts pause while you type or a panel is open. In an embedded viewer, pass `keyboardShortcuts={false}` to turn off the canvas keys (`⌘K` stays).

When some cards are out of view, a minimap appears at the bottom right. It folds into a small button when it would cover a card; press the button to open it again. Hover or focus a card to read a title that was cut off.

Connections turn at right angles. Pass `edgeStyle="curved"` for curves instead.

### Move cards

Pick a card, or point at it with a mouse, and drag the handle above it. On a phone, press and hold a card to pick it without opening its details. Dragging the card itself moves the map.

- A card goes to a cell of the grid, up to one row or column outside the flow. Cards already there take the places that were left. The lines are drawn again.
- To move several cards of one flow, press the button next to the handle and tap the others, `Shift`+click them, or `Shift`+drag over an empty area.
- With the keyboard: `Enter` or `Space` on the handle, then the arrow keys, `Enter` to drop and `Esc` to cancel.
- A [reused flow](#reuse-a-flow-inside-another-flow) moves as one piece.

The places are saved **only in this browser**, for each map. The map file, links, exports and the order of the list do not change. **Back to the original layout** appears next to the toolbar when something was moved; it resets the flow you are looking at, or every flow when all are shown.

### View settings

The **View settings** button at the right end of the top bar changes how the map looks to you:

- **Image size**, 50% to 400%. Only the screenshots change; text, badges and line names keep their size, and small cards stay wide enough for their titles. The zoom and the card in the middle of the screen stay.
- **Image fit**. **Auto** shows the whole image, but only the top of a long page. **Fill** always covers the frame.
- Screen numbers, users and addresses, and the action names on lines can be hidden. The lines stay.
- Theme, whether the map opens as a canvas or a list, less motion, and the language when the map has more than one.

The settings are saved **only in this browser** and, like the theme and the language, apply to every map opened there. The map file, copied links, exports and storyline images do not change. A view in the address wins over **When it opens**. **Reset** puts the settings back and leaves moved cards where they are. Readers get only the settings that help reading.

In your own app the props win: `theme` fixes the theme and removes it from the panel, and `defaultTheme` and `defaultView` apply each time the viewer opens. Leave them out to use what the person saved.

## Save one flow as an image

Press the image button next to the name of a flow on the canvas, then **Save PNG** or **Copy PNG**. The picture has the whole flow, also the parts that are off the screen: its name, cards, lines, line names and [reused flows](#reuse-a-flow-inside-another-flow). Buttons, handles, the selection and other flows are left out.

- It looks like the canvas in front of you: language, theme, [view settings](#view-settings), moved cards and version changes. The zoom does not matter. It is drawn from the original screenshots, up to four times the size on the canvas.
- A very large flow is drawn less sharp so that it fits in one image. If even that does not fit, nothing is saved and the viewer says so; make **Image size** smaller and try again.
- **Copy PNG** is there only when the browser can copy images. If it refuses, the file is saved instead.
- Everything is made in your browser, and no picture is sent anywhere. It also works in a [single file](#send-the-map-as-one-file). Images from another site are included only when that site allows it (CORS); the viewer tells you how many are missing.
- Reader mode has no such button.

For documents and pull requests, the command makes the same picture. Like `build`, it takes the flow with `--flow`:

```sh
featuremap image featuremap --flow checkout --out docs/checkout.png --theme dark
```

It needs Playwright, like [`capture`](#retake-screenshots), and uses the view settings of a new browser. Without `--out` the file is `<flow id>.png`.

## CLI reference

`<path>` is a JSON file or a directory containing `featuremap.config.json`.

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

- **validate** loads and validates. It exits with 1 when anything is wrong. With `--repo` it also warns about `codeRefs` that match no file. With `--coverage` it also counts the captured screens; see [Screenshot coverage](#screenshot-coverage). With `--checks` it also checks a file of tried actions; see [Record what you tried on a screen](#record-what-you-tried-on-a-screen).
- **translate** prepares the files for another language and keeps them up to date. See [Show one map in several languages](#show-one-map-in-several-languages). For a map with translations, `validate` also counts them.
- **snapshot** writes the current flows to `versions/<v>.json`, sets `meta.currentVersion` and adds or completes the `versions[]` entry. It refuses to overwrite an existing snapshot without `--force`.
- **diff** compares two versions, or a version with `current`, and reports added, removed and changed flows, cards and edges. Changed cards list `conditions` per 5W1H field, `views` per column, `lifecycle` and `agent`.
- **query** combines its filters with AND. `--route` ignores query strings and treats `:id`, `[id]` and `*` segments as wildcards. `--keyword` searches titles, notes, keywords, 5W1H text, routes and code references. `--story` lists the cards of a saved story in step order, with the step number and column.

- **dev** serves the viewer for `<path>` on `http://127.0.0.1:4173` (the next free port when `--port` is not given; an explicit busy `--port` is an error). It polls `featuremap.json`, `featuremap.config.json`, `flows/*.json`, `versions/*.json`, `replays/*.json`, `stories/*.json` and `locales/<language>/*.json` and pushes changes to the browser over SSE. On a syntax or schema error the server keeps running, the browser keeps the last valid map and shows the issues, and the terminal prints them. Saving a fix recovers it. By default only this computer can open it, at `127.0.0.1`, `localhost` or `[::1]` with the port it printed. To open it from a phone, pass `--host 0.0.0.0` and use the IP address of this computer; to open it by a name, pass `--host <name>`. Any other `Host` gets a 403, so a website cannot read your map through DNS rebinding. Endpoints: `/__featuremap/data.json`, `/__featuremap/events` (SSE), `/__featuremap/assets/*` (local images).
- **build** validates `<path>` (exit 1 on failure) and writes a standalone static site to `--out` (default `./featuremap-dist`): `index.html`, the viewer JS/CSS, `featuremap-bundle.json` (document plus every version snapshot) and `featuremap-assets/` (local images referenced by `views[col].image`, resolved relative to the featuremap directory). With `--checks` it also shows [what was tried on each screen](#see-the-records-in-the-viewer). It runs on any static host with no server: `npx serve featuremap-dist`, GitHub Pages, Cloudflare Pages, S3. Paths are relative, so sub-path hosting works as is; `--base /docs/featuremap/` pins the base URL explicitly. `--out` must be empty or a previous featuremap build. `--flow <id>` builds only the flows you name. `--single-file` makes one HTML file instead; see [Send the map as one file](#send-the-map-as-one-file).
- **add-run** writes down what you just tried on a screen. See [Add a run](#add-a-run).
- **capture** retakes the screenshots. See [Retake screenshots](#retake-screenshots).
- **image** saves one flow as a PNG. See [Save one flow as an image](#save-one-flow-as-an-image).
- **webp** turns the images of a map into small WebP files. See [Make the images smaller](#make-the-images-smaller).
- **affected** and **pr-table** find the screens a branch changes and put them in the pull request. See [Before you open a pull request](#before-you-open-a-pull-request).
- **record** and **video** replay a flow on the map. See [Replay a flow](#replay-a-flow).
- Any command can be piped into `head`, or have its output closed early. It finishes its work without an error and keeps its exit code.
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

## Send the map as one file

```sh
featuremap build featuremap --single-file --out map.html
featuremap build featuremap --single-file --flow checkout --flow login --out checkout.html
```

The viewer, the images and the recordings are all inside `map.html`. The person who gets it double-clicks the file: no server, no installation, no internet. The default name is `featuremap.html`. An earlier export with the same name is replaced; any other file is not.

- **Without `--reader` the file contains internal details** such as code paths, conditions and older versions. Add `--reader` before you give it to people outside the team. `--home` and `--button` then need a full address (`https://…`).
- `--flow <id>` keeps only the flows you name. The other flows are left out of the older versions too, together with their images. Flows that they [reuse](#reuse-a-flow-inside-another-flow) come along. A storyline, a replay or a check that also passes through another flow is left out as a whole, and the command tells you which. Version titles and summaries, column names and audiences belong to the whole map and stay.
- The command prints the size. An image used twice is stored once. Above 100 MB it suggests `--flow`, because the file gets slow to open and mail programs refuse it much earlier.
- An image the map names by a web address is not copied into the file. The command lists it, and it needs the internet.
- **Copy link** is not shown when the file is opened from a disk, because the link would only work on that computer. **Copy Markdown** in the storyline preview is off for images inside the file; save or copy the PNG.
- Mail and chat previews often do not run scripts. Open the file in a browser.

## Reader mode: show the map to your users

By default the viewer is a developer tool. `--reader` turns the same map into a page for the people who use your product.

```sh
featuremap build featuremap --reader --home / --theme dark --base /featuremap/ -o dist/featuremap
```

| Option | What it does |
| --- | --- |
| `--reader` | Keeps the map, the card explanations, the replay, the list, zoom and search. A big "Take the tour" button plays the first replay, or goes card by card when there is none. |
| `--home <url>` | Links the product name (`meta.name`) in the top bar to your site. |
| `--logo <image file>` | Shows your logo before the product name. A square symbol works best, because the name is written next to it. It is also the favicon. |
| `--button "<text>=<url>"` | Puts one link to your app in the top bar, for example `--button "Analyze my video=/analysis"`. On a phone the logo then stands in for the product name. |
| `--accent <#hex>` | Uses your product color for the buttons and highlights. The text on it becomes white or black, whichever is readable (4.5:1). Lines and focus rings get a darker or lighter shade when the color is too faint on the background (3:1), and `build` tells you. |
| `--theme light\|dark\|system` | Fixes the theme, or follows the device (default `system`). |

A card shows its image, `conditions.what` ("What you do here"), `conditions.when` ("When you see it"), `conditions.where` ("Where to open it") and the screens it leads to. A heading without text is left out. `build` lists the fields you filled in that readers do not see. When the map records [where a screenshot came from](#where-a-screenshot-came-from), it also counts the ones on the page that are `rejected` or not `verified`; it does not stop the build.

On a phone the page starts with the list, because a whole map is too small to read there, and the list and the cards show the image of a phone column first, unless the card has a `cover`. The Map tab starts at the first card. `view=list` or `view=canvas` in the address overrides the start.

The page gets a description and a `theme-color` from the map. If your site uses [cross-document view transitions](https://developer.mozilla.org/docs/Web/CSS/@view-transition), they work between your site and the map.

The code highlighter is left out of a reader build, and images and videos get a content hash in their names (`home-1a2b3c4d.webp`), so `featuremap-assets/` can be cached forever.

**Developer information is not in the published files.** The JSON is written from a list of allowed fields, so `agent`, `code`, `note`, `keywords`, `lifecycle`, the other `conditions` (`who`, `why`, `how`, `ifBlocked`), view paths, Figma nodes, where a screenshot came from (`shot`), `kind`, version history and old screenshots are not there. Card, flow, column, replay and story ids stay, because links use them. Everything you can read on the map (titles, edge labels, the text typed in a replay) is public, and so are the image and replay file names and the titles, subtitles and steps of saved stories.

The texts on the buttons follow `meta.lang` (`ko`, `en` or `ja`), in the developer viewer as well. When the map has translations, they follow the [chosen language](#show-one-map-in-several-languages).

In React, use the props `isReader`, `brandLink`, `logoUrl`, `theme` and `language`. `isReader` only changes what is drawn, so pass a document that went through `toReaderDocument` on the server or at build time:

```tsx
import { toReaderDocument } from '@featuremap/schema/browser'

const publicDocument = toReaderDocument(document)
<FeatureMapViewer document={publicDocument} isReader theme="system" brandLink={{ href: '/', label: 'Home' }} />
```

## Show one map in several languages

You keep one map. Cards, lines, positions and code paths stay in one place, and only the texts get a translation. The languages are Korean (`ko`), English (`en`) and Japanese (`ja`). The texts in the map itself are in `meta.lang`, the default language.

**Start a translation**

```sh
featuremap translate featuremap --lang ja    # writes locales/ja/ with an empty place for every text
featuremap validate featuremap               # counts what is translated and lists what is missing
```

Fill in the empty strings. Each file keeps the original texts under `source`, so you can translate without opening the map. An empty text does not count as a translation. The command calls no translation service.

```json
{
  "flows": { "checkout": { "title": "お支払い", "edges": { "cart": { "payment": { "Place order": "注文する" } } } } },
  "cards": { "payment": { "title": "お支払い", "views": { "web": { "image": "shots/ja/payment.webp" } } } }
}
```

- Lines have no id, so a translation of a line is found by its two cards and its original text. Groups and the steps of a replay are found by their original text too.
- `views.<column>.image` is optional: a screenshot in that language, with its own `checkedAt` and `shot`. Without it the default image is shown. `"sameAsDefault": true` says that this language needs no image of its own. [`capture --lang`](#take-the-screens-of-each-language) writes all of these for you.
- `agent.guards` can be translated, as one list with the same number of rules. A list of function names such as `requireMember` needs no translation.
- Ids, positions, `routes`, `codeRefs`, `testRefs` and `lifecycle` are not translated. Writing them in a translation file is an error, and so is a card or flow that is not in the map.
- A map in one file keeps the same content under `locales.<language>`.

**When you change an original text**

1. `featuremap validate` lists the translations whose original changed, with the file and the item. It is a warning, and the old translation stays on the screen.
2. `featuremap translate <path>` puts the new original in `source`, keeps the one it was translated from in `previous`, and adds places for new texts. It never changes or deletes a translation.
3. Correct the translation, then confirm it: `featuremap translate <path> --lang ja --reviewed cards.payment.title`. Confirm it the same way when the old translation is still right. `--reviewed cards.payment` takes the whole card, `--reviewed all` everything.

When you change the text of a line or a group, `translate` makes a new empty place for it. Move the translation there and delete the old one.

**In the viewer** a language menu appears when the map has a translation. The cards and the buttons change together, and the flow, the card, the version and the zoom stay. The choice is in the address (`lang=ja`) and is remembered for the next visit. Without either, the map opens in `meta.lang`. A text without a translation is shown in the default language. Reader mode works the same way, and the published file has translations only of the fields readers see.

`query`, `diff` and `video` take `--lang`. A diff compares the originals, so a changed translation is not a change of the screen. An older version shows a translation only where its original is the same as now.

In React the menu appears by itself. `language` sets the language and `onLanguageChange` tells you what was picked.

## Reuse a flow inside another flow

When checkout sends a guest through sign-up, do not copy the sign-up cards. Point at the flow you already have. When you edit the sign-up flow, every place that reuses it shows the change.

```json
{
  "id": "checkout",
  "title": "Checkout",
  "cards": [{ "id": "cart", "title": "Cart" }, { "id": "payment", "title": "Payment" }],
  "uses": [{ "id": "sign-in", "flow": "login", "subtitle": "Only for guests" }],
  "edges": [
    { "from": "cart", "to": "sign-in", "label": "Not signed in" },
    { "from": "sign-in", "to": "payment", "label": "Signed in" }
  ]
}
```

- `id` names the place. It must differ from the other places and the cards of the same flow, and lines use it like a card id. `flow` is the flow to reuse.
- Optional: `subtitle` is a note shown only at this place and can be translated. `position` is `{ "col", "row" }`. `enter` and `exit` name the source cards where the lines arrive and leave. Without `enter` it is the Start card of the source flow; without `exit` it is its last card, when there is only one.
- One flow can be reused in several flows, and more than once in the same flow.
- `validate` rejects an unknown flow, a flow that reuses itself, and an `enter` or `exit` card that is not in the source flow. Two flows may reuse each other.

**In the viewer** a reused flow is a framed group of smaller cards with a **Reused** mark and the name of the source flow. Click a small card to read the original card, or the name to go to the source flow. The source flow lists where it is used. A flow reused inside the reused flow is shown only as its name. Card and flow counts include the originals only, and a changed card counts once in a diff.

`build --flow checkout` also includes the flows that checkout reuses, and prints their names. It does not go one level deeper: what only those flows reuse is left out and listed. `query` returns `uses` with the title and the entry card of the source flow.

featuremap 0.6.0 and earlier reject a map with `uses`, so upgrade every copy first.

## Library

```ts
import { loadFeatureMap, diffFeatureMaps, queryFeatureMap, resolveVersionFlows } from '@featuremap/schema'

const doc = await loadFeatureMap('examples/multi-file')
const from = resolveVersionFlows(doc, '1.1.0')
const diff = diffFeatureMaps({ flows: from.flows }, doc)
const admin = queryFeatureMap(doc, { who: 'admin' })
```

## Layouts

```text
featuremap.json                 single file

featuremap.config.json          multiple files: meta + versions[]
flows/*.json                    one flow per file, merged in filename order
versions/<version>.json         snapshots of released versions
stories/*.json                  one saved story per file (optional)
locales/<language>/*.json       translations, split into files as you like (optional)
```

`loadFeatureMap(path)` accepts either a file or a directory. A `versions[]` entry may carry an inline `snapshot: { flows }`, reference a file with `snapshot: "versions/1.1.0.json"`, or omit the field when `versions/<version>.json` exists next to the config.

JSON Schema files are generated from the Zod schemas and checked by a test, so they cannot drift: `packages/schema/schema/v1.json` (single file), `v1-config.json`, `v1-flow.json`, `v1-replay.json`, `v1-story.json`, `v1-locale.json`, `v1-snapshot.json` and `v1-checks.json` (the checks file, not part of the map). Regenerate with `pnpm schema:generate`.

Beyond field shapes, the loader cross-validates duplicate ids, edges and `starts` that point to missing cards, `conditions.who` entries missing from `meta.audiences`, `views` keys and `cover` missing from `meta.columns`, story steps that point to a missing card or column, and snapshot files that do not match their `versions[]` entry or escape the directory.

## Retake screenshots

`featuremap capture` opens each card's `views.<column>.path`, takes a new screenshot and saves only the ones that changed.

```sh
npm i -D playwright && npx playwright install chromium
featuremap capture featuremap --base-url http://localhost:3000
featuremap capture featuremap --card login --card cart --column mobile
```

Playwright is optional, so nothing is downloaded unless you use this command. Start your app first. Columns of kind `web` are captured; the size follows `frame` (desktop 1280×800, tablet 820×1180, mobile 390×844 at 2x).

- **Changed:** the image is replaced and `checkedAt` becomes today, by your computer's clock. An image that a released version or another card also uses is never overwritten; the card gets a new file instead.
- **Unchanged:** nothing is written, so a second run leaves no Git changes. Only a card without a `checkedAt` gets its first date. Differences too small to see, such as one color step added by the GPU, count as unchanged; one changed letter or a thin line does not.
- **Failed:** the reason is printed, the old image stays, the other cards go on, and the command exits with 1. An HTTP error, a redirect to another page (such as a login page) or a screen that never stops changing counts as a failure.

Settings and steps go in `featuremap.capture.mjs` next to the map:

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
        await page.getByText('Done').waitFor()
      },
    },
    payment: { skip: 'needs a real card' },
  },
}
```

| Setting | Meaning |
| --- | --- |
| `baseUrl`, `viewport`, `deviceScaleFactor`, `isMobile`, `locale`, `timezone`, `theme` | How the page is opened. `locale` and `timezone` default to `meta.lang`. |
| `userAgent` | The browser name that the page and the server see. Left out, Chromium's own is used. Changing it does not change the size or touch; use `viewport` and `isMobile` for that. |
| `now` | The time the page sees. Default `2026-01-01T03:00:00Z`. |
| `imageFormat` | The format of a new image: `'webp'` (default, small), `'webp-lossless'` or `'png'`. A path you already wrote keeps its extension. See [Make the images smaller](#make-the-images-smaller). |
| `languages` | Settings for one language: `languages.<language>`, also per card. See [Take the screens of each language](#take-the-screens-of-each-language). |
| `environment`, `build` | What to write in `shot`. See [Where a screenshot came from](#where-a-screenshot-came-from). `environment` for everything or per column, `build` only for the whole config. |
| `beforeOpen`, `afterOpen` | Steps before and after the address opens, with Playwright's `page` and `context`: mock an API, sign in, pick a file. |
| `waitFor` | A selector that must be visible first. |
| `mask`, `hide` | Selectors to cover with gray, or to leave out. Use them for maps, ads, toasts and carousels. |
| `maxDiffPixels` | How many pixels may differ before a screen counts as changed. Default 0. See [Ignore a few unstable pixels](#ignore-a-few-unstable-pixels). |
| `allowRedirect` | Accept a redirect to another page. A language prefix such as `/` → `/ko/` is always fine. |
| `stepTimeout` | How long one Playwright step may take, in milliseconds. Default 10000, or 20000 in `record`. |
| `reducedMotion` | `'reduce'` or `'no-preference'`. `capture` uses `reduce` unless you change it, `record` uses `no-preference`. |
| `concurrency` | How many cards open at once. Default 3. Use 1 when the app keeps one shared state, such as a single file or database. Only for the whole config; `--concurrency` wins. |
| `launchOptions` | Passed to Playwright, for example `{ channel: 'chrome' }`. Only for the whole config. |
| `affected` | `ignore` and `shared` files for `--affected`. See [Before you open a pull request](#before-you-open-a-pull-request). Only for the whole config. |
| `coverage` | Where your screen files are, for `validate --coverage`. See [Screens without a card](#screens-without-a-card). Only for the whole config. |

You can run several `capture` commands on one map at the same time; they take turns writing the JSON.

Set them for everything, per `columns.<key>` or per `cards.<id>`; the most specific wins, while steps, `mask` and `hide` add up. `cards.<id>` also takes `path` and `skip`. An address on another site opens only when it is written here, not in the map.

CSS animations, `Math.random` and the text cursor are held still, and the clock starts at `now`. If a page prints seconds, `mask` them. Fonts differ between operating systems, so retake on the same kind of machine. A new image is saved at the `image` path you wrote on the card, as `.png` or `.webp`; another extension is an error. Without a path it goes to `shots/` as WebP. The GitHub mobile app may not show WebP; set `imageFormat: 'png'` if you read the [pull request comments](#comment-changed-screens-on-a-pull-request) there. `pr-table` always writes PNG. A path that leads outside the repository, also through a linked folder, is never written. Images that are loaded lazily and cut off from view are not waited for. The config file runs as code, so do not run this command on a branch you do not trust.

### Take the screens of each language

```sh
featuremap capture featuremap --lang ko --lang en --lang ja
```

Each language opens in a browser of that language, and the image goes to `shots/<language>/` and into the translation file, with its own `checkedAt` and `shot`. A screen that looks the same as the default image gets no file, only `"sameAsDefault": true`. The default language is taken first; a card without a default image is skipped in the others. Without `--lang` only the default language is taken.

If your site does not follow the language of the browser, say how to switch:

```js
export default {
  languages: {
    en: { path: (path) => `/en${path}` },
    ja: { baseUrl: 'https://ja.shop.example', beforeOpen: ({ context }) => context.addCookies([{ name: 'lang', value: 'ja', url: 'https://ja.shop.example' }]) },
  },
  cards: {
    settings: { languages: { en: { path: '/en/preferences' }, ja: { skip: 'not translated yet' } } },
  },
}
```

A language takes the same settings as a column or a card, such as `afterOpen`, `waitFor` and `mask`. The order is: everything, column, language, card, card in that language; the last one wins and steps add up. Only a `baseUrl` of a column goes before the one of a language, because that column is another app. `path` is a function under `languages` and an address under a card.

### Ignore a few unstable pixels

Sometimes the edges of letters differ by a few pixels although the screen is the same. `maxDiffPixels` lets such a screen count as unchanged. Set it for everything, per column or per card:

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

- **Keep it small.** One changed letter can be only a few dozen pixels, so a high number hides real changes. Every ignored difference is printed, and `--json` has it as `ignored`. Try `mask` first when you know which part moves.
- The new screen is always compared with the saved one, so small differences do not add up over time.
- **AVIF, JPG and lossy WebP follow the same limit.** Compression changes many pixels, so they are not compared directly: `capture` keeps the uncompressed screenshots in `.featuremap-cache/` next to the map. Git ignores that folder, it stays on your computer, and you can delete it. Without the original, for example on another computer, a compressed image is taken again unless its fingerprint is the same.

### Where a screenshot came from

Every new image gets a fresh `views.<column>.shot`. It replaces the old one as a whole, so nothing about the previous image stays behind. An unchanged screen keeps what is there.

| Field | What `capture` writes |
| --- | --- |
| `source`, `capturedAt` | `capture` and today |
| `environment`, `build` | `--environment staging` and `--build 1.4.0-rc2`, or `environment` and `build` in the config (`environment` also per column). Left out when you do not set them; they are never guessed from Git. |
| `verification` | `unchecked`. Change it to `verified` or `rejected` after you look at the image. |
| `masked` | `true` only when a `mask` or `hide` selector found something visible on the screen, not counting iframes. It says that a part is covered, **not that the image is safe to publish**. |
| `fingerprint` | A hash of the pixels before compression |

**Update the [pull request comment action](#comment-changed-screens-on-a-pull-request) and other copies of featuremap before you retake.** Versions that do not know `shot` reject the whole map.

**If you replace an image by hand with another picture, delete its `shot`.** Otherwise the old fingerprint can make `capture` treat a lossy image as unchanged.

### Make the images smaller

New screenshots are WebP already. `capture` makes a lossless one and one of quality 0.9, and keeps the smaller. Small text stays sharp; thin colored text can look slightly duller. An unchanged screen is never compressed again. For every pixel as it was, set `imageFormat: 'webp-lossless'`.

For the PNG, JPG and lossless WebP files a map already has, also those you added by hand:

```sh
featuremap webp featuremap --dry-run             # shows what would get smaller, writes nothing
featuremap webp featuremap                       # writes the WebP files and changes every path to them
featuremap webp featuremap --delete-originals    # also deletes the replaced files that nothing uses
```

```
✓ shots/home.png → shots/home.webp: 246 KB → 62 KB, 75% smaller, 3 places
- shots/logo.png: left as it is, WebP would not be smaller
1 converted: 246 KB → 62 KB, 75% smaller
```

- It needs only the browser that `capture` uses. `--lossless` keeps every pixel of an opaque image; half-transparent colors may shift by a few steps.
- Paths change in the cards, the translations and the earlier versions together. Animated images and images on another site stay as they are.
- The replaced files stay until you pass `--delete-originals`, also in a later run. That needs a Git repository. A file is kept, with the reason, when the map uses it, another file in the repository mentions its name, or it changed after the conversion.
- The next `capture` knows the converted screens and leaves them alone. `pr-table` does not list a screen that was only converted.
- AVIF or JPG that you made yourself also works: change the `image` path and leave `shot` alone. When the screen changes, `capture` saves a new WebP and names the old file.

## Screenshot coverage

See how many screens of the current version have an image, and which do not:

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

- A **screen** is any card except a guide card (`kind: "guide"`) and a card with `null` in every column. One image in any column makes it captured, if the file is there.
- A column counts the cards whose `views` have an entry for it that is not `null`: `Web 1/2` means one of two entries has an image. Cards without an entry are `unset` in the JSON. A guide card counts here only when it has an image.
- An image at an external address counts as captured. It is not downloaded.
- **Languages:** once a language has its own images, a line such as `ja images: 5/8 · 2 the same as the default` counts them and the screens that still show the default image are listed. Only the columns with an image in that language count. A map with translated texts only says nothing.
- Low coverage is not an error, so the exit code stays 0.

`--json` adds `coverage`: `cards`, `columns`, `images` (`files` by path, `distinct` by content, `reused`, `missingFiles`), `verification` (from `shot.verification`), `missing` and, with images per language, `languages`. `rate` goes from 0 to 1, or is `null` when there are no screens.

### Screens without a card

`--coverage` counts cards, so it cannot see a screen of your app that has no card. Write down where your screen files are, and it lists the ones that no `agent.codeRefs` names:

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

The patterns are written like [`codeRefs`](#before-you-open-a-pull-request), and new files count too. Nothing is guessed from your framework: without this setting the result is the same as before. A pattern that matches no file is reported. In `--json` it is `coverage.screenFiles` (`total`, `unlisted`, `unmatchedPatterns`), and the exit code stays 0. If the code is in another repository, add `--repo <folder>`.

`validate --coverage` runs the capture config as code to read this setting, so do not use it on a branch you do not trust. If the config cannot be read, it says so and still counts the images.

## Record what you tried on a screen

`shot.verification` says whether **the picture** shows the right screen. It does not say whether **the actions** on that screen work. Keep that in a separate checks file: what to do from a card (`scenarios`) and what happened each time (`runs`).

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

- `result` is `passed`, `failed` or `blocked` (could not be tried; needs a `reason`). **`unverified` is never written.** `query` shows it when the current version of a scenario has no run.
- The highest `version` of a scenario is the current one. **When anything in a scenario changes (cards, `given`, action or expected result), keep the old entry and add one with a higher `version`.** Old runs then keep what they were judged by. If only an old version has runs, the scenario is `unverified` and the last old result is shown as `earlierRun`.
- The run with the latest `ranAt` decides. `ranAt` needs a time zone. At the same moment `failed` wins over `blocked`, and `blocked` over `passed`; after that the smaller run `id` is shown.
- `--checks` can be given more than once, and the files are read as one. A run with the same `id` and content counts once; the same `id` with other content is an error. The same scenario version in two files counts once when it is identical, but twice in one file is always an error.
- `validate --checks` also fails for a card, scenario or scenario version that does not exist. For cards it looks only at the current version of a scenario. When a card leaves the map, move its scenarios and runs to a file you no longer pass.
- Edges have no id, so a scenario finds its edge by `from` and `to`. No edge, or more than one, is a warning with the possible labels: the record stays and the exit code is 0. A scenario that stays on its card needs no edge.
- `query --checks` adds `checks` to each card and a total to the result. `validate --checks --json` adds `checks` with the counts, `unlinkedScenarios`, `staleScenarios` and `unknownFreshness`.

The file is read only when you pass `--checks`, by `validate`, `query`, `dev` and `build`. You can keep it next to the map, but not in `flows/`, `versions/`, `replays/` or `stories/`, where every JSON file is part of the map. Do not write names of people or personal data in it.

### Add a run

You do not have to write the JSON by hand. Right after you try something, run:

```sh
featuremap add-run examples/multi-file --checks checks.json --scenario pay-with-saved-card --result passed --actual "The receipt opened"
```

- It adds a run of the current scenario version with the time, a new `id` and the full SHA of the current commit. Earlier runs are never changed, and an `--id` that is taken is refused.
- **If you have changes that are not committed, it names the files.** The run is still added, but its commit does not contain them.
- It refuses a result other than `passed`, `failed` or `blocked`, `blocked` without `--reason`, and a card or scenario that does not exist. Then nothing is written.
- For a new scenario, also pass `--from`, `--to`, `--action`, `--expected` and optionally `--given`. Without `--to` the scenario stays on its card. The file is created when it does not exist. To change a scenario that is already there, add the higher `version` by hand.
- If the code is in another repository, pass `--repo <folder>`. Without a Git commit the run is added without `commit`, with a warning. When `--checks` is repeated, the run goes into the first file.

### Has the code changed since the run?

A pass from last month says little if the code changed last week. Write the commit you tried in the run as `commit`: the full output of `git rev-parse HEAD`, not a short one. Commit your work before you try it, or the edits you had not committed are missing from the record.

`--checks` then compares that commit with the code you have now, including files you have not committed. It looks at the `agent.codeRefs` of both cards of the scenario (`from` and `to`), because the expected result usually shows on the second one. The mark is worked out each time and never written to the file. It stands next to `passed`, `failed` or `blocked` and does not replace it. The exit code does not change.

- **Stale:** a file of one of the two cards changed. The changed files are listed. When the change is taken back, the mark goes away.
- **Cannot tell:** never shown as up to date, always with the reason.

| `reason` | Meaning |
| --- | --- |
| `no-commit` | The run has no `commit`. `ranAt` is not used to guess: the app you tried may have been built from older code. |
| `commit-not-found` | The commit is not in this repository. In a shallow clone (the default in CI), fetch the full history. |
| `no-repository` | The code is not in a Git repository, or Git cannot open it (missing, or it refuses a folder owned by another user). |
| `no-code-refs` | One of the cards has no `agent.codeRefs`. |
| `unmatched-code-refs` | One of the `agent.codeRefs` matches no file. |

If the code is in another repository, pass `--repo <folder>`. `--ignore`, `--shared` and the `affected` settings of `featuremap.capture.mjs` work as in [`affected`](#before-you-open-a-pull-request); that file runs as code. As there, imports are not followed: name shared code with `--shared`.

### See the records in the viewer

`dev --checks` and `build --checks` show the records on the map:

- A canvas card counts what passed, failed, was blocked or has no run, and what is stale. Every mark has its own icon, so you do not need the color. Zoomed out, only cards with a problem keep one large icon, for the most urgent problem.
- An open card lists each scenario with the expected and the actual result, the time, the reason it was blocked and the last result of an earlier version.
- A filter in the sidebar keeps only the cards with something failed, blocked, without a run or stale. A record whose age cannot be told is marked, but is not counted as a problem.

The marks belong to the current version and are hidden while an earlier one is open. `dev` updates when a checks file changes; after a code change, refresh the page.

**A page built with `--checks` contains your notes.** Do not publish it if they are only for the team. `--reader` pages are public, so `--reader` together with `--checks` is an error and nothing is written.

## Before you open a pull request

Write the source files of each card in `agent.codeRefs`. Then two commands retake the screens your branch touches and prepare the comparison:

```sh
featuremap capture featuremap --affected --base-url http://localhost:3000
featuremap pr-table featuremap --image-url 'https://github.com/me/shop/blob/pr-screenshots/my-branch/{file}?raw=true' --out /tmp/pr-table
```

- **`capture --affected`** takes only the cards whose `codeRefs` changed since the branch left the main branch. Unsaved and new files count too; the map itself and its images, now or at that point, do not. `featuremap affected featuremap` lists the cards without opening a browser. If your main branch has another name, pass `--since <ref>`.
- **`pr-table`** compares the screenshots with that same point and writes the before and after images as PNG, `table.md` to paste into the pull request, and `table.png` with the whole table as one image. On a wide screen the two sides sit next to each other; on a phone they stack. An image that was saved again with the same pixels is left out, and nothing is written when no screen changed.
- **`pr-table --before <earlier map>`** compares with another copy of the map instead of Git: a file or a folder, with its images. Use it for a map outside a repository. It cannot be combined with `--since`.
- **Upload the images yourself**, anywhere GitHub can read them. `--image-url` is the address they will have, with `{file}` in place of the file name.

A `codeRefs` entry is a file, a folder or a pattern such as `src/cart/*.tsx`, from the repository root or from a folder above the map. `src/cart.ts:42` and `src/cart.ts#Cart` work too. `*` stands for any characters in one name and `**` for any folders; `{a,b}` is not supported.

**What it can miss:** imports are not followed. The result therefore lists cards without `codeRefs`, `codeRefs` that match no file, and changed files that no card names. If one of those is shared code, name it with `--shared` or choose the cards yourself with `--card`.

**Shared and unimportant files:** `--shared 'src/styles/**'` retakes every card when one of those files changes, and `--ignore '**/*.test.ts'` leaves files out of the result. Both can be repeated and are written like `codeRefs`. An ignored file never counts, even when it is shared. To keep them, put them in the capture config; the command line adds to it. `flows` limits a shared file to those flows:

```js
// featuremap.capture.mjs
export default {
  affected: {
    ignore: ['**/*.test.ts', 'docs/**'],
    shared: [{ files: ['src/styles/**'] }, { files: ['src/checkout/**'], flows: ['checkout'] }],
  },
}
```

**The map is not in the repository of the code:** pass the folder of the code with `--repo`. `--since` and `codeRefs` are then read there, and a folder inside a repository works too:

```sh
featuremap affected ./map --repo ../shop --since origin/main
featuremap capture ./map --affected --repo ../shop/packages/web --base-url http://localhost:3000
featuremap validate ./map --repo ../shop
```

`validate --repo` warns about `codeRefs` that match no file and still exits with 0. `--repo` is not saved in the config, because the folder differs per computer. `pr-table` has no `--repo`: it compares the screenshots, which are next to the map.

`affected` runs the capture config as code too, so do not run it on a branch you do not trust.

## Replay a flow

`featuremap record` drives your app through the steps you list and saves the recording. The viewer then shows a **Replay** button: a dot follows the connections, the current card lights up, and the recording plays on it with each click and typed value.

```sh
npm i -D playwright && npx playwright install chromium
featuremap record featuremap --base-url http://localhost:3000
featuremap dev featuremap --open
featuremap video featuremap --replay signup --out signup.mp4
```

List the steps under `replays` in `featuremap.capture.mjs`:

```js
export default {
  baseUrl: 'http://localhost:3000',
  replays: {
    signup: {
      title: 'Sign up',
      path: '/signup',
      steps: [
        { card: 'signup', title: 'Write an email', type: (page) => page.getByLabel('Email'), value: 'kim@example.com' },
        { card: 'signup', title: 'Add a photo', chooseFiles: (page) => page.getByText('Add photo'), files: ['fixtures/me.png'] },
        { card: 'home', title: 'Start', click: (page) => page.getByRole('button', { name: 'Start' }) },
      ],
    },
  },
}
```

Each step names a card and has one of `click`, `type` with `value`, or `chooseFiles` with `files`. `type` replaces the text of the element you point at: a field, a whole editor, or one paragraph inside it. Add `append: true` to go on writing at the end of that element. If typing leaves the text as it was, the step fails and nothing is saved. `after` runs once the action is done, for example to scroll. `viewport`, `theme`, `hide` and the other capture settings work here too. If two cards in a row have no connection, `record` tells you. If the browser stops answering, `record` gives up and says what it was waiting for; your own `beforeOpen`, `afterOpen`, `files` and `after` get 5 minutes, or `stepTimeout` if that is longer.

The result is `replays/<id>.webm` and `replays/<id>.json`, with each step's card, time, position and value. Everything on screen and every typed value ends up in those files, so use sample data. Values typed into password fields are saved as dots.

| Key | Action while replaying |
| --- | --- |
| `Space` or `K` | Play / pause |
| `←` `→` | Previous / next step |
| `Home` | Start over |
| `<` `>` | Slower / faster |
| `Esc` | Close |

With reduced motion on, the camera and the dot jump instead of moving. `?replay=<id>` in the address opens a replay.

`featuremap video` films the map while the replay runs and writes an H.264 mp4, which X, Instagram, LinkedIn and GitHub accept. The default is 1920×1080 at 30 fps; use `--size 1080x1920` for a vertical video and `--theme dark` for dark.

Recording needs Playwright 1.64 or newer (with `{ channel: 'chrome' }`, also run `npx playwright install ffmpeg` once), and exporting also needs [ffmpeg](https://ffmpeg.org) with libx264 (`brew install ffmpeg`, `apt install ffmpeg`), because the browser itself can only write WebM or AV1. Both are optional and free. featuremap runs your own ffmpeg and does not ship it; builds with libx264 are under the GPL.

## Storylines for pull requests

Press `S` (or the storyline button next to **Canvas**) and click cards in the order you want, from any flow, on the canvas or in the list. Drag the thumbnails, or use the arrow keys on them, to reorder.

- **From here to there:** `Shift`+click a card, or press the path button and then the card, to add every card along the arrows from the last pick.
- **Preview** shows the screens in a row with their number, title and the condition on each arrow. A dashed arrow means the map has no direct edge between the two cards. Each screen uses the [image its card shows](#which-image-a-card-shows). You can pick one column instead and, with Diff on, mark changes and put the old screen next to the new one.
- **Copy PNG** puts one image on the clipboard, ready for the GitHub comment box. If the browser refuses, it is saved as a file.
- **Copy Markdown** writes a table that points at the deployed images, plus a link that reopens the storyline.
- **In order** plays the screens one after another, and saves them as a GIF or a video. See [Save a storyline as a GIF or a video](#save-a-storyline-as-a-gif-or-a-video).

The picks live in the URL, so **Copy link** shares them too.

Limits:

- Markdown needs images that anyone can open. On `localhost`, private addresses or images behind a sign-in, use the PNG. A public-looking host that only opens on a VPN cannot be detected.
- Markdown points at the image address, not at a copy. If a later deployment replaces the file at the same address, the picture in the old pull request changes with it. The table names the version, but only the PNG is frozen. To keep Markdown stable, put the version in the file name (`login-v1.1.webp`).
- Images on another site appear in the PNG only if that site allows it (CORS). Otherwise the card says "Image unavailable".

### Save a storyline as a GIF or a video

Choose **In order** at the top of the preview. Each screen is shown large with its number and title, and the condition on the arrow appears just before the next one. Press a bar below the picture to jump to a screen. If your system asks for less motion, it waits for you to press **Play**.

- **Zoom to content** is on at first. It leaves out the empty background and enlarges the part with content, such as a dialog. When that part is not clear, as in a photo or a full page, the whole screen stays. **Adjust area** lets you choose the part yourself. Your choice lasts until you close the preview and is never written to the map.
- **Save GIF** works in every browser and can be pasted into a pull request. The estimated size is shown next to the button.
- **Save video** writes an MP4 (H.264), which chat and slide apps open. If the browser cannot encode H.264, the button is off and the GIF is suggested.

Everything is made in your browser, and no picture is sent anywhere. It also works offline in a [single file](#send-the-map-as-one-file). The file shows the same as the preview, including the speed, the theme and before / after. Photos make a GIF much larger; a video is often the better choice for them.

## Saved storylines

Name a journey once and keep it in the map. A step points at a card, so the same card can be in many storylines, or twice in one, and **you never copy a card**.

1. Pick cards as above and press **{ }** in the tray. It copies the storyline as JSON.
2. Give it your own `id` and `title`, then add it to `stories` in `featuremap.json`, or save it as `stories/<id>.json` in a folder map.
3. Add a `column` to a step to choose [its image](#which-image-a-card-shows).

The sidebar then has **Screens** and **Storyline** tabs, and the flow menu on the canvas lists storylines too. A storyline opens on the canvas or in the list, with a number on each step. Details, version comparison and the link all use the original card. The eye button opens the same preview as above. In reader mode, **Back** and **Next** follow the storyline.

- An arrow is dashed when the map has no edge between the two cards. Edges stay inside one flow, so a step into another flow is always dashed.
- A version that does not have one of the cards hides the storyline.
- A map without `stories` looks the same as before.
- Copied cards are not merged for you. Check that they are really the same screen, keep one, and point the storylines at it.

## Comment changed screens on a pull request

Add one file. When a pull request adds, changes or removes cards, the action comments a before and after table.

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
      - uses: handykang/featuremap/actions/pr-comment@<commit SHA>
        with:
          path: featuremap
```

Pin the action to the full commit SHA of a release: `gh api repos/handykang/featuremap/commits/v0.11.0 --jq .sha`. `@v0.11.0` also works, but a tag can be moved and a commit cannot. `path` is the folder with `featuremap.config.json`, or a single JSON file. The comment uses `meta.lang`.

- **One comment.** Later pushes edit it. If the change is undone it says "No screen changes", and a pull request that touches no card gets no comment. Do not add a `paths` filter, or an undone change is never noticed.
- **What counts:** cards are compared with the point where the branch left the base. A replaced image counts even under the same file name. `checkedAt`, `shot`, `cover` and canvas positions do not. Cards whose text alone changed are listed without pictures.
- **Pictures stay as they were.** Each address contains a commit SHA, so an old comment never shows newer screens.
- **Forks and Dependabot:** GitHub gives these runs a read-only token, so there is no comment. The same table is in the job summary. The action refuses `pull_request_target`.
- **Safety:** it reads JSON and file lists through the GitHub API. It does not check out or run the pull request's code, and card text cannot mention people or link issues.

Limits:

- In a private repository, pictures show only in a browser signed in to an account that can read the repository. They do not show in notification emails and may not show in the mobile app.
- Images on another site are not shown. The GitHub mobile app may not show WebP, so prefer PNG.
- Force-pushing over a commit can eventually make its pictures disappear, but the comment always points at the latest push.

## For AI agents

Point an agent at [`llms.txt`](llms.txt) (also served at <https://featuremap.handykang.com/llms.txt>). It covers the schema, the CLI and how to write 5W1H cards. Agents should call `featuremap query` for a slice instead of reading the whole document.

## Share a view

The demo keeps its state in the URL. Use the **Copy link** button in the top bar, or build the link yourself:

`?dataset=photosorter|chulgang|shopfront|single&flow=<flowId>&card=<cardId>&view=list|canvas&v=<version>&diff=<fromVersion>&story=<cardId>&story=<cardId>&storyview=1&storyline=<storyId>&step=<n>&storylineview=1&replay=<replayId>&lang=ko|en|ja`

`story` repeats once per picked card, in order; `storyview=1` opens the preview. An embedded viewer takes the same as `defaultStory` and `defaultStoryOpen`.

`storyline` opens a [saved storyline](#saved-storylines). With `card`, `step` says which step is open when the card comes twice; `storylineview=1` opens the preview. Embedded: `defaultStorylineId`, `defaultStorylineStep` and `defaultStorylineOpen`.

Without parameters the viewer opens the current version on the canvas with diff off.

Example: <https://featuremap.handykang.com/demo/?dataset=photosorter&view=canvas&v=1.1.0&diff=1.0.0>. JSON uploads in the demo are limited to 5MB per file, 50 files and 15MB in total.

## Configuration & Customization Guide

[한국어 버전](README.ko.md#설정--커스터마이징-가이드)

Every pixel of the viewer is driven by the JSON. This table shows which field controls which part of the UI. Field names match [`packages/schema/src/schema.ts`](packages/schema/src/schema.ts).

### UI ↔ JSON mapping

| UI area | JSON field | What it controls |
| --- | --- | --- |
| Top bar breadcrumb | `meta.name` | The project name in `featuremap \| <meta.name> / <group> / <flow>`. The group segment appears on wide screens (`2xl`). |
| Sidebar group header | `flows[].group` | Flows with the same `group` are listed under one header. |
| Sidebar flow row | `flows[].title`, `flows[].cards` | The flow name, and a card count that is computed from `cards.length` (never typed by hand). The dot before the name shows the diff status when diff is on. |
| Freshness chip on each card (list view) | `cards[].views.<column>.checkedAt`, `meta.staleAfterDays` | A clock chip with the latest `checkedAt` date. It turns amber when the date is older than `meta.staleAfterDays` (default `30`). |
| Sidebar **Audience (Who)** filter chips | `meta.audiences.<key>.label`, `meta.audiences.<key>.tone` | One chip per audience. `label` is the text. `tone` is the color: `neutral`, `sky`, `violet`, `emerald`, `amber` or `rose`. |
| Card audience badges and the filter result | `cards[].conditions.who` | Keys that must exist in `meta.audiences`. Selecting a chip keeps only the cards whose `who` contains that key. |
| Screen preview shape | `meta.frame`, `meta.columns[].frame` | `desktop`, `tablet`, `mobile` or `phone`. A column's `frame` wins over `meta.frame`. The compact card is drawn at that device's aspect ratio. |
| Screen preview columns | `meta.columns[]`, `cards[].views` | Each column (`kind`: `figma`, `web`, `app`, `image`) is one preview. `views` keys must exist in `meta.columns`. |
| Image on a canvas card | `cards[].cover`, `cards[].views.<column>.image` | See [Which image a card shows](#which-image-a-card-shows). |
| Line under a screenshot (list view) | `cards[].views.<column>.shot` | Verification state, environment, build and the day it was taken. |
| Detail drawer: 5W1H | `cards[].conditions` | `who`, `when`, `where`, `what`, `why`, `how` and `ifBlocked`. |
| Detail drawer: agent bindings | `cards[].agent` | `routes`, `codeRefs`, `guards`, `testRefs`. |
| Version select, diff badges, Before/After | `meta.currentVersion`, `versions[]` | See [Versioning and diff](#versioning-and-diff). |

### Which image a card shows

A canvas card shows one image. The first rule that finds one wins:

1. The column picked in the top bar. The select appears when two or more columns have images, and the link keeps the choice (`column=<key>`). A card without an image in that column says so instead of showing another one.
2. In a [saved storyline](#saved-storylines), the `column` of the step.
3. The card's `cover`.
4. In [reader mode](#reader-mode-show-the-map-to-your-users) on a phone, a phone column.
5. A `web` column, then the first column in `meta.columns` that has an image.

Without an image the card says **Not captured yet**, **Not in this column**, **Guide** (`kind: "guide"`) or **Not applicable** (every column is `null`). **Image failed to load** means the map names a file that cannot be opened: check the path.

### Writing cards: do not guess

- **`conditions`:** answer the 5W1H only with what you have verified. **Leave a field out instead of writing a plausible guess.** An empty field is shown as "not verified", and the diff and `featuremap query` treat it the same way.
- **`ifBlocked`:** what the user sees when the entry condition is not met (redirect, error, empty state).
- **`agent`:** `routes` are URL paths or deep links, `codeRefs` are source files, `guards` are the permission or feature-flag checks, and `testRefs` are the tests that cover the screen. List only what exists in the repository.
- **`who`:** use audience keys, not labels. A key missing from `meta.audiences` fails validation.

### Guide cards, cover, screenshot source and saved stories

These fields are optional. The viewer draws all of them, and `featuremap query --story` reads a story in step order.

| JSON field | What to write |
| --- | --- |
| `cards[].kind` | `guide` for a card that only explains something and has no screen. Leave it out for a normal screen (`screen`). |
| `cards[].cover` | The column whose image stands for the card. It must be a key of `meta.columns`. |
| `cards[].views.<column>.shot` | Where the screenshot came from: `source` (`capture`, `manual`, `design`), `environment` (a name such as `staging`, never an address), `build`, `capturedAt` (`YYYY-MM-DD`), `verification` (`unchecked`, `verified`, `rejected`), `masked` (`true` when personal data is covered) and `fingerprint` (`sha256:` and 64 hexadecimal digits). |
| `stories[]` or `stories/*.json` | A named walk through the cards: `id`, `title`, `subtitle`, and `steps` with a `card` and an optional `column`. A card may appear more than once. |

```json
{
  "id": "first-order",
  "title": "Place the first order",
  "steps": [{ "card": "home" }, { "card": "checkout", "column": "web" }]
}
```

`featuremap capture` fills in `shot` for [every new image](#where-a-screenshot-came-from). `featuremap diff` ignores `shot`, so retaking a screenshot is not a change by itself. Older versions reject maps that use these fields. Update the CLI, the viewer and the commit SHA of the [pull request comment action](#comment-changed-screens-on-a-pull-request) before you use them.

### Versioning and diff

Versioning is hybrid: `versions[]` in the config lists the releases, and each release can point to a frozen snapshot.

1. Edit the map. The document always represents `meta.currentVersion`.
2. Freeze a release with `featuremap snapshot featuremap.json --version 1.1.0`. This writes `versions/<version>.json` and lists the version in `versions[]`. A `versions[]` entry may also carry an inline `snapshot`.
3. In the viewer, pick a version in the top bar and turn on diff. Cards and flows are compared to the base version and marked `added`, `changed` or `removed`. Changed cards list each 5W1H field that differs.
4. In the terminal, `featuremap diff <path> --from 1.1.0 --to current` prints the same comparison.

`lifecycle.since`, `updatedIn`, `deprecatedIn` and `status` are separate labels on a card. They do not drive the diff.

## Demo app vs your own project

The live demo at <https://featuremap.handykang.com/demo/> is the app in [`apps/web`](apps/web). It is not the same as what you get when you use featuremap in a project.

| | Live demo (`apps/web`) | Your project (`<FeatureMapViewer />`, `featuremap dev`, `featuremap build`) |
| --- | --- | --- |
| Sample switcher: `PhotoSorter`, `Shopfront`, `Single`, `출강이오` | Shown | **Not shown.** Only your own data is rendered. |
| **JSON** upload button | Shown | **Not shown.** |
| How they get in the top bar | The demo passes them through the optional `headerExtra` prop of `<FeatureMapViewer />` | `headerExtra` is empty unless you pass something |
| `featuremap` logo | Links back to the home page through the optional `brandLink` prop (`{ href, label }`) | A plain label, not a link, unless you pass `brandLink` |
| Data | Bundled sample datasets, or a file you upload (5MB per file, 50 files, 15MB in total) | The JSON you load |
| URL state | `?dataset=...` selects a sample | No `dataset` parameter. The other link parameters work the same. |

So the four sample buttons and the upload button are demo furniture. In your own app, `<FeatureMapViewer document={document} />` renders only your document. `featuremap dev` and `featuremap build` do the same for the directory you give them. If you want your own controls in the top bar, pass them as `headerExtra`.

## Monorepo packages

| Path | Purpose |
| --- | --- |
| [`packages/schema`](packages/schema) | `@featuremap/schema`: Zod schemas, generated JSON Schema, `loadFeatureMap`, `diffFeatureMaps`, `queryFeatureMap` |
| [`packages/cli`](packages/cli) | `@featuremap/cli`: the `featuremap` binary; embeds the built viewer for `dev` and `build` |
| [`packages/react`](packages/react) | `@featuremap/react`: the embeddable `<FeatureMapViewer />` (React 19, Tailwind CSS v4, Motion, beUI) |
| [`packages/pr-comment`](packages/pr-comment) | Source of the [`actions/pr-comment`](actions/pr-comment) GitHub Action. `pnpm build` regenerates the committed `index.mjs` |
| [`apps/web`](apps/web) | The home page at <https://featuremap.handykang.com/> and the live demo at <https://featuremap.handykang.com/demo/>, built and deployed by Cloudflare Pages |
| [`apps/viewer`](apps/viewer) | The standalone viewer bundle that the CLI embeds and serves |

## Example datasets

| Path | Shows |
| --- | --- |
| [`examples/photosorter`](examples/photosorter) | Real screenshots of the public PhotoSorter app, three versions (1.0.0 → 1.2.0) and a replay |
| [`examples/chulgang`](examples/chulgang) | Korean sample (출강이오) with a branching canvas and 2.0.0 → 2.1.0 diff |
| [`examples/multi-file`](examples/multi-file) | `featuremap.config.json` + `flows/*.json` + `versions/*.json`, translated into Korean and Japanese |
| [`examples/single-file`](examples/single-file) | One `featuremap.json` |

## Design principles

1. **Strict by default.** A typo like `titel` or `ifBlock` fails at once instead of silently disappearing.
2. **Do not guess.** An empty 5W1H field means "not verified", which is better than a plausible sentence.
3. **One model, two layouts.** Single file and directory load into the same document.
4. **Separate version numbers.** `schemaVersion` is the format. `meta.currentVersion` and `versions[]` are the product. `featuremap --version` is the tool.
5. **Agents read slices.** `featuremap query` returns only the matching cards.

## Development

```sh
pnpm install
pnpm build       # schema -> react -> viewer -> cli (the CLI embeds apps/viewer/dist)
pnpm typecheck
pnpm test
pnpm test:e2e    # capture and replay in a real browser: npx playwright install chromium
pnpm viewer:table --since origin/main --out /tmp/viewer-table    # before and after of the viewer itself
```

`pnpm viewer:table` is for a pull request that changes the viewer. It builds the viewer of the point where your branch began in a temporary worktree and the viewer of your working tree, opens the same sample map in both, and hands the screenshots to `pr-table --before`. It takes about a minute and also accepts `--image-url`. The screens are listed in [`tools/viewer-map`](tools/viewer-map): add a card there when the viewer gets a new screen. If the earlier viewer cannot open today's sample map, it shows its own. A screen that is not in the earlier list is not tried in the earlier viewer and reads as new.

To release a new version, follow [docs/releasing.md](docs/releasing.md).

To serve the home page and demo from a sub path, build with `VITE_BASE_PATH=/docs/ pnpm build` (default `/`).

The pictures and videos on the home page come from the CLI itself. `pnpm --filter @featuremap/web run home:media` makes them again (needs a build first, Chrome, ffmpeg and cwebp).

## Roadmap

Done: schema and loaders, version diff, CLI (`dev`, `build`, `capture`, `record`, `video`, `migrate`), React viewer, live demo with real screenshots. Later: Figma sync, an MCP server for agents, migration tooling for future `schemaVersion`s.

## License

[MIT](LICENSE)
