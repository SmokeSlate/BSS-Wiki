import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('gateway uses authorized history on delete and skips Worker-managed revisions', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'chat-revisions-'))
  process.env.REVISION_KEY_FILE = join(dir, 'test.key')
  writeFileSync(process.env.REVISION_KEY_FILE, 'test-key')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { previousMessage, syncRevision } = await import('./revisions.mjs')
  const updates = []
  const edited = {
    conversationId: 'abc123', senderId: 'abc123', role: 'user', senderName: 'Guest (abc123)',
    text: 'revised', originalText: 'first', createdAt: 1000, editedAt: 1200,
    id: '49c8eebd-01c7-47df-a098-92b2e578855c'
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'PUT') {
      assert.equal(options.headers.Authorization, 'Bearer test-key')
      updates.push(JSON.parse(options.body))
      return Response.json({ ok: true })
    }
    assert.equal(url.href, 'https://worker.invalid/api/messages?conversationId=abc123')
    assert.equal(options.headers['X-Client-Token'], 'visitor')
    return Response.json({ messages: [edited] })
  })
  const fields = { conversationId: 'abc123', senderId: 'abc123', messageId: edited.id }
  const headers = { 'X-Client-Token': 'visitor' }
  const original = await previousMessage('https://worker.invalid', fields, headers)
  await syncRevision({ ok: true, message: edited })
  await syncRevision({ ok: true }, original)
  await syncRevision({ ok: false }, original)
  await syncRevision({ ok: true, discordSync: true }, original)
  assert.equal(updates.length, 2)
  assert.equal(updates[0].webMessageId, updates[1].webMessageId)
  assert.deepEqual(updates[0].originalChunks, ['**User · Guest (abc123)**\nfirst'])
  assert.deepEqual(updates[0].chunks, ['**User · Guest (abc123)**\nrevised'])
  assert.deepEqual(updates[1].chunks, ['[DELETE] **User · Guest (abc123)**\nrevised'])
  assert.equal(updates[1].deleted, true)
  assert.equal(updates[1].threadId, undefined)
  assert.equal(await previousMessage('https://worker.invalid', { ...fields, senderId: 'wrong' }, headers), undefined)
})
