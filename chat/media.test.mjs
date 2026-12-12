import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, readdir, writeFile, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import express from 'express'
import { installMedia } from './media.mjs'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg==', 'base64')
const chunk = 8 * 1024 ** 2
const max = 500 * 1024 ** 2

async function fixture(t, capacity) {
  const root = await mkdtemp(join(tmpdir(), 'bss-upload-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  async function listen() {
    const app = express()
    app.use(express.json())
    await installMedia(app, root, capacity)
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const url = 'http://127.0.0.1:' + server.address().port
    const request = (path, options) => fetch(url + path, options)
    const start = (size, type = 'image/png') => request('/api/uploads', {
      method: 'POST', body: JSON.stringify({ size, type }), headers: { 'Content-Type': 'application/json' }
    })
    const put = (id, offset, body) => request('/api/uploads/' + id + '/' + offset, {
      method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream' }
    })
    return { request, start, put, server }
  }
  return { ...await listen(), listen, root }
}

test('reserves capacity before accepting bytes and releases it on cancellation', async t => {
  const { start, request } = await fixture(t, max)
  assert.equal((await start(max + 1)).status, 413)
  assert.equal((await start(10, 'image/svg+xml')).status, 415)
  const { id, chunkSize } = await (await start(max, 'video/mp4')).json()
  assert.equal(chunkSize, chunk)
  assert.equal((await start(1)).status, 507)
  assert.equal((await request('/api/uploads/' + id, { method: 'DELETE' })).status, 204)
  assert.equal((await start(max)).status, 201)
})

test('rejects bad offsets, wrong lengths and disguised files', async t => {
  const { start, put } = await fixture(t, 10)
  const { id } = await (await start(10)).json()
  assert.equal((await put(id, 1, Buffer.alloc(9))).status, 409)
  assert.equal((await put(id, 0, Buffer.alloc(9))).status, 400)
  assert.equal((await put(id, 0, Buffer.from('not an img'))).status, 415)
  assert.equal((await start(10)).status, 201)
})

test('chunk retries never duplicate bytes, range reads work, and restarts retain quota', async t => {
  const { root, start, put, request, listen, server } = await fixture(t, chunk + 10)
  const { id } = await (await start(chunk + 10)).json()
  const first = Buffer.alloc(chunk)
  png.copy(first)
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await put(id, 0, first)).json(), { offset: chunk })
  const result = await (await put(id, chunk, Buffer.alloc(10))).json()
  assert.match(result.path, /^\/media\/[0-9a-f]{48}\.png$/)
  assert.deepEqual(await (await put(id, chunk, Buffer.alloc(10))).json(), result)
  const response = await request(result.path, { headers: { range: 'bytes=0-7' } })
  assert.equal(response.status, 206)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png.subarray(0, 8))
  server.close()
  const after = await listen()
  assert.equal((await after.start(1)).status, 507)
  after.server.close()
  const path = join(root, 'files', result.path.split('/').pop())
  await utimes(path, new Date(0), new Date(0))
  await writeFile(join(root, 'a'.repeat(48) + '.part'), 'interrupted')
  assert.equal((await (await listen()).start(chunk + 10)).status, 201)
  assert.deepEqual(await readdir(root), ['files'])
})
