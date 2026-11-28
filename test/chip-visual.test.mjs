import test from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildPage,
  findBrowser,
  inkCentroid,
  readStyles,
  render,
} from './support/chip-visual.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const clientPath = join(here, '..', 'client.js')
const browser = findBrowser()

// The chip is 28px tall, so a full CSS pixel of drift is visible. The budget stays
// under a quarter pixel: below that the difference is antialiasing, not layout.
const MAX_CENTRE_DELTA_CSS_PX = 0.25

/** Displayed at 2x, the update chip sits at x=40..124 and its glyph/count split near x=90. */
const ICON_BAND = { x0: 55, x1: 90, y0: 20, y1: 110 }
const DIGIT_BAND = { x0: 92, x1: 118, y0: 20, y1: 110 }

for (const theme of [
  { name: 'light', background: '#ffffff', rgb: [255, 255, 255] },
  { name: 'dark', background: '#1b1d21', rgb: [27, 29, 33] },
]) {
  test(`the update chip keeps its count level with the icon (${theme.name})`, async (t) => {
    if (browser === null) {
      t.skip('no Chromium-family browser installed')
      return
    }
    const styles = readStyles(clientPath)
    const image = await render(browser, buildPage({ styles, background: theme.background }))
    const icon = inkCentroid(image, { ...ICON_BAND, background: theme.rgb })
    const digit = inkCentroid(image, { ...DIGIT_BAND, background: theme.rgb })
    assert.notEqual(icon, null, 'the clock glyph rendered')
    assert.notEqual(digit, null, 'the count rendered')
    const delta = Math.abs(digit - icon) / 2
    assert.ok(
      delta <= MAX_CENTRE_DELTA_CSS_PX,
      `count centre is ${delta.toFixed(2)} CSS px off the icon (limit ${MAX_CENTRE_DELTA_CSS_PX})`,
    )
  })
}

test('the restart chip uses the DSH amber tokens', () => {
  const styles = readStyles(clientPath)
  const rule = styles.split('}').find((part) => part.includes('.dshpu-chip.is-restart{'))
  assert.ok(rule, 'restart chip rule exists')
  // Border and tint come from the shipped amber ramp, not an invented colour.
  assert.match(rule, /var\(--dsw-alias-state-warn-primary,#f59e0b\) 45%/, 'border uses warn-primary at 45%')
  assert.match(rule, /var\(--dsw-alias-state-warn-primary,#f59e0b\) 14%/, 'tint uses warn-primary at 14%')
  assert.match(rule, /color:var\(--dsw-alias-state-warn-label,#dd8629\)/, 'glyph uses warn-label')
  assert.doesNotMatch(rule, /#b26a00/, 'no leftover brown-orange fallback')
})

test('the icon box and text line share one optical centre', () => {
  const styles = readStyles(clientPath)
  assert.match(styles, /\.dshpu-chipIcon\{[^}]*display:block/, 'icon box is blockified')
  assert.match(styles, /\.dshpu-chipIcon>svg\{[^}]*display:block/, 'svg has no inline baseline gap')
  assert.match(styles, /\.dshpu-chipText\{[^}]*line-height:14px/, 'text line matches the 14px icon box')
  assert.match(styles, /\.dshpu-chipText\{[^}]*translateY\(-/, 'text carries the sub-pixel nudge')
})
