import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { discordRevision } from './discord.mjs'

const endpoint = 'https://botapi.sm0ke.org/api/support-chat/messages'
export const secret = process.env.REVISION_KEY_FILE ? readFileSync(process.env.REVISION_KEY_FILE, 'utf8').trim() : ''

// Older Workers already relay creates but have no edit/delete notification.
// Read a deletion's text before the Worker hides it from the visitor.
export async function previousMessage(worker, fields, headers, signal) {
  if (!secret || !fields?.conversationId || !fields.messageId) return
  const url = new URL('/api/messages', worker)
  url.searchParams.set('conversationId', fields.conversationId)
  const response = await fetch(url, { headers, signal, redirect: 'error' })
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status >= 500) throw new Error('Unable to read message before deletion')
    return
  }
  const { messages } = await response.json()
  return messages.find(msg => msg.id === fields.messageId && msg.senderId === fields.senderId && msg.role === 'user')
}

export async function syncRevision(result, previous, staff = false) {
  if (!secret || !result.ok || result.discordSync) return
  const message = previous ? { ...previous, deletedAt: Date.now() } : result.message
  if (!message || (!staff && message.role !== 'user')) return
  const auth = staff ? createHmac('sha256', secret).update('mbf-staff-revisions-v1').digest('hex') : secret
  const body = JSON.stringify({ conversationId: message.conversationId, ...discordRevision(message, !(staff && message.discordCorrection)) })
  // A quick edit can arrive before the Worker has finished sending the first post.
  const wait = message.createdAt + 2000 - Date.now()
  if (wait > 0) await delay(Math.min(wait, 2000))
  for (const backoff of [0, 1500, 4000, 10000]) {
    if (backoff) await delay(backoff)
    try {
      const response = await fetch(endpoint, {
        method: 'PUT', body, redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth }
      })
      await response.body?.cancel()
      if (response.ok) return
      if ([400, 401, 403].includes(response.status)) break
    } catch { /* Replay the same revision after a network interruption. */ }
  }
  throw new Error('SmokeBot could not apply revision ' + message.id)
}
