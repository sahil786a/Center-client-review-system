import { Card } from '../../components/ui/display'

type Entry = readonly [string, number]
const palette = ['#334155', '#93C5FD', '#D4D4D8', '#64748B']
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })

export function Distribution({ title, entries, donut = false }: {
  title: string
  entries: readonly Entry[]
  donut?: boolean
}) {
  const total = entries.reduce((sum, [, value]) => sum + value, 0)
  return <Card>
    <h2 className="text-base font-semibold">{title}</h2>
    {!total ? <p className="mt-5 text-secondary">No data available.</p> :
      <div className={donut ? 'mt-5 flex flex-wrap items-center gap-4' : 'mt-5'}>
        {donut && <svg viewBox="0 0 120 120" className="chart-ring mx-auto size-24" aria-hidden>
          {entries.map(([label, count], index) => {
            const start = entries.slice(0, index).reduce((sum, [, n]) => sum + n, 0)
            return <circle key={label} cx="60" cy="60" r="50" fill="none" strokeWidth="15"
              stroke={palette[index]} pathLength="100" transform="rotate(-90 60 60)"
              strokeDasharray={`${100 * count / total} 100`} strokeDashoffset={-100 * start / total} />
          })}
          <text x="60" y="57" textAnchor="middle" fontSize={Math.min(18, 125 / total.toLocaleString().length)} fontWeight="600">{total.toLocaleString()}</text>
          <text x="60" y="74" textAnchor="middle" fontSize="12" fill="#52525B">All statuses</text>
        </svg>}
        <ul className="grid min-w-32 flex-1 gap-3 text-[13px] tabular-nums">
          {entries.map(([label, count], index) => <li key={label} tabIndex={0}
            className="group relative rounded-sm" aria-label={`${label}, ${count}, ${percent.format(count / total)}`}>
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: palette[index] }} />
              {label}<span className="ml-auto font-medium">{count.toLocaleString()}</span>
            </div>
            {!donut && <div className="mt-1 h-2 overflow-hidden rounded-full bg-subtle">
              <div className="chart-bar h-full rounded-full" style={{ width: count / total * 100 + '%', backgroundColor: palette[index] }} />
            </div>}
            <span aria-hidden className="pointer-events-none absolute z-[1] right-0 bottom-full rounded-md bg-primary px-2 py-1 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100">
              {percent.format(count / total)} of {total.toLocaleString()}
            </span>
          </li>)}
        </ul>
      </div>}
  </Card>
}
