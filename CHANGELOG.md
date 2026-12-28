# Changelog

What changed for people who use featuremap, newest first. [한국어](CHANGELOG.ko.md)

These are the versions of the tool: the CLI, the viewer and the library share one number. While it starts with `0.`, the middle number goes up when there is something new or something you may have to change, and the last number goes up when a release only fixes things. Neither `schemaVersion` in a map nor `meta.currentVersion` of your product follows it.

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
