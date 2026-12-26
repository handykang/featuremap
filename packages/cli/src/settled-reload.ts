export interface SettledReloadOptions<T> {
  readSignature: () => Promise<string>
  load: () => Promise<T>
  onReload: (value: T) => void
}

export interface SettledReload<T> {
  current: () => T
  poll: () => Promise<void>
}

export async function createSettledReload<T>(options: SettledReloadOptions<T>): Promise<SettledReload<T>> {
  let loadedSignature = await options.readSignature()
  let unsettledSignature: string | null = null
  let value = await options.load()

  async function poll(): Promise<void> {
    const signature = await options.readSignature()
    if (signature === loadedSignature) {
      unsettledSignature = null
      return
    }
    if (signature !== unsettledSignature) {
      unsettledSignature = signature
      return
    }
    const next = await options.load()
    if ((await options.readSignature()) !== signature) return
    loadedSignature = signature
    unsettledSignature = null
    value = next
    options.onReload(next)
  }

  return { current: () => value, poll }
}
