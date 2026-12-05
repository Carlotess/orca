import { BrowserWindow } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import type { BotItemAnswerConfirmationText } from '../runtime/construction/runtime-desktop-surface'
import {
  canConfirmInWindow,
  confirmPluginAction
} from '../plugins/consent/plugin-action-confirmation'

const FIELD_MAX = 300

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > FIELD_MAX ? `${line.slice(0, FIELD_MAX - 1)}…` : line
}

/** A window the person can see: a sheet on a hidden one would wait, unseen. */
function visibleConfirmationWindow(): BrowserWindow | null {
  const windows = BrowserWindow.getAllWindows().filter(canConfirmInWindow)
  return windows.find((window) => window.isFocused()) ?? windows[0] ?? null
}

/** The wording is Orca's, from the stored item; whoever proposed the answer supplies none of it. */
export const electronBotItemAnswerConfirmation = {
  canConfirmBotItemAnswer: (): boolean => visibleConfirmationWindow() !== null,
  confirmBotItemAnswer
}

async function confirmBotItemAnswer(text: BotItemAnswerConfirmationText): Promise<boolean> {
  const window = visibleConfirmationWindow()
  if (!window) {
    return false
  }
  const values = {
    bot: excerpt(text.bot),
    item: excerpt(text.item),
    question: excerpt(text.question),
    option: excerpt(text.option)
  }
  const { answer } = await confirmPluginAction(window, {
    message: translateMain(
      'bots.answerConfirmation.message',
      'Answer “{{option}}” for you?',
      values
    ),
    detail: translateMain(
      'bots.answerConfirmation.detail',
      'Bot: {{bot}}\nItem: {{item}}\nQuestion: {{question}}\n\nOrca will send “{{option}}” as your answer. Someone asked for this from the command line; if you did not, cancel.',
      values
    ),
    confirmLabel: translateMain('bots.answerConfirmation.confirm', 'Answer'),
    cancelLabel: translateMain('bots.answerConfirmation.cancel', 'Cancel')
  })
  return answer === 'allowed'
}
