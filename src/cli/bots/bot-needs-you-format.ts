// `orca bot needs-you`: one row per bot with open Needs you items, each item's question and options.
import { parseBotAvatar } from '../../shared/bot-avatar'
import { botFallback } from '../../shared/bots/bot-avatar-fallback'
import type { BotItem } from '../../shared/bots/bot-items'

export type BotNeedsYouAvatar = { kind: 'mascot' | 'upload' | 'emoji' | 'initial'; value: string }

/** A short, computer-friendly stand-in for the bot's picture: a mascot id, an upload marker, the
 *  emoji itself, or the fallback initial a bare avatar tile shows. */
export function botNeedsYouAvatar(bot: { name: string; avatar: string | null }): BotNeedsYouAvatar {
  const parsed = parseBotAvatar(bot.avatar)
  if (parsed?.kind === 'mascot') {
    return { kind: 'mascot', value: parsed.id }
  }
  if (parsed?.kind === 'upload') {
    return { kind: 'upload', value: parsed.version }
  }
  if (parsed?.kind === 'emoji') {
    return { kind: 'emoji', value: parsed.emoji }
  }
  return { kind: 'initial', value: botFallback(bot) }
}

export type BotNeedsYouEntry = {
  botId: string
  botName: string
  avatar: BotNeedsYouAvatar
  items: BotItem[]
}

export type BotNeedsYouView = {
  bots: BotNeedsYouEntry[]
  total: number
  /** A bot had more needs-you items than the page cap, so `total` undercounts them. */
  truncated: boolean
}

function avatarWords(avatar: BotNeedsYouAvatar): string {
  switch (avatar.kind) {
    case 'mascot':
      return `mascot ${avatar.value}`
    case 'upload':
      return 'photo'
    case 'emoji':
      return avatar.value
    case 'initial':
      return `“${avatar.value}”`
  }
}

function decisionLines(item: BotItem): string[] {
  const decisions = item.question?.decisions ?? []
  return decisions.flatMap((decision) => [
    `      ? ${decision.question}`,
    ...decision.replies.map(
      (reply) => `        - ${reply.label}${reply.recommended ? ' (recommended)' : ''}`
    )
  ])
}

function itemLines(item: BotItem): string[] {
  const question = item.question
  const lines = [`  ${item.number}  ${item.title}`]
  // An ask-only question (no --comment) has no gist and an empty first line; its `?` lines below
  // already say what it asks, so no blank "asks:" line.
  const asks = question && (question.gist || question.text.split('\n')[0])
  if (asks) {
    lines.push(`      asks: ${asks}`)
  }
  lines.push(...decisionLines(item))
  return lines
}

export function formatBotNeedsYou(view: BotNeedsYouView): string {
  if (view.bots.length === 0) {
    return 'No bot needs you right now.'
  }
  const rows = view.bots.flatMap((entry) => [
    `${entry.botName} (${avatarWords(entry.avatar)}) — ${entry.items.length} needs you`,
    ...entry.items.flatMap((item) => itemLines(item))
  ])
  return [...rows, '', `Total: ${view.total}${view.truncated ? '+' : ''}`].join('\n')
}
