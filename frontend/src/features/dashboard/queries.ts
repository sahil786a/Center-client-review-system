import { z } from 'zod'
import { api } from '../../api/client'

const count = z.int().nonnegative()
const pagination = z.object({ page: count, limit: count, total: count, pages: count })
const inventory = z.object({ total: count, used: count, available: count, unavailable: count })
const identity = z.object({ id: z.string(), clientId: z.string(), businessName: z.string() })

const summary = z.object({
  clients: z.object({ total: count, active: count, inactive: count, archived: count }),
  inventory,
  inventoryClients: z.object({ normal: count, low: count, exhausted: count, notImported: count }),
  notifications: z.object({ unread: count, critical: count }),
  enquiries: z.object({ total: count, new: count, contacted: count, closed: count }),
})

const activity = z.object({
  pagination,
  activities: z.array(z.object({
    id: z.string(),
    client: identity.extend({ status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']) }).nullable(),
    action: z.enum([
      'CLIENT_CREATED', 'PROFILE_UPDATED', 'CLIENT_ACTIVATED', 'CLIENT_DEACTIVATED', 'CLIENT_ARCHIVED', 'CLIENT_RESTORED',
      'LOGO_UPLOADED', 'LOGO_REPLACED', 'LOGO_REMOVED', 'CATEGORY_UPDATED', 'CATEGORY_ENABLED',
      'CATEGORY_DISABLED', 'INVENTORY_IMPORTED', 'INVENTORY_REPLACED', 'INVENTORY_RESET',
    ]),
    createdAt: z.iso.datetime(),
    metadata: z.object({ fields: z.array(z.string()).optional() }),
  })),
})

const alerts = z.object({
  pagination,
  alerts: z.array(identity.extend({
    ...inventory.shape,
    status: z.literal('ACTIVE'),
    inventoryState: z.enum(['LOW', 'EXHAUSTED', 'NOT_IMPORTED']),
    severity: z.enum(['CRITICAL', 'WARNING']).nullable(),
    notificationId: z.string().nullable(),
  })),
})

export type Summary = z.infer<typeof summary>

function request<T>(endpoint: string, schema: z.ZodType<T>, page?: number) {
  return {
    queryKey: ['dashboard', endpoint, page],
    staleTime: 30_000,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const params = page === undefined ? undefined : { page, limit: 5 }
      const response = await api.get('/admin/dashboard/' + endpoint, { params, signal })
      return schema.parse(response.data)
    },
  }
}

export const dashboard = {
  summary: () => request('summary', summary),
  activity: (page: number) => request('activity', activity, page),
  alerts: (page: number) => request('inventory-alerts', alerts, page),
}
