// Runs inside the rendered page, both in the playground and via Playwright.
export function readRows({ row, fields, next }) {
  const visible = (el) =>
    el?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  const items = Array.from(document.querySelectorAll(row))
    .filter(visible)
    .slice(0, 100)
  const data = items.map((item) =>
    Object.fromEntries(
      Object.entries(fields).map(([key, selector]) => {
        const element = item.querySelector(selector)
        return [
          key,
          visible(element) ? element.innerText.trim().slice(0, 4096) : null,
        ]
      }),
    ),
  )
  const link = next && document.querySelector(next)
  return { data, nextURL: visible(link) ? link.href : null }
}
