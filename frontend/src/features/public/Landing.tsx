import { useState, type MouseEventHandler } from 'react'
import { ArrowRight, Bell, ChartColumn, Check, CloudUpload, History, Layers, LayoutDashboard, Lock, LockKeyhole, Paintbrush, Pause, Play, Plus, QrCode, ScanLine, Smartphone, Store, Users, ExternalLink } from 'lucide-react'
import { Button } from '../../components/ui/controls'
import { useLandingMotion } from './useLandingMotion'
import { EnquiryForm } from './EnquiryForm'
import './landing.css'

const features = [
  [QrCode, 'Smart QR Codes', 'Unique, reusable QR codes for every business.'],
  [LayoutDashboard, 'Centralised Dashboard', 'Manage multiple businesses from a single workspace.'],
  [Layers, 'Dynamic Categories', 'Customised customer experience topics for each industry.'],
  [ChartColumn, 'Activity Insights', 'Monitor inventory usage and business activity.'],
  [Bell, 'Smart Notifications', 'Stay informed when your content inventory needs attention.'],
  [Lock, 'Secure Management', 'Controlled administration and isolated business data.'],
] as const

const steps = [
  ['Business Setup', 'We configure your business profile.'],
  ['Get Your QR', 'Receive your unique business QR code.'],
  ['Customer Scans', 'Customers access your branded page.'],
  ['Share Experience', 'Customers can share their genuine experience on Google.'],
]

const industries = [
  ['1517248135467-4c7edcad34c4', 'Restaurants & Cafés', 'Food, ambience and dining experiences.'],
  ['1519494026892-80bbd2d6fd0d', 'Healthcare', 'Patient care, consultation and facilities.'],
  ['1504307651254-35680f356dfd', 'Construction', 'Work quality, safety and project delivery.'],
  ['1566073771259-6a8506099945', 'Hotels & Hospitality', 'Guest experience and hospitality services.'],
  ['1441986300917-64674bd600d8', 'Retail & Showrooms', 'Products, service and shopping experiences.'],
  ['1509062522246-3755977927d7', 'Education', 'Learning, faculty and infrastructure.'],
]

const benefits = [
  [ScanLine, 'Instant QR Access', 'No complicated registration process.'],
  [Smartphone, 'Mobile-First Experience', 'Designed for phones, tablets and desktops.'],
  [Paintbrush, 'Personalised Branding', 'Every business gets its own branded page.'],
  [ExternalLink, 'Direct Google Access', 'A straightforward path to sharing genuine experiences.'],
] as const

const faq = [
  ['What is the Center Client Review System?', 'A centralised platform for managing business profiles, QR-powered customer experiences and content inventory.'],
  ['Can I use this for any type of business?', 'It is designed to adapt to different industries, services and customers.'],
  ['Do customers need to install an application?', 'No. They scan the QR code and open your page in their browser.'],
  ['Will every business receive a unique QR code?', 'Yes, each business gets its own reusable QR code.'],
  ['Can my business information be updated?', 'Yes, business profiles are managed from the central dashboard.'],
  ['Does the platform automatically publish Google reviews?', 'No. Customers choose whether to share their own experience on Google.'],
]

function Code() {
  return <span className="sample-code"><img loading="lazy" width="208" height="208" src="/landing/qr.webp" alt="Sample QR code" /></span>
}

function Dashboard() {
  return <figure tabIndex={0}><img loading="lazy" width="1450" height="960" src="/landing/dashboard.webp" alt="CCRS dashboard showing inventory, alerts and client management" />
    <figcaption>Dashboard preview · Sample data</figcaption></figure>
}

function FeatureDemos() {
  const demos = [
    <div className="scan" key="qr"><Code /><span>Permanent QR code<small>Green House Coffee · Sample</small></span></div>,
    <div className="rows" key="list">{['Green House Coffee', 'Willow Dental', 'Cedar Lodge'].map((name, i) => <div key={name}>
      <span><Store size={14} />{name}</span><img loading="lazy" src="/landing/businesses.webp" width="922" height="206" alt="" style={{ transform: 'translateY(-' + i * 100 / 3 + '%)' }} /></div>)}<small>Sample businesses</small></div>,
    <div className="topics" key="topics"><span>Food · Service</span><span>Care · Facilities</span></div>,
    <div key="bars"><div className="bars">{[32, 68, 46, 88, 57, 74].map(n => <i key={n} style={{ height: n + '%' }} />)}</div><small>Inventory usage · Sample data</small></div>,
    <div className="notice" key="bell"><Bell /><span>Low inventory</span></div>,
    <LockKeyhole key="lock" aria-hidden />,
  ]
  return <div className="tiles">{features.map(([Icon, title, copy], i) =>
    <article tabIndex={0} data-reveal key={title}><h3><Icon className="symbol" />{title}</h3><p>{copy}</p>
      <div className="demo" aria-hidden>{demos[i]}</div>
    </article>)}</div>
}

function Questions() {
  const [active, setActive] = useState<number | null>(null)
  return <section id="faq" className="wrap questions">
    <span className="eyebrow">07 / FAQ</span><h2>Frequently Asked Questions</h2>
    {faq.map(([q, a], i) => <div key={q}>
      <h3><button type="button" aria-expanded={active === i} aria-controls={'answer-' + i}
        onClick={() => setActive(active === i ? null : i)}>{q}<Plus size={20} /></button></h3>
      <div id={'answer-' + i} className="answer" aria-hidden={active !== i}><p>{a}</p></div>
    </div>)}
  </section>
}

export function Landing({ enquire }: { enquire: MouseEventHandler<HTMLButtonElement> }) {
  const root = useLandingMotion()
  const [paused, setPaused] = useState(false)
  const start = <Button className="start" onClick={enquire}>Enquire <ArrowRight size={16} /></Button>
  return <div ref={root} className="landing" data-paused={paused}>
    <section className="wrap split about" data-reveal>
      <Dashboard />
      <div><span className="eyebrow">01 / Simplify your customer experience</span>
        <h2>One Platform. Every Business. <em>Better Connections.</em></h2>
        <p>Manage your business locations, customer engagement and QR-powered review experiences through one centralised platform.</p>
        <ul>{['Centralised management', 'Business-specific QR codes', 'Seamless Google integration'].map(point =>
          <li tabIndex={0} key={point}><Check size={18} />{point}</li>)}</ul>
      </div>
    </section>
    <section id="features" className="tint"><div className="wrap">
      <span className="eyebrow">02 / Features</span><h2>Everything You Need. Nothing You Don’t.</h2>
      <p>Simple tools designed to make customer engagement easier for every business.</p>
      <FeatureDemos />
    </div></section>
    <section id="process" className="wrap">
      <span className="eyebrow">03 / The process</span><h2>From a Simple Scan to a <em>Meaningful Connection.</em></h2>
      <p>An effortless experience for businesses and their customers.</p>
      <ol className="steps">{steps.map(([title, copy], i) => <li tabIndex={0} key={title}>
        <b>0{i + 1}</b><div className="scene" aria-hidden>{[
          <div key="profile" className="profile"><Store /><span>Green House Coffee</span></div>,
          <Code key="qr" />, <div className="mini-phone" key="scan"><Code /></div>,
          <div key="review" className="review">Google<small>Write a review</small><i /></div>,
        ][i]}</div>
        <h3>{title}</h3><p>{copy}</p>
      </li>)}</ol>
    </section>
    <section id="industries" className="tint"><div className="wrap">
      <span className="eyebrow">04 / Industries</span><h2>Built for Every Kind of Business.</h2>
      <p>One flexible platform that adapts to your industry, services and customers.</p>
      <div className="mosaic">{industries.map(([photo, title, text]) =>
        <button key={photo} type="button" data-reveal onClick={enquire} aria-label={'Enquire about ' + title}>
          <img loading="lazy" src={'/landing/' + photo + '.webp'} width="1000" height="840" alt="" />
          <span><strong>{title}</strong>{text}</span><ArrowRight />
        </button>)}</div>
    </div></section>
    <section className="dark management"><div className="wrap">
      <span className="eyebrow">05 / Complete control</span><h2>Multiple Businesses. One Powerful Dashboard.</h2>
      <p>Manage business profiles, QR codes, categories, content inventory and activity history without switching between multiple platforms.</p>
      <ul><li tabIndex={0}><Users />Multi-client management</li><li tabIndex={0}><CloudUpload />Structured content imports</li><li tabIndex={0}><ChartColumn />Inventory analytics</li><li tabIndex={0}><History />Complete activity history</li></ul>
      <div className="showcase" data-loop><Dashboard />
        <div><span><Layers />Inventory available</span></div><div><span><Code />QR preview</span></div><div><span><Check />Client active</span></div>
      </div>{start}
    </div></section>
    <section className="wrap split experience" data-loop>
      <div className="device"><div className="phone" aria-hidden>
        <img loading="lazy" width="390" height="820" src="/landing/phone.webp" alt="" />
        <div className="camera"><Code /></div><i />
      </div><small>Customer page · Sample business</small>
        <button type="button" className="pause" aria-label={paused ? 'Play demo' : 'Pause demo'}
          onClick={() => setPaused(!paused)}>{paused ? <Play aria-hidden /> : <Pause aria-hidden />}</button>
      </div>
      <div><span className="eyebrow">06 / Designed for simplicity</span>
        <h2>Less Friction. More Meaningful Experiences.</h2>
        <p>Give your customers a simple, accessible way to connect with your business.</p>
        <ul>{benefits.map(([Icon, title, text]) => <li tabIndex={0} key={title}><Icon /><div><h3>{title}</h3><p>{text}</p></div></li>)}</ul>
      </div>
    </section>
    <Questions />
    <section id="enquiry" className="wrap" aria-labelledby="enquiry-heading">
      <div className="enquiry-panel">
        <div className="enquiry-intro">
          <h2 id="enquiry-heading">Ready to Transform Your Customer Experience?</h2>
          <p>Let's build a simpler, smarter customer engagement experience for your business.</p>
          <small>Powered by DigiRank360</small>
        </div>
        <div className="enquiry-inline"><EnquiryForm /></div>
      </div>
    </section>
  </div>
}
