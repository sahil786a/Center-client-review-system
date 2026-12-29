import { z } from 'zod'
import { api } from '../../api/client'

const base = '/admin/clients'
export const client = z.object({
  id: z.string(), clientId: z.string(), publicId: z.string(), businessName: z.string(),
  ownerName: z.string(), googleReviewUrl: z.string(), logoUrl: z.string().nullable(),
  publicUrl: z.string(), status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']), createdAt: z.string(),
})
export type Client = z.infer<typeof client>
const list = z.object({
  clients: z.array(client),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), pages: z.number() }),
})

export const counts = z.array(z.object({ categoryId: z.string(), count: z.number() }))
const preview = z.object({
  valid: z.boolean(), totalDrafts: z.number().nullable(), validRecords: z.number(),
  categoryCounts: counts, duplicates: z.number(), errorCount: z.number(),
  errors: z.array(z.object({ path: z.string(), code: z.string() })),
  previewDigest: z.string().nullable(),
})

export async function listClients(params: { page: number; search?: string; status?: string }, signal: AbortSignal) {
  const response = await api.get(base, { params: { ...params, limit: 20 }, signal })
  return list.parse(response.data)
}

export function logoSource(path: string | null) {
  return path?.startsWith('/api/v1/assets/logos/') ? new URL(path, api.defaults.baseURL).href : undefined
}

function upload(field: string, file: File) {
  const body = new FormData()
  body.append(field, file)
  return body
}

export async function createClient({ details, key }: {
  details: Pick<Client, 'ownerName' | 'businessName' | 'googleReviewUrl'>
  key: string
}) {
  const response = await api.post(base, details, { headers: { 'Idempotency-Key': key } })
  return client.parse(response.data.client)
}

type Attachment = { id: string; file: File }

export async function uploadLogo({ id, file, key }: Attachment & { key: string }) {
  const response = await api.post(`${base}/${id}/logo`, upload('logo', file), {
    headers: { 'Idempotency-Key': key },
  })
  return client.parse(response.data.client)
}

export async function previewImport({ id, file }: Attachment) {
  const response = await api.post(`${base}/${id}/imports/preview`, upload('file', file))
  return preview.parse(response.data)
}

export async function replaceInventory({ id, file, digest, key }: Attachment & { digest: string; key: string }) {
  const response = await api.post(`${base}/${id}/imports/replace`, upload('file', file), {
    headers: { 'X-Import-Confirmation': 'REPLACE', 'X-Preview-Digest': digest, 'Idempotency-Key': key },
  })
  return z.object({ outcome: z.literal('SUCCEEDED'), recordCount: z.number(), categoryCounts: counts }).parse(response.data)
}

export async function downloadQr(id: string, signal: AbortSignal): Promise<Blob> {
  const response = await api.get<Blob>(`${base}/${id}/qr`, { responseType: 'blob', signal })
  if (response.data.type !== 'image/png') throw new Error('Invalid QR image')
  return response.data
}
