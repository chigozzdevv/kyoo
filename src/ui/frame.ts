// A host can keep a minimum iframe width even on a phone. Size Kyoo's existing
// container queries to the exposed area, without reading the parent document.
export function visibleFrame(width: number, left: number, exposed: number) {
  const offset = Math.max(0, Math.floor(left))
  const space = Math.floor(Math.min(width - offset, exposed))
  if (!Number.isFinite(space) || space < 220 || width - space < 3) return
  return { offset, space }
}

export function fitFrame() {
  if (window === window.parent || typeof IntersectionObserver === 'undefined') return
  const root = document.documentElement
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      const { boundingClientRect: bounds, intersectionRect: area } = entry
      const size = visibleFrame(bounds.width, area.left - bounds.left, area.width)
      const style = document.body.style
      if (size) {
        style.setProperty('--ky-frame-width', size.space + 'px')
        style.setProperty('--ky-frame-left', size.offset + 'px')
      } else {
        style.removeProperty('--ky-frame-width')
        style.removeProperty('--ky-frame-left')
      }
    },
    { threshold: Array.from({ length: 201 }, (_, i) => i / 200) },
  )
  // The document's width stays independent of the fitted workspace width.
  observer.observe(root)
  return () => observer.disconnect()
}
