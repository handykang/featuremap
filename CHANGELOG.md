# Changelog

What changed for people who use featuremap, newest first. [한국어](CHANGELOG.ko.md)

These are the versions of the tool: the CLI, the viewer and the library share one number. While it starts with `0.`, the middle number goes up when there is something new or something you may have to change, and the last number goes up when a release only fixes things. Neither `schemaVersion` in a map nor `meta.currentVersion` of your product follows it.

## 0.11.1 (2027-01-02)

Large maps open faster, and exported HTML files are smaller. Nothing was removed.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.11.0, and cards, lines and names are in the same places.

### Changed

- A map with hundreds of cards opens sooner, and a card you move settles sooner.
- Saving a flow as an image uses less memory.
- A single HTML file made with `build --single-file` is smaller, and the viewer loads less code.
- CLI commands start sooner. `build --single-file` replaces the old file only after the new one is complete.
- While a map is loading, the page opens in the theme you picked instead of flashing white.

### Fixed

- A `build` that was interrupted could not be run again into the same folder. Now it can.
- When the map file could not be downloaded, the viewer told you to fix the JSON. Now it says the map could not be loaded and has a button to try again.
- The canvas of a map without screens was blank. Now it says there are no screens yet, or that none match the filters.

## 0.11.0 (2027-01-01)

One flow of the map can be saved as an image.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.10.0, and the canvas looks as before except for a small image button next to each flow name.

### Added

- The image button next to a flow name on the canvas saves that flow as one PNG, or copies it. The whole flow is in the picture, drawn from the original screenshots, in the language, theme and view settings you are looking at. See [Save one flow as an image](README.md#save-one-flow-as-an-image).
- `featuremap image <path> --flow <id>` writes the same picture from the command line. It needs Playwright, like `capture`.

## 0.10.0 (2026-12-30)

**View settings** in the viewer lets you choose the size of the card images and what is shown.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.9.0, and cards and lines look as before until you change a setting.

- **If your app embeds `FeatureMapViewer`, check the theme.** Without `theme` or `defaultTheme` it always opened light. Now it opens in the theme last picked in that browser. Pass `defaultTheme="light"` to open light every time, or `theme="light"` to fix it.

### Added

- **View settings** in the top bar: smaller or larger card images (50% to 400%), image fit, screen numbers, users and addresses, action names, theme, opening view, less motion and language. They are saved only in your browser and do not change the map file, links or exports. See [View settings](README.md#view-settings).

### Changed

- The viewer remembers the theme you pick. It used to go back to light after a reload. The demo also follows the theme picked on the home page when the address has no `theme`.

### Good to know

- The map cannot be zoomed out below 10%. With card images at 400% and many cards, **Fit canvas** may not fit the whole map on the screen.

## 0.9.0 (2026-12-30)

A storyline can be played one screen at a time and saved as a GIF or a video.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.8.0, and the side by side preview and its PNG work as before.

- **If you copy the built `@featuremap/react` by hand, copy the whole `dist` folder.** It used to be one script; the **In order** view is now a second file that loads when it is opened. Nothing changes if you install the package.

### Added

- Play a storyline one screen at a time with **In order** in its preview, and save it as a GIF or an MP4 video. The part with content is enlarged, and you can choose it yourself. Nothing leaves your browser. See [Save a storyline as a GIF or a video](README.md#save-a-storyline-as-a-gif-or-a-video).

## 0.8.0 (2026-12-30)

You can move the cards on the canvas, and only your browser remembers where you put them.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.7.0, and until you move a card the cards stay where they were.

### Added

- Move cards on the canvas by the handle above a picked card, one or several at a time. The places are kept in your browser only, never in the map file, a shared link or an export, and **Back to the original layout** undoes them. See [Move cards](README.md#move-cards).

### Changed

- Dragging a card itself now moves the map, as it already did in reader mode.

## 0.7.0 (2026-12-30)

A flow can be reused inside another flow, and screenshots are small WebP files, taken in each language if you like.

### Before you upgrade

Map files, capture configs and commands need no edits.

- **Upgrade every copy of featuremap before you use the new fields**, including the pull request comment action. 0.6.0 and earlier reject a map with `uses`, and a translation with `guards` or with what `capture --lang` and `webp` write (`checkedAt`, `shot`, `sameAsDefault`).
- **New screenshots are saved as WebP.** An image that already has a path keeps its extension. The GitHub mobile app may not show WebP; set `imageFormat: 'png'` in the capture config to keep PNG.
- **`validate` may list more missing translations.** The rules in `agent.guards` are now translated too, so a translated map gets a warning for each card whose rules are sentences. The exit code stays 0. Run `translate` to make the empty places.

### Added

- Reuse a flow inside another flow with `uses`, instead of copying its cards. The map shows it as a framed group of smaller cards, and an edit to the source flow shows at every place. `build --flow <id>` also includes the flows that the chosen flow reuses, and prints their names. See [Reuse a flow inside another flow](README.md#reuse-a-flow-inside-another-flow).
- `capture` saves new screenshots as small WebP files with sharp text, and `webp` converts the images a map already has. See [Make the images smaller](README.md#make-the-images-smaller).
- `capture --lang` takes the screens of each language. `validate --coverage` counts the images each language still lacks and lists its missing image files. See [Take the screens of each language](README.md#take-the-screens-of-each-language).
- `agent.guards` can be translated.

## 0.6.0 (2026-12-30)

One map can be kept and shown in Korean, English and Japanese.

### Before you upgrade

Maps without translations need no edits and look the same.

- **Upgrade every copy of featuremap before you add translations** or write `"lang": "ja"`. 0.5.0 and earlier ignore a `locales/` folder without a warning, and reject a map file with `locales` in it or `ja` in `meta.lang`. This includes the pull request comment action.

### Added

- One map in several languages: Korean, English and Japanese. Translations live in `locales/<language>/` or under `locales` in a single file, and the viewer gets a language menu. See [Show one map in several languages](README.md#show-one-map-in-several-languages).
- `translate` prepares the translation files and never changes what you wrote. `validate` counts the translations and lists the missing ones and those whose original changed.
- `query`, `diff` and `video` take `--lang`.
- The buttons and messages of the viewer are also in Japanese.

### Fixed

- On a narrow phone, the menu that picks the image column no longer runs past the edge of the screen.

## 0.5.0 (2026-12-29)

The whole map fits in one HTML file that opens with a double click, and `dev` no longer answers to unknown addresses.

### Before you upgrade

Map files, capture configs and commands need no edits. The file format is the same as in 0.4.0.

- **`dev` answers only to the addresses it was opened with.** `localhost`, IP addresses after `--host 0.0.0.0`, and the name in `--host <name>` work as before. If you reach it through a tunnel, a proxy or a forwarded port, it may now answer 403: make that tool send `Host: localhost:<port of dev>`. The same goes for `--host 0.0.0.0` when you open it by the name of the computer, such as `my-computer.local`: use the IP address, or start it with `--host <name>`.

### Added

- `build --single-file` puts the whole map into one HTML file. The person who gets it double-clicks it and needs no server, installation or internet. Add `--reader` before you send it outside the team: without it the file contains code paths and conditions.
- `build --flow <id>` builds only the flows you name, as a folder or as one file.

### Fixed

- `dev` refuses a request with an unknown `Host`, so a website cannot read your map and screenshots through DNS rebinding.
- `dev --host ::1` prints an address that opens, `http://[::1]:4173`.

## 0.4.0 (2026-12-29)

A zoomed-out map shows the action names on its lines, a flow can name its own Start cards, and `capture` puts up with a few unstable pixels.

### Before you upgrade

Map files and capture configs that work today need no edits, apart from the image paths in the fourth point.

- **Upgrade every copy of featuremap before you write `starts`.** 0.3.0 and earlier reject a map that has it with `Unrecognized key: "starts"`. This includes the pull request comment action, so pin the commit of `v0.4.0`. `schemaVersion` is still `1.0`, so it does not warn you.
- **`validate --coverage` now runs `featuremap.capture.mjs` as code** to read the new `coverage` setting. Use it only in a repository and on a branch you trust. `validate` without `--coverage` does not run it.
- **A new image may be WebP instead of PNG.** This happens when a card has no `image` path and every image of the map is WebP. Write a `.png` path on the card to keep PNG.
- **A card that names a `.avif` or `.jpg` image that does not exist yet is now an error in `capture`.** It was saved as PNG under another name before. Change the path to `.png` or `.webp`, or leave `image` out. Images that already exist work as before.
- **`capture` does not save into a folder that is linked to a place outside the repository.** It stops with an error for that card.
- **`maxDiffPixels` makes a `.featuremap-cache/` folder next to the map** with the uncompressed screenshots. Git ignores it and you can delete it. Without the setting there is no folder.
- **If you call `computeCanvasLayout` yourself, check how you draw the names.**
  - Each edge has a new `labelSide`. `labelX` and `labelY` are the center of the name only when it is `on`. When it is `left` or `right`, they are a point on the line, and the name goes on that side of it. Drawing every name centered puts some of them on top of their line.
  - `labelRoom` tells how many times larger the name can be drawn before it touches something. Hide the name when you draw it larger than that.
  - The gaps between cards differ a little from 0.3.0, so do not rely on fixed positions.
  - An optional sixth argument `{ width, height }` is the space on the screen. With it, the names get the space the cards leave free.

### Added

**Look at a map**

- Zoomed out, the action names that have room stay readable. Cards do not get smaller for it. Zoom in or point at a card to see the other names.
- `starts` on a flow lists its **Start** cards, for example `"starts": ["login"]`. `validate` reports an id that is not in the flow.

**Keep screenshots and records up to date**

- `maxDiffPixels` in the capture config lets a screen count as unchanged when only a few pixels differ. The default 0 works as before, and every ignored difference is printed.
- `coverage.screens` in the capture config says where your screen files are, and `validate --coverage` lists the ones that no card names.
- `featuremap add-run` adds what you just tried to a checks file, with the time, an id and the full commit SHA.
- `userAgent` in the capture config sets the browser name, for everything, per column or per card.

### Fixed

- A card reached by a line that goes up is no longer marked **Start**, and the path of a picked card no longer stops at such a line.
- On a narrow screen, action names no longer break into three lines.
- Piping a command into `head` no longer ends in an `EPIPE` error.
- `affected` no longer lists the images of the map as changed code.
- `capture` no longer waits 30 seconds and fails because of a lazy image that is cut off from view.

## 0.3.0 (2026-12-28)

Canvas cards show the whole screen, and picking a card brings out the path through it.

### Before you upgrade

Map files need no edits. The file format and the commands are the same as in 0.2.0.

- **Cards are larger and the layout changes.** A card goes from 264×188 to 320×252. It is 280×252 when more than half of the cards show a phone screen, and 28 taller with `--checks`. The order you wrote in `position` is kept. A large map may open with fewer cards in view than before.
- **A canvas narrower than 640px goes from top to bottom.** This includes a viewer embedded in a narrow part of your app. There is no setting to turn it off.
- **Audience badges and the address appear only on the picked card.** Every card had them before.
- **The minimap moved from the bottom left to the bottom right.** It does not appear while every card is in view.
- **If you call `computeCanvasLayout` yourself, check your code.**
  - The fourth argument was a height and is now `{ width, height }`. A number makes the positions `NaN`.
  - If you wrote the card size in your code, read `width` and `height` from the result.
  - The label of a line is split into `labelLines`, and the room between cards fits that width. Drawing `label` on one line can cover a card.

### Added

- A card shows the whole screen without cropping it. Only a very long page shows its top.
- Picking a card brings out the cards and lines before and after it. The arrow keys do the same.
- The first screen of a flow says **Start**.
- Zoomed out, titles get larger and a card with a problem keeps the icon of the most urgent one.
- The minimap folds into a small button when it would cover a card.

### Fixed

- The next card no longer goes behind the replay bar.

## 0.2.0 (2026-12-28)

The first release with a tag. 0.1.0 had no tag, so this list covers everything since that number was first set.

### Before you upgrade

Maps that load today need no edits, apart from the folder names in the third point.

- **Upgrade every copy of featuremap before you use the new fields.** Earlier versions reject a map that has `kind`, `cover` or `shot`, or `stories` inside a single-file map. The earliest ones also reject `replays`, the frames `tablet` and `mobile`, and a `frame` on a column. `schemaVersion` is still `1.0`, so it does not warn you.
- **Earlier versions silently ignore a `stories/` folder.** The map loads, but without its stories.
- **`stories/*.json` and `replays/*.json` next to `featuremap.config.json` are now part of the map.** If you keep other JSON files in folders with these names, the map fails to load. Move them.
- **Update the pull request comment action if you pinned an earlier commit.** It stops with an error such as `Unrecognized key: "shot"` when a map uses the new card fields. Pin the commit of `v0.2.0`.
- **`--reader` and `--checks` do not work together.** `build` and `dev` stop with an error. The reader page is public and the checks are notes for your team.
- **The reader page publishes `conditions.where`.** The first commits with `--reader` left it out. Move internal notes out of `where`. Image and video files on that page now have a content hash in their names, so direct links to the old names break.
- **The viewer opens on the canvas, not the list.** This includes links without `view=`. Add `view=list` to a link, or pass `defaultView="list"`.
- **The embedded viewer listens to keyboard shortcuts and draws right-angled lines.** Pass `keyboardShortcuts={false}` or `edgeStyle="curved"` to go back.
- **A map with `"lang": "ko"` gets a Korean viewer.** Pass `language="en"` to the embedded viewer to keep it English.
- **`snapshot` writes today's date in your time zone.** It used UTC before. Pass `--released-at` to choose the date.
- **The demo moved** to <https://featuremap.handykang.com/demo/>. The old GitHub Pages address no longer opens.

### Added

**Look at a map**

- `featuremap dev` opens a map in the browser and reloads it when you save. `featuremap build` writes it as a static site.
- A viewer for your own React app, `@featuremap/react`, with a canvas, a list, search, version comparison and light and dark themes.
- `--reader` makes a page for the users of your product, without developer details. You can set the logo, the color, the theme and one button.
- A bar for moving between cards, a focus view, and links that open the same card, version and view again.
- Each card shows the image it has. The viewer tells "not captured" from "could not load".

**Keep screenshots up to date**

- `capture` opens the pages in a map and saves only the screens that changed. It records where each picture came from in `shot`.
- `capture --affected` retakes only the screens whose code changed on your branch, and `affected` lists them. `--repo` is for code that lives in another repository.
- `validate --coverage` counts the captured screens and lists what is missing.

**Show changes in a pull request**

- `pr-table` makes a before and after table for the pull request body.
- A GitHub Action comments the screens a pull request changes.
- Pick screens in order and export them as an image or a Markdown table.

**Explain a flow**

- `record` operates your app and records it. The viewer replays it on the map, and `video` saves it as an mp4.
- `stories` names a walk through the cards without copying them. `query --story` reads it in order.
- `kind: "guide"` marks a card that explains something and has no screen. `cover` picks the main image.

**Record what you tried**

- `--checks` reads a separate file of actions you tried on the screens and their results. `validate` and `query` report them, and `dev` and `build` show them on the cards. Results older than the code are pointed out.

**Other**

- `migrate` turns a flow-docs `flows.json` into a map.
- `llms.txt` explains the format and the commands to AI agents.
- `featuremap --version` prints the version of the tool.
