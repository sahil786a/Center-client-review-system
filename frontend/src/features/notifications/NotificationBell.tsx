import { useEffect, useRef } from 'react'
import { Bell } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { notifications, summaryQuery, type Notice } from './queries'

export function NotificationBell() {
  const cache = useQueryClient()
  const seen = useRef<Set<string> | null>(null)
  const summary = useQuery({
    ...summaryQuery({ status: 'ACTIVE' }),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
  const unread = summary.data?.unread

  useEffect(() => {
    if (unread === undefined || summary.isError || document.visibilityState === 'hidden') return
    const controller = new AbortController()
    const signal = controller.signal
    async function detect() {
      const current = new Map<string, Notice>()
      if (unread) {
        for (let page = 1; ; page++) {
          const result = await notifications({ status: 'ACTIVE', readStatus: 'UNREAD' }, page, 100, signal)
          for (const row of result.notifications) {
            if (!row.readAt && row.status === 'ACTIVE') current.set(row.id + ':' + row.type, row)
          }
          if (page >= result.pagination.pages) break
        }
      }
      if (signal.aborted) return
      const previous = seen.current
      seen.current = new Set(current.keys())
      if (!previous) return
      let detected = false
      for (const [id, row] of current) {
        if (previous.has(id)) continue
        detected = true
        toast(row.message, { id })
      }
      if (detected || (previous.size !== current.size && !cache.isFetching({ queryKey: ['notifications', 'list'] }))) {
        void cache.invalidateQueries({ queryKey: ['notifications', 'list'] }, { cancelRefetch: false })
      }
    }
    // Keep the last complete snapshot on a failed or interrupted poll.
    void detect().catch(() => {})
    return () => controller.abort()
  }, [cache, unread, summary.dataUpdatedAt, summary.isError])

  return <Link to="/admin/alerts" aria-label="View notifications" aria-describedby="alert-count"
    className="relative ml-auto grid size-control shrink-0 place-items-center rounded-ui hover:bg-zinc-100">
    <Bell aria-hidden size={18} />
    <span id="alert-count" className="sr-only">{unread === undefined ? 'Count unavailable' : `${unread} unread active alerts`}</span>
    {!!unread && <span aria-hidden className="absolute top-0 right-0 min-w-5 rounded-full bg-primary px-1 text-center text-xs leading-5 text-white">{unread > 99 ? '99+' : unread}</span>}
  </Link>
}
