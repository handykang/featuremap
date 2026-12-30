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
  '/shimmer': page(
    `<h1>가만히 있는 화면</h1><canvas width="800" height="20"></canvas>
    <script>
      const drawing = document.querySelector('canvas').getContext('2d')
      let turn = 0
      setInterval(() => { turn += 1; drawing.fillStyle = turn % 2 ? '#808080' : '#818181'; drawing.fillRect(0, 0, 800, 1) }, 40)
    </script>`,
  ),
  '/motion': page(
    `<p id="motion"></p><p id="late"></p><script>
      motion.textContent = matchMedia('(prefers-reduced-motion: reduce)').matches ? '줄임' : '그대로'
      setTimeout(() => { late.textContent = '도착' }, 1500)
    </script>`,
  ),
  '/notes': page(
    `<label>plain <textarea rows="3">첫 줄\n둘째 줄</textarea></label>
    <div role="textbox" aria-label="rich" contenteditable="true"><p>문단 하나</p><p>문단 둘</p></div>
    <label>one line <input value="안녕"></label><button onclick="document.title = [...document.querySelectorAll('textarea,input')].map((field) => field.value).concat(document.querySelector('[contenteditable]').innerText).join('|')">Done</button>`,
  ),
  '/colors': page('<div style="height:300px;background:linear-gradient(90deg,tomato,gold,teal)"></div>'),
  '/profile': page(
    `<p id="email">user@example.com</p><p id="unseen" style="visibility:hidden">hidden</p>
    <p id="below" style="position:absolute;top:3000px">below</p><user-badge></user-badge>
    <script>document.querySelector('user-badge').attachShadow({ mode: 'open' }).innerHTML = '<b class="nickname">sample</b>'</script>`,
  ),
  '/editor': page(
    `<div id="frame"><div id="editor" contenteditable="true"><p>First</p><p>Second <b>bold</b> </p><p>Third</p><p>Ask <i contenteditable="false">@Kim</i></p><p><br></p><p>Last</p></div></div>
    <label id="mail">mail <input type="email" value="a@example.com"></label><input id="code" value="7">
    <input id="locked" readonly value="locked"><div id="deaf" contenteditable="true" onbeforeinput="event.preventDefault()"><p>Deaf</p></div>
    <form id="chat" onsubmit="event.preventDefault(); sent.textContent = message.value; message.value = ''"><input id="message"></form><p id="sent"></p>
    <form action="/editor"><input id="search" name="q"></form>
    <button onclick="document.title = JSON.stringify([...[...editor.children].map((block) => block.textContent.trim()), mail.lastElementChild.value, code.value, sent.textContent])">Done</button>`,
  ),
  '/clipped': page(
    `<style>div{position:relative;width:300px;height:200px} img{position:absolute;left:500px;top:20px;width:80px;height:80px}</style>
    <div style="overflow:clip"><img loading="lazy" src="/image?clipped"></div><div style="clip-path:inset(0)"><img loading="lazy" src="/image?cut"></div>`,
  ),
  '/half-clipped': page(`<div style="width:300px;height:200px;overflow:clip"><img loading="lazy" src="/late-image" style="margin-left:260px;width:80px;height:80px"></div>`),
  '/agent': page('<p id="agent"></p><script>agent.textContent = navigator.userAgent</script>'),
  '/login': page('<h1>로그인</h1>'),
  '/greeting': page(`<h1 id="greeting"></h1><script>greeting.textContent = ({ ko: 'ko 안녕하세요', en: 'en Hello', ja: 'ja こんにちは' })[navigator.language.slice(0, 2)]</script>`),
  '/settings': page(
    `<h1 id="heading">설정</h1><button onclick="heading.textContent = 'Settings'">EN</button><button onclick="heading.textContent = 'JA 設定'">JA</button>`,
  ),
  '/cart': page('<h1>장바구니</h1>'),
  '/en/cart': page('<h1>Cart</h1>'),
  '/ja/cart': page('<h1>JA カート</h1>'),
  '/dense': page(
    `<table style="font-size:12px">${Array.from({ length: 24 }, (_, row) => `<tr>${Array.from({ length: 8 }, (_, cell) => `<td style="color:hsl(${row * 15} 60% 40%)">주문 ${row * 8 + cell} 확인</td>`).join('')}</tr>`).join('')}</table>
    <div style="height:300px;background:conic-gradient(tomato,gold,teal,navy,tomato)"></div>`,
  ),
}

const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>'
const LATE_IMAGE_MS = 11_000

export interface Site {
  url: string
  title: { text: string }
  detail: { html: string }
  close: () => Promise<void>
}

export async function startSite(): Promise<Site> {
  const title = { text: '첫 화면' }
  const detail = { html: '' }
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const send = (status: number, body: string) =>
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(body)
    if (pathname === '/') send(200, page(`<h1>${title.text}</h1>`))
    else if (pathname === '/detail') send(200, page(detail.html))
    else if (pathname === '/data') setTimeout(() => send(200, '다 불러왔어요'), 700)
    else if (pathname === '/image') response.writeHead(200, { 'content-type': 'image/svg+xml' }).end(IMAGE)
    else if (pathname === '/late-image') setTimeout(() => response.writeHead(200, { 'content-type': 'image/svg+xml' }).end(IMAGE), LATE_IMAGE_MS)
    else if (pathname === '/members') response.writeHead(302, { location: '/login' }).end()
    else if (PAGES[pathname]) send(200, PAGES[pathname])
    else send(404, page('없는 화면'))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    title,
    detail,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
