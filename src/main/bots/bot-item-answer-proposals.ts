import { BotItemError } from './bot-item-error'

export const BOT_ITEM_ANSWER_COOLDOWN_MS = 10_000

/** One proposed answer waits for the owner at a time, and the next waits out a cooldown after it closes. */
export class BotItemAnswerProposals {
  private pending = false
  private closedAt = Number.NEGATIVE_INFINITY

  constructor(private readonly now: () => number = () => Date.now()) {}

  open(): void {
    if (this.pending) {
      throw new BotItemError(
        'invalid_argument',
        'Another answer is already waiting for your confirmation in Orca.'
      )
    }
    const wait = this.closedAt + BOT_ITEM_ANSWER_COOLDOWN_MS - this.now()
    if (wait > 0) {
      throw new BotItemError(
        'invalid_argument',
        `An answer was just proposed. Try again in ${Math.ceil(wait / 1000)} seconds.`
      )
    }
    this.pending = true
  }

  close(): void {
    this.pending = false
    this.closedAt = this.now()
  }
}

export const botItemAnswerProposals = new BotItemAnswerProposals()
