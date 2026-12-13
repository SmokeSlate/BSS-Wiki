import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import { once, EventEmitter } from 'node:events'
import { WebSocket } from 'ws'
import { createActivity } from './activity.mjs'

test('activity stays in its authenticated chat and preserves split message frames', { timeout: 5000 }, async t => {
  const changes = []
  const gateway = createActivity('revision-test', async (url, options) => {
    changes.push([url, options.headers['X-Conversation']])
    return new Response(null, { status: 204 })
  })
  const server = createServer()
  gateway.attach(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'ws://127.0.0.1:' + server.address().port + '/api/discord/activity'
  const rejected = new WebSocket(url)
  const [error] = await once(rejected, 'error')
  assert.match(error.message, /403/)
  const key = createHmac('sha256', 'revision-test').update('mbf-chat-activity-v1').digest('hex')
  const bot = new WebSocket(url, { headers: { Authorization: 'Bearer ' + key } })
  t.after(() => bot.terminate())
  await once(bot, 'open')
  const packets = []
  bot.on('message', packet => packets.push(JSON.parse(packet)))
  function listen(id, token) {
    let controller
    const body = new ReadableStream({ start(c) { controller = c } })
    const res = new EventEmitter()
    const writes = []
    res.write = frame => { writes.push(frame); res.emit('frame'); return true }
    res.end = () => {}
    const done = gateway.stream(body, res, id, token)
    return { res, writes, push: text => controller.enqueue(new TextEncoder().encode(text)), close() { controller.close(); return done } }
  }
  const a = listen('abc123', 'one')
  const b = listen('xyz456', 'two')
  a.push('retry: 5000\n\nevent: messages\ndata: {"mes')
  await once(a.res, 'frame')
  gateway.typing('abc123', 'two')
  gateway.typing('xyz456', 'one')
  gateway.typing('abc123', 'one')
  gateway.typing('abc123', 'one')
  await once(bot, 'message')
  bot.send(JSON.stringify({ event: 'typing', conversationId: 'abc123', text: 'private' }))
  await once(a.res, 'frame')
  a.push('sages":[]}\n\n')
  await once(a.res, 'frame')
  bot.send(JSON.stringify({ event: 'reply', conversationId: 'abc123' }))
  await once(a.res, 'frame')
  assert.deepEqual(a.writes, ['retry: 5000\n\n', 'event: typing\ndata: {}\n\n',
    'event: messages\ndata: {"messages":[]}\n\n', 'event: reply\ndata: {}\n\n'])
  assert.deepEqual(b.writes, [])
  assert.deepEqual(changes, [['https://staff.mbf.tools/api/update','abc123']])
  assert.equal(gateway.fromStaff('xyz456', 'Bearer invalid'), false)
  const planKey=createHmac('sha256','revision-test').update('mbf-discord-plan-v1').digest('hex')
  const auth=createHmac('sha256',planKey).update('refresh-player').digest('hex')
  assert.equal(gateway.fromStaff('xyz456','Bearer '+auth),true)
  assert.deepEqual(b.writes,['event: reply\ndata: {}\n\n'])
  await a.close()
  await b.close()
  gateway.typing('xyz456', 'two')
  bot.ping()
  await once(bot, 'pong')
  assert.deepEqual(packets, [{ event: 'typing', conversationId: 'abc123' }])
})
