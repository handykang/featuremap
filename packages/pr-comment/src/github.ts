export interface TreeEntry {
  path: string
  mode: string
  type: 'blob' | 'tree' | 'commit'
  sha: string
  size?: number
}

export interface IssueComment {
  id: number
  body?: string | null
  user: { login: string } | null
}

export class GithubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'GithubError'
  }
}

export interface GithubOptions {
  apiUrl: string
  repository: string
  token: string
  fetch: typeof fetch
}

const PAGE_SIZE = 100

export type Github = ReturnType<typeof createGithub>

export function createGithub({ apiUrl, repository, token, fetch }: GithubOptions) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${apiUrl}/repos/${repository}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'featuremap-pr-comment',
        'x-github-api-version': '2022-11-28',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new GithubError(response.status, `GitHub answered ${response.status} to ${method} ${path}`)
    return (await response.json()) as T
  }

  return {
    async mergeBase(baseRef: string, headSha: string): Promise<string> {
      const range = `${encodeURIComponent(baseRef)}...${encodeURIComponent(headSha)}`
      const comparison = await request<{ merge_base_commit: { sha: string } }>('GET', `/compare/${range}?per_page=1`)
      return comparison.merge_base_commit.sha
    },

    async tree(sha: string, { recursive }: { recursive: boolean }): Promise<TreeEntry[]> {
      const result = await request<{ tree: TreeEntry[]; truncated: boolean }>(
        'GET',
        `/git/trees/${encodeURIComponent(sha)}${recursive ? '?recursive=1' : ''}`,
      )
      if (result.truncated) throw new Error('the folder is too large to compare: move the map into its own folder')
      return result.tree
    },

    async blob(sha: string): Promise<Buffer> {
      const { content } = await request<{ content: string }>('GET', `/git/blobs/${encodeURIComponent(sha)}`)
      return Buffer.from(content, 'base64')
    },

    async comments(pullRequest: number): Promise<IssueComment[]> {
      const all: IssueComment[] = []
      for (let page = 1; ; page += 1) {
        const batch = await request<IssueComment[]>(
          'GET',
          `/issues/${pullRequest}/comments?per_page=${PAGE_SIZE}&page=${page}`,
        )
        all.push(...batch)
        if (batch.length < PAGE_SIZE) return all
      }
    },

    async createComment(pullRequest: number, body: string): Promise<void> {
      await request('POST', `/issues/${pullRequest}/comments`, { body })
    },

    async updateComment(id: number, body: string): Promise<void> {
      await request('PATCH', `/issues/comments/${id}`, { body })
    },
  }
}
