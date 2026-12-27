import http from 'node:http'
import type { AddressInfo } from 'node:net'

const page = (body: string, head = '') =>
  `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>body{font:20px system-ui;margin:24px} @media (prefers-color-scheme: dark){body{background:#111;color:#eee}}</style>${head}</head><body>${body}</body></html>`

const PAGES: Record<string, string> = {
  '/lively': page(
    `<h1>움직이는 화면</h1><div class="spin"></div><p id="clock"></p><p id="dice"></p><input autofocus value="caret">
    <script>
      const tick = () => { clock.textContent = new Date().toLocaleString() }
      tick(); setInterval(tick, 100)
      dice.textContent = [Math.random(), Math.random()].join(' ')
    </script>`,
    `<style>.spin{width:80px;height:80px;background:tomato;animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}</style>`,
  ),
  '/picker': page(
    `<button onclick="result.textContent='사진 3장을 골랐어요'">사진 고르기</button><p id="result">아직 고르지 않았어요</p>`,
  ),
  '/restless': page(`<p id="count">0</p><script>setInterval(() => { count.textContent = Number(count.textContent) + 1 }, 50)</script>`),
  '/slow': page(`<p id="late">불러오는 중</p><script>fetch('/data').then((r) => r.text()).then((t) => { late.textContent = t })</script>`),
  '/join': page(
    `<label>name <input></label><label>secret <input type="password"></label>
    <label>photo <input type="file" onchange="finish.hidden = false"></label><button id="finish" hidden>Finish</button>`,
  ),
  '/login': page('<h1>로그인</h1>'),
}

export interface Site {
  url: string
  title: { text: string }
  close: () => Promise<void>
}

export async function startSite(): Promise<Site> {
  const title = { text: '첫 화면' }
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const send = (status: number, body: string) =>
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(body)
    if (pathname === '/') send(200, page(`<h1>${title.text}</h1>`))
    else if (pathname === '/data') setTimeout(() => send(200, '다 불러왔어요'), 700)
    else if (pathname === '/members') response.writeHead(302, { location: '/login' }).end()
    else if (PAGES[pathname]) send(200, PAGES[pathname])
    else send(404, page('없는 화면'))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    title,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
