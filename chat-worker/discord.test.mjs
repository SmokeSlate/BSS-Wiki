import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import worker from './worker.js'

function setup(t) {
  const db = new DatabaseSync(':memory:')
  const migrations = new URL('./migrations/', import.meta.url)
  for (const file of readdirSync(migrations).sort()) db.exec(readFileSync(new URL(file, migrations), 'utf8'))
  t.after(() => db.close())
  const env = {
    SMOKEBOT_API_URL: 'https://bot.invalid',
    DISCORD_BRIDGE_KEY: 'test-bridge',
    ADMIN_KEY: 'test-admin',
    DB: { prepare(sql) {
      const stmt = db.prepare(sql)
      const bind = (...args) => ({
        first: () => stmt.get(...args),
        run: () => stmt.run(...args),
        all: () => ({ results: stmt.all(...args) }),
      })
      return { bind, ...bind() }
    } },
  }
  const relay = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://bot.invalid/api/support-chat/messages')
    assert.equal(options.headers.Authorization, 'Bearer test-bridge')
    if (options.method === 'POST') return Response.json({ threadId: '1234' })
    assert.equal(options.method, 'PUT')
    relay.push(JSON.parse(options.body))
    return Response.json({ ok: true })
  })
  const request = async (method, fields = {}, headers = {}) => {
    const tasks = []
    const req = new Request('https://chat.invalid/api/messages?conversationId=demo', {
      method, headers: { 'X-Client-Token': 'visitor-token', ...headers },
      body: method === 'GET' ? undefined : JSON.stringify({ conversationId: 'demo', senderId: 'demo', ...fields }),
    })
    const response = await worker.fetch(req, env, { waitUntil: p => tasks.push(p) })
    await Promise.all(tasks)
    return { status: response.status, ...await response.json() }
  }
  return { request, relay, env }
}

test('edits and soft deletion use one web ID, retain admin history and hide the visitor copy', async t => {
  const { request, relay, env } = setup(t)
  const { message } = await request('POST', { text: 'first' })
  const messageId = message.id
  assert.equal((await request('PATCH', { messageId, text: 'forged' }, { 'X-Client-Token': 'wrong' })).status, 403)
  assert.equal((await request('DELETE', { messageId, senderId: 'other' })).status, 403)
  assert.equal((await request('PATCH', { messageId, text: 'a'.repeat(8001) })).status, 400)
  await request('PATCH', { messageId, text: 'revised' })
  await request('DELETE', { messageId })
  await request('DELETE', { messageId })
  assert.equal(relay.length, 3)
  assert.ok(relay.every(update => update.webMessageId === messageId && update.threadId === '1234'))
  assert.deepEqual(relay.map(item => item.chunks[0]), [
    '**User · Guest**\nfirst', '**User · Guest**\nrevised', '[DELETE] **User · Guest**\nrevised'
  ])
  assert.ok(relay[0].revision < relay[1].revision && relay[1].revision < relay[2].revision)
  assert.equal(relay[2].deleted, true)
  assert.deepEqual(relay[2].originalChunks, relay[0].chunks)
  assert.deepEqual((await request('GET')).messages, [])
  const admin = await request('GET', {}, { 'X-Admin-Key': env.ADMIN_KEY })
  assert.equal(admin.messages[0].text, 'revised')
  assert.equal(admin.messages[0].originalText, 'first')
  assert.ok(admin.messages[0].deletedAt)
  delete env.ADMIN_KEY
  assert.deepEqual((await request('GET')).messages, [])
})

test('every Discord chunk has room for the deletion marker and intact emoji', async t => {
  const { request, relay } = setup(t)
  const text = '🎵'.repeat(4000)
  const { message } = await request('POST', { text })
  await request('DELETE', { messageId: message.id })
  assert.ok(relay[1].chunks.length > 1)
  for (const content of relay[1].chunks) {
    assert.ok(content.startsWith('[DELETE] ') && content.length <= 2000 && content.isWellFormed())
  }
  assert.equal(relay[1].chunks.map(s => s.slice(9)).join(''), '**User · Guest**\n' + text)
})
