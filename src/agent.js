import { setTimeout as delay } from 'node:timers/promises'
import { readRows } from '../docs/read.js'

export const sample = {
  url: new URL('../docs/index.html', import.meta.url).href,
  row: '.station',
  fields: { name: '.name', elevation: '.elevation', status: '.signal' },
  pages: 1,
}

const selector = (value) => typeof value === 'string' && value.trim().length > 0
export function parseRoutes(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw Error('Expected a JSON object')
  const routes = new Map([['stations', sample]])
  for (const [name, route] of Object.entries(config)) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(name) || routes.has(name))
      throw Error('Invalid or reserved route: ' + name)
    const { url, row, fields, next, pages = 1 } = route
    const target = new URL(url)
    if (target.protocol !== 'https:' || target.username || target.password)
      throw Error('Use HTTPS without credentials')
    if (
      !selector(row) ||
      !fields ||
      typeof fields !== 'object' ||
      Array.isArray(fields) ||
      !Object.keys(fields).length ||
      Object.keys(fields).length > 20 ||
      !Object.values(fields).every(selector)
    ) {
      throw Error('Specify a row and 1–20 field selectors for ' + name)
    }
    if (
      !Number.isInteger(pages) ||
      pages < 1 ||
      pages > 5 ||
      (pages > 1 && !selector(next))
    ) {
      throw Error('Specify 1–5 pages and a next selector for pagination')
    }
    routes.set(name, {
      url: target.href,
      row,
      fields,
      pages,
      next: pages > 1 ? next : undefined,
    })
  }
  return routes
}

function allowed(url, route) {
  if (route === sample) return url === sample.url
  const target = new URL(url)
  return (
    target.origin === new URL(route.url).origin &&
    !target.username &&
    !target.password &&
    target.protocol === 'https:'
  )
}

export async function crawl(context, route) {
  const page = await context.newPage()
  const data = []
  const visited = new Set()
  let url = route.url
  try {
    await page.route('**/*', (request) => {
      const req = request.request()
      if (
        req.isNavigationRequest() &&
        req.frame() === page.mainFrame() &&
        !allowed(req.url(), route)
      ) {
        return request.abort()
      }
      return request.fallback()
    })
    while (
      url &&
      visited.size < route.pages &&
      !visited.has(url) &&
      data.length < 100
    ) {
      if (!allowed(url, route)) break
      if (visited.size) await delay(1500)
      visited.add(url)
      const response = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: 20000,
      })
      if (response && !response.ok())
        throw Error('Page returned HTTP ' + response.status())
      await page.waitForFunction(
        (css) =>
          [...document.querySelectorAll(css)].some((el) =>
            el.checkVisibility({
              checkVisibilityCSS: true,
              checkOpacity: true,
            }),
          ),
        route.row,
        { timeout: 10000 },
      )
      if (!allowed(page.url(), route)) throw Error('Unexpected destination')
      const { data: rows, nextURL } = await page.evaluate(readRows, route)
      if (
        !rows.length ||
        !rows.some((row) => Object.values(row).some((value) => value !== null))
      ) {
        throw Error('No readable fields')
      }
      data.push(...rows.slice(0, 100 - data.length))
      url = nextURL
    }
    return { data }
  } finally {
    await page.close()
  }
}
