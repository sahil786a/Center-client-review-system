import { z } from 'zod'

const environmentSchema = z.object({
  VITE_API_BASE_URL: z.url({ protocol: /^https?$/ }).refine(value => {
    const url = URL.parse(value)
    return url && value === url.origin + '/api/v1'
  }, 'Expected an HTTP(S) origin followed by /api/v1'),
})

export function readEnvironment(input: unknown) {
  const result = environmentSchema.safeParse(input)
  if (!result.success) throw new Error('Invalid VITE_API_BASE_URL')
  return result.data
}
