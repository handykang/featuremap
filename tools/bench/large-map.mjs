import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const COLUMNS = 5
const CARDS_PER_FLOW = 20
const SCREENS = { web: { width: 1440, height: 900 }, phone: { width: 780, height: 1688 } }

function drawScreen({ seed, width, height }) {
  let state = seed * 2654435761 + 1
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0
    return (state >>> 0) / 4294967296
  }
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  const hue = Math.floor(random() * 360)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = `hsl(${hue} 60% 45%)`
  context.fillRect(0, 0, width, 88)
  context.fillStyle = '#ffffff'
  context.font = '600 34px sans-serif'
  context.fillText(`Screen ${seed}`, 32, 56)
  for (let y = 120; y < height - 80; y += 128) {
    const gradient = context.createLinearGradient(32, y, 132, y + 100)
    gradient.addColorStop(0, `hsl(${hue + random() * 80} 70% 60%)`)
    gradient.addColorStop(1, `hsl(${hue + random() * 80} 70% 30%)`)
    context.fillStyle = gradient
    context.fillRect(32, y, 100, 100)
    context.fillStyle = '#1f2937'
    context.font = '24px sans-serif'
    for (let line = 0; line < 3; line += 1) {
      const words = Array.from({ length: Math.floor(width / 110) }, () => Math.floor(random() * 2 ** 32).toString(36))
      context.fillText(words.join(' '), 156, y + 26 + line * 34)
    }
  }
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.85 }).then((blob) => blob.arrayBuffer()).then((bytes) => {
    let binary = ''
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
}

const kindOf = (flow) => (flow % 3 === 2 ? 'phone' : 'web')

function cardOf(flow, index, { title, updated }) {
  const kind = kindOf(flow)
  const id = `f${flow}-c${index}`
  return {
    id,
    code: `F${flow}-${index}`,
    title,
    subtitle: `What a person does on step ${index + 1}`,
    keywords: ['sample', `flow-${flow}`],
    position: { col: index % COLUMNS, row: Math.floor(index / COLUMNS) },
    lifecycle: { since: '1.0.0', ...(updated ? { updatedIn: '1.1.0' } : {}), status: 'active' },
    conditions: { who: ['member'], when: `After step ${index}`, where: `/flow-${flow}/step-${index}`, what: 'Reads the list and picks one item.', why: 'To move on.', how: 'Press the main button.' },
    views: { [kind]: { path: `/flow-${flow}/step-${index}`, image: `shots/${id}.webp`, checkedAt: '2026-12-01' } },
    agent: { routes: [`/flow-${flow}/step-${index}`], codeRefs: [`src/flow-${flow}/step-${index}.tsx`] },
  }
}

function flowOf(flow, isOld) {
  const indexes = Array.from({ length: CARDS_PER_FLOW }, (_, index) => index)
  const updated = (index) => index % 7 === 3
  return {
    id: `flow-${flow}`,
    title: `Flow number ${flow + 1}`,
    group: `Group ${Math.floor(flow / 4) + 1}`,
    cards: indexes.map((index) => cardOf(flow, index, { title: isOld && updated(index) ? `Older step ${index + 1}` : `Step ${index + 1} of flow ${flow + 1}`, updated: !isOld && updated(index) })),
    edges: indexes.flatMap((index) => [
      ...(index % COLUMNS < COLUMNS - 1 ? [{ from: `f${flow}-c${index}`, to: `f${flow}-c${index + 1}`, label: 'Next' }] : []),
      ...(index + COLUMNS < CARDS_PER_FLOW && index % 2 === 0 ? [{ from: `f${flow}-c${index}`, to: `f${flow}-c${index + COLUMNS}`, label: 'Open details' }] : []),
    ]),
  }
}

export async function writeLargeMap(folder, cardCount, browser) {
  const flowCount = Math.ceil(cardCount / CARDS_PER_FLOW)
  const flows = (isOld) => Array.from({ length: flowCount }, (_, flow) => flowOf(flow, isOld))
  const map = {
    schemaVersion: '1.0',
    meta: {
      name: `Large map ${cardCount}`,
      lang: 'en',
      frame: 'desktop',
      currentVersion: '1.1.0',
      columns: [{ key: 'web', label: 'Web', kind: 'web' }, { key: 'phone', label: 'Phone', kind: 'web', frame: 'phone' }],
      audiences: { member: { label: 'Member', tone: 'sky' } },
    },
    versions: [{ version: '1.0.0', snapshot: { flows: flows(true) } }, { version: '1.1.0' }],
    flows: flows(false),
  }
  await mkdir(path.join(folder, 'shots'), { recursive: true })
  const page = await browser.newPage()
  await Promise.all(
    map.flows.flatMap(({ cards }, flow) =>
      cards.map(async ({ id }, index) => {
        const base64 = await page.evaluate(drawScreen, { seed: flow * CARDS_PER_FLOW + index + 1, ...SCREENS[kindOf(flow)] })
        await writeFile(path.join(folder, 'shots', `${id}.webp`), Buffer.from(base64, 'base64'))
      }),
    ),
  )
  await page.close()
  await writeFile(path.join(folder, 'featuremap.json'), JSON.stringify(map, null, 2))
  return path.join(folder, 'featuremap.json')
}
