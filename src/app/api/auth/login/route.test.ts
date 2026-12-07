import { describe, it, expect, afterEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from './route'

function login(body: unknown) {
  return POST(new NextRequest('https://ticket-snt-6p4k.vercel.app/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

function setPasswords(p: { admin?: string; staff?: string; gate?: string }) {
  vi.stubEnv('SESSION_SECRET', 'a'.repeat(64))
  vi.stubEnv('ADMIN_PASSWORD', p.admin)
  vi.stubEnv('STAFF_PASSWORD', p.staff)
  vi.stubEnv('GATE_PASSWORD', p.gate)
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/auth/login', () => {
  it('signs in with the correct admin password', async () => {
    setPasswords({ admin: 'admin-pw', staff: 'staff-pw', gate: 'gate-pw' })
    const res = await login({ password: 'admin-pw', role: 'admin' })
    expect(res.status).toBe(200)
    expect((await res.json()).role).toBe('admin')
  })

  it('refuses a wrong password', async () => {
    setPasswords({ admin: 'admin-pw', staff: 'staff-pw', gate: 'gate-pw' })
    const res = await login({ password: 'nope', role: 'admin' })
    expect(res.status).toBe(401)
  })

  it('refuses a login with no password when a role password is not set', async () => {
    setPasswords({ admin: undefined, staff: 'staff-pw', gate: 'gate-pw' })
    expect((await login({ role: 'admin' })).status).toBe(401)
    expect((await login({})).status).toBe(401)
  })

  it('refuses an empty password when a role password is set to an empty string', async () => {
    setPasswords({ admin: '', staff: 'staff-pw', gate: 'gate-pw' })
    expect((await login({ password: '', role: 'admin' })).status).toBe(401)
    expect((await login({ password: '' })).status).toBe(401)
  })

  it('refuses a non-string password', async () => {
    setPasswords({ admin: 'admin-pw', staff: 'staff-pw', gate: 'gate-pw' })
    expect((await login({ password: null })).status).toBe(401)
    expect((await login({ password: ['admin-pw'] })).status).toBe(401)
  })
})
