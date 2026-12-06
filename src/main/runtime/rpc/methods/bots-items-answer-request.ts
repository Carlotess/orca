// `bots.items.answerRequest`: the local CLI proposes a quick reply; Orca's own window asks the owner, and only a click answers.
import {
  botItemQuestionLine,
  botItemQuestionShape,
  botItemQuickReplyText
} from '../../../../shared/bots/bot-item-ask'
import { AGENT_SESSION_ATTACHMENTS_DIR_NAME } from '../../../../shared/agent-session/agent-session-attachments'
import { botItemEventId } from '../../../../shared/bots/bot-items'
import { BotItemsAnswerRequest } from '../../../../shared/rpc-contract/bots-items-params'
import { BotItemError } from '../../../bots/bot-item-error'
import { botItemAnswerProposals } from '../../../bots/bot-item-answer-proposals'
import type { BotItemRecord } from '../../../bots/bot-items-schema'
import {
  getRuntimeDesktopSurface,
  type BotItemAnswerConfirmationText,
  type BotItemAnswerOrigin
} from '../../construction/runtime-desktop-surface'
import { defineMethod, type RpcContext } from '../core'
import { DESKTOP_RPC_CALLER, type RpcCallerIdentity } from '../callers/rpc-caller-identity'
import { ownerCommentAndNotify } from './bots-items-owner-comment'
import { resolveItem } from './bots-items-write-support'

export type BotItemAnswerRequestDeps = {
  canConfirm: () => boolean
  confirm: (text: BotItemAnswerConfirmationText) => Promise<boolean>
  audit: (line: string) => void
}

const LIVE_DEPS: BotItemAnswerRequestDeps = {
  canConfirm: () => getRuntimeDesktopSurface().canConfirmBotItemAnswer?.() === true,
  confirm: async (text) => (await getRuntimeDesktopSurface().confirmBotItemAnswer?.(text)) === true,
  audit: (line) => console.info(`[bots] answer-request ${line}`)
}

type Proposal = {
  item: BotItemRecord
  questionId: string
  option: number
  text: string
  confirmation: BotItemAnswerConfirmationText
}

function originOf(caller: RpcCallerIdentity | undefined): BotItemAnswerOrigin {
  if (caller?.kind === 'local-cli') {
    return 'local-cli'
  }
  return caller?.kind === 'paired-device' ? 'paired-device' : 'terminal'
}

async function proposalOf(
  context: Pick<RpcContext, 'runtime' | 'caller'>,
  params: { item: string; option: number; question?: string | undefined }
): Promise<Proposal> {
  const { runtime } = context
  runtime.bots.assertEnabled()
  const item = await resolveItem(runtime.botItems.store(), params.item)
  if (item.status !== 'needs_you' || item.questionEvent === null) {
    throw new BotItemError('item_changed', `Item ${item.number} is not waiting on a question.`)
  }
  const questionId = botItemEventId(item.questionEvent)
  if (params.question !== undefined && params.question !== questionId) {
    throw new BotItemError(
      'item_changed',
      `Item ${item.number} has a new question (${questionId}). Read it, then propose again.`
    )
  }
  const [event] = await runtime.botItems.events(item.uid, item.questionEvent - 1, 1)
  if (!event || event.id !== questionId) {
    throw new BotItemError('item_changed', `Item ${item.number}'s question is gone.`)
  }
  const shape = botItemQuestionShape(event.data)
  const [decision] = shape.decisions
  if (shape.decisions.length !== 1 || !decision || decision.multi) {
    throw new BotItemError(
      'invalid_argument',
      'Only a question with one decision and single quick replies is answered this way. Answer it in Orca.'
    )
  }
  const reply = decision.replies[params.option - 1]
  if (!reply) {
    throw new BotItemError(
      'invalid_argument',
      `Option ${params.option} is not one the question offers (1 to ${decision.replies.length}).`
    )
  }
  const text = botItemQuickReplyText(shape, decision, reply)
  if (text.includes(AGENT_SESSION_ATTACHMENTS_DIR_NAME)) {
    throw new BotItemError('invalid_argument', 'That option cannot be answered this way.')
  }
  const bot = runtime.bots.list().find((entry) => entry.id === item.ownerBotId)
  return {
    item,
    questionId,
    option: params.option,
    text,
    confirmation: {
      origin: originOf(context.caller),
      bot: bot?.name ?? item.ownerBotId,
      item: `#${item.number} ${item.title}`,
      question: botItemQuestionLine(decision.question),
      option: reply.label
    }
  }
}

/** Shows the owner the question, then answers as the owner on a click; resolves with what happened. */
export async function proposeBotItemAnswer(
  context: Pick<RpcContext, 'runtime' | 'caller'>,
  params: { item: string; option: number; question?: string | undefined },
  deps: BotItemAnswerRequestDeps = LIVE_DEPS
): Promise<{ status: 'confirming'; question: string; option: string; done: Promise<string> }> {
  const proposal = await proposalOf(context, params)
  if (!deps.canConfirm()) {
    deps.audit(`item=${proposal.item.number} refused: no visible window`)
    throw new BotItemError(
      'invalid_argument',
      'Orca has no visible window to ask you in. Open Orca, then try again.'
    )
  }
  botItemAnswerProposals.open()
  deps.audit(
    `item=${proposal.item.number} question=${proposal.questionId} option=${proposal.option} proposed`
  )
  const done = (async () => {
    try {
      if (!(await deps.confirm(proposal.confirmation))) {
        deps.audit(`item=${proposal.item.number} cancelled`)
        return 'cancelled'
      }
      // The owner's click: the same write as the owner's panel, naming the question exactly.
      await ownerCommentAndNotify(
        {
          item: proposal.item.uid,
          text: proposal.text,
          questionId: proposal.questionId,
          requestId: `answer-confirm:${proposal.item.uid}:${proposal.questionId}:${proposal.option}`
        },
        { runtime: context.runtime, caller: DESKTOP_RPC_CALLER },
        { kind: 'owner' }
      )
      deps.audit(`item=${proposal.item.number} confirmed and answered`)
      return 'answered'
    } catch (error) {
      deps.audit(
        `item=${proposal.item.number} failed: ${error instanceof Error ? error.message : String(error)}`
      )
      return 'failed'
    } finally {
      botItemAnswerProposals.close()
    }
  })()
  return {
    status: 'confirming',
    question: proposal.questionId,
    option: proposal.confirmation.option,
    done
  }
}

export const BOT_ITEM_ANSWER_REQUEST_METHOD = defineMethod({
  name: 'bots.items.answerRequest',
  permission: 'workspace',
  // A teammate on a shared agent must never put a confirmation on the owner's screen.
  share: 'not-shared',
  params: BotItemsAnswerRequest,
  handler: async (params, context) => {
    const { done: _done, ...started } = await proposeBotItemAnswer(context, params)
    return started
  }
})
