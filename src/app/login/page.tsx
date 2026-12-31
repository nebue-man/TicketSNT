'use client'

import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LogoFull } from '@/components/Logo'
import { destinationAfterLogin } from './destination'

const ROLE_LABELS = {
  staff: { pill: 'Staff', password: 'Staff password', submit: 'Sign in as staff' },
  admin: { pill: 'Admin', password: 'Admin password', submit: 'Sign in as admin' },
  gate:  { pill: 'Gate',  password: 'Gate password',  submit: 'Open gate scanner' },
} as const

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const from = searchParams.get('from')
  const roleParam = searchParams.get('role')
  const [role, setRole] = useState<'staff' | 'admin' | 'gate'>(
    roleParam === 'admin' ? 'admin' : roleParam === 'gate' ? 'gate' : 'staff'
  )
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [needsGateLink, setNeedsGateLink] = useState(false)
  const needsAdmin = roleParam === 'admin'

  function switchRole(next: 'staff' | 'admin' | 'gate') {
    setRole(next)
    setPassword('')
    setError('')
    setNeedsGateLink(false)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setNeedsGateLink(false)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, role }),
      })
      let json: { ok?: boolean; error?: string; role?: string } = {}
      try { json = await res.json() } catch { /* non-JSON response */ }
      if (!res.ok) {
        setError(json.error ?? 'Incorrect password')
        return
      }
      const destination = destinationAfterLogin(json.role, from)
      if (!destination) {
        setPassword('')
        setNeedsGateLink(true)
        return
      }
      router.push(destination)
      router.refresh()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-[400px]">
        <LogoFull className="h-36 w-auto mx-auto mb-10" />

        <div className="card p-6 sm:p-8">
          <h1 className="h1 mb-2">Sign in</h1>
          <p className="meta mb-6">Choose your role, then enter its password.</p>
          {needsAdmin && (
            <p className="notice mb-6">Admin access required. Sign in as Admin.</p>
          )}

          {needsGateLink && (
            <p className="notice mb-6" role="status">
              You&apos;re signed in. Now open the gate link for your event on this phone. The organiser can send it to you.
            </p>
          )}

          <div className="seg mb-6" role="group" aria-label="Role">
            {(['staff', 'admin', 'gate'] as const).map(r => (
              <button key={r} type="button" aria-pressed={role === r} onClick={() => switchRole(r)}>
                {ROLE_LABELS[r].pill}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="field">
              <label htmlFor="password" className="label">{ROLE_LABELS[role].password}</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoFocus
                autoComplete="current-password"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'password-error' : undefined}
                className="input"
              />
              {error && <p id="password-error" className="field-error" role="alert">{error}</p>}
            </div>

            <button type="submit" disabled={loading || !password} className="btn btn-primary btn-block btn-lg">
              {loading ? 'Signing in…' : ROLE_LABELS[role].submit}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
