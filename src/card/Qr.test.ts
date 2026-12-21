import jsQR from 'jsqr'
import { qrMatrix } from './Qr'

/** Paints the matrix as a phone camera would see it (4 px per module, white quiet zone) and reads it back. */
function decode(text: string): string | undefined {
  const m = qrMatrix(text)
  const scale = 4, quiet = 4, n = m.length, size = (n + quiet * 2) * scale
  const px = new Uint8ClampedArray(size * size * 4).fill(255)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!m[r][c]) continue
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      const i = (((r + quiet) * scale + y) * size + (c + quiet) * scale + x) * 4
      px[i] = px[i + 1] = px[i + 2] = 0
    }
  }
  return jsQR(px, size, size)?.data
}

// Made-up links, same shapes as the real ones.
test.each([
  'https://www.linkedin.com/in/sample-name/',
  'https://wa.me/40700000001',
  'https://revolut.me/samplehandle',
])('the QR for %s reads back as the same link', (link) => {
  expect(decode(link)).toBe(link)
})
