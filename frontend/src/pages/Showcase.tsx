import { useState } from 'react'
import toast from 'react-hot-toast'
import { HelpCircle } from 'lucide-react'
import { Button, Checkbox, FormField, Input, SearchInput, Select, Spinner, Switch, Textarea } from '../components/ui/controls'
import { Badge, Breadcrumb, Card, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, StatCard, Table } from '../components/ui/display'
import { ConfirmDialog, DropdownMenu, Modal, Tooltip } from '../components/ui/overlays'

const colors = [
  ['Primary', '#18181B', 'bg-primary'], ['Background', '#FAFAFA', 'bg-background'],
  ['Surface', '#FFFFFF', 'bg-surface'], ['Border', '#E4E4E7', 'bg-border'],
  ['Text', '#18181B', 'bg-text'], ['Muted', '#71717A', 'bg-muted'],
  ['Success', '#16A34A', 'bg-success'], ['Warning', '#D97706', 'bg-warning'],
  ['Danger', '#DC2626', 'bg-danger'], ['Information', '#2563EB', 'bg-information'],
]

export default function Showcase() {
  const [panel, setPanel] = useState<'preview' | 'confirm' | null>(null)
  const [page, setPage] = useState(1)
  const close = () => setPanel(null)

  return <main className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-content">
    <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Design system' }]} />
    <PageHeader title="Component library" description="Development preview" actions={
      <Button onClick={() => toast.success('Preview ready')}>Show toast</Button>
    } />
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {colors.map(([label, hex, background]) => <div key={label} className="text-sm">
        <div className={`mb-2 h-14 rounded-ui border border-border ${background}`} />
        {label} <span className="block font-mono text-xs text-zinc-600">{hex}</span>
      </div>)}
    </div>
    <Card className="grid gap-5">
      <h2 className="font-semibold">Actions and feedback</h2>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setPanel('preview')}>Open modal</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive" onClick={() => setPanel('confirm')}>Discard</Button>
        <Button loading>Saving</Button><Button disabled>Disabled</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <DropdownMenu label="Options" items={[
          { label: 'Preview', onSelect: () => setPanel('preview') },
          { label: 'Show error', onSelect: () => toast.error('Example error') },
        ]} />
        <Tooltip text="This preview uses local state." aria-label="Preview help"><HelpCircle size={18} /></Tooltip>
        {(['neutral', 'success', 'warning', 'danger', 'information'] as const).map(tone =>
          <Badge key={tone} variant={tone}>{tone}</Badge>)}
      </div>
    </Card>
    <Card className="grid gap-5 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">Form controls</h2>
      <FormField label="Name" helper="Use a short display name.">{props => <Input {...props} />}</FormField>
      <FormField label="Color" error="Select a color.">{props => <Select {...props}><option>Choose…</option><option>Blue</option></Select>}</FormField>
      <FormField label="Notes">{props => <Textarea {...props} />}</FormField>
      <div className="grid gap-3 text-sm">
        <SearchInput label="Search components" />
        <label className="flex items-center gap-2"><Checkbox /> Include examples</label>
        <label className="flex items-center gap-2"><Switch /> Show labels</label>
      </div>
    </Card>
    <Table caption="Design dimensions">
      <thead><tr><th>Element</th><th>Height</th></tr></thead>
      <tbody><tr><th scope="row">{page === 1 ? 'Button' : 'Table row'}</th><td>{page === 1 ? '40px' : '52px'}</td></tr></tbody>
    </Table>
    <Pagination page={page} pages={2} onPageChange={setPage} />
    <div className="grid gap-4 sm:grid-cols-3">
      <StatCard label="Corner radius" value="8px" />
      <Card className="grid gap-3"><Spinner /><Skeleton /><Skeleton className="h-4 w-2/3" /></Card>
      <Card><EmptyState title="No results" description="Try a different search." /></Card>
    </div>
    <ErrorState title="Preview error" description="Example of an inline error." />
    <Modal title="Preview" open={panel === 'preview'} onClose={close}><p>Press Escape to close.</p></Modal>
    <ConfirmDialog open={panel === 'confirm'} title="Discard example?" message="This only closes the preview."
      confirmLabel="Discard" onClose={close} onConfirm={() => { close(); toast.success('Example discarded') }} />
  </main>
}
