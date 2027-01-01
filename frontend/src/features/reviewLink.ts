import { z } from 'zod'

export const reviewHelp = 'Paste your Google review, Google Maps or Google Business link.'

const googleHosts = new Set([
  'g.page', 'google.com', 'www.google.com', 'google.co.in', 'www.google.co.in',
  'search.google.com', 'maps.google.com', 'maps.app.goo.gl', 'goo.gl',
  'share.google', 'business.google.com',
])

function reviewLink(value: string) {
  if (value.length > 2048 || !/^https:\/\/[a-z.]+(?::443)?(?:[/?#]|$)/i.test(value) ||
    /[\s\\\p{Cc}]|%(?![a-f\d]{2})/iu.test(value)) return false
  const url = URL.parse(value)
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
    url.port || !googleHosts.has(url.hostname)) return false
  if (url.hostname === 'goo.gl' && !/^\/maps\/[^/]/.test(url.pathname)) return false

  // Check encoded redirect paths without rewriting opaque sharing parameters.
  try {
    const decoded = decodeURIComponent(url.pathname)
    if (/[\\\p{Cc}]/u.test(decoded)) return false
    const path = new URL(url.origin + decoded).pathname.replace(/\/{2,}/g, '/')
    return !/^\/(?:url|local_url|imgres|aclk|pagead\/aclk|redirect|translate|amp|travel\/clk)(?:[;/]|$)/i.test(path)
  } catch {
    return false
  }
}

export const googleReviewUrl = z.string().trim().refine(reviewLink, 'Enter a valid HTTPS Google link.')
