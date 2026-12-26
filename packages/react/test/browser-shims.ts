export function installBrowserShims({ isMotionReduced = false } = {}) {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        get matches() {
          return query.includes('prefers-reduced-motion') && isMotionReduced
        },
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  }
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  if (!globalThis.IntersectionObserver) {
    globalThis.IntersectionObserver = class {
      root = null
      rootMargin = ''
      thresholds = []
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    } as unknown as typeof IntersectionObserver
  }
  if (!globalThis.DOMMatrixReadOnly) {
    globalThis.DOMMatrixReadOnly = class {
      m41 = 0
      constructor() {}
    } as unknown as typeof DOMMatrixReadOnly
  }
  if (!Element.prototype.scrollBy) {
    Element.prototype.scrollBy = () => {}
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = () => {}
  }
  Element.prototype.setPointerCapture = () => {}
  window.PointerEvent ??= class extends MouseEvent {
    pointerId: number
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 0
      this.pointerType = init.pointerType ?? 'mouse'
    }
  } as unknown as typeof PointerEvent
  globalThis.DOMRect ??= class {
    constructor(
      public x = 0,
      public y = 0,
      public width = 0,
      public height = 0,
    ) {}
    get left() { return this.x }
    get top() { return this.y }
    get right() { return this.x + this.width }
    get bottom() { return this.y + this.height }
  } as unknown as typeof DOMRect
}
