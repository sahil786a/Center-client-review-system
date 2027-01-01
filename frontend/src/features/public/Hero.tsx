import { useEffect, useRef, useState, type MouseEventHandler } from 'react'
import { ArrowRight, Coffee, Pause, Play } from 'lucide-react'
import { Button } from '../../components/ui/controls'
import './hero.css'

function ScanDemo() {
  const [paused, setPaused] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = stage.current
    if (!node || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      node.classList.toggle('offscreen', !entry.isIntersecting)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <figure className="scan-demo" data-paused={paused}>
    <div ref={stage} className="hero-stage" aria-hidden="true">
      <div className="qr-stand">
        <Coffee />
        <strong>Green House Coffee</strong>
        <span>Scan to share your experience</span>
        <div className="stand-code">
          <img src="/landing/qr.webp" width="208" height="208" alt="" />
        </div>
      </div>
      <div className="hero-phone">
        <div className="hero-screen">
          <img src="/landing/phone.webp" width="390" height="820" alt="" />
          <div className="hero-prompts">
            <strong>Optional prompts</strong>
            {['Service', 'Food', 'Ambience'].map(topic => <span key={topic}>{topic}</span>)}
          </div>
          <div className="hero-google" aria-hidden="true" />
        </div>
      </div>
    </div>
    <figcaption>
      <span>Green House Coffee · Sample business</span>
      <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play QR demo' : 'Pause QR demo'}>
        {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
      </button>
    </figcaption>
  </figure>
}

export function Hero({ enquire }: { enquire: MouseEventHandler<HTMLButtonElement> }) {
  return <section className="site-hero">
    <div>
      <h1>One scan. Their experience, <span>in their words.</span></h1>
      <p>Give every customer a simple path from your QR code to your Google review page, with optional prompts to help them get started.</p>
      <div className="hero-actions">
        <Button className="start" onClick={enquire}>Get Started <ArrowRight size={16} aria-hidden /></Button>
        <a href="#process">See how it works</a>
      </div>
    </div>
    <ScanDemo />
  </section>
}
