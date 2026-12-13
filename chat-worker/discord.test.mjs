import { test } from 'node:test'
import { timingSafeEqual } from 'node:crypto'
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

test('Discord replies survive staff key rotation, preserve nicknames and never echo back', async t => {
  // Cloudflare exposes this operation on SubtleCrypto, Node exposes it in node:crypto.
  if (!crypto.subtle.timingSafeEqual) {
    crypto.subtle.timingSafeEqual = timingSafeEqual
    t.after(() => { delete crypto.subtle.timingSafeEqual })
  }
  const { request, relay, env } = setup(t)
  await request('POST', { text: 'hello' })
  env.ADMIN_KEY = 'changed'
  const post = async (threadId, token = 'test-bridge') => {
    const response = await worker.fetch(new Request('https://chat.invalid/api/discord/replies', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token },
      body: JSON.stringify({ threadId, messageId: '770', senderId: '99',
        senderName: 'Server Nick', text: 'Try version 1.40.8\nhttps://example.test/photo' }),
    }), env, {})
    return response.status
  }
  assert.equal(await post('1234', 'changed'), 401)
  assert.equal(await post('unknown'), 404)
  assert.equal(await post('1234'), 201)
  assert.equal(await post('1234'), 200)
  for (const headers of [{}, { 'X-Admin-Key': 'changed' }]) {
    const { messages } = await request('GET', {}, headers)
    assert.equal(messages.length, 2)
    assert.equal(messages[1].role, 'support')
    assert.equal(messages[1].senderName, 'Server Nick')
    assert.equal(messages[1].text, 'Try version 1.40.8\nhttps://example.test/photo')
  }
  assert.equal(relay.length, 1)
})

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

test('staff can revise replies and Discord can only revise the matching human post', async t => {
  if (!crypto.subtle.timingSafeEqual) {
    crypto.subtle.timingSafeEqual = timingSafeEqual
    t.after(() => { delete crypto.subtle.timingSafeEqual })
  }
  const { request, relay, env } = setup(t)
  const admin = {'X-Admin-Key':env.ADMIN_KEY}
  const {message:visitor} = await request('POST',{text:'help'})
  assert.equal((await request('PATCH',{messageId:visitor.id,text:'other'},admin)).status,403)
  const {message:staff} = await request('POST',{role:'support',text:'try this'},admin)
  const messageId=staff.id
  assert.equal((await request('PATCH',{messageId,text:'bad'})).status,403)
  await request('PATCH',{messageId,text:'instead'},admin)
  assert.equal((await request('DELETE',{messageId,expectedRevision:staff.createdAt},admin)).status,409)
  await request('DELETE',{messageId},admin)
  assert.equal((await request('PATCH',{messageId,text:'restore'},admin)).status,409)
  assert.ok(relay.at(-1).chunks[0].startsWith('[DELETE] **Support'))
  assert.equal(relay.at(-1).webMessageId,staff.id)
  const discord=async(method,fields,key='test-bridge')=>{
    const tasks=[]
    const response=await worker.fetch(new Request('https://test.invalid/api/discord/replies',{
      method,headers:{Authorization:'Bearer '+key},body:JSON.stringify({threadId:'1234',messageId:'77',senderId:'21',...fields})
    }),env,{waitUntil:p=>tasks.push(p)})
    await Promise.all(tasks)
    return {status:response.status,...await response.json()}
  }
  const {message:d}=await discord('POST',{text:'from Discord'})
  assert.equal((await discord('PATCH',{text:'bad'},'bad')).status,401)
  assert.equal((await discord('PATCH',{text:'bad',senderId:'32'})).status,404)
  assert.equal((await discord('DELETE',{threadId:'3456'})).status,404)
  const count=relay.length
  assert.equal((await discord('PATCH',{text:'edited in Discord'})).status,200)
  assert.equal((await request('GET')).messages.at(-1).text,'edited in Discord')
  assert.equal(relay.length,count)
  await request('PATCH',{messageId:d.id,text:'dashboard correction'},admin)
  assert.ok(relay.at(-1).chunks[0].startsWith('[EDIT] **Support'))
  assert.equal(relay.at(-1).originalChunks,undefined)
  await discord('DELETE',{})
  assert.ok(relay.at(-1).chunks[0].startsWith('[DELETE] **Support'))
  await discord('PATCH',{text:'late'})
  assert.deepEqual((await request('GET')).messages.map(m=>m.id),[visitor.id])
  assert.equal((await request('GET',{},admin)).messages.at(-1).originalText,'from Discord')
})

test('a simultaneous reply cannot overwrite a saved edit and visitors never get its original text', async t => {
  const {request,env}=setup(t)
  const {message}=await request('POST',{text:'first'})
  const originalPrepare=env.DB.prepare
  let intercept=true
  env.DB.prepare=sql=>{
    const delegate=originalPrepare(sql)
    if (!intercept || !sql.includes('INSERT INTO conversations')) return delegate
    intercept=false
    return {bind(...args){
      const bound=delegate.bind(...args)
      return {async run(){
        await request('PATCH',{messageId:message.id,text:'fixed'})
        return bound.run()
      }}
    }}
  }
  assert.equal((await request('POST',{text:'second'})).status,200)
  const {messages}=await request('GET')
  assert.deepEqual(messages.map(m=>m.text),['fixed','second'])
  assert.equal(messages[0].originalText,undefined)
  assert.equal((await request('GET',{}, {'X-Admin-Key':env.ADMIN_KEY})).messages[0].originalText,'first')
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
