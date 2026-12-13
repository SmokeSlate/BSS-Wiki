import { createHmac, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { WebSocket, WebSocketServer } from 'ws'

function equal(a, b) {
  const left = Buffer.from(a || '')
  const right = Buffer.from(b || '')
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right)
}

// The bot connects out to mm-1. Only conversation IDs and short-lived events
// travel over this socket. Message content always comes from the Worker.
export function createActivity(key, send = fetch) {
  const sessions = new Map()
  let bot
  const planKey = createHmac('sha256', key).update('mbf-discord-plan-v1').digest('hex')
  const credential = purpose => 'Bearer ' + createHmac('sha256', planKey).update(purpose).digest('hex')

  function emit(id, event) {
    const session = sessions.get(id)
    if (!session) return
    for (const res of session.listeners.keys()) {
      if (!res.destroyed && !res.writableNeedDrain) res.write('event: ' + event + '\ndata: {}\n\n')
    }
  }
  function fromStaff(id, auth) {
    if (!key || !equal(auth, credential('refresh-player'))) return false
    emit(id, 'reply')
    return true
  }
  function changed(id, event = 'refresh') {
    if (!key || typeof id !== 'string' || !/^[\w.-]{1,96}$/.test(id)) return
    emit(id, event)
    send('https://staff.mbf.tools/api/update', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { Authorization: credential('refresh-staff'), 'X-Conversation': id }
    }).then(r => r.body?.cancel()).catch(() => {}) // Periodic refresh covers dropped hints.
  }

  function attach(server) {
    const ws = new WebSocketServer({ noServer: true, maxPayload: 512 })
    const auth = 'Bearer ' + createHmac('sha256', key).update('mbf-chat-activity-v1').digest('hex')
    server.on('upgrade', (request, socket, head) => {
      if (!key || request.url !== '/api/discord/activity' || request.headers.origin ||
          !equal(request.headers.authorization, auth)) {
        return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      }
      ws.handleUpgrade(request, socket, head, client => {
        bot?.terminate()
        bot = client
        client.on('error', () => client.terminate())
        client.on('close', () => { if (bot === client) bot = null })
        client.on('message', raw => {
          if (client !== bot) return
          let data
          try { data = JSON.parse(raw.toString()) } catch { return }
          if (!['typing', 'reply'].includes(data?.event)) return
          if (data.event === 'typing') emit(data.conversationId, 'typing')
          else changed(data.conversationId, 'reply')
        })
      })
    })
  }

  function typing(id, token) {
    const session = sessions.get(id)
    if (!session || !Array.from(session.listeners.values()).some(value => equal(token, value))) return
    if (bot?.readyState !== WebSocket.OPEN || bot.bufferedAmount > 16384 || Date.now() < session.next) return
    session.next = Date.now() + 5000
    bot.send(JSON.stringify({ event: 'typing', conversationId: id }))
  }

  // Register only after the Worker has authorized this exact conversation and
  // token. Forward whole SSE frames so a typing event cannot split a message.
  async function stream(body, res, id, token, signal) {
    let session
    if (token && /^[a-zA-Z0-9-]{6,36}$/.test(id)) {
      session = sessions.get(id) || { listeners: new Map(), next: 0 }
      sessions.set(id, session)
      session.listeners.set(res, token)
    }
    try {
      let pending = ''
      for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
        pending += chunk
        const end = pending.lastIndexOf('\n\n')
        if (end < 0) continue
        if (!res.write(pending.slice(0, end + 2))) await once(res, 'drain', { signal })
        pending = pending.slice(end + 2)
      }
      res.end()
    } finally {
      session?.listeners.delete(res)
      if (session && !session.listeners.size) sessions.delete(id)
    }
  }

  return { attach, typing, stream, changed, fromStaff }
}
