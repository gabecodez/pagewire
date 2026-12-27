import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { parseRoutes, crawl, sample } from '../src/agent.js'
import { createAPI } from '../src/server.js'

const route = {
  url: 'https://demo.invalid/one',
  row: '.row',
  fields: { title: 'h2', detail: 'p' },
  next: 'a[rel=next]',
  pages: 3,
}

test('configuration rejects unbounded crawls, credentials and local files', () => {
  for (const overrides of [
    { pages: 6 },
    { pages: -1 },
    { next: '' },
    { fields: {} },
    { row: '' },
    { url: 'https://user:secret@demo.invalid' },
    { url: 'file:///etc/hosts' },
    { url: 'http://demo.invalid' },
  ]) {
    assert.throws(() => parseRoutes({ feed: { ...route, ...overrides } }))
  }
  assert.throws(() => parseRoutes({ stations: route }))
})

test('the bundled station directory works offline', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({ offline: true })
  assert.deepEqual((await crawl(context, sample)).data, [
    { name: 'Pine Ridge', elevation: '1,842 m', status: 'Online' },
    { name: 'Lake Echo', elevation: '906 m', status: 'Offline' },
  ])
})

test('reads a rendered, signed-in fixture across pages, omitting hidden rows and stopping at another origin', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext()
  await context.addCookies([
    { url: route.url, name: 'fixture', value: 'signed-in' },
  ])
  const visits = []
  await context.route('**/*', async (req) => {
    const url = new URL(req.request().url())
    visits.push(url.pathname)
    const next =
      url.pathname === '/one' ? '/two' : 'https://elsewhere.invalid/three'
    await req.fulfill({
      contentType: 'text/html',
      body: `
      <div class="row" hidden><h2>hidden</h2></div>
      <a rel="next" href="${next}">Next</a>
      <script>if (document.cookie.includes("fixture=signed-in")) setTimeout(() => {
        document.body.insertAdjacentHTML("beforeend", '<div class="row"><h2>${url.pathname}</h2><p hidden>hidden</p></div>')
      }, 50)</script>`,
    })
  })
  const result = await crawl(context, parseRoutes({ feed: route }).get('feed'))
  assert.deepEqual(visits, ['/one', '/two'])
  assert.deepEqual(result.data, [
    { title: '/one', detail: null },
    { title: '/two', detail: null },
  ])
  assert.equal(context.pages().length, 0)
})

test('HTTP API requires local authenticated reads, merges concurrent requests and caches results', async (t) => {
  let count = 0
  const server = createAPI({
    routes: parseRoutes({ feed: route }),
    token: 'test-token',
    read: async (source) => {
      count++
      if (source === sample) throw Error('private detail')
      await new Promise((resolve) => setTimeout(resolve, 40))
      return { data: [{ title: 'First' }] }
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/v1'
  const headers = { Authorization: 'Bearer test-token' }
  const get = (path) => fetch(base + path, { headers })
  assert.equal((await fetch(base)).status, 401)
  assert.equal(
    (
      await fetch(base, {
        headers: { ...headers, Origin: 'https://demo.invalid' },
      })
    ).status,
    403,
  )
  assert.equal((await fetch(base, { headers, method: 'POST' })).status, 405)
  assert.equal((await get('/feed?url=foo')).status, 404)
  assert.deepEqual((await (await get('')).json()).routes, ['stations', 'feed'])
  const [first, second] = await Promise.all([get('/feed'), get('/feed')])
  assert.deepEqual(await first.json(), await second.json())
  assert.equal((await get('/feed')).status, 200)
  assert.equal(count, 1)
  const error = await get('/stations')
  assert.equal(error.status, 502)
  assert.doesNotMatch(await error.text(), /private detail/)
})
