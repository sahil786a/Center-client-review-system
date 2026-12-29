import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { z } from 'zod'
import { api } from '../../api/client'
import { client, counts } from './api'
import { statusOf } from '../auth/session'

const totals = z.object({
  total: z.number(), used: z.number(), available: z.number(), state: z.enum(['NORMAL', 'LOW', 'EXHAUSTED']),
})
export const inventory = totals.extend({
  batchId: z.string().nullable(), epoch: z.number(),
  categories: z.array(totals.extend({ categoryId: z.string(), name: z.string(), enabled: z.boolean() })),
})
const activity = z.object({ id: z.string(), action: z.string(), actorType: z.string(), createdAt: z.string() })
export const profile = client.extend({
  slug: z.string(), updatedAt: z.string(), deletedAt: z.string().nullable(), inventory,
  inventoryState: z.enum(['NORMAL', 'LOW', 'EXHAUSTED', 'NOT_IMPORTED', 'SUPPRESSED']),
  inventoryWarning: z.object({
    type: z.string(), severity: z.string(), message: z.string(), availableCount: z.number(),
  }).nullable(),
  importSummary: z.object({ total: z.number(), successful: z.number(), latestAttemptAt: z.string().nullable(), latestSuccessAt: z.string().nullable() }),
  latestActivity: activity.nullable(),
})
export type Profile = z.infer<typeof profile>
const pagination = z.object({ page: z.number(), pages: z.number(), total: z.number(), limit: z.number() })
const activities = z.object({ pagination, activities: z.array(activity) })
const imports = z.object({ pagination, imports: z.array(z.object({
  batchId: z.string(), outcome: z.string(), recordCount: z.number(),
  categoryCounts: counts, createdAt: z.string(), completedAt: z.string().nullable(),
})) })

export const clientPath = (id: string) => '/admin/clients/' + id
export const operation = () => ({ headers: { 'Idempotency-Key': crypto.randomUUID() } })
export const dateTime = (date: string) => new Date(date).toLocaleString()
export const actionLabel = (action: string) => action.charAt(0) + action.slice(1).toLowerCase().replaceAll('_', ' ')

export async function getHistory(id: string, kind: 'activity' | 'imports', page: number, signal: AbortSignal) {
  const { data } = await api.get(clientPath(id) + '/' + kind, { signal, params: { page, limit: 5 } })
  return kind === 'activity' ? activities.parse(data) : imports.parse(data)
}

export function useClientChange() {
  const cache = useQueryClient()
  const busy = useRef(false)
  const mutation = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    retry: false,
    networkMode: 'always',
    onSettled: async () => {
      await Promise.all(['clients', 'dashboard', 'notifications'].map(key =>
        cache.invalidateQueries({ queryKey: [key] })))
    },
  })

  function run(message: string, work: () => Promise<unknown>, success?: () => void) {
    if (busy.current) return
    busy.current = true
    mutation.mutate(work, {
      onSuccess: () => { toast.success(message); success?.() },
      onSettled: () => { busy.current = false },
    })
  }
  const error = !mutation.isError ? null : statusOf(mutation.error) === 409
    ? 'The data changed. Check the latest values and confirm again.'
    : 'Could not confirm this change. Check the latest values before retrying.'
  return { run, pending: mutation.isPending, error, clear: mutation.reset }
}

export type Change = ReturnType<typeof useClientChange>
