import type { IssueComment, TreeEntry } from '../src/github.js'

export type RepoFiles = Record<string, string | { symlinkTo: string }>

interface Request {
  method: string
  path: string
}

const BOT = { login: 'github-actions[bot]' }

function blobSha(content: string): string {
  return `blob-${Buffer.from(content).toString('hex')}`
}

export function createFakeGithub(commits: Record<string, RepoFiles>, mergeBase: string) {
  const comments: IssueComment[] = []
  const requests: Request[] = []
  let canWrite = true

  function listTree(sha: string, recursive: boolean): TreeEntry[] {
    const [commit = '', prefix = ''] = sha.split('~')
    const inside = Object.entries(commits[commit] ?? {}).filter(([file]) => file.startsWith(prefix))
    const entries = new Map<string, TreeEntry>()
    for (const [file, content] of inside) {
      const relative = file.slice(prefix.length)
      const [first = '', ...rest] = relative.split('/')
      if (rest.length > 0) entries.set(first, { path: first, mode: '040000', type: 'tree', sha: `${commit}~${prefix}${first}/` })
      if (rest.length > 0 && !recursive) continue
      const isLink = typeof content !== 'string'
      const text = isLink ? content.symlinkTo : content
      entries.set(relative, { path: relative, mode: isLink ? '120000' : '100644', type: 'blob', sha: blobSha(text), size: text.length })
    }
    return [...entries.values()]
  }

  function answer(method: string, path: string, body: { body: string } | undefined): unknown {
    const { pathname, searchParams } = new URL(path, 'https://fake')
    const sha = decodeURIComponent(pathname.split('/').at(-1)!)
    if (pathname.startsWith('/compare/')) return { merge_base_commit: { sha: mergeBase } }
    if (pathname.startsWith('/git/trees/')) return { truncated: false, tree: listTree(sha, searchParams.has('recursive')) }
    if (pathname.startsWith('/git/blobs/')) return { content: Buffer.from(sha.slice('blob-'.length), 'hex').toString('base64') }
    if (method === 'GET') return comments.slice((Number(searchParams.get('page')) - 1) * 100, Number(searchParams.get('page')) * 100)
    if (!canWrite) return null
    if (method === 'POST') comments.push({ id: comments.length + 1, body: body!.body, user: BOT })
    else comments.find(({ id }) => String(id) === sha)!.body = body!.body
    return {}
  }

  const fakeFetch = (async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace(/^.*?\/repos\/[^/]+\/[^/]+/, '')
    requests.push({ method: init.method, path })
    const result = answer(init.method, path, init.body ? JSON.parse(init.body) : undefined)
    return result === null ? new Response('{}', { status: 403 }) : Response.json(result)
  }) as unknown as typeof fetch

  return {
    fetch: fakeFetch,
    comments,
    writes: () => requests.filter(({ method }) => method !== 'GET').map(({ method }) => method),
    denyWrites: () => (canWrite = false),
  }
}
