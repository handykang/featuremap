# Releasing

featuremap is released as a Git tag and a GitHub release. It is not published to npm.

## Which number

There is one version for the tool. `version` in the root `package.json` is the reference, and every package carries the same number. `packages/cli/test/release.test.ts` fails when a package, the newest entry of either changelog, or the tag in the READMEs and `llms.txt` differs.

While the version starts with `0.`:

- **Middle number** (0.2.0 → 0.3.0): something new, or something users may have to change.
- **Last number** (0.2.0 → 0.2.1): fixes only.

Three numbers look alike and are separate:

| Number | Belongs to | Changes when |
| --- | --- | --- |
| Tool version, `featuremap --version` | featuremap itself | we release |
| `schemaVersion` in a map | the file format | not with a release. New optional fields so far kept it at `1.0` |
| `meta.currentVersion` and `versions[]` in a map | the product the map describes | its team runs `featuremap snapshot --version` |

## Steps

1. On a branch, set the new number everywhere. For 0.2.0 → 0.3.0:

   ```sh
   perl -pi -e 's/"version": "0\.2\.0"/"version": "0.3.0"/' package.json packages/*/package.json apps/*/package.json
   perl -pi -e 's/v0\.2\.0/v0.3.0/g' README.md README.ko.md llms.txt apps/web/public/llms.txt
   ```

2. Add an entry at the top of `CHANGELOG.md` and `CHANGELOG.ko.md`: `## 0.3.0 (YYYY-MM-DD)`. If there is an `Unreleased` section (`아직 안 나온 변경` in Korean), rename it to that. Write what users notice, and start with "Before you upgrade". List only breaking changes you confirmed by running the earlier version or reading its code.
3. Run `pnpm build`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e`. Open a pull request and merge it.
4. Wait until CI passes on the merge commit on `main`.
5. Tag that commit and push the tag:

   ```sh
   git fetch origin
   git tag -a v0.3.0 -m v0.3.0 <merge commit>
   git push origin v0.3.0
   ```

6. Create the release: `gh release create v0.3.0 --verify-tag --title v0.3.0 --notes-file <notes.md>`.
7. Check it from a new clone in an empty folder:

   ```sh
   git clone --branch v0.3.0 https://github.com/handykang/featuremap.git
   cd featuremap && pnpm install && pnpm build
   node packages/cli/dist/bin.js --version
   node packages/cli/dist/bin.js validate examples/photosorter
   ```

Do not move a tag after you push it. If something is wrong, release the next last number.
