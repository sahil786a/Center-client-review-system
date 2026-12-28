import axios from 'axios'
import { z } from 'zod'
import { readEnvironment } from '../config/env'

const { VITE_API_BASE_URL: baseURL } = readEnvironment(import.meta.env)
const envelope = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }),
})

export function normalizeError(error: unknown) {
  if (axios.isAxiosError(error)) {
    const body = envelope.safeParse(error.response?.data)
    if (body.success) return { ...body.data.error, status: error.response?.status }
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return { code: 'TIMEOUT', message: 'The request timed out.' }
    }
    if (!error.response) return { code: 'NETWORK_ERROR', message: 'Could not reach the server.' }
    return { code: 'HTTP_ERROR', message: 'The request failed.', status: error.response.status }
  }
  return { code: 'UNKNOWN_ERROR', message: 'Something went wrong.' }
}

export const api = axios.create({
  baseURL,
  adapter: 'fetch',
  timeout: 15_000,
  withCredentials: true,
  withXSRFToken: false,
})

api.interceptors.request.use(config => {
  const path = config.url ?? ''
  if (config.baseURL !== baseURL || !/^\/(?!\/)/.test(path) || path.includes('\\')) {
    throw new Error('Expected an API-relative path')
  }
  const url = new URL(baseURL + path)
  if (!url.pathname.startsWith('/api/v1/')) throw new Error('Invalid API path')
  const protectedRoute = /^\/api\/v1\/(admin|auth)\//.test(url.pathname)
  config.withCredentials = protectedRoute
  if (protectedRoute && ['post', 'put', 'patch', 'delete'].includes(config.method ?? '')) {
    config.headers.set('X-CSRF-Protection', '1')
  }
  return config
})

type Recovery = { restore: () => Promise<boolean>; invalidate: () => void }
let recovery: Recovery | undefined

export function configureSessionRecovery(handlers: Recovery) {
  recovery = handlers
}

api.interceptors.response.use(response => response, async error => {
  const failure = normalizeError(error)
  const request = axios.isAxiosError(error) ? error.config : undefined
  if (request?.url?.startsWith('/admin/') && 'status' in failure && failure.status === 401 && recovery) {
    const attempt = request as typeof request & { sessionRetried?: boolean }
    if (attempt.sessionRetried) {
      recovery.invalidate()
    } else if (await recovery.restore() && request.method === 'get') {
      attempt.sessionRetried = true
      return api.request(attempt)
    }
  }
  throw failure
})
