import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setImmediate as tick } from 'node:timers/promises'
import test from 'node:test'
import { JSDOM } from 'jsdom'

test('failed follow-ups remain drafts and only accepted exchanges enter the next request', async t => {
  const html = await readFile('docs/public/fix/index.html', 'utf8')
  const dom = new JSDOM(html, { url: 'https://wiki.mbf.tools/fix/?log=ABC12', runScripts: 'outside-only' })
  const { window } = dom
  t.after(() => window.close())
  const { document } = window
  window.HTMLElement.prototype.scrollIntoView = () => {}
  const requests = []
  let resolve
  window.fetch = async (url, options) => {
    if (url === 'https://logs.mbf.tools/diagnose/abc12') return Response.json({ ok: true, diagnosis: 'Example' })
    requests.push({ url, ...JSON.parse(options.body) })
    if (requests.length === 1) return Response.json({ error: 'Wait', retryAfter: 8 }, { status: 429 })
    if (requests.length === 2) throw new Error('Timed out')
    return new Promise(done => { resolve = done })
  }
  window.eval([...document.scripts].find(s => s.textContent.includes('function bootstrapDiagnose')).textContent)
  await tick()
  const input = document.getElementById('chat-input')
  const transcript = document.getElementById('chat-history')
  const send = () => document.getElementById('chat-form').requestSubmit()
  input.value = 'What next?'
  for (const error of [/retry in 8s/, /Timed out/]) {
    send()
    await tick()
    assert.match(document.getElementById('chat-status').textContent, error)
    assert.equal(input.value, 'What next?')
    assert.equal(transcript.children.length, 0)
  }
  send()
  send()
  assert.equal(requests.length, 3)
  assert.deepEqual(requests[2], { url: 'https://logs.mbf.tools/followup/abc12', question: 'What next?', history: [] })
  input.value = 'Second question'
  resolve(Response.json({ ok: true, answer: 'Try again.' }))
  await tick()
  assert.equal(input.value, 'Second question')
  assert.equal(transcript.children.length, 2)
  send()
  assert.deepEqual(requests[3].history, [
    { role: 'user', content: 'What next?' }, { role: 'assistant', content: 'Try again.' }
  ])
  resolve(Response.json({ ok: true, answer: 'Done.' }))
  await tick()
  assert.equal(input.value, '')
})

test('installer storage errors and restored Unity caches have distinct recovery paths', async () => {
  const flow = JSON.parse(await readFile('docs/public/assets/fix-flow.json', 'utf8'))
  const choices = flow.root.choices.flatMap(choice => choice.next?.choices || [])
  const launch = choices.find(choice => choice.label.includes('required resources'))
  const install = choices.find(choice => choice.label.includes('Android installer'))
  assert.match(install.result.summary, /before Beat Saber opens/)
  const steps = launch.result.steps.join(' ')
  assert.match(steps, /separate copy.*open once.*saves and profiles.*il2cpp.*UnityCache.*com\.unity\.addressables/)
  assert.ok(launch.result.links.some(link => link.href === '/faq#backup-and-restore'))
})
