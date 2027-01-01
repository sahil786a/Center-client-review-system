import { expect, it } from 'vitest'
import { readEnvironment } from './env'

it('accepts the versioned API URL and strips unrelated configuration', () => {
  const VITE_API_BASE_URL = 'https://api.example.org/api/v1'
  expect(readEnvironment({ VITE_API_BASE_URL, other: true })).toEqual({ VITE_API_BASE_URL })
})

it.each([undefined, '', 'ftp://example.org/api/v1', 'https://example.org/', 'https://user@example.org/api/v1', 'https://example.org/api/v1?token=x'])(
  'rejects invalid API configuration %#', value => {
    expect(() => readEnvironment({ VITE_API_BASE_URL: value })).toThrow('Invalid VITE_API_BASE_URL')
  },
)

it('requires HTTPS for production builds', () => {
  const local = { VITE_API_BASE_URL: 'http://localhost:5000/api/v1' }
  expect(readEnvironment(local)).toEqual(local)
  expect(() => readEnvironment(local, true)).toThrow('Invalid VITE_API_BASE_URL')
})
