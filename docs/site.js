import { readRows } from './read.js'

const hero = document.querySelector('.hero')
const motion = document.querySelector('.motion')
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
function setPaused(paused) {
  hero.classList.toggle('still', paused)
  const label = paused ? 'Play animation' : 'Pause animation'
  motion.title = label
  motion.setAttribute('aria-label', label)
}
setPaused(reduced.matches)
reduced.addEventListener('change', () => setPaused(reduced.matches))
motion.onclick = () => setPaused(!hero.classList.contains('still'))

const menu = document.querySelector('.menu')
const nav = document.querySelector('nav')
function toggleMenu(open) {
  nav.classList.toggle('open', open)
  menu.setAttribute('aria-expanded', String(open))
}
document.addEventListener('click', (event) =>
  toggleMenu(menu.contains(event.target) && !nav.classList.contains('open')),
)
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false)
    menu.focus()
  }
})

const choices = [...document.querySelectorAll('fieldset input')]
const output = document.querySelector('#json')
const selectors = { name: '.name', elevation: '.elevation', status: '.signal' }
function render() {
  const checked = choices.filter((input) => input.checked)
  for (const input of choices)
    input.disabled = input.checked && checked.length === 1
  const fields = Object.fromEntries(
    checked.map((input) => [input.value, selectors[input.value]]),
  )
  const { data } = readRows({ row: '.station', fields })
  output.replaceChildren()
  for (const part of JSON.stringify({ data }, null, 2).split(/("[^"]*")/)) {
    if (part.startsWith('"')) {
      const value = document.createElement('span')
      value.textContent = part
      output.append(value)
    } else output.append(part)
  }
}
choices.forEach((input) => (input.onchange = render))
render()

const toast = document.querySelector('#toast')
let timer
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const code = document.getElementById(button.dataset.copy)
    try {
      await navigator.clipboard.writeText(code.textContent)
      toast.textContent = code === output ? 'JSON copied' : 'Commands copied'
    } catch {
      window.getSelection().selectAllChildren(code)
      toast.textContent = 'Text selected. Copy with Ctrl+C or ⌘C.'
    }
    clearTimeout(timer)
    timer = setTimeout(() => (toast.textContent = ''), 2500)
  }
}
