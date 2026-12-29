import { lazy, Suspense, useState } from 'react'
import { ArrowRight, ArrowUpRight, ChevronDown, Globe, MessageCircle, PanelsTopLeft, QrCode, TextCursorInput } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Button, Spinner } from '../../components/ui/controls'

const EnquiryForm = lazy(() => import('./EnquiryForm').then(({ EnquiryForm }) => ({ default: EnquiryForm })))

const offerings = [
  { icon: QrCode, title: 'One permanent QR code', text: 'Print it on a table sign, a receipt or a counter card. Keep the same code when your logo or review link changes.' },
  { icon: TextCursorInput, title: 'Optional writing prompts', text: 'Help people recall details about a visit with questions grouped by topic. Customers choose what they want to say.' },
  { icon: Globe, title: 'Language choices', text: 'Offer feedback prompts in English, Hindi and Hinglish. Customers can write in the language they prefer.' },
]

const questions = [
  ['Do customers need an account?', 'Anyone can open the QR page without a CCRS account. Google may ask them to sign in before posting a review.'],
  ['Can someone skip the prompts?', 'Yes. The Google review link is available on every active page, even when no prompts are available.'],
  ['What happens to a customer’s draft?', 'The draft stays on the page. Customers can copy their own text and decide what to share on Google. CCRS records prompt use separately.'],
  ['Does the service publish reviews?', 'No. Only the customer can submit a review on Google. A scan, copy or click does not confirm publication.'],
]

function Services() {
  return <section className="grid gap-8 py-14 md:py-20">
    <h2 className="text-3xl font-semibold tracking-tight">What your business gets</h2>
    <div className="grid gap-8 md:grid-cols-3">
      {offerings.map(({ icon: Icon, title, text }) => <article key={title} className="border-t border-border pt-6">
        <Icon aria-hidden size={24} strokeWidth={1.6} />
        <h3 className="mt-5 text-lg font-semibold">{title}</h3>
        <p className="mt-2 leading-7 text-zinc-600">{text}</p>
      </article>)}
    </div>
  </section>
}

function About() {
  return <section className="grid gap-6 border-y border-border py-14 md:grid-cols-2">
    <h2 className="text-3xl font-semibold tracking-tight">About CCRS</h2>
    <div className="grid gap-4 leading-7 text-zinc-600">
      <p>Center Client Review System helps businesses invite honest feedback at the point of service. A printed code connects a customer to a page with the business name, logo and Google review link.</p>
      <p>A question can help someone remember a detail. The customer decides whether to share a compliment, describe a problem, or leave without posting.</p>
    </div>
  </section>
}

function Example() {
  return <figure className="grid min-h-80 place-items-center rounded-2xl bg-zinc-100 px-6 py-10 sm:min-h-96">
    <div className="relative w-full max-w-72">
      <div className="absolute inset-0 -rotate-6 rounded-2xl bg-primary" />
      <div className="relative rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="flex items-center justify-between text-xs font-medium tracking-wider uppercase">Example prompt <QrCode size={28} /></div>
        <p className="my-8 text-2xl leading-tight font-medium tracking-tight">What stood out during your visit?</p>
        <div className="space-y-3 border-t border-border pt-5" aria-hidden>
          <div className="h-1.5 rounded-full bg-zinc-200" /><div className="h-1.5 w-3/4 rounded-full bg-zinc-200" />
        </div>
        <figcaption className="mt-6 text-sm text-zinc-600">In your own words.</figcaption>
      </div>
    </div>
  </figure>
}

function WebsitePage({ page, enquire }: { page: 'Home' | 'About' | 'Services'; enquire: () => void }) {
  const home = page === 'Home'
  return <>
    <section className="grid items-center gap-10 py-14 md:grid-cols-2 md:py-20">
      <div>
        <p className="mb-5 text-xs font-semibold tracking-widest text-zinc-600 uppercase">QR-based customer feedback</p>
        <h1 className="text-5xl leading-[1.04] font-semibold tracking-[-0.05em] lg:text-7xl">{home ? 'Feedback in their own words.' : page}</h1>
        <p className="mt-6 max-w-md text-lg leading-8 text-zinc-600">
          {home ? 'Give customers a direct path from a quick scan to your Google review page, with optional prompts to help them get started.'
            : page === 'Services' ? 'From a permanent QR code to a multilingual feedback page, see how customers can share their experience.'
            : 'We believe every customer should have the same opportunity to share their experience, whatever their opinion.'}
        </p>
        <Button className="mt-7" onClick={enquire}>Enquire now <ArrowRight size={16} aria-hidden /></Button>
      </div>
      {home ? <Example /> : <div className="rounded-2xl bg-primary p-9 text-2xl leading-snug text-white">
        <QrCode className="mb-10" size={52} aria-hidden />
        {page === 'About' ? 'A space for honest opinions, from every customer.' : 'One printed code. A page you can keep up to date.'}
      </div>}
    </section>
    {page !== 'About' && <>
      <section className="rounded-2xl bg-primary p-7 text-white md:p-10">
        <h2 className="text-3xl font-semibold tracking-tight">How it works</h2>
        <ol className="mt-8 grid gap-7 md:grid-cols-3">
          {['Scan the code with a phone camera.', 'Choose a topic or go straight to Google.', 'Write and publish a review only if you want to.'].map((text, i) =>
            <li key={text} className="border-t border-zinc-700 pt-4"><span className="mb-2 block text-sm text-zinc-400">0{i + 1}</span>{text}</li>)}
        </ol>
      </section>
      <Services />
    </>}
    {page !== 'Services' && <About />}
    <section className="mx-auto max-w-3xl py-16">
      <h2 className="mb-6 text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
      {questions.map(([question, answer]) => <details className="group border-b border-border" key={question}>
        <summary className="flex cursor-pointer items-center justify-between gap-4 py-5 font-medium">{question}<ChevronDown aria-hidden size={18} className="shrink-0 group-open:rotate-180" /></summary>
        <p className="pb-5 leading-7 text-zinc-600">{answer}</p>
      </details>)}
    </section>
  </>
}

const links = [['/', 'Home'], ['/about', 'About'], ['/services', 'Services']] as const

export default function Website() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const page = links.find(([path]) => path === pathname.toLowerCase().replace(/\/$/, ''))?.[1] ?? 'Home'
  const enquire = () => setOpen(true)
  return <div className="min-h-dvh bg-surface">
    <header className="border-b border-border">
      <div className="mx-auto flex min-h-header max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link className="flex items-center gap-2 font-semibold" to="/"><PanelsTopLeft aria-hidden size={22} /> CCRS</Link>
        <nav aria-label="Website" className="flex gap-3 text-sm sm:gap-8">
          {links.map(([path, label]) => <NavLink key={path} to={path} className="py-2 text-zinc-600 underline-offset-8 hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:underline">{label}</NavLink>)}
        </nav>
        <Button variant="outline" className="hidden sm:inline-flex" onClick={enquire}>Enquire <ArrowUpRight aria-hidden size={16} /></Button>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 sm:px-6"><WebsitePage page={page} enquire={enquire} /></main>
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-5 px-6 pt-8 pb-24">
        <h2 className="font-semibold">Center Client Review System</h2>
        <nav aria-label="Footer" className="flex gap-5 text-sm">{links.map(([path, label]) => <Link key={path} to={path}>{label}</Link>)}</nav>
      </div>
    </footer>
    <Button className="fixed right-5 bottom-5 z-10 shadow-sm" onClick={enquire}><MessageCircle size={16} aria-hidden />Enquire</Button>
    {open && <Suspense fallback={<Spinner label="Loading enquiry form" />}><EnquiryForm close={() => setOpen(false)} /></Suspense>}
  </div>
}
