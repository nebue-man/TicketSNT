// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams('role=gate'),
}))
const { default: LoginPage } = await import('./page')

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('tells gate staff who signed in without a gate link to open it', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ ok: true, role: 'gate', redirectTo: '/' }))
  render(<LoginPage />)
  fireEvent.change(screen.getByLabelText('Gate password'), { target: { value: 'x' } })
  fireEvent.click(screen.getByRole('button', { name: 'Open gate scanner' }))
  expect((await screen.findByRole('status')).textContent).toMatch(/open the gate link/i)
  expect(push).not.toHaveBeenCalled()
})
