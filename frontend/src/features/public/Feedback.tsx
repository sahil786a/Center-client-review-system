import { useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Copy } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { z } from 'zod'
import { api } from '../../api/client'
import { Button, FormField, Select, Spinner, Textarea } from '../../components/ui/controls'
import { Card, ErrorState } from '../../components/ui/display'

const googleReviewUrl = z.url({ protocol: /^https$/, hostname: /^(g\.page|search\.google\.com)$/ })
const profileSchema = z.object({
  businessName: z.string(), logoUrl: z.string().nullable(), googleReviewUrl,
  availability: z.enum(['AVAILABLE', 'DIRECT_ONLY']),
})
const categorySchema = z.object({
  categories: z.array(z.object({ categoryId: z.string(), name: z.string(), available: z.boolean() })),
})
const selectionSchema = z.object({
  googleReviewUrl,
  prompts: z.array(z.object({
    promptId: z.uuidv4(), language: z.enum(['english', 'hindi', 'hinglish']),
    text: z.string(), usageToken: z.string().min(1).max(8192),
  })).max(5),
})
type Prompt = z.infer<typeof selectionSchema>['prompts'][number]
const options = { gcTime: 0, retry: false, networkMode: 'always' } as const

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
  const [chosen, setChosen] = useState('')
  const [message, setMessage] = useState('')
  const [draft, setDraft] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const [brokenLogo, setBrokenLogo] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  const locked = useRef(false)
  const profile = useQuery({
    ...options, queryKey: ['public', publicId],
    queryFn: async () => profileSchema.parse((await api.get(path)).data),
  })
  const business = profile.data
  const categories = useQuery({
    ...options, queryKey: ['public', publicId, 'categories', language],
    enabled: !!business,
    queryFn: async () => categorySchema.parse((await api.get(path + '/categories', {
      params: language ? { language } : {},
    })).data).categories,
  })
  const available = categories.data?.some(item => item.categoryId === category && item.available)
  const selection = useQuery({
    ...options, queryKey: ['public', publicId, 'prompts', category, language],
    enabled: !!category && !!available && !chosen, staleTime: 300_000, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async () => selectionSchema.parse((await api.get(path + '/prompts', {
      params: { category, language: language || undefined },
    })).data).prompts,
  })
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

  async function handlePromptUse(prompt: Prompt) {
    if (locked.current || chosen) return
    locked.current = true
    try {
      if (selection.isStale) {
        setMessage('These prompts expired. Choose a fresh prompt.')
        await selection.refetch()
        return
      }
      await usage.mutateAsync(prompt)
      setChosen(prompt.text)
      setMessage('')
      editor.current?.focus()
    } catch (error) {
      const code = status(error)
      if (code === 403 || code === 409) {
        setMessage('That prompt is no longer available. Choose a fresh prompt.')
        await selection.refetch()
      } else if (!unavailable(error)) {
        setCategory('')
        setMessage(code === 429 ? 'Too many requests. Please wait before trying again.' : 'Could not confirm prompt use. You can still write your own feedback.')
      }
    } finally {
      locked.current = false
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft)
      setCopyStatus('Copied. You can paste your words on Google.')
    } catch {
      editor.current?.select()
      setCopyStatus('Select and copy your text manually.')
    }
  }

  const blocked = unavailable(profile.error) || unavailable(categories.error) || unavailable(selection.error) || unavailable(usage.error)
  if (status(profile.error) === 400) return <ErrorState title="This QR link is invalid." />
  if (blocked) return <ErrorState title={blocked} />
  if (profile.isError) return <ErrorState title={status(profile.error) === 429 ? 'Too many requests. Please wait.' : 'Unable to load this page'}
    action={<Button onClick={() => void profile.refetch()}>Retry</Button>} />
  if (!business) return <Spinner label="Loading business" />
  const logo = business.logoUrl?.startsWith('/api/v1/assets/logos/') && new URL(business.logoUrl, api.defaults.baseURL).href
  const direct = business.availability === 'DIRECT_ONLY'
  return <>
    <div className="grid justify-items-center gap-3 text-center">
      {logo && !brokenLogo && <img className="size-16 rounded-ui object-contain" alt="" crossOrigin="anonymous"
        referrerPolicy="no-referrer" src={logo} onError={() => setBrokenLogo(true)} />}
      <h2 className="text-3xl font-semibold tracking-tight break-words">{business.businessName}</h2>
      <p className="text-zinc-600">Share what went well, what could improve, or anything else about your visit.</p>
      <a href={business.googleReviewUrl} target="_blank" rel="noreferrer"
        className="inline-flex min-h-control w-full items-center justify-center gap-2 rounded-ui bg-primary px-4 py-3 font-medium text-white">
        Write a Google review <ArrowUpRight aria-hidden size={18} />
      </a>
    </div>
    {!chosen && <Card className="grid gap-4">
      <h2 className="font-semibold">Need a starting point?</h2>
      {!direct && <FormField label="Prompt language">{attrs =>
        <Select {...attrs} value={language} disabled={usage.isPending} onChange={event => {
          discard()
          setLanguage(event.target.value)
        }}>
          <option value="">All languages</option>
          <option value="english">English</option><option value="hindi">Hindi</option><option value="hinglish">Hinglish</option>
        </Select>}
      </FormField>}
      {categories.isError ? <ErrorState title="Topics unavailable" action={<Button onClick={() => void categories.refetch()}>Retry</Button>} />
        : !categories.data ? <Spinner label="Loading topics" /> :
          direct || !categories.data.some(item => item.available) ?
            <p>{language ? 'No prompts in this language.' : categories.data.length ? 'No prompts are available right now.' : 'No feedback topics are available.'}</p>
            : <FormField label="Topic">{attrs =>
              <Select {...attrs} value={category} disabled={usage.isPending} onChange={event => {
                discard()
                setCategory(event.target.value)
              }}>
                <option value="">Choose a topic</option>
                {categories.data.map(item => <option disabled={!item.available} key={item.categoryId} value={item.categoryId}>{item.name}</option>)}
              </Select>}
            </FormField>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {available && (selection.isFetching ? <Spinner label="Loading prompts" /> :
        selection.isError ? <ErrorState title={status(selection.error) === 429 ? 'Too many requests. Please wait.' : 'Prompts unavailable'}
          action={<Button onClick={() => void selection.refetch()}>Retry</Button>} /> :
          !selection.data?.length ? <p>No prompts left for this topic.</p> :
            <ul className="divide-y divide-border">{selection.data.map(prompt =>
              <li key={prompt.promptId} className="grid justify-items-start gap-2 py-3">
                <p className="break-words">{prompt.text}</p>
                <Button variant="outline" disabled={usage.isPending} loading={usage.isPending && usage.variables?.promptId === prompt.promptId}
                  onClick={() => void handlePromptUse(prompt)}>Use this prompt</Button>
              </li>)}</ul>)}
    </Card>}
    <Card className="grid gap-4">
      {chosen && <p className="border-l-2 pl-3 font-medium">{chosen}</p>}
      <FormField label="Your own words" helper="Your draft stays on this page. Only you decide whether to post it on Google.">
        {attrs => <Textarea {...attrs} ref={editor} value={draft} rows={5} onChange={event => {
          setDraft(event.target.value)
          setCopyStatus('')
        }} />}
      </FormField>
      <Button variant="outline" disabled={!draft.trim()} onClick={copy}><Copy size={16} aria-hidden />Copy my text</Button>
      {copyStatus && <p role="status" className="text-sm">{copyStatus}</p>}
    </Card>
  </>
}

export default function Feedback() {
  const { publicId } = useParams()
  return <main className="mx-auto grid max-w-lg grid-cols-1 gap-6 px-4 py-8">
    <h1 className="text-center text-xs font-semibold tracking-widest text-zinc-600 uppercase">Customer feedback</h1>
    {publicId && z.uuidv4().safeParse(publicId).success
      ? <FeedbackPage key={publicId} publicId={publicId} /> : <ErrorState title="This QR link is invalid." />}
  </main>
}
