import { readFile } from 'node:fs/promises'

const TEXT = {
  ko: { title: '앱 화면과 흐름을,<br>지도 한 장으로.', font: "'Apple SD Gothic Neo'" },
  en: { title: 'Every screen and flow,<br>on one map.', font: '-apple-system' },
}

export async function ogPage(language, mapImage) {
  const { title, font } = TEXT[language]
  const image = (await readFile(mapImage)).toString('base64')
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><style>
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #fafafa; color: #111; font-family: ${font}, -apple-system, sans-serif; }
    p { margin: 0; position: absolute; left: 72px; top: 60px; font-size: 28px; font-weight: 600; }
    h1 { margin: 0; position: absolute; left: 72px; top: 118px; font-size: 68px; line-height: 1.12; letter-spacing: -0.035em; font-weight: 700; }
    img { position: absolute; left: 72px; top: 324px; width: 1056px; border-radius: 20px 20px 0 0; box-shadow: 0 0 0 1px #0000001a, 0 24px 60px #0000001f; }
  </style><p>featuremap</p><h1>${title}</h1><img src="data:image/png;base64,${image}" alt=""></html>`
}
