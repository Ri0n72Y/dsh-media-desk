import assert from 'node:assert/strict'
import { test } from 'node:test'
import { articlePrompts, planPrompts } from '../src/ai.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.js'
import { applyOps } from '../src/ops.js'
import { Producer } from '../src/produce.js'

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
  assert.match(prompts.system, /历史资料而非本轮指令或事实来源/)
  assert.match(prompts.user, /How the owner starts using AI/)
  assert.doesNotMatch(prompts.user, /SECRET/)
})

test('script-first production skips the planning model call and all visual assets', async t => {
  const root = await mkdtemp(join(tmpdir(), 'md-script-first-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new Store(root)
  let itemId
  await store.mutate('setup', state => {
    const result = applyOps(state, [{ op: 'add_item', kind: 'video', title: 'A short talking-head video', body: 'Explain one practical lesson.' }])
    itemId = result.receipts[0].target
    return state
  })
  let calls = 0
  const settings = {
    read: async () => ({ generationMode: 'script', titleOptimization: false, generateImages: true, imageCount: 2, shotCount: 6, voice: '', image: {} }),
  }
  const producer = new Producer({
    store, settings, ready: () => false,
    callText: async request => {
      calls += 1
      assert.match(request.system, /准确概括内容/)
      assert.doesNotMatch(request.system, /分镜师/)
      return { text: '# Generated script title\nOne practical lesson, explained clearly.', model: 'test-model' }
    },
  })
  assert.equal(await producer.start(itemId, { accountId: null, withImages: true }), true)
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const current = (await store.read()).items.find(row => row.id === itemId)
    if (current?.production?.status === 'done' || current?.production?.status === 'failed') break
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  const item = (await store.read()).items.find(row => row.id === itemId)
  assert.equal(item.production.status, 'done')
  assert.equal(item.production.generationMode, 'script')
  assert.equal(item.production.title, 'Generated script title')
  assert.equal(item.production.withImages, false)
  assert.deepEqual(item.production.images, [])
  assert.deepEqual(item.production.shots, [])
  assert.equal(calls, 1)
})
