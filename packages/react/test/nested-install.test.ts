import { realpathSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import ts from 'typescript'

const PACKAGE_DIR = realpathSync(path.resolve(import.meta.dirname, '..'))
const HOST_PROJECT = '/host-project/node_modules/.cache/featuremap'

const toDisk = (file: string) => (file.startsWith(HOST_PROJECT) ? file.slice(HOST_PROJECT.length) || '/' : file)
const toNested = (file: string) => (file.startsWith(HOST_PROJECT) ? file : `${HOST_PROJECT}${file}`)

function createNestedProgram(): ts.Program {
  const configFile = path.join(PACKAGE_DIR, 'tsconfig.build.json')
  const { options, fileNames } = ts.parseJsonConfigFileContent(ts.readConfigFile(configFile, ts.sys.readFile).config, ts.sys, PACKAGE_DIR)
  const nestedOptions = { ...options, rootDir: toNested(options.rootDir ?? PACKAGE_DIR), configFilePath: undefined }
  const host = ts.createCompilerHost(nestedOptions)
  return ts.createProgram({
    rootNames: fileNames.map(toNested),
    options: nestedOptions,
    host: {
      ...host,
      getCurrentDirectory: () => toNested(PACKAGE_DIR),
      fileExists: (file) => ts.sys.fileExists(toDisk(file)),
      readFile: (file) => ts.sys.readFile(toDisk(file)),
      directoryExists: (directory) => ts.sys.directoryExists(toDisk(directory)),
      getDirectories: (directory) => ts.sys.getDirectories(toDisk(directory)),
      realpath: (file) => toNested(realpathSync(toDisk(file))),
      getSourceFile: (file, target) => {
        const text = ts.sys.readFile(toDisk(file))
        return text === undefined ? undefined : ts.createSourceFile(file, text, target)
      },
    },
  })
}

it('builds its types when the repository sits inside node_modules of another project', { timeout: 60_000 }, () => {
  const program = createNestedProgram()

  const messages = program.getDeclarationDiagnostics().map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'))

  expect(program.getSourceFile(toNested(path.join(PACKAGE_DIR, 'src/components/Brand.tsx')))).toBeDefined()
  expect(messages).toEqual([])
})
