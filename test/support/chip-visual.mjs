/**
 * Real-render harness for the sidebar chips.
 *
 * The chip is 28px tall and its digits drift sub-pixel, so the only honest check is
 * a browser render. The harness pulls the plugin's own STYLE array out of client.js
 * (never a copy), writes one page per theme, and asks the installed Edge/Chrome to
 * screenshot it. When no browser is available the caller skips instead of guessing.
 */

import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { decodePng } from './png.mjs'

const run = promisify(execFile)

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]

export const TOKENS = Object.freeze({
  '--dsw-radius-sm': '8px',
  '--dsw-alias-brand-primary-new-colorprimary-new-color': '#4176e6',
  '--dsw-alias-state-warn-primary': '#f59e0b',
  '--dsw-alias-state-warn-label': '#dd8629',
  '--dsw-alias-state-error-primary': '#d93025',
})

const ICON_PATHS = Object.freeze({
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 1.8"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  warning: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>',
})

/** The plugin's own stylesheet, read from source so the test cannot drift from it. */
export function readStyles(clientPath) {
  const source = readFileSync(clientPath, 'utf8')
  const start = source.indexOf('const STYLE = [')
  const end = source.indexOf("].join('')", start)
  if (start < 0 || end < 0) throw new Error('style-block-not-found')
  const body = source.slice(start + 'const STYLE = ['.length, end)
  return Function(`return [${body}].join('')`)()
}

function icon(name) {
  return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" '
    + `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`
}

function chip(className, iconName, count) {
  return `<button class="dshpu-chip${className === '' ? '' : ' ' + className}">`
    + `<span class="dshpu-chipIcon">${icon(iconName)}</span>`
    + (count === null ? '' : `<span class="dshpu-chipText">${count}</span>`)
    + '</button>'
}

/** One page per theme; the chips mirror every state the sidebar can show. */
export function buildPage({ styles, background }) {
  const vars = Object.entries(TOKENS).map(([name, value]) => `${name}:${value}`).join(';')
  return '<!doctype html><html><head><meta charset="utf-8"><style>'
    + `:root{${vars}}`
    + 'html,body{margin:0}'
    + `body{background:${background};padding:18px 20px;font-family:"Segoe UI",system-ui,sans-serif;`
    + 'display:flex;gap:14px;align-items:center}'
    + styles
    + '</style></head><body>'
    + chip('', 'clock', '1')
    + chip('is-restart', 'refresh', null)
    + chip('is-residue', 'trash', '2')
    + chip('is-restart', 'warning', null)
    + '</body></html>'
}

export function findBrowser() {
  return BROWSERS.find((candidate) => existsSync(candidate)) ?? null
}

/** Screenshot one page at a fixed 2x scale and decode it. */
export async function render(browser, html, { scale = 2, size = '320,64' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dshpu-visual-'))
  try {
    const page = join(dir, 'page.html')
    const shot = join(dir, 'shot.png')
    writeFileSync(page, html)
    await run(browser, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      `--force-device-scale-factor=${scale}`,
      `--window-size=${size}`,
      '--virtual-time-budget=1000',
      `--screenshot=${shot}`,
      pathToFileURL(page).href,
    ], { timeout: 60000 })
    if (!existsSync(shot)) throw new Error('no-screenshot')
    return decodePng(readFileSync(shot))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Ink centroid of a band, weighted by contrast against the page background.
 * Antialiased edges contribute partially, which is what makes a sub-pixel
 * offset measurable instead of snapping to whole pixels.
 */
export function inkCentroid(image, { x0, x1, y0, y1, background }) {
  let total = 0
  let weighted = 0
  for (let x = x0; x < x1; x += 1) {
    for (let y = y0; y < y1; y += 1) {
      const [r, g, b] = image.pixel(x, y)
      const distance = Math.abs(r - background[0]) + Math.abs(g - background[1]) + Math.abs(b - background[2])
      const weight = Math.min(1, distance / 240)
      if (weight <= 0.12) continue
      total += weight
      weighted += weight * (y + 0.5)
    }
  }
  return total === 0 ? null : weighted / total
}
