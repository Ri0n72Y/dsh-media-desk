import assert from 'node:assert/strict'
import { test } from 'node:test'
import { articlePrompts, planPrompts } from '../src/ai.js'

function stateFixture() {
  const account = { id: 'account-a', positioning: 'Practical AI for small manufacturers', audience: 'Business owners' }
  const previous = {
    id: 'previous-video', accountId: account.id, title: 'How the owner starts using AI', createdAt: '2026-12-01T00:00:00.000Z',
    production: {
      status: 'done', format: 'script', title: 'How the owner starts using AI',
      article: 'The first video explains how an owner can start with one repetitive task. It uses an order-follow-up example.',
      outline: ['Start with one repetitive task'], facts: ['Order follow-up is the example'], finishedAt: '2026-12-02T00:00:00.000Z',
    },
  }
  const foreign = {
    id: 'foreign-video', accountId: 'account-b', title: 'SECRET foreign account',
    production: { status: 'done', format: 'script', article: 'SECRET private script' },
  }
  const current = { id: 'current-video', accountId: account.id, title: 'Why AI pilots fail', body: 'A practical example', scriptDuration: '1-3', scriptTargetCharacters: 260 }
  return {
    account, previous, foreign, current,
    state: {
      accounts: [account, { id: 'account-b' }], items: [current, previous, foreign],
      metrics: [], chat: [], styles: [], skills: [], angles: [], people: [],
      activeStyleId: null, draftFormat: 'script',
    },
  }
}

test('script prompts honor per-video character target and include only the current account history index', () => {
  const { state, current } = stateFixture()
  const prompts = articlePrompts(state, current, '', { title: current.title, outline: [], facts: [], shots: [] }, { titleOptimization: false })
  assert.match(prompts.system, /目标约 260 个中文字/)
  assert.match(prompts.system, /准确概括内容，不刻意制造悬念/)
  assert.match(prompts.user, /How the owner starts using AI/)
  assert.match(prompts.user, /Start with one repetitive task/)
  assert.doesNotMatch(prompts.user, /SECRET/)
})

test('planning prompt can disable clickbait title optimization without changing the opening requirement', () => {
  const { state, current } = stateFixture()
  const prompts = planPrompts(state, current, { imageCount: 0, shotCount: 0, voice: '', titleOptimization: false })
  assert.match(prompts.system, /准确概括内容，不刻意制造悬念/)
  assert.match(prompts.system, /第一镜就要抓人/)
  assert.match(prompts.user, /How the owner starts using AI/)
  assert.doesNotMatch(prompts.user, /SECRET/)
})
