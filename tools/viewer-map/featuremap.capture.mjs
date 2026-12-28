const readerUrl = process.env.VIEWER_MAP_READER_URL

export default {
  launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
  waitFor: '[data-featuremap-viewer]',
  columns: { desktop: { viewport: { width: 1440, height: 900 } } },
  cards: readerUrl
    ? {
        reader: { path: `${readerUrl}/?card=product-list` },
        'reader-broken': { path: `${readerUrl}/?card=receipt` },
        'phone-list': { path: `${readerUrl}/` },
      }
    : {},
}
