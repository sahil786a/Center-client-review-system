import { googleReviewUrl } from '../reviewLink'
import { useRef, useState } from 'react'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Check, Copy, ExternalLink, Languages, LayoutGrid, MessageSquareText, Store } from 'lucide-react'
import { resolveCategoryIcon } from '../categoryIcon'
import { useParams } from 'react-router-dom'
import { z } from 'zod'
import { api } from '../../api/client'
import { Button, Select, Spinner } from '../../components/ui/controls'
import { ErrorState } from '../../components/ui/display'

const profileSchema = z.object({
  businessName: z.string(), logoUrl: z.string().nullable(), googleReviewUrl,
  availability: z.enum(['AVAILABLE', 'DIRECT_ONLY']),
})
const categorySchema = z.object({
  categories: z.array(z.object({ categoryId: z.string(), name: z.string(), available: z.boolean() })),
})
const selectionSchema = z.object({
  googleReviewUrl,
  hasMore: z.boolean().optional(),
  prompts: z.array(z.object({
    promptId: z.uuidv4(), language: z.enum(['english', 'hindi', 'hinglish']),
    text: z.string(), usageToken: z.string().min(1).max(8192),
  })).max(5),
})
type Prompt = z.infer<typeof selectionSchema>['prompts'][number]
const options = { gcTime: 0, retry: false, networkMode: 'always' } as const

function categoryLabel(name: string) {
  return /[_-]/.test(name) || name === name.toLowerCase()
    ? name.replace(/[_-]+/g, ' ').replace(/(^| )\p{L}/gu, part => part.toUpperCase()) : name
}

const surface = 'rounded-xl border border-border bg-surface'
const interactive = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:transition motion-safe:duration-150 motion-safe:enabled:active:scale-[0.99]'

function status(error: unknown) {
  return error && typeof error === 'object' && 'status' in error ? error.status : undefined
}
function unavailable(error: unknown) {
  const code = status(error)
  if (code === 404) return 'This feedback page is no longer available.'
  if (code === 503) return 'This business has paused its feedback page.'
}

function FeedbackPage({ publicId }: { publicId: string }) {
  const path = '/public/clients/' + publicId
  const [language, setLanguage] = useState('')
  const [category, setCategory] = useState('')
  const [message, setMessage] = useState('')
  const [processing, setProcessing] = useState('')
  const busy = !!processing
  const [consumed, setConsumed] = useState('')
  const [brokenLogo, setBrokenLogo] = useState(false)
  const locked = useRef(false)
  const profile = useQuery({
    ...options, queryKey: ['public', publicId],
    queryFn: async () => profileSchema.parse((await api.get(path)).data),
  })
  const business = profile.data
  const categories = useQuery({
    ...options, queryKey: ['public', publicId, 'categories', language],
    enabled: !!business, placeholderData: keepPreviousData,
    queryFn: async () => categorySchema.parse((await api.get(path + '/categories', {
      params: language ? { language } : {},
    })).data).categories,
  })
  const topic = categories.data?.find(item => item.categoryId === category)
  const available = topic?.available && !categories.isPlaceholderData
  const selection = useInfiniteQuery({
    ...options, queryKey: ['public', publicId, 'prompts', category, language],
    enabled: !!category && !!available, refetchOnWindowFocus: false, refetchOnReconnect: false,
    initialPageParam: 1,
    getNextPageParam: (last: z.infer<typeof selectionSchema>, pages) => last.hasMore ? pages.length + 1 : undefined,
    queryFn: async ({ pageParam }) => selectionSchema.parse((await api.get(path + '/prompts', {
      params: { category, page: pageParam, language: language || undefined },
    })).data),
  })
  const prompts = selection.data?.pages.flatMap(page => page.prompts)
    .filter(prompt => prompt.promptId !== consumed) ?? []
  const usage = useMutation({
    ...options,
    mutationFn: async ({ promptId, usageToken }: Prompt) => {
      await api.post(path + '/prompts/' + promptId + '/use', { usageToken })
    },
  })

  function discard() {
    setCategory('')
    setMessage('')
    usage.reset()
  }

  async function copyAndOpen(prompt: Prompt) {
    if (locked.current || !business) return
    locked.current = true
    setProcessing(prompt.promptId)
    setMessage('')
    let copied = false
    try {
      await navigator.clipboard.writeText(prompt.text)
      copied = true
      await usage.mutateAsync(prompt)
      setConsumed(prompt.promptId)
      setMessage('Copied. Opening Google…')
      window.location.assign(business.googleReviewUrl)
    } catch (error) {
      const code = status(error)
      if (!copied) {
        setMessage('Clipboard unavailable. Allow clipboard access and retry.')
      } else if (code === 403 || code === 409) {
        setMessage('Question copied for reference. That prompt expired or was already used.')
        await selection.refetch()
      } else if (!unavailable(error)) {
        setMessage(code === 429 ? 'Copied. Please wait before trying again.' : 'Copied, but prompt use could not be confirmed. You can open Google directly.')
      }
    } finally {
      locked.current = false
      setProcessing('')
    }
  }

  const blocked = unavailable(profile.error) || unavailable(categories.error) || unavailable(selection.error) || unavailable(usage.error)
  if (status(profile.error) === 400) return <ErrorState title="This QR link is invalid." />
  if (blocked) return <ErrorState title={blocked} />
  if (profile.isError) return <ErrorState title={status(profile.error) === 429 ? 'Too many requests. Please wait.' : 'Unable to load this page'}
    action={<Button className="min-h-11" onClick={() => void profile.refetch()}>Retry</Button>} />
  if (!business) return <Spinner label="Loading business" />
  const logo = business.logoUrl?.startsWith('/api/v1/assets/logos/') && new URL(business.logoUrl, api.defaults.baseURL).href
  const topics = categories.data ?? []
  const hasTopics = topics.some(item => item.available)
  return <>
    <header className={surface + ' grid items-center gap-4 p-4 sm:p-6 lg:grid-cols-[1fr_auto] lg:gap-8 lg:p-7'}>
      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-background sm:size-20 lg:size-24">
          {logo && !brokenLogo
            ? <img className="size-full object-contain" alt="" crossOrigin="anonymous"
              referrerPolicy="no-referrer" src={logo} onError={() => setBrokenLogo(true)} />
            : <Store aria-hidden size={32} strokeWidth={1.5} />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[.14em] text-zinc-600 uppercase">Customer feedback</p>
          <h1 className="mt-1 text-[22px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{business.businessName}</h1>
          <p className="mt-1 text-sm text-zinc-600">Share your experience in your own words on Google.</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row lg:gap-3">
        {topics.length > 0 && <label className="relative min-w-0 flex-1 lg:w-44">
          <Languages className="pointer-events-none absolute z-[1] top-3.5 left-3" size={16} aria-hidden />
          <span className="sr-only">Prompt language</span>
          <Select className="[&>select]:min-h-11 [&>select]:rounded-xl [&>select]:pl-9 text-sm" value={language} disabled={busy} onChange={event => {
            discard()
            setLanguage(event.target.value)
          }}>
            <option value="">All languages</option>
            <option value="english">English</option><option value="hindi">Hindi</option><option value="hinglish">Hinglish</option>
          </Select>
        </label>}
        <a href={business.googleReviewUrl} rel="noreferrer"
          className={interactive + ' inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-white hover:bg-primary-hover sm:flex-1 lg:flex-none'}>
          Open on Google <ArrowUpRight aria-hidden size={17} />
        </a>
      </div>
    </header>

    <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-7">
      <aside className="grid min-w-0 gap-3 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:p-1">
        <h2 className="flex items-center gap-2 font-semibold"><LayoutGrid aria-hidden size={17} />Feedback topics</h2>
        {categories.isError ? <ErrorState title="Topics unavailable" action={<Button className="min-h-11" onClick={() => void categories.refetch()}>Retry</Button>} />
          : !categories.data ? <Spinner label="Loading topics" /> :
            !topics.length ? <p className="text-sm text-zinc-600">No feedback topics are available.</p> :
              <div role="group" aria-label="Feedback topics" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
                {topics.map(item => {
                  const Icon = resolveCategoryIcon(item.categoryId, item.name)
                  const selected = category === item.categoryId
                  return <button type="button" key={item.categoryId}
                    aria-pressed={selected} disabled={busy || categories.isPlaceholderData || !item.available}
                    className={interactive + ' flex min-h-18 min-w-0 flex-col items-start gap-2 rounded-xl border border-border bg-surface p-3 text-left text-sm font-medium shadow-xs enabled:hover:border-zinc-500 aria-pressed:border-primary aria-pressed:bg-subtle aria-pressed:text-primary disabled:opacity-75 lg:min-h-14 lg:flex-row lg:items-center lg:gap-3 lg:px-4'}
                    onClick={() => { if (!selected) { discard(); setCategory(item.categoryId) } }}>
                    <span className="flex w-full items-center justify-between lg:w-auto">
                      <Icon size={19} strokeWidth={1.75} aria-hidden />
                      {selected && <Check size={16} aria-hidden className="lg:hidden" />}
                    </span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{categoryLabel(item.name)}
                      {!item.available && <span className="block text-xs">Unavailable</span>}
                    </span>
                    {selected && <Check size={16} aria-hidden className="ml-auto hidden shrink-0 lg:block" />}
                  </button>
                })}
              </div>}
      </aside>

      <section aria-label="Feedback questions" className="grid min-w-0 grid-cols-1 gap-3">
        {message && <p role="status" className={surface + ' p-4 text-sm'}>{message}</p>}
        {categories.isPlaceholderData ? <Spinner label="Updating topics" /> :
          !available && categories.data && !categories.isError ?
            <div className={surface + ' grid justify-items-center gap-2 px-5 py-6 text-center lg:py-12'}>
              <MessageSquareText size={24} aria-hidden />
              <h2 className="font-semibold">{hasTopics ? 'Choose a topic' : language ? 'No prompts in this language.' : 'No prompts are available right now.'}</h2>
              <p className="text-sm text-zinc-600">{hasTopics ? 'Select a topic to see questions about your experience.' : 'You can still open Google directly.'}</p>
            </div> :
            available && <>
              <h2 className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{categoryLabel(topic.name)}</h2>
              {selection.isPending ? <Spinner label="Loading prompts" /> :
                selection.isError && !selection.isFetchNextPageError ?
                  <ErrorState title={status(selection.error) === 429 ? 'Too many requests. Please wait.' : 'Prompts unavailable'}
                    action={<Button className="min-h-11" onClick={() => void selection.refetch()}>Retry</Button>} /> :
                  !prompts.length ? <p className={surface + ' p-5 text-sm'}>No prompts left for this topic.</p> :
                    <ul className="grid grid-cols-1 gap-3">{prompts.map(prompt =>
                      <li key={prompt.promptId}>
                        <button type="button" disabled={busy} aria-busy={processing === prompt.promptId}
                          onClick={() => void copyAndOpen(prompt)}
                          className={surface + ' ' + interactive + ' group grid w-full grid-cols-1 gap-4 p-4 text-left enabled:hover:border-zinc-400 enabled:hover:shadow-sm aria-busy:border-primary aria-busy:opacity-100 sm:p-5 lg:px-6'}>
                          <span className="max-w-prose text-base leading-relaxed font-medium whitespace-pre-wrap [overflow-wrap:anywhere] sm:text-base">{prompt.text}</span>
                          <span className="flex items-center gap-2 text-xs font-medium text-zinc-600 group-hover:text-primary sm:text-sm">
                            {processing === prompt.promptId ? <><Spinner />Processing…</> :
                              <><Copy size={15} aria-hidden className="shrink-0" />Copy for reference and open Google
                                <ExternalLink size={15} aria-hidden className="ml-auto shrink-0" /></>}
                          </span>
                        </button>
                      </li>)}</ul>}
              {selection.isFetchNextPageError && <p role="alert">Could not load more prompts. Please try again later.</p>}
              {selection.hasNextPage && <Button variant="outline" className={interactive + ' min-h-11 rounded-xl bg-surface'} loading={selection.isFetchingNextPage}
                disabled={busy || selection.isFetching} onClick={() => void selection.fetchNextPage({ cancelRefetch: false })}>
                Load More
              </Button>}
            </>}
      </section>
    </div>
  </>
}

export default function Feedback() {
  const { publicId } = useParams()
  const valid = publicId && z.uuidv4().safeParse(publicId).success
  return <main className="mx-auto grid max-w-[1200px] grid-cols-1 gap-5 px-3 py-4 sm:gap-6 sm:px-6 sm:py-7 lg:py-10">
    {!valid && <h1 className="text-[28px] font-semibold tracking-tight">Customer feedback</h1>}
    {valid
      ? <FeedbackPage key={publicId} publicId={publicId} /> : <ErrorState title="This QR link is invalid." />}
  </main>
}
