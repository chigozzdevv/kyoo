import { hydrateRoot } from 'react-dom/client'
import { ReviewDemo } from './review/review-demo'
import { FormPreview } from './sections/standards'

function setupHeader() {
  const header = document.querySelector<HTMLElement>('header.nav')
  const menu = document.getElementById('main-menu')
  const toggle = header?.querySelector<HTMLButtonElement>('.nav__toggle')
  const title = document.getElementById('hero-h')
  if (!header || !menu || !toggle || !title) return

  const destinations = Array.from(menu.querySelectorAll('a')).flatMap((link) => {
    const section = document.getElementById(link.hash.slice(1))
    return section ? [{ link, section }] : []
  })
  const first = header.querySelector('a')
  const last = destinations.at(-1)?.link
  if (!first || !last) return

  // Keep the photo visible until the headline approaches the navigation.
  // The last section can be shorter than the viewport, even with an answer open.
  let current: HTMLAnchorElement | undefined
  const syncHeader = () => {
    const edge = header.offsetHeight + 18
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
    const active = atEnd
      ? last
      : destinations.findLast(({ section }) => section.getBoundingClientRect().top <= edge)?.link
    header.classList.toggle('is-scrolled', title.getBoundingClientRect().top <= edge)
    if (active !== current) {
      current?.removeAttribute('aria-current')
      active?.setAttribute('aria-current', 'location')
      current = active
    }
  }

  syncHeader()
  window.addEventListener('scroll', syncHeader, { passive: true })
  window.addEventListener('resize', syncHeader)
  window.addEventListener('pageshow', syncHeader)
  new ResizeObserver(syncHeader).observe(document.body)

  // system.js manages the toggle, Escape, link selection and the desktop breakpoint.
  const page = document.querySelectorAll<HTMLElement>('main, footer')
  new MutationObserver(() => {
    const open = toggle.getAttribute('aria-expanded') === 'true'
    for (const region of page) region.inert = open
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu')
    if (open) destinations[0].link.focus({ preventScroll: true })
  }).observe(toggle, { attributeFilter: ['aria-expanded'] })

  header.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !header.classList.contains('is-open')) return
    if (event.shiftKey && event.target === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault()
      first.focus()
    }
  })
}

setupHeader()

const preview = document.getElementById('form-preview')
if (preview?.dataset.guides) {
  hydrateRoot(preview, <FormPreview guides={JSON.parse(preview.dataset.guides)} />)
}

const demo = document.getElementById('review-demo')
if (demo) hydrateRoot(demo, <ReviewDemo />)
