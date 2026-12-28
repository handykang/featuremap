# Changelog

What changed for people who use featuremap, newest first. [한국어](CHANGELOG.ko.md)

These are the versions of the tool: the CLI, the viewer and the library share one number. While it starts with `0.`, the middle number goes up when there is something new or something you may have to change, and the last number goes up when a release only fixes things. Neither `schemaVersion` in a map nor `meta.currentVersion` of your product follows it.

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
