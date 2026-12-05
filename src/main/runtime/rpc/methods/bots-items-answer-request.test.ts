import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BOT_ITEM_OWNER_COMMENT_METHOD } from './bots-items-owner-comment'
import { proposeBotItemAnswer, type BotItemAnswerRequestDeps } from './bots-items-answer-request'
import { botItemAnswerProposals } from '../../../bots/bot-item-answer-proposals'
import { LOCAL_CLI_RPC_CALLER } from '../callers/rpc-caller-identity'
import type { RpcContext } from '../core'

const ASK = {
  questions: [
    {
      prompt: 'Deploy now?',
      options: [{ label: 'Yes' }, { label: 'No' }]
    }
  ]
}

function fixture(overrides: { questionEvent?: number; status?: string } = {}) {
  const item = {
    uid: 'uid-1',
    number: 7,
    title: 'Ship it',
    ownerBotId: 'bot-1',
    status: overrides.status ?? 'needs_you',
    questionEvent: overrides.questionEvent ?? 41
  }
  const ownerComment = vi.fn(async (..._args: unknown[]) => ({ eventId: 99 }))
  const store = {
    byNumber: async () => item,
    get: async () => item,
    ownerComment,
    ownerCommentByRequest: async () => null
  }
  const runtime = {
    bots: { assertEnabled: () => undefined, list: () => [{ id: 'bot-1', name: 'Deployer' }] },
    botItems: {
      store: () => store,
      events: async () => [{ id: 'e41', kind: 'comment', data: { ask: ASK } }],
      changed: () => undefined,
      sendOwedMail: async () => undefined
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a fake runtime with only what the method reads
  return { runtime: runtime as unknown as RpcContext['runtime'], ownerComment }
}

function deps(
  confirmed: boolean
): BotItemAnswerRequestDeps & { confirm: ReturnType<typeof vi.fn> } {
  return {
    canConfirm: () => true,
    confirm: vi.fn(async () => confirmed),
    audit: () => undefined
  }
}

describe('bots.items.answerRequest', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T00:00:00Z'))
    botItemAnswerProposals.close()
    vi.advanceTimersByTime(20_000)
  })

  it('writes nothing until the owner confirms, then answers with the exact question', async () => {
    const { runtime, ownerComment } = fixture()
    const d = deps(true)
    const started = await proposeBotItemAnswer(
      { runtime, caller: LOCAL_CLI_RPC_CALLER },
      { item: '7', option: 2 },
      d
    )
    expect(d.confirm.mock.calls[0]![0]).toMatchObject({
      bot: 'Deployer',
      option: 'No',
      question: 'Deploy now?'
    })
    expect(await started.done).toBe('answered')
    expect(ownerComment).toHaveBeenCalledTimes(1)
    const args = ownerComment.mock.calls[0]!
    expect(args[1]).toBe('No')
    expect(args[6]).toBe(41)
  })

  it('writes nothing when the owner cancels', async () => {
    const { runtime, ownerComment } = fixture()
    const started = await proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, deps(false))
    expect(await started.done).toBe('cancelled')
    expect(ownerComment).not.toHaveBeenCalled()
  })

  it('refuses an option the question does not offer', async () => {
    const { runtime } = fixture()
    const d = deps(true)
    await expect(proposeBotItemAnswer({ runtime }, { item: '7', option: 3 }, d)).rejects.toThrow(
      /not one the question offers/
    )
    expect(d.confirm).not.toHaveBeenCalled()
  })

  it('refuses a question that is no longer the open one', async () => {
    const { runtime } = fixture()
    await expect(
      proposeBotItemAnswer({ runtime }, { item: '7', option: 1, question: 'e40' }, deps(true))
    ).rejects.toThrow(/new question/)
  })

  it('refuses an item that is not waiting on a question', async () => {
    const { runtime } = fixture({ status: 'working' })
    await expect(
      proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, deps(true))
    ).rejects.toThrow(/not waiting/)
  })

  it('allows one proposal at a time and a cooldown after it', async () => {
    const { runtime } = fixture()
    let release: (value: boolean) => void = () => undefined
    const slow = {
      ...deps(true),
      confirm: vi.fn(() => new Promise<boolean>((resolve) => (release = resolve)))
    }
    const first = await proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, slow)
    await expect(
      proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, deps(true))
    ).rejects.toThrow(/already waiting/)
    release(false)
    await first.done
    await expect(
      proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, deps(true))
    ).rejects.toThrow(/Try again in/)
    vi.advanceTimersByTime(10_001)
    await expect(
      proposeBotItemAnswer({ runtime }, { item: '7', option: 1 }, deps(false))
    ).resolves.toBeDefined()
  })

  it('asks to open Orca when no window is visible', async () => {
    const { runtime } = fixture()
    await expect(
      proposeBotItemAnswer(
        { runtime },
        { item: '7', option: 1 },
        { ...deps(true), canConfirm: () => false }
      )
    ).rejects.toThrow(/Open Orca/)
  })

  it('still refuses a local CLI that comments as the owner directly', async () => {
    const { runtime, ownerComment } = fixture()
    await expect(
      BOT_ITEM_OWNER_COMMENT_METHOD.handler(
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a fake context with only what the gate reads
        { item: '7', text: 'Yes' } as never,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a fake context with only what the gate reads
        { runtime, caller: LOCAL_CLI_RPC_CALLER } as RpcContext
      )
    ).rejects.toThrow(/Only your owner/)
    expect(ownerComment).not.toHaveBeenCalled()
  })
})
