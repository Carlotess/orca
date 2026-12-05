import { describe, expect, it } from 'vitest'
import { decideAnswerKey } from './bot-item-answer-key-gate'

const base = { type: 'keyDown', isAutoRepeat: false, shownAt: 10_000, focused: true }

describe('decideAnswerKey', () => {
  it('ignores Enter before 1000 ms', () => {
    expect(decideAnswerKey({ ...base, key: 'Enter', now: 10_999 })).toBe('ignore')
  })
  it('confirms on Enter from 1000 ms on', () => {
    expect(decideAnswerKey({ ...base, key: 'Enter', now: 11_000 })).toBe('confirm')
  })
  it('ignores Enter without focus or when held down', () => {
    expect(decideAnswerKey({ ...base, key: 'Enter', now: 20_000, focused: false })).toBe('ignore')
    expect(decideAnswerKey({ ...base, key: 'Enter', now: 20_000, isAutoRepeat: true })).toBe(
      'ignore'
    )
  })
  it('cancels on Escape at any time', () => {
    expect(decideAnswerKey({ ...base, key: 'Escape', now: 10_000, focused: false })).toBe('cancel')
  })
  it('ignores other keys and key releases', () => {
    expect(decideAnswerKey({ ...base, key: ' ', now: 20_000 })).toBe('ignore')
    expect(decideAnswerKey({ ...base, key: 'Enter', now: 20_000, type: 'keyUp' })).toBe('ignore')
  })
})
