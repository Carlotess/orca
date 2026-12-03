// `orca bot needs-you`: every bot's open Needs you items in one read, for a panel outside Orca.
import { BOT_ITEM_LIMITS } from '../../shared/bots/bot-items'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { callBots, type BotsListResult } from './bot'
import type { BotItemListView } from './bot-items-format'
import { botNeedsYouAvatar, formatBotNeedsYou, type BotNeedsYouView } from './bot-needs-you-format'

export const BOT_NEEDS_YOU_HANDLERS: Record<string, CommandHandler> = {
  'bot needs-you': async ({ client, json }) => {
    const botsResponse = await callBots<BotsListResult>(client, 'bots.list')
    const bots = botsResponse.result.bots
    const perBot = await Promise.all(
      bots.map((bot) =>
        callBots<BotItemListView>(client, 'bots.items.list', {
          botId: bot.id,
          statuses: ['needs_you'],
          limit: BOT_ITEM_LIMITS.listPageMax
        })
      )
    )
    const view: BotNeedsYouView = {
      bots: bots
        .map((bot, index) => ({
          botId: bot.id,
          botName: bot.name,
          avatar: botNeedsYouAvatar(bot),
          items: perBot[index]!.result.items
        }))
        .filter((entry) => entry.items.length > 0),
      total: perBot.reduce((sum, response) => sum + response.result.items.length, 0),
      // The exact count per status, so a bot past the page cap still says it has more.
      truncated: perBot.some(({ result }) => (result.counts.needs_you ?? 0) > result.items.length)
    }
    printResult(
      { id: botsResponse.id, ok: true, result: view, _meta: botsResponse._meta },
      json,
      formatBotNeedsYou
    )
  }
}
