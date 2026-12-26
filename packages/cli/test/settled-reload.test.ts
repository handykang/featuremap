import { describe, expect, it } from 'vitest'
import { createSettledReload } from '../src/settled-reload.js'

async function watchFile(initial: string) {
  const file = { content: initial, revision: 0 }
  const reloads: string[] = []
  let saveDuringLoad: string | null = null
  const save = (content: string) => {
    file.content = content
    file.revision += 1
  }
  const reload = await createSettledReload({
    readSignature: async () => `${file.revision}:${file.content.length}`,
    load: async () => {
      const content = file.content
      if (saveDuringLoad !== null) save(saveDuringLoad)
      saveDuringLoad = null
      return content
    },
    onReload: (content) => reloads.push(content),
  })
  const poll = async (times: number) => {
    for (let count = 0; count < times; count += 1) await reload.poll()
  }
  return { reload, reloads, save, poll, saveDuringNextLoad: (content: string) => (saveDuringLoad = content) }
}

describe('createSettledReload', () => {
  it('stays quiet while nothing changes', async () => {
    const { reloads, poll } = await watchFile('first')

    await poll(5)

    expect(reloads).toEqual([])
  })

  it('announces one save once', async () => {
    const { reload, reloads, save, poll } = await watchFile('first')

    save('second')
    await poll(5)

    expect(reloads).toEqual(['second'])
    expect(reload.current()).toBe('second')
  })

  it('does not announce a half-written file seen by a single poll', async () => {
    const { reloads, save, poll } = await watchFile('first')

    save('')
    await poll(1)
    save('second')
    await poll(5)

    expect(reloads).toEqual(['second'])
  })

  it('discards a load that a save interrupted', async () => {
    const { reloads, save, poll, saveDuringNextLoad } = await watchFile('first')

    save('half')
    saveDuringNextLoad('complete')
    await poll(5)

    expect(reloads).toEqual(['complete'])
  })

  it('announces two settled saves separately', async () => {
    const { reloads, save, poll } = await watchFile('first')

    save('second')
    await poll(2)
    save('third')
    await poll(2)

    expect(reloads).toEqual(['second', 'third'])
  })
})
