import { BrowserWindow, nativeTheme } from 'electron'
import { decideAnswerKey } from '../bots/bot-item-answer-key-gate'
import { translateMain } from '../i18n/main-i18n'
import type {
  BotItemAnswerConfirmationText,
  BotItemAnswerOrigin
} from '../runtime/construction/runtime-desktop-surface'
import { canConfirmInWindow } from '../plugins/consent/plugin-action-confirmation'

const FIELD_MAX = 300
const ACTION_SCHEME = 'orca-answer:'
const DIALOG_WIDTH = 460
const DIALOG_HEIGHT = 280
// Hyprland floats a window only if it is mapped with a fixed size, so the resize waits for that.
const WAYLAND_FLOAT_SETTLE_MS = 150

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > FIELD_MAX ? `${line.slice(0, FIELD_MAX - 1)}…` : line
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

/** A window the person can see: a sheet on a hidden one would wait, unseen. */
function visibleConfirmationWindow(): BrowserWindow | null {
  const windows = BrowserWindow.getAllWindows().filter(canConfirmInWindow)
  return windows.find((window) => window.isFocused()) ?? windows[0] ?? null
}

/**
 * Wayland with a GTK text-scaling factor (devicePixelRatio 0.8125): Chromium draws a fixed-size window at ratio x its
 * frame, leaving an empty margin. Unfixing the size and asking for size/ratio makes frame and drawing agree.
 */
async function fillFrameAtRenderScale(dialog: BrowserWindow): Promise<void> {
  if (process.platform !== 'linux') {
    return
  }
  // The page runs no script, so the ratio is read from an isolated world.
  const ratio: unknown = await dialog.webContents.executeJavaScriptInIsolatedWorld(999, [
    { code: 'window.devicePixelRatio' }
  ])
  if (typeof ratio !== 'number' || !(ratio > 0) || Math.abs(ratio - 1) < 0.01) {
    return
  }
  await new Promise((resolve) => setTimeout(resolve, WAYLAND_FLOAT_SETTLE_MS))
  if (dialog.isDestroyed()) {
    return
  }
  dialog.setResizable(true)
  dialog.setContentSize(Math.round(DIALOG_WIDTH / ratio), Math.round(DIALOG_HEIGHT / ratio))
}

function originLine(origin: BotItemAnswerOrigin): string {
  switch (origin) {
    case 'local-cli':
      return translateMain('bots.answerConfirmation.originLocalCli', 'Requested by: the local CLI')
    case 'paired-device':
      return translateMain(
        'bots.answerConfirmation.originPairedDevice',
        'Requested by: a paired device'
      )
    case 'terminal':
      return translateMain('bots.answerConfirmation.originTerminal', 'Requested from the terminal')
  }
}

/** Static page, no script and no remote content: keys are read in the main process, buttons are links it intercepts. */
function confirmationHtml(text: BotItemAnswerConfirmationText): string {
  const values = {
    bot: excerpt(text.bot),
    item: excerpt(text.item),
    question: excerpt(text.question),
    option: excerpt(text.option)
  }
  const confirm = escapeHtml(translateMain('bots.answerConfirmation.confirm', 'Answer'))
  const cancel = escapeHtml(translateMain('bots.answerConfirmation.cancel', 'Cancel'))
  const hint = escapeHtml(
    translateMain('bots.answerConfirmation.keyHint', 'Enter answers, Esc cancels')
  )
  const message = escapeHtml(
    translateMain('bots.answerConfirmation.message', 'Answer “{{option}}” for you?', values)
  )
  const detail = escapeHtml(
    translateMain(
      'bots.answerConfirmation.detail',
      'Bot: {{bot}}\nItem: {{item}}\nQuestion: {{question}}\n\nOrca will send “{{option}}” as your answer. If you did not expect this, cancel.',
      values
    )
  )
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
:root{color-scheme:light dark;font:13px system-ui,sans-serif}
*{box-sizing:border-box}
html{height:100%;margin:0;background:Canvas;color:CanvasText}
body{margin:0;padding:18px 20px;display:flex;flex-direction:column;gap:10px;min-height:100%;overflow-y:auto;background:Canvas;color:CanvasText;user-select:none}
h1{font-size:15px;margin:0}
p{margin:0;white-space:pre-wrap;word-break:break-word}
.origin{font-weight:600}
.muted{opacity:.7}
.row{margin-top:auto;display:flex;gap:8px;justify-content:flex-end;align-items:center}
.row .muted{margin-right:auto}
a{padding:6px 14px;border-radius:6px;border:1px solid currentColor;color:inherit;text-decoration:none}
a.primary{background:Highlight;color:HighlightText;border-color:transparent}
</style></head><body>
<h1>${message}</h1>
<p class="origin">${escapeHtml(originLine(text.origin))}</p>
<p>${detail}</p>
<div class="row"><span class="muted">${hint}</span>
<a href="${ACTION_SCHEME}cancel">${cancel}</a><a class="primary" href="${ACTION_SCHEME}confirm">${confirm}</a></div>
</body></html>`
}

/** The wording is Orca's, from the stored item; whoever proposed the answer supplies none of it. */
export const electronBotItemAnswerConfirmation = {
  canConfirmBotItemAnswer: (): boolean => visibleConfirmationWindow() !== null,
  confirmBotItemAnswer
}

function confirmBotItemAnswer(text: BotItemAnswerConfirmationText): Promise<boolean> {
  const parent = visibleConfirmationWindow()
  if (!parent) {
    return Promise.resolve(false)
  }
  return new Promise<boolean>((resolve) => {
    const dialog = new BrowserWindow({
      parent,
      modal: true,
      show: false,
      width: DIALOG_WIDTH,
      height: DIALOG_HEIGHT,
      useContentSize: true,
      transparent: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#121212' : '#ffffff',
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'Orca',
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false
      }
    })
    let shownAt = Number.POSITIVE_INFINITY
    let settled = false
    // Closing by any other means is Cancel.
    const settle = (answered: boolean): void => {
      if (settled) {
        return
      }
      settled = true
      resolve(answered)
      if (!dialog.isDestroyed()) {
        dialog.destroy()
      }
    }
    const focused = (): boolean => dialog.isFocused() && dialog.webContents.isFocused()
    dialog.setMenu(null)
    dialog.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    dialog.webContents.on('will-navigate', (event, url) => {
      event.preventDefault()
      if (url === `${ACTION_SCHEME}cancel`) {
        settle(false)
      } else if (url === `${ACTION_SCHEME}confirm` && Date.now() - shownAt >= 1000) {
        settle(true)
      }
    })
    dialog.webContents.on('before-input-event', (event, input) => {
      if (input.key !== 'Enter' && input.key !== 'Escape') {
        return
      }
      // Enter on a focused link would navigate on its own; only the gate may confirm.
      event.preventDefault()
      const decision = decideAnswerKey({
        key: input.key,
        type: input.type,
        isAutoRepeat: input.isAutoRepeat,
        shownAt,
        now: Date.now(),
        focused: focused()
      })
      if (decision !== 'ignore') {
        settle(decision === 'confirm')
      }
    })
    dialog.on('closed', () => settle(false))
    parent.once('closed', () => settle(false))
    dialog.once('ready-to-show', () => {
      shownAt = Date.now()
      dialog.show()
      void fillFrameAtRenderScale(dialog).catch(() => {})
    })
    void dialog
      .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(confirmationHtml(text))}`)
      .catch(() => settle(false))
  })
}
