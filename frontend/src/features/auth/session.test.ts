// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import { queryClient } from '../../app/queryClient'
import { logout, restoreSession, sessionKey } from './session'

const admin = { id: 'super-admin', email: 'admin@example.org', role: 'SUPER_ADMIN' }
const denied = () => Response.json({ error: { message: 'Unauthorized', code: 'UNAUTHORIZED', requestId: 'test' } }, { status: 401 })
const success = () => new Response(null, { status: 204 })

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

it('restores an active profile without rotating credentials', async () => {
  const fetch = vi.fn(async () => Response.json({ admin }))
  vi.stubGlobal('fetch', fetch)
  expect(await restoreSession()).toEqual(admin)
  expect(fetch).toHaveBeenCalledOnce()
})

it('shares one bounded refresh for concurrent expired reads', async () => {
  let valid = false
  let rotations = 0
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.url.endsWith('/auth/refresh')) {
      rotations++
      valid = true
      return success()
    }
    if (!valid) return denied()
    return Response.json({ admin })
  })
  const responses = await Promise.all([api.get('/admin/clients'), api.get('/admin/dashboard/summary')])
  expect(responses.map(r => r.status)).toEqual([200, 200])
  expect(rotations).toBe(1)
})

it('stops after one retry if the protected read still fails', async () => {
  let reads = 0
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.url.endsWith('/auth/me')) return Response.json({ admin })
    reads++
    return denied()
  })
  await expect(api.get('/admin/clients')).rejects.toMatchObject({ status: 401 })
  expect(reads).toBe(2)
  expect(queryClient.getQueryData(sessionKey)).toBeNull()
})

it('never resubmits a rejected mutation', async () => {
  const methods: string[] = []
  vi.stubGlobal('fetch', async (request: Request) => {
    methods.push(request.method)
    return request.method === 'GET' ? Response.json({ admin }) : denied()
  })
  await expect(api.post('/admin/clients', {})).rejects.toMatchObject({ status: 401 })
  expect(methods).toEqual(['POST', 'GET'])
})

it('clears private data after a rejected refresh without looping', async () => {
  queryClient.setQueryData(['clients'], [])
  const fetch = vi.fn(denied)
  vi.stubGlobal('fetch', fetch)
  expect(await restoreSession()).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(queryClient.getQueryData(['clients'])).toBeUndefined()
})

it('preserves the distinction between network failure and a missing session', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(denied()).mockRejectedValueOnce(new TypeError('offline'))
  vi.stubGlobal('fetch', fetch)
  await expect(restoreSession()).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('revokes via POST and clears private caches', async () => {
  queryClient.setQueryData(['clients'], ['private'])
  queryClient.setQueryData(sessionKey, admin)
  const fetch = vi.fn(async (request: Request) => {
    expect(request.url).toMatch(/\/auth\/logout$/)
    expect(request.method).toBe('POST')
    expect(request.headers.get('X-CSRF-Protection')).toBe('1')
    return success()
  })
  vi.stubGlobal('fetch', fetch)
  await logout()
  expect(fetch).toHaveBeenCalledOnce()
  expect(queryClient.getQueryData(['clients'])).toBeUndefined()
  expect(queryClient.getQueryData(sessionKey)).toBeNull()
})

it('avoids uncoordinated rotation when Web Locks are unavailable', async () => {
  vi.stubGlobal('navigator', {})
  const fetch = vi.fn(denied)
  vi.stubGlobal('fetch', fetch)
  expect(await restoreSession()).toBeNull()
  expect(fetch).toHaveBeenCalledOnce()
})

it('keeps a still-valid profile when sign out cannot reach the API', async () => {
  queryClient.setQueryData(sessionKey, admin)
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  await expect(logout()).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
  expect(queryClient.getQueryData(sessionKey)).toEqual(admin)
})
