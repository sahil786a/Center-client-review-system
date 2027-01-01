import { useEffect, useRef } from 'react'

export function useLandingMotion() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = root.current
    if (!host || !window.IntersectionObserver || !window.matchMedia) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const timeline = host.querySelector<HTMLElement>('.steps')
    const showcase = host.querySelector<HTMLElement>('.showcase')
    const steps = timeline?.querySelectorAll('li')
    const clamp = (n: number) => Math.max(0, Math.min(1, n))
    let frame = 0
    function update() {
      frame = 0
      if (!host || !timeline || !showcase || !steps) return
      if (reduced.matches) {
        host.classList.remove('moving')
        return
      }
      const path = timeline.getBoundingClientRect()
      const demo = showcase.getBoundingClientRect()
      const vertical = window.innerWidth < 1024
      const progress = vertical
        ? clamp((innerHeight * .68 - path.top) / (path.height * .75))
        : clamp((innerHeight * .88 - path.top) / (innerHeight * .45))
      const scale = clamp((innerHeight - demo.top) / Math.min(demo.height * .65, innerHeight * .55))
      host.classList.add('moving')
      timeline.style.setProperty('--progress', String(progress))
      steps.forEach((step, i) => {
        const current = progress >= i / 3 && progress > 0
        step.classList.toggle('lit', current)
        if (current) step.classList.add('reached')
      })
      showcase.style.setProperty('--scale', String(.94 + scale * .06))
      if (scale === 1) showcase.classList.add('arrived')
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target.closest('[data-loop]')) {
          entry.target.closest('[data-loop]')?.classList.toggle('playing', entry.isIntersecting)
        } else if (entry.isIntersecting) {
          entry.target.classList.add('seen')
          observer.unobserve(entry.target)
        }
      }
      schedule()
    })
    host.querySelectorAll('[data-reveal], .phone, .showcase').forEach(node => observer.observe(node))
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    reduced.addEventListener('change', schedule)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      reduced.removeEventListener('change', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])
  return root
}
