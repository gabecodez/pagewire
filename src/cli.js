import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { parseRoutes, crawl, sample } from './agent.js'
import { createAPI } from './server.js'

const args = process.argv.slice(2)
const login = args[0] === 'login'
const config = await readFile('pagewire.json', 'utf8').catch((error) => {
  if (error.code !== 'ENOENT') throw error
  return '{}'
})
const routes = parseRoutes(JSON.parse(config))
const selected = routes.get(args[1])
if (
  args.length &&
  (!login || args.length !== 2 || !selected || selected === sample)
) {
  throw Error('Use npm start or npm run login -- <configured-route>')
}
const token = process.env.PAGEWIRE_TOKEN || randomBytes(24).toString('hex')
if (token.length < 24 || !/^[!-~]+$/.test(token))
  throw Error(
    'Use a token of at least 24 printable ASCII characters without spaces',
  )
const port = Number(process.env.PORT || 4317)
const host = '127.0.0.1'
const browser = await chromium.launch({ headless: !login })
const options = { acceptDownloads: false, serviceWorkers: 'block' }
try {
  let session
  if (login) {
    session = await browser.newContext(options)
    const page = await session.newPage()
    await page.goto(selected.url, { waitUntil: 'domcontentloaded' })
    const input = createInterface({
      input: process.stdin,
      output: process.stdout,
    })
    try {
      await input.question(
        'Sign in through Chromium and return to your site. Press Enter here to start. ',
      )
    } finally {
      input.close()
    }
    if (new URL(page.url()).origin !== new URL(selected.url).origin)
      throw Error('Return to the configured site before starting')
  }
  const server = createAPI({
    routes,
    token,
    read: async (route) => {
      if (route === selected) return crawl(session, route)
      const context = await browser.newContext(options)
      try {
        return await crawl(context, route)
      } finally {
        await context.close()
      }
    },
  })
  server.listen(port, host)
  await once(server, 'listening')
  const endpoint = 'http://' + host + ':' + server.address().port + '/v1/'
  const auth = process.env.PAGEWIRE_TOKEN
    ? '"Authorization: Bearer $PAGEWIRE_TOKEN"'
    : "'Authorization: Bearer " + token + "'"
  console.log(
    'Pagewire ready. Keep your token private.\nRoutes: ' +
      [...routes.keys()].join(', '),
  )
  console.log('curl -H ' + auth + ' ' + endpoint + (args[1] || 'stations'))
  browser.once('disconnected', () => server.close())
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => server.close())
  await once(server, 'close')
} finally {
  await browser.close()
}
