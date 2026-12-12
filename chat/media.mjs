import { execFile } from 'node:child_process'
import { appendFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import express from 'express'

const MiB = 1024 * 1024
const maxBytes = 500 * MiB
const quota = 50 * 1024 * MiB
const chunkSize = 8 * MiB
const lifetime = 30 * 86400_000
const formats = {
  'image/png': ['png', 'png_pipe', 'png'],
  'image/jpeg': ['jpg', 'jpeg_pipe', 'mjpeg'],
  'image/gif': ['gif', 'gif', 'gif'],
  'image/webp': ['webp', 'webp_pipe', 'webp'],
  'video/mp4': ['mp4', 'mov', 'h264', 'hevc', 'av1', 'vp9'],
  'video/quicktime': ['mov', 'mov', 'h264', 'hevc'],
  'video/webm': ['webm', 'matroska', 'vp8', 'vp9', 'av1'],
}

async function validate(path, [, demuxer, ...codecs]) {
  // Force the expected container so playlists and remote resource references never resolve.
  try {
    const { stdout } = await promisify(execFile)('ffprobe', [
      '-v', 'error', '-protocol_whitelist', 'file', '-max_alloc', '67108864',
      '-f', demuxer, '-select_streams', 'v:0', '-read_intervals', '%+#10', '-count_packets',
      '-show_entries', 'stream=codec_name,width,height,nb_read_packets', '-of', 'json', path
    ], { timeout: 10000, maxBuffer: 16384 })
    const stream = JSON.parse(stdout).streams[0]
    return stream && codecs.includes(stream.codec_name) && stream.nb_read_packets > 0 &&
      stream.width > 0 && stream.height > 0 && stream.width * stream.height <= 50_000_000
  } catch (err) {
    if (err.code === 'ENOENT') throw err
    return false
  }
}

export async function installMedia(app, root, capacity = quota) {
  const files = join(root, 'files')
  await mkdir(files, { recursive: true })
  const attempts = new Map()
  let used = 0
  let pending = 0
  let active = 0
  for (const name of await readdir(root)) {
    if (/^[0-9a-f]{48}\.part$/.test(name)) await rm(join(root, name))
  }
  const sessions = new Map()

  async function discard(session) {
    sessions.delete(session.id)
    if (!session.path) {
      await rm(session.temp, { force: true })
      pending -= session.size
    }
  }
  async function sweep(initial = false) {
    for (const name of await readdir(files)) {
      const path = join(files, name)
      const { size, mtimeMs } = await stat(path)
      if (initial) used += size
      if (mtimeMs + lifetime <= Date.now()) {
        await rm(path)
        used -= size
      }
    }
  }
  await sweep(true)
  setInterval(() => sweep().catch(console.error), 3600_000).unref()
  setInterval(() => {
    for (const [ip, bucket] of attempts) if (bucket.until <= Date.now()) attempts.delete(ip)
    for (const session of sessions.values()) {
      if (!session.busy && session.until <= Date.now()) discard(session).catch(console.error)
    }
  }, 60_000).unref()

  app.post('/api/uploads', (req, res) => {
    const { size, type } = req.body || {}
    const format = formats[type]
    if (!Array.isArray(format)) return res.status(415).json({ error: 'Choose a PNG, JPEG, GIF, WebP, MP4, MOV or WebM file.' })
    if (!Number.isSafeInteger(size) || size < 1) return res.status(400).json({ error: 'Choose a nonempty file.' })
    if (size > maxBytes) return res.status(413).json({ error: 'Each file must be 500 MB or smaller.' })
    const ip = req.get('cf-connecting-ip') || req.ip
    let bucket = attempts.get(ip)
    if (!bucket || bucket.until <= Date.now()) {
      bucket = { count: 0, until: Date.now() + 600_000 }
      attempts.set(ip, bucket)
    }
    if (++bucket.count > 24) return res.status(429).json({ error: 'Too many uploads. Try again in a few minutes.' })
    // Reserve synchronously for the entire file, including bytes that have not arrived yet.
    if (used + pending + size > capacity) return res.status(507).json({ error: 'Media storage is full. You can still send text.' })
    const id = randomBytes(24).toString('hex')
    sessions.set(id, { id, size, format, offset: 0, temp: join(root, id + '.part'), until: Date.now() + 1800_000 })
    pending += size
    res.status(201).json({ id, chunkSize })
  })

  app.delete('/api/uploads/:id', async (req, res) => {
    const session = sessions.get(req.params.id)
    if (session?.busy) return res.sendStatus(409)
    if (session && !session.path) await discard(session)
    res.sendStatus(204)
  })

  const readChunk = express.raw({ type: 'application/octet-stream', limit: chunkSize, inflate: false })
  app.put('/api/uploads/:id/:offset', async (req, res) => {
    const session = sessions.get(req.params.id)
    if (!session) return res.status(404).json({ error: 'Upload expired. Press Send to start again.' })
    const offset = Number(req.params.offset)
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > session.offset || offset % chunkSize) return res.sendStatus(409)
    const result = () => res.json({ offset: session.offset, path: session.path })
    // A response may get lost after a successful write, including the final one.
    if (offset < session.offset) return result()
    if (session.busy || session.path) return res.sendStatus(409)
    if (active >= 6) return res.sendStatus(429)
    active++
    session.busy = true
    try {
      await new Promise((resolve, reject) => readChunk(req, res, err => err ? reject(err) : resolve()))
      if (!Buffer.isBuffer(req.body) || req.body.length !== Math.min(chunkSize, session.size - offset)) {
        return res.status(400).json({ error: 'Incorrect chunk length.' })
      }
      try {
        await appendFile(session.temp, req.body, { mode: 0o600 })
        session.offset += req.body.length
        session.until = Date.now() + 1800_000
        if (session.offset === session.size) {
          if (!await validate(session.temp, session.format)) {
            await discard(session)
            return res.status(415).json({ error: 'Could not read that file. Try another image or video.' })
          }
          const name = randomBytes(24).toString('hex') + '.' + session.format[0]
          await rename(session.temp, join(files, name))
          session.path = '/media/' + name
          used += session.size
          pending -= session.size
        }
      } catch (error) {
        await discard(session)
        throw error
      }
      result()
    } finally {
      session.busy = false
      active--
    }
  })
  app.use('/media', express.static(files, { index: false, redirect: false, cacheControl: false,
    setHeaders(res) {
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    }
  }))
}
