// @vitest-environment node
import { AxiosError } from 'axios'
import { afterEach, expect, it, vi } from 'vitest'
import { api, normalizeError } from './client'

afterEach(() => { vi.unstubAllGlobals() })

it.each([
  ['get', '/admin/clients', 'include', null],
  ['post', '/auth/login', 'include', '1'],
  ['patch', '/admin/clients/123', 'include', '1'],
  ['delete', '/admin/clients/123', 'include', '1'],
  ['post', '/public/enquiries', 'omit', null],
  ['get', '/public/clients/example', 'omit', null],
])('configures %s %s', async (method, url, credentials, csrf) => {
  const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  await api.request({ method, url })
  const request = fetchMock.mock.calls[0][0]
  expect(request.url).toBe('http://localhost:5000/api/v1' + url)
  expect(request.credentials).toBe(credentials)
  expect(request.headers.get('X-CSRF-Protection')).toBe(csrf)
  expect(api.defaults.timeout).toBe(15_000)
})

it('rejects an external URL before dispatch', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  await expect(api.get('https://example.org/admin')).rejects.toBeDefined()
  expect(fetchMock).not.toHaveBeenCalled()
})

it('keeps only safe backend fields without refreshing or retrying', async () => {
  const error = { code: 'UNAUTHORIZED', message: 'Unauthorized', requestId: 'test-id' }
  const fetchMock = vi.fn(async () => Response.json({ error: { ...error, private: true } }, { status: 401 }))
  vi.stubGlobal('fetch', fetchMock)
  await expect(api.get('/auth/me')).rejects.toEqual({ ...error, status: 401 })
  expect(fetchMock).toHaveBeenCalledOnce()
})

it('normalizes timeout, network and unexpected errors without exposing raw messages', () => {
  expect(normalizeError(new AxiosError('private', 'ETIMEDOUT')).code).toBe('TIMEOUT')
  expect(normalizeError(new AxiosError('private')).code).toBe('NETWORK_ERROR')
  expect(normalizeError(new Error('private'))).toEqual({ code: 'UNKNOWN_ERROR', message: 'Something went wrong.' })
})
