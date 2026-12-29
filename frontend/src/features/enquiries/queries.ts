import { z } from 'zod'
import { api } from '../../api/client'

export const base = '/admin/enquiries'
const count = z.int().nonnegative()
const timestamp = z.string().nullable()
const enquiry = z.object({
  id: z.string(), name: z.string(), email: z.string(), contactNumber: z.string(),
  status: z.enum(['NEW', 'CONTACTED', 'CLOSED']), contactedAt: timestamp, closedAt: timestamp,
  createdAt: z.string(), updatedAt: z.string(),
})
const details = enquiry.extend({ description: z.string(), adminNotes: z.string() })
export type Details = z.infer<typeof details>
const list = z.object({ enquiries: z.array(enquiry), pagination: z.object({ page: count, limit: count, total: count, pages: count }) })
const summary = z.object({ total: count, new: count, contacted: count, closed: count })

export async function getSummary({ signal }: { signal: AbortSignal }) {
  return summary.parse((await api.get(base + '/summary', { signal })).data)
}

export async function getList(page: number, status: string, search: string, signal: AbortSignal) {
  const params = { page, limit: 20, status: status || undefined, search: search || undefined }
  return list.parse((await api.get(base, { params, signal })).data)
}

export async function getDetails(id: string, signal: AbortSignal) {
  return details.parse((await api.get(base + '/' + id, { signal })).data.enquiry)
}

export type Update = { status: 'CONTACTED' | 'CLOSED' } | { adminNotes: string }
export async function update(id: string, body: Update) {
  const endpoint = 'status' in body ? 'status' : 'notes'
  return details.parse((await api.patch(base + '/' + id + '/' + endpoint, body)).data.enquiry)
}
