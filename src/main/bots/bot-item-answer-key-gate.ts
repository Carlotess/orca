/** Enter is ignored this long after the window appears: it opens over whatever the person is typing. */
export const ANSWER_ENTER_GRACE_MS = 1000

export type AnswerKeyDecision = 'confirm' | 'cancel' | 'ignore'

/** Escape always cancels; Enter confirms only after the grace period, in a focused window, and never auto-repeated. */
export function decideAnswerKey(input: {
  key: string
  type: string
  isAutoRepeat: boolean
  shownAt: number
  now: number
  focused: boolean
}): AnswerKeyDecision {
  if (input.type !== 'keyDown') {
    return 'ignore'
  }
  if (input.key === 'Escape') {
    return 'cancel'
  }
  if (input.key !== 'Enter' || input.isAutoRepeat || !input.focused) {
    return 'ignore'
  }
  return input.now - input.shownAt >= ANSWER_ENTER_GRACE_MS ? 'confirm' : 'ignore'
}
