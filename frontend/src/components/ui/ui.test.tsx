import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../app/App'
import { Button, FormField, Input, Switch } from './controls'
import { Badge, Pagination } from './display'
import { ConfirmDialog, DropdownMenu, Tooltip } from './overlays'

afterEach(cleanup)

it('renders all button treatments with safe default types', () => {
  const variants = ['primary', 'secondary', 'outline', 'ghost', 'destructive'] as const
  render(<>{variants.map(variant => <Button key={variant} variant={variant}>{variant}</Button>)}</>)
  const buttons = screen.getAllByRole('button')
  expect(buttons.every(button => button.getAttribute('type') === 'button')).toBe(true)
  expect(new Set(buttons.map(button => button.className)).size).toBe(variants.length)
})

it('blocks disabled and busy actions', async () => {
  const user = userEvent.setup()
  const action = vi.fn()
  render(<><Button loading onClick={action}>Save</Button><Button disabled onClick={action}>Edit</Button></>)
  for (const button of screen.getAllByRole('button')) await user.click(button)
  expect(action).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { busy: true }).textContent).toContain('Save')
  expect(screen.getByRole('status').textContent).toContain('Loading')
})

it('associates the label, hint and validation message with the input', () => {
  render(<FormField label="Name" helper="Display name" error="Required">{props => <Input {...props} />}</FormField>)
  const input = screen.getByRole('textbox', { name: 'Name', description: 'Display name Required' })
  expect(input.getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('alert').textContent).toBe('Required')
})

it('supports native keyboard toggling', async () => {
  const user = userEvent.setup()
  render(<Switch aria-label="Visible" />)
  await user.tab()
  await user.keyboard(' ')
  expect(screen.getByRole('switch', { checked: true })).toBe(document.activeElement)
})

it('skips disabled menu items, restores focus on Escape and selects with Enter', async () => {
  const user = userEvent.setup()
  const onSelect = vi.fn()
  render(<DropdownMenu label="Options" items={[
    { label: 'First', onSelect },
    { label: 'Unavailable', disabled: true, onSelect },
    { label: 'Last', onSelect },
  ]} />)
  await user.tab()
  await user.keyboard('{ArrowDown}{ArrowDown}')
  expect(document.activeElement).toBe(screen.getByText('Last'))
  await user.keyboard('{Escape}')
  expect(document.activeElement).toBe(screen.getByRole('button'))
  expect(onSelect).not.toHaveBeenCalled()
  await user.keyboard('{ArrowUp}{Home}{Enter}')
  expect(onSelect).toHaveBeenCalledOnce()
  expect(screen.queryByRole('menu')).toBeNull()
})

it('shows a tooltip on keyboard focus and dismisses it on Escape', async () => {
  const user = userEvent.setup()
  render(<Tooltip text="Additional context">Details</Tooltip>)
  await user.tab()
  expect(screen.getByRole('button', { description: 'Additional context' })).toBe(document.activeElement)
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('tooltip')).toBeNull()
})

it('keeps cancellation separate from explicit confirmation', async () => {
  const user = userEvent.setup()
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  const view = (open: boolean) => <ConfirmDialog title="Discard?" message="Changes will be lost."
    confirmLabel="Discard" open={open} onConfirm={onConfirm} onClose={onClose} />
  const { container, rerender } = render(view(false))
  const node = container.querySelector('dialog')!
  // jsdom does not implement native dialog focus management.
  node.showModal = () => { node.open = true }
  node.close = () => { node.open = false }
  rerender(view(true))
  fireEvent(screen.getByRole('dialog', { name: 'Discard?' }), new Event('cancel', { cancelable: true }))
  await user.click(screen.getByText('Cancel'))
  expect(onClose).toHaveBeenCalledTimes(2)
  expect(onConfirm).not.toHaveBeenCalled()
  await user.click(screen.getByText('Discard'))
  expect(onConfirm).toHaveBeenCalledOnce()
  rerender(view(false))
  expect(node.open).toBe(false)
})

it('limits pagination to available pages', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  render(<Pagination page={1} pages={2} onPageChange={change} />)
  await user.click(screen.getByLabelText('Previous page'))
  await user.click(screen.getByLabelText('Next page'))
  expect(change.mock.calls).toEqual([[2]])
})

it('displays status text alongside semantic color', () => {
  render(<Badge variant="warning">Low</Badge>)
  expect(screen.getByText('Low').className).toContain('text-amber-900')
})

it('renders the development showcase with its table and form labels', async () => {
  render(<MemoryRouter initialEntries={['/dev/components']}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Component library' }, { timeout: 5000 })).toBeTruthy()
  expect(screen.getByRole('table', { name: 'Design dimensions' })).toBeTruthy()
  expect(screen.getByRole('searchbox', { name: 'Search components' })).toBeTruthy()
})
