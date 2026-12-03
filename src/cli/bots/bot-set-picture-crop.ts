// `orca bot set-picture`: a local PNG/JPEG decoded and center-cropped to the bot avatar's 512 px square,
// mirroring what the app's DOM canvas does in bot-avatar-upload.ts (no canvas exists outside a renderer).
import { PNG } from 'pngjs'
import * as jpeg from 'jpeg-js'
import {
  BOT_AVATAR_SIZE,
  MAX_BOT_AVATAR_SOURCE_BYTES,
  MIN_BOT_AVATAR_SOURCE_SIDE
} from '../../shared/bot-avatar'

export type BotSetPictureImageErrorReason =
  | 'too_big'
  | 'type'
  | 'webp_unsupported'
  | 'too_small'
  | 'invalid'

export class BotSetPictureImageError extends Error {
  constructor(readonly reason: BotSetPictureImageErrorReason) {
    super(`bot_set_picture_${reason}`)
  }
}

type RgbaImage = { width: number; height: number; data: Buffer | Uint8Array }

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8
}

function isWebp(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
}

function decode(bytes: Uint8Array): RgbaImage {
  if (isPng(bytes)) {
    const png = PNG.sync.read(Buffer.from(bytes))
    return { width: png.width, height: png.height, data: png.data }
  }
  if (isJpeg(bytes)) {
    const image = jpeg.decode(bytes, { useTArray: true })
    return { width: image.width, height: image.height, data: image.data }
  }
  if (isWebp(bytes)) {
    throw new BotSetPictureImageError('webp_unsupported')
  }
  throw new BotSetPictureImageError('type')
}

/** The square centered in `source`, nearest-neighbor scaled to BOT_AVATAR_SIZE, as the app's canvas crop does. */
function centerSquare(source: RgbaImage): RgbaImage {
  const side = Math.min(source.width, source.height)
  const left = Math.floor((source.width - side) / 2)
  const top = Math.floor((source.height - side) / 2)
  const size = BOT_AVATAR_SIZE
  const data = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const sourceY = top + Math.min(side - 1, Math.floor((y * side) / size))
    for (let x = 0; x < size; x += 1) {
      const sourceX = left + Math.min(side - 1, Math.floor((x * side) / size))
      const from = (sourceY * source.width + sourceX) * 4
      const to = (y * size + x) * 4
      data[to] = source.data[from] ?? 0
      data[to + 1] = source.data[from + 1] ?? 0
      data[to + 2] = source.data[from + 2] ?? 0
      data[to + 3] = source.data[from + 3] ?? 255
    }
  }
  return { width: size, height: size, data }
}

function encodePng(image: RgbaImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height })
  Buffer.from(image.data).copy(png.data)
  return PNG.sync.write(png)
}

/** `bytes` as a 512 px square PNG ready for bots.avatar.upload; throws BotSetPictureImageError otherwise. */
export function botAvatarPngFromFile(bytes: Uint8Array): Buffer {
  if (bytes.byteLength > MAX_BOT_AVATAR_SOURCE_BYTES) {
    throw new BotSetPictureImageError('too_big')
  }
  let decoded: RgbaImage
  try {
    decoded = decode(bytes)
  } catch (error) {
    if (error instanceof BotSetPictureImageError) {
      throw error
    }
    throw new BotSetPictureImageError('invalid')
  }
  if (Math.min(decoded.width, decoded.height) < MIN_BOT_AVATAR_SOURCE_SIDE) {
    throw new BotSetPictureImageError('too_small')
  }
  return encodePng(centerSquare(decoded))
}
