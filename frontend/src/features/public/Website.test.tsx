import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import Website, { WebsitePage } from './Website'

const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype)
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false } },
  })
})
afterEach(() => {
  cleanup()
  for (const key of ['showModal', 'close'] as const) {
    Reflect.deleteProperty(HTMLDialogElement.prototype, key)
    if (original[key]) Object.defineProperty(HTMLDialogElement.prototype, key, original[key])
  }
  vi.restoreAllMocks()
})

function mount() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <Routes>
      <Route element={<Website />}>
        <Route index element={<WebsitePage page="Home" />} />
        <Route path="about" element={<WebsitePage page="About" />} />
        <Route path="services" element={<WebsitePage page="Services" />} />
      </Route>
    </Routes>
  </MemoryRouter></QueryClientProvider>)
}

async function fill() {
  await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Get Started' }))
  const dialog = within(await screen.findByRole('dialog'))
  for (const [label, value] of [
    ['Name', ' Example Visitor '], ['Email', 'Person@Example.org'], ['Contact number', '+44 (20) 7946-0123'],
    ['Description', ' Tell me about the service. '],
  ]) fireEvent.change(dialog.getByLabelText(label), { target: { value } })
}

it('navigates via the shared website header and footer without auth calls', async () => {
  const get = vi.spyOn(api, 'get')
  mount()
  const user = userEvent.setup()
  const header = within(screen.getByRole('navigation', { name: 'Website' }))
  for (const name of ['About', 'Services']) {
    await user.click(header.getByText(name))
    expect(screen.getByRole('heading', { name, level: 1 })).toBeTruthy()
  }
  await user.click(within(screen.getByRole('contentinfo')).getByText('Home'))
  expect(screen.getByRole('link', { name: 'See how it works' })).toBeTruthy()
  expect(screen.getAllByRole('banner')).toHaveLength(1)
  expect(screen.getAllByRole('navigation', { name: 'Website' })).toHaveLength(1)
  expect(screen.getByRole('banner').contains(header.getByText('Home'))).toBe(true)
  expect(get).not.toHaveBeenCalled()
})

it('validates all four required fields before sending', async () => {
  const post = vi.spyOn(api, 'post')
  mount()
  await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Get Started' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByText('Submit enquiry'))
  expect(await screen.findAllByRole('alert')).toHaveLength(4)
  expect(post).not.toHaveBeenCalled()
})

it('sends only normalized public fields once and displays the generic acknowledgement', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ status: 201, data: { received: true } })
  mount()
  await fill()
  await userEvent.dblClick(within(screen.getByRole('dialog')).getByText('Submit enquiry'))
  expect(await screen.findByText(/enquiry has been sent/)).toBeTruthy()
  expect(post).toHaveBeenCalledExactlyOnceWith('/public/enquiries', {
    name: 'Example Visitor', email: 'person@example.org', contactNumber: '+442079460123',
    description: 'Tell me about the service.',
  })
})

it.each([429, 500])('handles HTTP %s without automatic resubmission', async status => {
  const post = vi.spyOn(api, 'post').mockRejectedValue({ status })
  mount()
  await fill()
  await userEvent.click(within(screen.getByRole('dialog')).getByText('Submit enquiry'))
  expect((await screen.findByRole('alert')).textContent).toBe('Could not send. Please try again.')
  expect(post).toHaveBeenCalledOnce()
})

it('keeps three header links and lets keyboard users expand the publication answer', async () => {
  mount()
  const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Website' })
  expect(within(nav).getAllByRole('link').map(link => link.textContent)).toEqual(['Home', 'About', 'Services'])
  const question = screen.getByRole('button', { name: /automatically publish/ })
  question.focus()
  await userEvent.keyboard('{Enter}')
  expect(question.getAttribute('aria-expanded')).toBe('true')
  expect(document.getElementById(question.getAttribute('aria-controls')!)?.textContent).toContain('Customers choose')
  await userEvent.keyboard(' ')
  expect(question.getAttribute('aria-expanded')).toBe('false')
})

it('preserves popup drafts independently of the inline form with unique IDs', async () => {
  mount()
  const user = userEvent.setup()
  const inline = within(screen.getByRole('region', { name: /Ready to Transform/ }))
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.type(inline.getByLabelText('Name'), 'Inline')
  const action = within(screen.getByRole('banner')).getByRole('button', { name: 'Enquire' })
  await user.click(action)
  const popup = within(screen.getByRole('dialog'))
  for (const label of ['Name', 'Email', 'Contact number', 'Description']) {
    expect(popup.getByLabelText(label).id).not.toBe(inline.getByLabelText(label).id)
  }
  await user.type(popup.getByLabelText('Name'), 'Draft')
  await user.click(popup.getByRole('button', { name: 'Close' }))
  expect(document.activeElement).toBe(action)
  await user.click(action)
  expect(popup.getByDisplayValue('Draft')).toBeTruthy()
  expect(inline.getByDisplayValue('Inline')).toBeTruthy()
})

it('keeps the inline form pending until confirmation and retains data on an unconfirmed response', async () => {
  let respond!: () => void
  const pending = new Promise<void>(resolve => { respond = resolve })
  const post = vi.spyOn(api, 'post').mockImplementationOnce(async () => {
    await pending
    return { status: 201, data: { received: false } }
  })
    .mockResolvedValueOnce({ status: 201, data: { received: true } })
  mount()
  const section = within(screen.getByRole('region', { name: /Ready to Transform/ }))
  for (const [label, value] of [['Name', 'Visitor'], ['Email', 'person@example.org'], ['Contact number', '1234567890'], ['Description', 'Details']]) {
    fireEvent.change(section.getByLabelText(label), { target: { value } })
  }
  await userEvent.click(section.getByText('Submit enquiry'))
  expect((await section.findByText('Sending...')).hasAttribute('disabled')).toBe(true)
  expect(section.queryByText(/Thank you/)).toBeNull()
  respond()
  expect((await section.findByRole('alert')).textContent).toBe('Could not send. Please try again.')
  expect(section.getByDisplayValue('Details')).toBeTruthy()
  await userEvent.click(section.getByText('Submit enquiry'))
  expect(await section.findByText('Thank you. Your enquiry has been sent.')).toBeTruthy()
  expect(post).toHaveBeenCalledTimes(2)
})

it('links the hero to the process and pauses the two automatic demos independently', async () => {
  mount()
  const title = screen.getByRole('heading', { level: 1 })
  expect(title.textContent).toBe('One scan. Their experience, in their words.')
  expect(screen.getByRole('link', { name: 'See how it works' }).getAttribute('href')).toBe('#process')
  expect(screen.queryByText('Replay')).toBeNull()
  expect(screen.queryByText('Open on Google')).toBeNull()
  expect(screen.getByRole('button', { name: 'Pause QR demo' }).textContent).toBe('')
  expect(screen.getByRole('button', { name: 'Pause demo' }).textContent).toBe('')
  await userEvent.click(screen.getByRole('button', { name: 'Pause QR demo' }))
  await userEvent.click(screen.getByRole('button', { name: 'Pause demo' }))
  await userEvent.click(screen.getByRole('button', { name: 'Play QR demo' }))
  expect(screen.getByRole('button', { name: 'Play demo' })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})
