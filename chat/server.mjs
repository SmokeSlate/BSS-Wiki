import express from 'express'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { previousMessage, syncRevision, secret } from './revisions.mjs'
import { createActivity } from './activity.mjs'
import { installMedia } from './media.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const worker = process.env.CHAT_WORKER || 'https://bsm-api.sm0ke.org'
const chat = 'https://chat.mbf.tools'
const wiki = 'https://wiki.mbf.tools'
const legacy = 'https://wiki.sm0ke.org'
const app = express()
const activity = createActivity(secret)
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self' https://mbf.tools https://www.mbf.tools https://wiki.mbf.tools; img-src 'self' blob: https://*.allthepics.net https://allthepics.net https://cdn.discordapp.com https://media.discordapp.net; media-src 'self' blob: https://cdn.discordapp.com https://media.discordapp.net"
  })
  if (req.hostname === 'wiki.sm0ke.org') {
    if (/^\/support(?:\/(?:index\.html|old_index\.html)?)?$/i.test(req.path)) {
      res.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; form-action https://chat.mbf.tools; frame-ancestors 'none'")
      res.set('Referrer-Policy', 'origin')
      return res.sendFile(root + 'resume.html')
    }
    if (req.path === '/resume.js') return res.sendFile(root + 'resume.js')
    return res.redirect(308, wiki + req.originalUrl)
  }
  if (req.method !== 'GET' && req.get('origin') && req.get('origin') !== chat &&
      !(req.path === '/resume' && req.get('origin') === legacy) &&
      !(process.env.NODE_ENV !== 'production' && req.get('origin') === 'http://' + req.get('host'))) {
    return res.sendStatus(403)
  }
  next()
})

// A top-level form POST lets returning users switch origins without putting credentials in a URL.
app.post('/resume', express.urlencoded({ limit: '1kb' }), (req, res) => {
  if (req.get('origin') !== legacy) return res.sendStatus(403)
  const { id, token } = req.body
  if (/^[a-z0-9-]{6,36}$/i.test(id) && /^[a-f0-9-]{32,36}$/i.test(token)) {
    res.cookie('__Host-bss-resume', id + '.' + token, { secure: true, httpOnly: true, sameSite: 'lax', maxAge: 60000 })
  }
  res.redirect(303, chat + '/' + new URL(req.url, chat).search)
})
app.get('/api/resume', (req, res) => {
  const match = req.get('cookie')?.match(/(?:^|; )__Host-bss-resume=([a-z0-9-]{6,36})\.([a-f0-9-]{32,36})(?:;|$)/i)
  res.clearCookie('__Host-bss-resume', { secure: true, httpOnly: true, sameSite: 'lax' })
  res.json(match ? { id: match[1], token: match[2] } : {})
})

// Only forward the visitor API. Bot and staff credentials stay on the Worker.
app.use(express.json({ limit: '64kb' }))
app.post('/api/update', async (req, res) => {
  const id = req.get('X-Conversation')
  if (!activity.fromStaff(id, req.get('Authorization'))) return res.sendStatus(401)
  const message = req.body?.revision
  if (message) {
    if (message.conversationId !== id || !['user','support'].includes(message.role) ||
        (!message.deletedAt && message.role !== 'support')) return res.sendStatus(400)
    await syncRevision({ok: true, message}, null, true)
  }
  res.sendStatus(204)
})
app.post('/api/typing', (req, res) => {
  activity.typing(req.body?.conversationId, req.get('X-Client-Token'))
  res.sendStatus(204)
})
app.all(['/api/messages', '/api/presence', '/api/stream'], async (req, res) => {
  const messages = req.path === '/api/messages'
  if (req.method !== 'GET' && !(messages && ['POST', 'DELETE', 'PATCH'].includes(req.method))) return res.sendStatus(405)
  const url = new URL(req.path, worker)
  for (const key of ['conversationId', 'after']) {
    if (typeof req.query[key] === 'string') url.searchParams.set(key, req.query[key])
  }
  const controller = new AbortController()
  res.on('close', () => controller.abort())
  const headers = { 'Content-Type': 'application/json', 'X-Client-Token': req.get('X-Client-Token') || '' }
  const stream = req.path === '/api/stream'
  const timeout = setTimeout(() => controller.abort(), stream ? 300000 : 20000)
  try {
    const previous = messages && req.method === 'DELETE'
      ? await previousMessage(worker, req.body, headers, controller.signal)
      : null
    const response = await fetch(url, {
      method: req.method, headers, signal: controller.signal, redirect: 'error',
      body: req.method === 'GET' ? undefined : JSON.stringify({ ...req.body, role: 'user' })
    })
    if (messages && response.ok && req.method !== 'GET') {
      const result = await response.json()
      activity.changed(req.body.conversationId)
      if (req.method !== 'POST') syncRevision(result, previous).catch(error => console.error(error.message))
      return res.status(response.status).json(result)
    }
    res.status(response.status).type(stream && response.ok ? 'text/event-stream' : 'application/json')
    res.flushHeaders()
    if (stream && response.ok) {
      await activity.stream(response.body, res, url.searchParams.get('conversationId'), headers['X-Client-Token'], controller.signal)
    } else {
      await pipeline(response.body, res)
    }
  } catch {
    if (!res.headersSent && !res.destroyed) res.status(502).json({ error: 'Support is unreachable. Please try again.' })
    else res.destroy()
  } finally {
    clearTimeout(timeout)
  }
})

await installMedia(app, process.env.MEDIA_DIR || root + 'data')
app.get('/health', (_, res) => res.json({ ok: true }))
app.get(['/support', '/support/index.html', '/support/old_index.html'], (req, res) => res.redirect(308, chat + '/' + new URL(req.url, chat).search))
app.get('/inter.woff2', (_, res) => res.sendFile(root + 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))
app.get('/markdown.mjs', (_, res) => res.sendFile(root + 'node_modules/markdown-it/dist/browser/markdown-it.esm.min.mjs'))
app.use(express.static(root + 'public'))
app.use((_, res) => res.sendStatus(404))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (!err.status) console.error(err.code || err.name)
  res.status(err.status || 500).json({ error: 'Request failed. Please try again.' })
})
const server = app.listen(process.env.PORT || 8080, process.env.HOST || '127.0.0.1', () => console.log('Listening on port ' + server.address().port))
activity.attach(server)
