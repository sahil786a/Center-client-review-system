import { z } from 'zod'

export const name = (max: number) => z.string().trim().min(1, 'Required').max(max)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u, 'Remove control characters and angle brackets.')
  .transform(value => value.normalize('NFC').replace(/\s+/gu, ' '))

function reviewLink(value: string) {
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
    url.port || url.hash || /[\s\\]/u.test(value)) return false
  if (url.hostname === 'g.page') return /^\/r\/[\w-]+\/review\/?$/.test(url.pathname) && !url.search
  return url.hostname === 'search.google.com' && url.pathname === '/local/writereview' &&
    /^\?placeid=[\w-]+$/.test(url.search)
}

const logo = z.file().max(2 * 1024 * 1024, 'Maximum size is 2 MiB.').mime('image/png')
  .refine(file => /^[a-z0-9][a-z0-9 _-]{0,119}\.png$/i.test(file.name), 'Use a simple PNG filename.')
  .refine(async file => {
    const bytes = new Uint8Array(await file.slice(0, 24).arrayBuffer())
    if (bytes.length < 24 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return false
    const view = new DataView(bytes.buffer)
    return [view.getUint32(16), view.getUint32(20)].every(n => n > 0 && n <= 2048)
  }, 'Choose a PNG up to 2048 × 2048 pixels.')

export const formSchema = z.object({
  ownerName: name(120),
  businessName: name(160),
  googleReviewUrl: z.string().trim().max(2048).refine(reviewLink, 'Enter a supported Google review link.'),
  logo: logo.optional(),
  inventory: z.file().max(10 * 1024 * 1024, 'Maximum size is 10 MiB.').mime('application/json')
    .refine(file => /^[a-z0-9][a-z0-9 _-]{0,119}\.json$/i.test(file.name), 'Use a simple JSON filename.').optional(),
})
