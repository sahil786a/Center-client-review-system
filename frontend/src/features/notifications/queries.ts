import { z } from 'zod'
import { api } from '../../api/client'

export const base = '/admin/notifications'
const count = z.int().nonnegative()
const summary = z.object({ total: count, active: count, resolved: count, unread: count, critical: count })
const list = z.object({
  pagination: z.object({ page: count, pages: count, total: count, limit: count }),
  notifications: z.array(z.object({
    id: z.string(), clientId: z.string(), message: z.string(), availableCount: count,
    type: z.enum(['INVENTORY_LOW', 'INVENTORY_EXHAUSTED']), severity: z.enum(['WARNING', 'CRITICAL']),
    status: z.enum(['ACTIVE', 'RESOLVED']), readAt: z.string().nullable(),
    createdAt: z.string(), updatedAt: z.string(), resolvedAt: z.string().nullable(),
  })),
})

export type Notice = z.infer<typeof list>['notifications'][number]
export type Filters = { status?: string; severity?: string; clientId?: string; readStatus?: string }

export function summaryQuery(filters: Filters) {
  return {
    queryKey: ['notifications', 'summary', filters],
    staleTime: 60_000,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      summary.parse((await api.get(base + '/summary', { params: filters, signal })).data),
  }
}

export async function notifications(filters: Filters, page: number, limit: number, signal: AbortSignal) {
  return list.parse((await api.get(base, { params: { ...filters, page, limit }, signal })).data)
}

const directoryPage = z.object({
  clients: z.array(z.object({ id: z.string(), businessName: z.string(), clientId: z.string() })),
  pagination: z.object({ pages: count }),
})

export function directoryQuery(archived: boolean) {
  return {
    queryKey: ['clients', 'alert-directory', archived],
    staleTime: 300_000,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const directory = new Map<string, string>()
      for (let page = 1; ; page++) {
        const params = { page, limit: 100, status: archived ? 'ARCHIVED' : undefined }
        const result = directoryPage.parse((await api.get('/admin/clients', { params, signal })).data)
        for (const client of result.clients) directory.set(client.id, client.businessName + ' · ' + client.clientId)
        if (page >= result.pagination.pages) return directory
      }
    },
  }
}
