const SHOTS = [
  { takenAt: '2026:07:18 09:12:00', sky: '#8fd3f4', ground: '#3f9d7a', sun: 0.72 },
  { takenAt: '2026:07:18 12:40:00', sky: '#6ec3f0', ground: '#e8c27a', sun: 0.4 },
  { takenAt: '2026:07:18 19:25:00', sky: '#f7a072', ground: '#5b5f97', sun: 0.55 },
  { takenAt: '2026:07:19 08:30:00', sky: '#bfe6ff', ground: '#77b255', sun: 0.25 },
  { takenAt: '2026:07:19 14:05:00', sky: '#58b4e5', ground: '#2f7f8f', sun: 0.8 },
  { takenAt: '2026:07:20 10:20:00', sky: '#a7d8de', ground: '#d98e73', sun: 0.35 },
  { takenAt: '2026:07:20 16:45:00', sky: '#fbd786', ground: '#7a9e4f', sun: 0.62 },
  { takenAt: '2026:07:20 20:10:00', sky: '#5f6caf', ground: '#2b2f55', sun: 0.48 },
  { takenAt: '2026:08:02 11:00:00', sky: '#9be7c4', ground: '#3a6ea5', sun: 0.3 },
  { takenAt: '2026:08:02 17:30:00', sky: '#ffb6a3', ground: '#9a5b8f', sun: 0.7 },
  { takenAt: '2026:08:15 07:50:00', sky: '#ffe29a', ground: '#4c8c6b', sun: 0.5 },
  { takenAt: '2026:08:15 13:15:00', sky: '#7cc6fe', ground: '#c9a66b', sun: 0.2 },
]

function drawLandscapes(shots) {
  return shots.map(({ sky, ground, sun }, index) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 800
    const pen = canvas.getContext('2d')
    const air = pen.createLinearGradient(0, 0, 0, 620)
    air.addColorStop(0, sky)
    air.addColorStop(1, '#fff6e6')
    pen.fillStyle = air
    pen.fillRect(0, 0, 1200, 800)
    pen.fillStyle = '#fff3c4'
    pen.beginPath()
    pen.arc(1200 * sun, 230, 74, 0, Math.PI * 2)
    pen.fill()
    const ridges = [
      { base: 470, height: 120, alpha: 0.45 },
      { base: 570, height: 90, alpha: 0.7 },
      { base: 680, height: 60, alpha: 1 },
    ]
    ridges.forEach(({ base, height, alpha }, ridge) => {
      pen.globalAlpha = alpha
      pen.fillStyle = ground
      pen.beginPath()
      pen.moveTo(0, 800)
      for (let x = 0; x <= 1200; x += 12) {
        const wave = Math.sin(x / (150 + ridge * 40) + index * 1.7 + ridge * 2) + 0.4 * Math.sin(x / 61 + index)
        pen.lineTo(x, base - wave * height * 0.6)
      }
      pen.lineTo(1200, 800)
      pen.fill()
    })
    return canvas.toDataURL('image/jpeg', 0.88).split(',')[1]
  })
}

function takenAtSegment(takenAt) {
  const text = Buffer.from(`${takenAt}\0`, 'latin1')
  const tiff = Buffer.alloc(44 + text.length)
  tiff.write('II*\0', 0, 'latin1')
  tiff.writeUInt32LE(8, 4)
  tiff.writeUInt16LE(1, 8)
  tiff.writeUInt16LE(0x8769, 10)
  tiff.writeUInt16LE(4, 12)
  tiff.writeUInt32LE(1, 14)
  tiff.writeUInt32LE(26, 18)
  tiff.writeUInt16LE(1, 26)
  tiff.writeUInt16LE(0x9003, 28)
  tiff.writeUInt16LE(2, 30)
  tiff.writeUInt32LE(text.length, 32)
  tiff.writeUInt32LE(44, 36)
  text.copy(tiff, 44)
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const header = Buffer.from([0xff, 0xe1, 0, 0])
  header.writeUInt16BE(body.length + 2, 2)
  return Buffer.concat([header, body])
}

export async function drawSamplePhotos(page) {
  const drawings = await page.evaluate(drawLandscapes, SHOTS)
  return drawings.map((base64, index) => {
    const jpeg = Buffer.from(base64, 'base64')
    const buffer = Buffer.concat([jpeg.subarray(0, 2), takenAtSegment(SHOTS[index].takenAt), jpeg.subarray(2)])
    return { name: `IMG_${String(index + 1).padStart(4, '0')}.jpg`, mimeType: 'image/jpeg', buffer }
  })
}
