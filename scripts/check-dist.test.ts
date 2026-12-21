// Runs after `npm run build`: checks what actually ships.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(__dirname, '..', 'dist')
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))

describe.runIf(existsSync(dist))('check-dist', () => {
  test('manifest is standalone and black', () => {
    const m = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'))
    expect(m.display).toBe('standalone')
    expect(m.theme_color).toBe('#0B0C0C')
    expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
  })
  test('app icon shortcuts: only the shopping list and my card (no "Add" shortcuts, F1)', () => {
    const m = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'))
    expect(m.shortcuts.map((s: { name: string; url: string }) => [s.name, s.url])).toEqual([
      ['Shopping list', '/#/lists/groceries'],
      ['My card', '/#/people'],
    ])
    for (const s of m.shortcuts) expect(existsSync(join(dist, s.icons[0].src))).toBe(true)
  })
  test('the page resizes for the keyboard, so the bottom bar and add bars stay above it', () => {
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toMatch(/<meta name="viewport" content="[^"]*interactive-widget=resizes-content/)
  })
  test('service worker exists', () => {
    expect(existsSync(join(dist, 'sw.js'))).toBe(true)
  })
  test('no personal email in what ships', () => {
    for (const f of files(dist).filter(f => /\.(html|js|css|webmanifest)$/.test(f))) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/[a-z0-9._%+-]@(gmail|googlemail)\.com/i)
    }
  })
  test('no Google Fonts requests', () => {
    for (const f of files(dist).filter(f => /\.(html|js|css|webmanifest)$/.test(f))) {
      expect(readFileSync(f, 'utf8')).not.toContain('fonts.googleapis.com')
    }
  })
})
