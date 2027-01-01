import { FeatureMapValidationError, VersionResolutionError, formatIssue } from '@featuremap/schema'
import { addRunCommand } from './commands/add-run.js'
import { affectedCommand } from './commands/affected.js'
import { buildCommand } from './commands/build.js'
import { captureCommand } from './commands/capture.js'
import { devCommand } from './commands/dev.js'
import { diffCommand } from './commands/diff.js'
import { imageCommand } from './commands/image.js'
import { migrateCommand } from './commands/migrate.js'
import { prTableCommand } from './commands/pr-table.js'
import { queryCommand } from './commands/query.js'
import { recordCommand } from './commands/record.js'
import { snapshotCommand } from './commands/snapshot.js'
import { translateCommand } from './commands/translate.js'
import { validateCommand } from './commands/validate.js'
import { videoCommand } from './commands/video.js'
import { webpCommand } from './commands/webp.js'
import { UsageError, type CliIo } from './io.js'
import { TOOL_VERSION } from './tool-version.js'

export const USAGE = `featuremap <command> <path> [options]

Commands:
  validate <path> [--repo <folder>] [--coverage [--config <file>]] [--checks <file>]... [checks options] [--json]
           (--repo also checks agent.codeRefs, --coverage counts the captured screens and lists
           the files of coverage.screens in the capture config that no card names,
           --checks also checks a file of scenarios and their runs, and lists runs older than the code)
  translate <path> [--lang ko|en|ja]... [--reviewed <item>]... [--json]
           (writes what is left to translate into locales/<lang>/ next to the original, and never changes a translation;
           without --lang it updates the languages you started;
           --reviewed says that a translation, or all, fits the changed original)
  snapshot <path> --version <v> [--title <t>] [--summary <s>] [--released-at <YYYY-MM-DD>] [--force]
  diff     <path> --from <v1> --to <v2|current> [--lang <language>] [--format md|json]
  query    <path> [--who <audience>] [--route <path>] [--flow <id>] [--card <id>] [--story <id>] [--keyword <q>]
           [--lang <language>] [--checks <file>]... [checks options] [--format json|md]
           (--checks adds what was tried from each card, and the result)
  add-run  <path> --checks <file> --scenario <id> --result passed|failed|blocked --actual <text> [--reason <text>]
           [--environment <name>] [--build <label>] [--id <run id>] [--repo <folder>]
           [--from <card> --to <card> --action <text> --expected <text> [--given <text>]]
           (writes down what you just tried, with the current commit; --from and the rest also add a new scenario)
  dev      <path> [--port <n>] [--host <addr>] [--open] [--checks <file>]... [checks options] [reader options]
  build    <path> [--out <dir>] [--flow <id>]... [--base <path>] [--title <text>] [--json] [--checks <file>]...
           [checks options] [reader options]   (--flow builds only these flows;
           --checks shows what was tried on the cards; it does not work with --reader)
  build    <path> --single-file [--out <file.html>] [the same options, without --base]
           (one HTML file with the images inside, to send to someone who opens it without a server or the internet)
  capture  <path> [--base-url <url>] [--card <id>]... [--flow <id>]... [--column <key>]... [--lang <language>]...
           [--affected [affected options]] [--environment <name>] [--build <label>] [--concurrency <n>] [--config <file>] [--json]
           (--lang also takes the screens in other languages of the map)
  image    <path> --flow <id> [--out <file.png>] [--theme light|dark] [--lang <language>] [--column <key>]
           (saves one flow as a PNG, the same picture as "Save PNG" on the map; needs Playwright)
  webp     <path> [--dry-run] [--lossless] [--delete-originals] [--config <file>] [--json]
           (makes the PNG, JPG and lossless WebP images of the map smaller and changes every path to them;
           --delete-originals then deletes the replaced files that nothing in the repository mentions)
  affected <path> [affected options] [--config <file>] [--json]   (cards whose agent.codeRefs changed on this branch)
  pr-table <path> [--since <ref> | --before <earlier map>] [--image-url <url with {file}>] [--out <dir>] [--config <file>]
  record   <path> [--base-url <url>] [--replay <id>]... [--config <file>]
  video    <path> [--replay <id>] [--out <file.mp4>] [--size <WxH>] [--fps <n>] [--theme light|dark]
           [--lang <language>] [--ffmpeg <path>]
  migrate  <flows.json> --out <path> [--split] [--version <v>] [--force]   (flow-docs → featuremap)

Affected options:
  --since <ref>  the branch or SHA to compare with (default: the main branch)
  --repo <folder>  the code, when it is not in the repository of the map
  --ignore <pattern>...  changed files that never matter, such as '**/*.test.ts'
  --shared <pattern>...  files that affect every card, such as 'src/styles/**'

Checks options, to find the code that changed after a run (the same rules as affected):
  --repo <folder>   --ignore <pattern>...   --shared <pattern>...   --config <file>

Reader options, for a map that explains a product to its users:
  --reader  hide developer details and leave them out of the published JSON
  --theme light|dark|system   --home <url>   --logo <image file, also the favicon>
  --button "<text>=<url>"  a link to your app in the top bar
  --accent <#hex>  your product color for the buttons and highlights

featuremap --version prints the version of this tool. After snapshot or migrate, --version is the version of your product.

<path> is a single featuremap JSON file or a directory containing featuremap.config.json.
`

const COMMANDS: Record<string, (args: string[], io: CliIo) => Promise<number>> = {
  validate: validateCommand,
  translate: translateCommand,
  snapshot: snapshotCommand,
  diff: diffCommand,
  query: queryCommand,
  dev: devCommand,
  build: buildCommand,
  capture: (args, io) => captureCommand(args, io),
  image: imageCommand,
  webp: (args, io) => webpCommand(args, io),
  affected: affectedCommand,
  'add-run': addRunCommand,
  'pr-table': (args, io) => prTableCommand(args, io),
  record: (args, io) => recordCommand(args, io),
  video: videoCommand,
  migrate: migrateCommand,
}

export async function run(argv: string[], io: CliIo): Promise<number> {
  const [name, ...rest] = argv
  if (!name || name === '--help' || name === '-h') {
    io.stdout(USAGE)
    return name ? 0 : 1
  }
  if (name === '--version' || name === '-v') {
    io.stdout(`${TOOL_VERSION}\n`)
    return 0
  }
  const command = COMMANDS[name]
  if (!command) {
    io.stderr(`unknown command "${name}"\n\n${USAGE}`)
    return 1
  }

  try {
    return await command(rest, io)
  } catch (error) {
    if (error instanceof FeatureMapValidationError) {
      io.stderr(`✗ ${error.issues.length} issue${error.issues.length === 1 ? '' : 's'} found\n`)
      for (const issue of error.issues) io.stderr(`  - ${formatIssue(issue)}\n`)
      return 1
    }
    if (error instanceof UsageError || error instanceof VersionResolutionError) {
      io.stderr(`${error.message}\n`)
      return 1
    }
    if (error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')) {
      io.stderr(`${error.message}\n`)
      return 1
    }
    throw error
  }
}
