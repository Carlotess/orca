// `orca bot set-picture`: a local image file becomes a bot's picture, over the same bots.avatar.upload the app uses.
import { readFile } from 'node:fs/promises'
import type { Bot } from '../../shared/bots/bot-record-schemas'
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { RuntimeClientError } from '../runtime/connection/types'
import { printResult } from '../output/command-result-output'
import { callBots, findBot } from './bot'
import {
  botAvatarPngFromFile,
  BotSetPictureImageError,
  type BotSetPictureImageErrorReason
} from './bot-set-picture-crop'

type BotAvatarUploadResult = { bot: Bot }

const IMAGE_ERROR_MESSAGES: Record<BotSetPictureImageErrorReason, string> = {
  too_big: 'The file is over the 10 MB a picture may start from.',
  type: 'Only PNG or JPEG files are read right now.',
  webp_unsupported: 'WebP files are not decoded yet; save the picture as PNG or JPEG first.',
  too_small: 'The picture is too small: its short side must be at least 128 px.',
  invalid: 'That file could not be read as an image.'
}

export const BOT_SET_PICTURE_HANDLERS: Record<string, CommandHandler> = {
  'bot set-picture': async ({ flags, client, json, cwd }) => {
    const bot = await findBot(client, getRequiredStringFlag(flags, 'bot'))
    const path = resolveCallerFilePath(getRequiredStringFlag(flags, 'file'), cwd)
    let bytes: Buffer
    try {
      bytes = await readFile(path)
    } catch {
      throw new RuntimeClientError('invalid_argument', `Could not read ${path}`)
    }
    let png: Buffer
    try {
      png = botAvatarPngFromFile(bytes)
    } catch (error) {
      const reason = error instanceof BotSetPictureImageError ? error.reason : 'invalid'
      throw new RuntimeClientError('invalid_argument', IMAGE_ERROR_MESSAGES[reason])
    }
    const response = await callBots<BotAvatarUploadResult>(client, 'bots.avatar.upload', {
      botId: bot.id,
      png: png.toString('base64')
    })
    printResult(
      response,
      json,
      ({ bot: updated }) => `${updated.name}'s picture is set (${updated.avatar}).`
    )
  }
}
