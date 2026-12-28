import { z } from 'zod'
import { api, configureSessionRecovery } from '../../api/client'
import { queryClient } from '../../app/queryClient'

const admin = z.object({ id: z.string(), email: z.email(), role: z.literal('SUPER_ADMIN') })
type Admin = z.infer<typeof admin>
export const sessionKey = ['session'] as const
const channel = typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel('ccrs-session') : null

export function statusOf(error: unknown) {
  return typeof error === 'object' && error && 'status' in error ? error.status : undefined
}

function clearPrivateData() {
  queryClient.removeQueries({ predicate: query => query.queryKey[0] !== 'session' })
  queryClient.getMutationCache().clear()
}

function invalidate() {
  void queryClient.cancelQueries({ queryKey: sessionKey })
  clearPrivateData()
  queryClient.setQueryData(sessionKey, null)
}

if (channel) {
  channel.onmessage = ({ data }) => {
    if (data === 'logout') invalidate()
    if (data === 'login') void queryClient.invalidateQueries({ queryKey: sessionKey })
  }
}

function exclusive<T>(task: () => Promise<T>) {
  return navigator.locks
    ? navigator.locks.request('ccrs-session', { signal: AbortSignal.timeout(30_000) }, task)
    : task()
}

async function profile() {
  const response = await api.get('/auth/me')
  return admin.parse(response.data.admin)
}

async function restore() {
  try {
    return await profile()
  } catch (error) {
    if (statusOf(error) !== 401) throw error
  }
  // Never rotate without cross-tab exclusion. The lock holder has rechecked /me.
  if (navigator.locks) {
    try {
      await api.post('/auth/refresh')
      return await profile()
    } catch (error) {
      if (statusOf(error) !== 401) throw error
    }
  }
  clearPrivateData()
  return null
}

let flight: Promise<Admin | null> | undefined
export function restoreSession() {
  flight ??= exclusive(restore).finally(() => { flight = undefined })
  return flight
}

configureSessionRecovery({
  async restore() {
    const current = await restoreSession()
    queryClient.setQueryData(sessionKey, current)
    return current !== null
  },
  invalidate,
})

export function login(credentials: { email: string; password: string }) {
  return exclusive(async () => {
    await api.post('/auth/login', credentials)
    const current = await profile()
    await queryClient.cancelQueries({ queryKey: sessionKey })
    clearPrivateData()
    queryClient.setQueryData(sessionKey, current)
    channel?.postMessage('login')
  })
}

export function logout() {
  return exclusive(async () => {
    try {
      await api.post('/auth/logout')
    } catch (error) {
      if (statusOf(error) !== 401) throw error
    }
    invalidate()
    channel?.postMessage('logout')
  })
}
