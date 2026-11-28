/**
 * Minimal PNG reader for the visual test.
 *
 * The plugin ships no dependencies, so the test decodes what Edge writes instead
 * of pulling a canvas or image library: 8-bit truecolour (with or without alpha),
 * non-interlaced, which is exactly what a headless screenshot produces.
 */

import { inflateSync } from 'node:zlib'

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

function paeth(left, up, upLeft) {
  const p = left + up - upLeft
  const pa = Math.abs(p - left)
  const pb = Math.abs(p - up)
  const pc = Math.abs(p - upLeft)
  if (pa <= pb && pa <= pc) return left
  return pb <= pc ? up : upLeft
}

/**
 * @param {Buffer} buffer PNG bytes
 * @returns {{ width: number, height: number, pixel: (x: number, y: number) => [number, number, number] }}
 */
export function decodePng(buffer) {
  for (let index = 0; index < SIGNATURE.length; index += 1) {
    if (buffer[index] !== SIGNATURE[index]) throw new Error('not-a-png')
  }
  let offset = 8
  let width = 0
  let height = 0
  let colorType = 0
  let bitDepth = 0
  let interlace = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      interlace = data[12]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  if (bitDepth !== 8) throw new Error(`unsupported-bit-depth-${bitDepth}`)
  if (interlace !== 0) throw new Error('unsupported-interlace')
  if (colorType !== 2 && colorType !== 6) throw new Error(`unsupported-color-type-${colorType}`)
  const channels = colorType === 6 ? 4 : 3
  const stride = width * channels
  const raw = inflateSync(Buffer.concat(idat))
  const out = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const target = out.subarray(y * stride, (y + 1) * stride)
    const prior = y === 0 ? null : out.subarray((y - 1) * stride, y * stride)
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? target[i - channels] : 0
      const up = prior === null ? 0 : prior[i]
      const upLeft = prior === null || i < channels ? 0 : prior[i - channels]
      const value = line[i]
      target[i] = filter === 0 ? value
        : filter === 1 ? (value + left) & 0xff
          : filter === 2 ? (value + up) & 0xff
            : filter === 3 ? (value + ((left + up) >> 1)) & 0xff
              : filter === 4 ? (value + paeth(left, up, upLeft)) & 0xff
                : (() => { throw new Error(`unsupported-filter-${filter}`) })()
    }
  }
  return {
    width,
    height,
    pixel(x, y) {
      const base = y * stride + x * channels
      return [out[base], out[base + 1], out[base + 2]]
    },
  }
}
