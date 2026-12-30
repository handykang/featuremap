/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
export function seedRandom(): void {
  let state = 1
  Math.random = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

export async function areFontsAndImagesReady(): Promise<boolean> {
  if (document.fonts.status !== 'loaded') return false
  const loading = [...document.images].filter(({ complete }) => !complete)
  if (loading.length === 0) return true
  const places = await new Promise<IntersectionObserverEntry[]>((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      observer.disconnect()
      resolve(entries)
    })
    for (const image of loading) observer.observe(image)
  })
  return places.every(({ isIntersecting, intersectionRect, boundingClientRect }) => {
    const hasArea = boundingClientRect.width > 0 && boundingClientRect.height > 0
    const isShown = isIntersecting && (!hasArea || (intersectionRect.width > 0 && intersectionRect.height > 0))
    return !isShown
  })
}

export function loadEveryImage(): boolean {
  const images = [...document.images]
  for (const image of images) image.loading = 'eager'
  return images.every(({ complete }) => complete)
}

export async function decodeInPage(images: Array<string | null>) {
  const toDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  const base64Of = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1)
  const decode = async (base64: string) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const drawing = canvas.getContext('2d')!
    drawing.drawImage(bitmap, 0, 0)
    const { data, width } = drawing.getImageData(0, 0, canvas.width, canvas.height)
    return { width, pixels: base64Of(await toDataUrl(new Blob([data]))) }
  }
  return Promise.all(images.map((image) => (image === null ? null : decode(image).catch(() => null))))
}

export function findStyled(selectors: string[]): Element[] {
  const roots: Array<Document | ShadowRoot> = [document]
  const found: Element[] = []
  for (const root of roots) {
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot) roots.push(element.shadowRoot)
    for (const selector of selectors) {
      try {
        found.push(...root.querySelectorAll(selector))
      } catch {
        continue
      }
    }
  }
  return found
}

export function isAnyOnScreen(elements: Element[]): boolean {
  return elements.some((element) => {
    const { top, bottom, left, right, width, height } = element.getBoundingClientRect()
    const isInView = width > 0 && height > 0 && bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth
    return isInView && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  })
}

export async function encodeInPage({ base64, type, qualities }: { base64: string; type: string; qualities: number[] }): Promise<string | null> {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes]))
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  const encoded = qualities.map((quality) => canvas.toDataURL(type, quality)).filter((dataUrl) => dataUrl.startsWith(`data:${type};`))
  const smallest = encoded.reduce<string | null>((best, dataUrl) => (best === null || dataUrl.length < best.length ? dataUrl : best), null)
  return smallest && smallest.slice(smallest.indexOf(',') + 1)
}

export function hideWithStyle(selectors: string[]): void {
  const style = document.createElement('style')
  style.textContent = `${selectors.join(', ')} { opacity: 0 !important }`
  const attach = () => document.documentElement.append(style)
  if (document.documentElement) attach()
  else document.addEventListener('readystatechange', attach, { once: true })
}

export function isPasswordField(element: Element): boolean {
  return element instanceof HTMLInputElement && element.type === 'password'
}

export function selectInsideEditor(element: Element, atEnd: boolean): boolean {
  const isInsideEditor = element instanceof HTMLElement && element.isContentEditable && element.parentElement?.isContentEditable
  if (!isInsideEditor) return false
  const range = document.createRange()
  range.selectNodeContents(element)
  if (atEnd) {
    const isWritten = (node: Node) =>
      node instanceof Text ? !/^\s*\n\s*$/.test(node.data) && node.data !== '' : node instanceof Element && node.tagName !== 'BR'
    const lastWrittenIn = (node: Node) => [...node.childNodes].filter(isWritten).at(-1)
    let last: Node | undefined
    let next = lastWrittenIn(element)
    while (next) {
      last = next
      next = last instanceof HTMLElement && last.isContentEditable ? lastWrittenIn(last) : undefined
    }
    if (last instanceof Text) range.setStart(last, last.data.length)
    else if (last) range.setStartAfter(last)
    range.collapse(true)
  }
  const selection = getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}

export function watchText(element: Element, { value, startsNewLine }: { value: string; startsNewLine: boolean }) {
  const isField = (node: Element) => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
  const textOf = (node: Element) => {
    if (isField(node)) return `${node.value}${node.validity.badInput ? '\n' : ''}`
    return node instanceof HTMLElement ? node.innerText : (node.textContent ?? '')
  }
  let focused = document.activeElement
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement
  let editor = element
  while (editor.parentElement?.isContentEditable) editor = editor.parentElement
  const isInsideEditor = editor !== element

  const watched = isInsideEditor ? [startsNewLine ? editor : element] : [element, ...(focused && focused !== document.body ? [focused] : [])]
  const before = new Map([...watched, editor].map((node) => [node, textOf(node)]))
  const isChanged = (node: Element) => textOf(node) !== before.get(node)
  let wasChanged = false
  const look = () => {
    const wasReplaced = !element.isConnected && (!editor.isConnected || isChanged(editor))
    wasChanged ||= wasReplaced || watched.some(isChanged)
    return wasChanged
  }
  window.addEventListener('input', look)
  window.addEventListener('keyup', look)
  return {
    isWritten: () => look() || watched.some((node) => isField(node) && node.value === value),
    stop: () => {
      window.removeEventListener('input', look)
      window.removeEventListener('keyup', look)
    },
  }
}
