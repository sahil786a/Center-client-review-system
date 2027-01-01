import { Hero } from './Hero'
import { Landing } from './Landing'
import { Brand } from '../../components/Brand'
import { useEffect, useRef, useState, type MouseEventHandler } from 'react'
import { ArrowRight, ArrowUpRight, ChevronDown, Globe, Menu, MessageCircle, X, QrCode, TextCursorInput } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { Button } from '../../components/ui/controls'
import { EnquiryDialog } from './EnquiryForm'

const offerings = [
  { icon: QrCode, title: 'One permanent QR code', text: 'Print it on a table sign, a receipt or a counter card. Keep the same code when your logo or review link changes.' },
  { icon: TextCursorInput, title: 'Optional writing prompts', text: 'Help people recall details about a visit with questions grouped by topic. Customers choose what they want to say.' },
  { icon: Globe, title: 'Language choices', text: 'Offer feedback prompts in English, Hindi and Hinglish. Customers can write in the language they prefer.' },
]

const questions = [
  ['Do customers need an account?', 'Anyone can open the QR page without a CCRS account. Google may ask them to sign in before posting a review.'],
  ['Can someone skip the prompts?', 'Yes. The Google review link is available on every active page, even when no prompts are available.'],
  ['What happens when someone selects a prompt?', 'The page tries to copy the question for reference and opens Google. Customers write their own feedback. CCRS tracks prompt use separately.'],
  ['Does the service publish reviews?', 'No. Only the customer can submit a review on Google. A scan, copy or click does not confirm publication.'],
]

function Services() {
  return <section className="grid gap-8 py-14 md:py-20">
    <h2 className="text-xl font-semibold tracking-tight">What your business gets</h2>
    <div className="grid gap-4 md:grid-cols-3">
      {offerings.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-xl border border-border bg-surface p-5 transition-shadow">
        <Icon aria-hidden size={24} strokeWidth={1.6} />
        <h3 className="mt-5 text-base font-semibold">{title}</h3>
        <p className="mt-2 leading-7 text-zinc-600">{text}</p>
      </article>)}
    </div>
  </section>
}

function About() {
  return <section className="grid gap-6 border-y border-border py-14 md:grid-cols-2">
    <h2 className="text-xl font-semibold tracking-tight">About CCRS</h2>
    <div className="grid gap-4 leading-7 text-zinc-600">
      <p>Center Client Review System helps businesses invite honest feedback at the point of service. A printed code connects a customer to a page with the business name, logo and Google review link.</p>
      <p>A question can help someone remember a detail. The customer decides whether to share a compliment, describe a problem, or leave without posting.</p>
    </div>
  </section>
}

export function WebsitePage({ page }: { page: 'Home' | 'About' | 'Services' }) {
  const enquire = useOutletContext<MouseEventHandler<HTMLButtonElement>>()
  if (page === 'Home') return <><Hero enquire={enquire} /><Landing enquire={enquire} /></>
  return <>
    <section className="grid items-center gap-10 py-14 md:grid-cols-2 md:py-20">
      <div>
        <p className="mb-5 text-xs font-semibold tracking-widest text-zinc-600 uppercase">QR-based customer feedback</p>
        <h1 className="max-w-md text-[30px] leading-tight font-semibold tracking-tight">{page}</h1>
        <p className="mt-6 max-w-md text-base leading-7 text-zinc-600">
          {page === 'Services' ? 'From a permanent QR code to a multilingual feedback page, see how customers can share their experience.'
            : 'We believe every customer should have the same opportunity to share their experience, whatever their opinion.'}
        </p>
        <Button className="mt-7" onClick={enquire}>Enquire now <ArrowRight size={16} aria-hidden /></Button>
      </div>
      <div className="rounded-xl border border-border bg-background p-8 text-xl leading-snug">
        <QrCode className="mb-10" size={52} aria-hidden />
        {page === 'About' ? 'A space for honest opinions, from every customer.' : 'One printed code. A page you can keep up to date.'}
      </div>
    </section>
    {page !== 'About' && <>
      <section className="rounded-xl border border-border bg-background p-6 md:p-8">
        <h2 className="text-xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-8 grid gap-7 md:grid-cols-3">
          {['Scan the code with a phone camera.', 'Choose a topic or go straight to Google.', 'Write and publish a review only if you want to.'].map((text, i) =>
            <li key={text} className="border-t border-border pt-4"><span className="mb-2 block text-sm text-secondary">0{i + 1}</span>{text}</li>)}
        </ol>
      </section>
      <Services />
    </>}
    {page !== 'Services' && <About />}
    <section className="mx-auto max-w-3xl py-16">
      <h2 className="mb-6 text-xl font-semibold tracking-tight">Frequently asked questions</h2>
      {questions.map(([question, answer]) => <details className="group border-b border-border" key={question}>
        <summary className="flex cursor-pointer items-center justify-between gap-4 py-5 font-medium">{question}<ChevronDown aria-hidden size={18} className="shrink-0 group-open:rotate-180" /></summary>
        <p className="pb-5 leading-7 text-zinc-600">{answer}</p>
      </details>)}
    </section>
  </>
}

const links = [['/', 'Home'], ['/about', 'About'], ['/services', 'Services']] as const

function WebsiteHeader({ enquire }: { enquire: MouseEventHandler<HTMLButtonElement> }) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const close = () => setExpanded(false)
  return <header className="sticky top-0 z-10 border-b border-border bg-white" onKeyDown={event => {
    if (expanded && event.key === 'Escape') {
      close()
      toggle.current?.focus()
    }
  }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}>
    <div className="mx-auto flex min-h-header max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <Link className="flex items-center gap-2 font-semibold" to="/" onClick={close}><Brand /></Link>
      <Button ref={toggle} className="menu-toggle" variant="ghost" aria-label="Navigation menu"
        aria-expanded={expanded} aria-controls="site-links" onClick={() => setExpanded(!expanded)}>
        {expanded ? <X size={20} /> : <Menu size={20} />}
      </Button>
      <nav id="site-links" aria-label="Website" data-expanded={expanded} className="flex gap-3 text-sm sm:gap-8">
        {links.map(([path, label]) => <NavLink key={path} to={path} onClick={close}
          className="py-3 text-zinc-600 underline-offset-8 hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:underline">{label}</NavLink>)}
      </nav>
      <Button variant="outline" className="header-enquire" onClick={event => { close(); enquire(event) }}>
        Enquire <ArrowUpRight aria-hidden size={16} />
      </Button>
    </div>
  </header>
}

export default function Website() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const page = links.find(([path]) => path === pathname.toLowerCase().replace(/\/$/, ''))?.[1] ?? 'Home'
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    const content = main.current
    if (!window.IntersectionObserver || !content) return
    const inline = content.querySelector('#enquiry')
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === inline) {
          content.classList.toggle('enquiry-visible', entry.isIntersecting)
          continue
        }
        if (!entry.isIntersecting) continue
        entry.target.classList.add('visible')
        observer.unobserve(entry.target)
      }
    })
    if (inline) observer.observe(inline)
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      content.querySelectorAll(':scope > section').forEach(section => observer.observe(section))
    }
    return () => {
      observer.disconnect()
      content.classList.remove('enquiry-visible')
    }
  }, [page])
  const enquire: MouseEventHandler<HTMLButtonElement> = event => {
    event.currentTarget.focus({ preventScroll: true })
    setOpen(true)
  }
  return <div className={page === 'Home' ? 'marketing-site home-site min-h-dvh bg-surface' : 'marketing-site min-h-dvh bg-surface'}>
    <WebsiteHeader enquire={enquire} />
    <main ref={main} className={page === 'Home' ? 'marketing home-page' : 'marketing inner-page'}><Outlet context={enquire} /></main>
    <footer className="relative border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-5 px-6 pt-8 pb-24">
        <h2 className="font-semibold">Center Client Review System</h2>
        <nav aria-label="Footer" className="flex gap-5 text-sm">{links.map(([path, label]) => <Link key={path} to={path}>{label}</Link>)}</nav>
      </div>
      <Button className="floating-enquire fixed right-5 bottom-5 z-10 shadow-sm" onClick={enquire}><MessageCircle size={16} aria-hidden />Enquire</Button>
    </footer>
    <EnquiryDialog open={open} close={() => setOpen(false)} />
  </div>
}
