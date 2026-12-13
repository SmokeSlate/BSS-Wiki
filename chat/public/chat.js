import MarkdownIt from '/markdown.mjs'

const $ = id => document.getElementById(id)
const input = $('message-input')
const send = $('send-button')
const log = $('messages')
const scroller = $('scroll')
const params = new URLSearchParams(location.search)
const embedded = params.get('embed') === '1' || parent !== window
document.body.classList.toggle('embed', embedded)
const md = new MarkdownIt({ breaks: true, linkify: true }).disable('image')
const key = { id: 'supportChatUserId', token: 'supportChatToken', draft: 'supportChatDraft' }
const memory = new Map()
function read(name) {
  try { return localStorage.getItem(name) } catch { return memory.get(name) }
}
function save(name, value) {
  memory.set(name, value)
  try { localStorage.setItem(name, value) } catch {
    notice('Browser storage is blocked. Keep this tab open for replies.', true)
  }
}

let id = read(key.id)
let token = read(key.token)
let ready = false
let busy = false
let editing = null
let previousDraft = ''
let files = []
let last = 0
let streaming = false
let online = navigator.onLine
let available = false
const nodes = new Map()
let historyVersion = 0
const removed = new Set()

function element(tag, className, text) {
  const node = document.createElement(tag)
  node.className = className
  if (text) node.textContent = text
  return node
}
function button(text, handler) {
  const node = element('button', '', text)
  node.type = 'button'
  node.onclick = handler
  return node
}
function notice(text, error = false) {
  $('notice').className = error ? 'error' : ''
  $('notice').textContent = text
}
function connection(ok) {
  online = ok
  const presence = $('presence')
  presence.dataset.status = !ok ? 'error' : available ? 'online' : 'away'
  presence.textContent = !ok ? 'Reconnecting…' : available ? 'Support online' : 'Away · Leave a message'
}
async function api(path, method = 'GET', payload) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers['X-Client-Token'] = token
  const res = await fetch('/api/' + path, {
    method, headers, signal: AbortSignal.timeout(25000),
    body: payload ? JSON.stringify({ ...payload, conversationId: id, senderId: id }) : undefined
  })
  if (res.status === 403) throw new Error('This browser no longer has access to that chat.')
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'Request failed. Please try again.')
  }
  return res.json()
}
async function presence() {
  try {
    available = (await api('presence')).online
    if (!token || !streaming) connection(true)
  } catch { connection(false) }
}
function refresh() {
  input.style.height = 'auto'
  input.style.height = input.scrollHeight + 'px'
  const remaining = 8000 - input.value.length
  $('count').textContent = remaining < 500 ? String(remaining) : ''
  send.disabled = !ready || busy || (!input.value.trim() && !files.length) || remaining < 0
  $('attach').disabled = busy || !!editing || files.length >= 4
  $('code').disabled = busy
  $('cancel').disabled = busy
  $('editing').hidden = !editing
  $('hint').hidden = !files.length
}
function draft(text) {
  input.value = text
  if (!editing) save(key.draft, text)
  refresh()
}
let typingUntil
let nextTyping = 0
function supportTyping(active) {
  clearTimeout(typingUntil)
  const follow = nearBottom()
  $('typing').hidden = !active
  if (follow) bottom()
  if (active) typingUntil = setTimeout(() => supportTyping(false), 10500)
}
function sendTyping() {
  if (!token || !streaming || !online || editing || busy || !input.value.trim() ||
      document.hidden || Date.now() < nextTyping) return
  nextTyping = Date.now() + 6000
  fetch('/api/typing', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Token': token },
    body: JSON.stringify({ conversationId: id }), signal: AbortSignal.timeout(3000)
  }).catch(() => {})
}
input.oninput = () => {
  sendTyping()
  if (!editing) save(key.draft, input.value)
  if (!busy) notice('')
  refresh()
}
input.onkeydown = event => {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' && !event.shiftKey && !matchMedia('(pointer: coarse)').matches) {
    event.preventDefault()
    if (!send.disabled) $('message-form').requestSubmit()
  }
  if (event.key === 'Escape' && editing && !busy) cancelEdit()
}
$('welcome').onclick = event => {
  const prompt = event.target.closest('[data-prompt]')?.dataset.prompt
  if (!prompt || busy || editing) return
  const starters = [...document.querySelectorAll('[data-prompt]')].map(el => el.dataset.prompt)
  draft(starters.includes(input.value) ? prompt : prompt + input.value)
  input.focus()
}
function addCode(code) {
  if (typeof code !== 'string' || !/^[a-z0-9]{5}$/i.test(code) || input.value.includes('MBF log code: ' + code)) return
  draft(input.value.trimEnd() + (input.value.trim() ? '\n' : '') + 'MBF log code: ' + code)
}

function visitorName() {
  const name = 'Guest (' + id + ')'
  const version = document.documentElement.dataset.mbfVersion
  if (/^\d{1,5}(?:\.\d{1,5}){1,3}(?:-[a-zA-Z0-9.-]{1,24})?$/.test(version)) {
    return name + ' · MBF Tools ' + version
  }
  // Earlier Studio builds added the native button but supplied no version.
  return embedded && $('code').textContent === 'Send Log' ? name + ' · MBF Tools Studio' : name
}
$('code').onclick = () => {
  $('log-dialog').returnValue = ''
  $('log-dialog').showModal()
  $('log-code').focus()
}
$('log-dialog').onclose = () => {
  if ($('log-dialog').returnValue !== 'add') return
  addCode($('log-code').value)
  $('log-code').value = ''
  input.focus()
}
$('chat-id').onclick = async () => {
  try { await navigator.clipboard.writeText(id); notice('Chat ID copied.') }
  catch { notice('Chat ID: ' + id) }
}
if (!embedded && 'Notification' in window) {
  $('notify').hidden = false
  function showSetting() {
    const enabled = Notification.permission === 'granted' && read('supportChatMuted') !== 'true'
    $('notify').setAttribute('aria-pressed', String(enabled))
    $('notify').title = enabled ? 'Mute reply notifications' : 'Enable reply notifications'
    $('notify').setAttribute('aria-label', $('notify').title)
  }
  showSetting()
  $('notify').onclick = async () => {
    if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
      return notice('Allow notifications in your browser settings to get reply alerts.', true)
    }
    const mute = $('notify').getAttribute('aria-pressed') === 'true'
    save('supportChatMuted', String(mute))
    showSetting()
    notice(mute ? 'Reply notifications muted.' : 'Notifications on while this tab is open.')
  }
}

function attachments(text) {
  const urls = []
  const body = text.replace(/https?:\/\/[^\s<>]+/gi, value => {
    let url
    try { url = new URL(value) } catch { return value }
    const media = url.origin === location.origin && /^\/media\/[a-f0-9]{48}\.\w+$/.test(url.pathname)
    const external = /^(?:(?:i\.|cdn\.)?allthepics\.net|cdn\.discordapp\.com|media\.discordapp\.net)$/.test(url.hostname)
    if ((!media && !external) || !/\.(png|jpe?g|gif|webp|mp4|mov|webm)$/i.test(url.pathname)) return value
    urls.push(url)
    return ''
  }).trim()
  return { body, urls }
}
function externalLink(url, label) {
  const link = element('a', 'file-link', label)
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  return link
}
function bottom() {
  scroller.scrollTop = scroller.scrollHeight
  $('latest').hidden = true
}
const nearBottom = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 110
scroller.onscroll = () => { if (nearBottom()) $('latest').hidden = true }
$('latest').onclick = bottom

function messageNode(msg) {
  const mine = msg.role === 'user' && msg.senderId === id
  const row = element('article', mine ? 'mine' : '')
  row.dataset.revision = msg.editedAt || msg.createdAt
  const bubble = element('div', 'bubble')
  const { body, urls } = attachments(msg.text)
  // Markdown-it escapes HTML. Remote images are disabled except the media hosts above.
  bubble.innerHTML = md.render(body)
  for (const link of bubble.querySelectorAll('a')) {
    const plan = msg.role === 'support' && /^https:\/\/staff\.mbf\.tools\/plan\/[a-f0-9]{32}$/.test(link.href)
    if (plan) link.classList.add('review-plan')
    link.target = plan && embedded && parent === window ? '_self' : '_blank'
    link.rel = 'noopener noreferrer'
  }
  for (const url of urls) {
    const video = /\.(webm|mp4|mov)$/i.test(url.pathname)
    const media = document.createElement(video ? 'video' : 'img')
    const link = externalLink(url, video ? 'Open video' : 'Open image')
    if (video) Object.assign(media, { controls: true, preload: 'metadata', playsInline: true })
    else Object.assign(media, { alt: 'Chat attachment', loading: 'lazy' })
    const loaded = () => { if ($('latest').hidden && row === log.lastElementChild && followMedia) bottom() }
    media.onload = media.onloadedmetadata = loaded
    media.onerror = () => { media.hidden = true; link.textContent = 'Preview unavailable · Open file' }
    media.src = url.href
    bubble.append(media, link)
  }
  const time = new Date(msg.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const meta = element('div', 'meta', (mine ? 'You' : msg.senderName || 'Support') + ' · ' + time + (msg.editedAt ? ' · edited' : ''))
  if (mine) {
    if (body) meta.append(button('Edit', () => edit(msg, body, urls)))
    meta.append(button('Delete', () => confirmDelete(msg)))
  }
  row.append(bubble, meta)
  return row
}
let followMedia = true
scroller.addEventListener('scroll', () => { followMedia = nearBottom() })
function showMessages(messages, initial = false, force = false) {
  const follow = initial || force || nearBottom()
  for (const msg of messages) {
    if (removed.has(msg.id)) continue
    const existing = nodes.get(msg.id)
    if (existing) {
      if (msg.editedAt > Number(existing.dataset.revision)) {
        const updated = messageNode(msg)
        existing.replaceWith(updated)
        nodes.set(msg.id, updated)
      }
      continue
    }
    const date = new Date(msg.createdAt).toDateString()
    if (!last || new Date(last).toDateString() !== date) {
      log.append(element('div', 'day', date === new Date().toDateString() ? 'Today' : date))
    }
    last = Math.max(last, msg.createdAt)
    const row = messageNode(msg)
    nodes.set(msg.id, row)
    log.append(row)
    if (!initial && msg.role !== 'user') {
      supportTyping(false)
      if (!follow) $('latest').hidden = false
      if (embedded) parent.postMessage({ type: 'mbf:reply' }, 'https://mbf.tools')
      if (!document.hasFocus() && $('notify').getAttribute('aria-pressed') === 'true') {
        try { new Notification('New Beat Saber support reply').onclick = () => window.focus() } catch {}
      }
    }
  }
  $('welcome').hidden = nodes.size > 0
  $('chat-id').hidden = !nodes.size
  if (follow) bottom()
}
function edit(msg, body, urls) {
  if (busy || editing || files.length) return notice('Finish your current message first.')
  previousDraft = input.value
  editing = { msg, urls }
  draft(body)
  input.focus()
}
function cancelEdit() {
  editing = null
  draft(previousDraft)
  input.focus()
}
$('cancel').onclick = cancelEdit
function confirmDelete(msg) {
  if (busy || editing) return
  const dialog = $('delete-dialog')
  dialog.returnValue = ''
  dialog.showModal()
  dialog.onclose = async () => {
    if (dialog.returnValue !== 'delete') return
    busy = true
    refresh()
    try {
      await api('messages', 'DELETE', { messageId: msg.id })
      historyVersion++
      removed.add(msg.id)
      nodes.get(msg.id)?.remove()
      nodes.delete(msg.id)
      log.querySelectorAll('.day').forEach(day => { if (!day.nextElementSibling?.matches('article')) day.remove() })
      showMessages([])
    } catch (err) { notice(err.message, true) }
    finally { busy = false; refresh() }
  }
}

function removeFile(item) {
  files = files.filter(value => value !== item)
  if (item.session && !item.url) fetch('/api/uploads/' + item.session.id, { method: 'DELETE' }).catch(() => {})
  URL.revokeObjectURL(item.preview)
  item.node.remove()
  refresh()
}
function attach(list) {
  if (busy || editing) return
  notice('')
  for (const file of list) {
    if (files.length >= 4) return notice('Attach up to four files per message.', true)
    if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(file.type)) {
      notice('Choose a PNG, JPEG, GIF, WebP, MP4, MOV or WebM file.', true)
      continue
    }
    if (!file.size || file.size > 500 * 1024 * 1024) {
      notice('Choose a nonempty file up to 500 MB.', true)
      continue
    }
    const video = file.type.startsWith('video/')
    const item = { file, preview: URL.createObjectURL(file), node: element('div', 'preview') }
    const media = document.createElement(video ? 'video' : 'img')
    media.src = item.preview
    media.title = file.name
    if (video) media.muted = media.playsInline = true
    const remove = button('×', () => removeFile(item))
    remove.setAttribute('aria-label', 'Remove ' + file.name)
    item.node.append(media, element('small', '', (video ? '▶ ' : '') + (file.size / 1048576).toFixed(1) + ' MB'), remove)
    $('previews').append(item.node)
    files.push(item)
  }
  refresh()
}
$('attach').onclick = () => $('files').click()
$('files').onchange = () => { attach($('files').files); $('files').value = '' }
document.onpaste = event => {
  if (event.clipboardData.files.length) { event.preventDefault(); attach(event.clipboardData.files) }
}
document.ondragover = event => {
  if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); document.body.classList.add('drag') }
}
document.ondragleave = event => { if (!event.relatedTarget) document.body.classList.remove('drag') }
document.ondrop = event => {
  event.preventDefault()
  document.body.classList.remove('drag')
  attach(event.dataTransfer.files)
}
function putChunk(item, index) {
  const { file, session } = item
  const { id, offset, chunkSize } = session
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', '/api/uploads/' + id + '/' + offset)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.responseType = 'json'
    xhr.timeout = 150000
    xhr.upload.onprogress = e => notice('Uploading ' + (index + 1) + ' of ' + files.length + ' · ' + Math.floor(100 * (offset + e.loaded) / file.size) + '%')
    xhr.onerror = xhr.ontimeout = () => reject(new Error('Upload interrupted. Press Send to resume.'))
    xhr.onload = () => {
      if (xhr.status === 404 || xhr.status === 415) item.session = null
      if (xhr.status !== 200 || !(xhr.response?.offset > offset)) {
        return reject(new Error(xhr.response?.error || 'Upload interrupted. Press Send to resume.'))
      }
      session.offset = xhr.response.offset
      if (xhr.response.path) item.url = location.origin + xhr.response.path
      resolve()
    }
    xhr.send(file.slice(offset, offset + chunkSize))
  })
}
async function upload(item, index) {
  if (!item.session) {
    const { size, type } = item.file
    item.session = { ...await api('uploads', 'POST', { size, type }), offset: 0 }
  }
  while (!item.url) {
    try { await putChunk(item, index) }
    catch (error) {
      if (!item.session) throw error
      await new Promise(resolve => setTimeout(resolve, 1200))
      await putChunk(item, index)
    }
  }
}
$('message-form').onsubmit = async event => {
  event.preventDefault()
  if (send.disabled || busy) return
  const original = input.value
  let pending
  busy = true
  input.readOnly = !!editing
  refresh()
  try {
    for (const [i, item] of files.entries()) if (!item.url) await upload(item, i)
    const urls = editing ? editing.urls : files.map(item => item.url)
    const text = [original.trim(), ...urls].filter(Boolean).join('\n')
    if (text.length > 8000) throw new Error('Shorten your message by ' + (text.length - 8000) + ' characters to include these files.')
    notice('Sending…')
    if (editing) {
      const { message } = await api('messages', 'PATCH', { messageId: editing.msg.id, text })
      historyVersion++
      showMessages([message])
      cancelEdit()
    } else {
      // Keep access even if the first response gets lost after the Worker writes it.
      if (!token) {
        token = crypto.randomUUID().replaceAll('-', '')
        save(key.token, token)
      }
      pending = element('article', 'mine pending')
      pending.append(element('div','bubble',original.trim() || 'Attachment'),element('div','meta','Sending…'))
      log.append(pending)
      $('welcome').hidden = true
      bottom()
      const data = await api('messages', 'POST', { text, senderName: visitorName() })
      pending.remove()
      token = data.clientToken || token
      save(key.token, token)
      for (const item of files) removeFile(item)
      if (input.value === original) draft('')
      historyVersion++
      showMessages([data.message], false, true)
      listen()
    }
    notice('')
    connection(true)
  } catch (err) { notice(err.message + ' Your draft is still here.', true) }
  finally {
    pending?.remove()
    $('welcome').hidden = nodes.size > 0
    busy = false; input.readOnly = false; refresh()
  }
}

// Use fetch so the session token stays in a header, including on the event stream.
async function listen() {
  if (streaming || !token) return
  streaming = true
  try {
    const query = new URLSearchParams({ conversationId: id, after: last })
    const res = await fetch('/api/stream?' + query, { headers: { 'X-Client-Token': token } })
    if (!res.ok) throw new Error()
    connection(true)
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let end
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (frame.startsWith('event: messages')) showMessages(JSON.parse(frame.slice(frame.indexOf('data: ') + 6)).messages)
        if (frame.startsWith('event: typing')) supportTyping(true)
        if (frame.startsWith('event: reply') || frame.startsWith('event: refresh')) {
          if (frame.startsWith('event: reply')) supportTyping(false)
          // Fetch the saved reply now. The regular stream still covers missed events.
          loadHistory(false).catch(() => {})
        }
      }
    }
  } catch { connection(false) }
  finally {
    supportTyping(false)
    setTimeout(async () => {
      try { await loadHistory(false); connection(true) } catch { connection(false) }
      streaming = false
      listen()
    }, online ? 500 : 4000)
  }
}
async function loadHistory(initial) {
  const version = ++historyVersion
  const before = [...nodes.keys()]
  const query = new URLSearchParams({ conversationId: id })
  const data = await api('messages?' + query)
  if (version !== historyVersion) return
  const visible = new Set(data.messages.map(m => m.id))
  for (const old of before) {
    if (visible.has(old)) continue
    if (editing?.msg.id === old) cancelEdit()
    removed.add(old)
    nodes.get(old)?.remove()
    nodes.delete(old)
  }
  log.querySelectorAll('.day').forEach(day => { if (!day.nextElementSibling?.matches('article')) day.remove() })
  if (!nodes.size) last = 0
  showMessages(data.messages, initial)
}
document.addEventListener('visibilitychange', () => {
  if (ready && token && !document.hidden) loadHistory(false).catch(() => {})
})
async function start() {
  const session = await api('resume').catch(() => ({}))
  if (session.id && (!token || id === session.id)) {
    id = session.id
    token = session.token
    save(key.token, token)
  }
  id ||= crypto.randomUUID().slice(0, 8)
  save(key.id, id)
  $('chat-id').textContent = '#' + id
  draft(input.value || read(key.draft) || '')
  if (params.has('log')) {
    addCode(params.get('log'))
    params.delete('log')
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash)
  }
  if (embedded) {
    window.addEventListener('message', e => {
      if (e.source === parent && e.origin === 'https://mbf.tools' && e.data?.type === 'mbf:log' && !editing && !busy) {
        addCode(e.data.code)
      }
    })
    parent.postMessage({ type: 'mbf:ready' }, 'https://mbf.tools')
  }
  presence()
  setInterval(presence, 60000)
  if (token) {
    try { await loadHistory(true) } catch (err) { notice(err.message, true) }
    listen()
  }
  ready = true
  refresh()
}
start()
