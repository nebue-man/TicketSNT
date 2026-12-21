#!/usr/bin/env node
// Gate load test: rehearses a busy Doors against a deployed TicketSNT.
//
// It signs in as admin and as gate, creates a throwaway test event with one
// free Tier, sells it Reservations through /api/reserve, then has several
// pretend Gate phones scan them through /api/gate/scan-outcome at once —
// including the same ticket at two gates at the same moment, rescans, unknown
// tickets and a wrong gate PIN. It checks that every ticket was Admitted
// exactly once, that the Door count matches, and how long Scans took against
// the phone's 5 s limit (SCAN_TIMEOUT_MS). At the end it Deletes the event (ADR-0009: hidden, records kept).
//
// It writes to whatever database the deploy uses. Point it at a preview
// deploy, and check first which Supabase project that preview talks to.
//
//   LOAD_BASE_URL=https://<preview>.vercel.app \
//   LOAD_ADMIN_PASSWORD=... LOAD_GATE_PASSWORD=... \
//   node scripts/load-test-gate.mjs [options]
//
// Options (defaults in brackets):
//   --reservations N  Reservations to sell, 1–4 tickets each        [300]
//   --gates N         Gate phones scanning at once                   [4]
//   --pace MS         Pause between one gate's Scans; 0 = flat out   [1500]
//   --race SHARE      Share of tickets scanned at 2 gates at once    [0.1]
//   --rescan SHARE    Share of tickets scanned again later           [0.05]
//   --bogus N         Scans of tickets that don't exist              [10]
//   --wrong-pin N     Scans with a wrong gate PIN                    [5]
//   --keep            Leave the test event as it is (don't Delete)
//
// Optional: VERCEL_BYPASS_SECRET, if the preview has Deployment Protection
// (Vercel → Settings → Deployment Protection → Protection Bypass for Automation).
//
// Exit code 0 when every check passed, 1 when one failed, 2 on a setup error.

const SCAN_TIMEOUT_MS = 5000    // the phone shows Not checked after this (src/lib/gate-scan/phone.ts)
const REQUEST_LIMIT_MS = 30000  // the script waits longer, to measure how slow a slow Scan was
const SEED_CONCURRENCY = 8

// ── Settings ─────────────────────────────────────────────────────────────────

function readOptions(argv) {
  const o = { reservations: 300, gates: 4, pace: 1500, race: 0.1, rescan: 0.05, bogus: 10, wrongPin: 5, keep: false }
  const names = { '--reservations': 'reservations', '--gates': 'gates', '--pace': 'pace', '--race': 'race',
    '--rescan': 'rescan', '--bogus': 'bogus', '--wrong-pin': 'wrongPin' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--keep') { o.keep = true; continue }
    if (a === '--help' || a === '-h') { o.help = true; continue }
    const key = names[a]
    const value = Number(argv[i + 1])
    if (!key || !Number.isFinite(value) || value < 0) throw new Error(`Unknown option or bad value: ${a} ${argv[i + 1] ?? ''}`)
    o[key] = value
    i++
  }
  if (o.reservations < 1 || o.gates < 1) throw new Error('--reservations and --gates must be at least 1')
  if (o.race > 1 || o.rescan > 1) throw new Error('--race and --rescan are shares between 0 and 1')
  return o
}

const baseUrl = (process.env.LOAD_BASE_URL ?? '').replace(/\/+$/, '')
const adminPassword = process.env.LOAD_ADMIN_PASSWORD
const gatePassword = process.env.LOAD_GATE_PASSWORD
const bypass = process.env.VERCEL_BYPASS_SECRET

// ── HTTP ─────────────────────────────────────────────────────────────────────

async function call(path, { method = 'POST', body, cookie, limitMs = REQUEST_LIMIT_MS } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (cookie) headers.cookie = cookie
  if (bypass) headers['x-vercel-protection-bypass'] = bypass
  const started = performance.now()
  try {
    const res = await fetch(baseUrl + path, {
      method, headers, redirect: 'manual',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(limitMs),
    })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* not JSON: kept as text */ }
    return { status: res.status, json, text, res, ms: performance.now() - started }
  } catch (err) {
    return { status: 0, json: null, text: String(err?.cause?.code ?? err?.name ?? err), ms: performance.now() - started }
  }
}

function explain(r) {
  if (r.status >= 300 && r.status < 400) return `HTTP ${r.status} → ${r.res.headers.get('location')} (signed out, or Deployment Protection)`
  return `HTTP ${r.status}: ${(r.json?.error ?? r.text).toString().slice(0, 200)}`
}

async function signIn(role, password) {
  const r = await call('/api/auth/login', { body: { role, password } })
  if (r.status !== 200) throw new Error(`Sign in as ${role} failed — ${explain(r)}`)
  const cookie = r.res.headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith('snt_session='))
  if (!cookie) throw new Error(`Sign in as ${role} gave no session cookie`)
  return cookie
}

// ── Setup: event, Tier, Reservations ─────────────────────────────────────────

async function createTestEvent(admin, capacity, gatePin) {
  const startsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  const name = `LOAD TEST ${new Date().toISOString().slice(0, 16).replace('T', ' ')} — safe to ignore`
  const ev = await call('/api/admin/events', { cookie: admin, body: {
    name, date_time: startsAt, venue: 'Load test', description: 'Made by scripts/load-test-gate.mjs.',
    max_per_reservation: 8, gate_pin: gatePin,
  } })
  if (ev.status !== 201 || !ev.json?.id) throw new Error(`Creating the test event failed — ${explain(ev)}`)

  const tier = await call(`/api/admin/events/${ev.json.id}/tiers`, { cookie: admin, body: { name: 'Load test', price: 0, capacity } })
  if (tier.status !== 201) throw new Error(`Creating the test Tier failed — ${explain(tier)}`)
  if (!tier.json?.id) throw new Error('The Tier route did not return the Tier id: deploy this branch (test/load-test) first')
  return { eventId: ev.json.id, tierId: tier.json.id, name }
}

async function sellReservations(admin, eventId, tierId, count) {
  const sold = []
  const failures = []
  const latencies = []
  let next = 0
  async function seller() {
    while (next < count) {
      const n = next++
      const quantity = 1 + Math.floor(Math.random() * 4)
      const r = await call(`/api/reserve?eventId=${eventId}`, { cookie: admin, body: {
        buyer_name: `Load Test ${n + 1}`, buyer_email: `load-test-${n + 1}@example.com`,
        buyer_phone: '0700000000', buyer_nic: 'LOADTEST', consent: true,
        items: [{ ticket_type_id: tierId, quantity }],
      } })
      latencies.push(r.ms)
      if (r.status === 201 && r.json?.reservationId) sold.push({ id: r.json.reservationId, quantity })
      else failures.push(explain(r))
      if ((sold.length + failures.length) % 50 === 0) process.stdout.write(`  ${sold.length + failures.length}/${count}\n`)
    }
  }
  await Promise.all(Array.from({ length: SEED_CONCURRENCY }, seller))
  return { sold, failures, latencies }
}

// ── The scan plan ────────────────────────────────────────────────────────────

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * One job is one person at a gate. A race job is the same ticket held up at
 * two gates at once (a screenshot shared with a friend): both Scans go out
 * together. Rescans, unknown tickets and wrong PINs come after the crowd.
 */
function planScans(sold, o, gatePin) {
  const first = shuffle(sold.map(t => ({ kind: 'first', id: t.id, copies: Math.random() < o.race ? 2 : 1 })))
  const rescans = shuffle([...sold]).slice(0, Math.round(sold.length * o.rescan)).map(t => ({ kind: 'rescan', id: t.id, copies: 1 }))
  const bogus = Array.from({ length: o.bogus }, (_, i) => ({ kind: 'bogus', id: `RES-ZZ${String(i).padStart(4, '0')}`, copies: 1 }))
  const wrongPin = Array.from({ length: o.wrongPin }, (_, i) => ({ kind: 'wrong_pin', id: sold[i % sold.length].id, copies: 1 }))
  const late = shuffle([...rescans, ...bogus, ...wrongPin])
  // Spread the late jobs through the second half of the crowd, as at a real door.
  const half = Math.floor(first.length / 2)
  const tail = first.slice(half)
  late.forEach(job => tail.splice(Math.floor(Math.random() * (tail.length + 1)), 0, job))
  return [...first.slice(0, half), ...tail].map(job => ({ ...job, pin: job.kind === 'wrong_pin' ? wrongPinFor(gatePin) : gatePin }))
}

function wrongPinFor(pin) {
  return pin === '0000' ? '1111' : '0000'
}

// ── Scanning ─────────────────────────────────────────────────────────────────

async function scan(gate, eventId, job, gateNo) {
  const r = await call('/api/gate/scan-outcome', { cookie: gate, body: { reservationId: job.id, eventId, gatePin: job.pin } })
  return {
    job, gateNo, ms: r.ms, status: r.status,
    outcome: r.status === 200 ? r.json?.outcome : null,
    reason: r.json?.reason ?? null,
    doorCount: r.json?.doorCount ?? null,
    error: r.status === 200 ? null : explain(r),
    at: Date.now(),
  }
}

async function runGates(gate, eventId, plan, o) {
  const results = []
  let next = 0
  let done = 0
  const startedAt = performance.now()
  async function gateWorker(gateNo) {
    // Gates don't open in lockstep.
    await sleep(Math.random() * Math.min(o.pace, 1000))
    while (next < plan.length) {
      const job = plan[next++]
      const scans = Array.from({ length: job.copies }, (_, c) => scan(gate, eventId, job, c === 0 ? gateNo : (gateNo + 1) % o.gates))
      results.push(...await Promise.all(scans))
      done++
      if (done % 50 === 0) process.stdout.write(`  ${done}/${plan.length} people through\n`)
      if (o.pace > 0) await sleep(o.pace * (0.5 + Math.random()))
    }
  }
  await Promise.all(Array.from({ length: o.gates }, (_, g) => gateWorker(g)))
  return { results, seconds: (performance.now() - startedAt) / 1000 }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

// ── Checks and report ────────────────────────────────────────────────────────

function percentile(sorted, p) {
  if (!sorted.length) return NaN
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
}

function latencyLine(ms) {
  const s = [...ms].sort((a, b) => a - b)
  const f = v => `${Math.round(v)} ms`
  return `p50 ${f(percentile(s, 50))} · p90 ${f(percentile(s, 90))} · p95 ${f(percentile(s, 95))} · p99 ${f(percentile(s, 99))} · max ${f(s[s.length - 1])}`
}

function check(sold, results, finalCount) {
  const problems = []
  const warnings = []
  const byTicket = new Map(sold.map(t => [t.id, []]))
  for (const r of results) if (r.job.kind !== 'bogus' && r.job.kind !== 'wrong_pin') byTicket.get(r.job.id)?.push(r)

  let doubleAdmits = 0, neverAdmitted = 0
  for (const [id, scans] of byTicket) {
    const admitted = scans.filter(s => s.outcome === 'admitted').length
    if (admitted > 1) { doubleAdmits++; problems.push(`${id} was Admitted ${admitted} times`) }
    const answered = scans.some(s => s.status === 200)
    if (admitted === 0 && answered) { neverAdmitted++; problems.push(`${id} was never Admitted (${scans.map(s => s.outcome ?? s.error).join(', ')})`) }
    if (admitted === 0 && !answered) warnings.push(`${id} got no answer at all — at a real gate it would be Not checked`)
  }

  for (const r of results.filter(r => r.status === 200)) {
    if (r.job.kind === 'bogus' && !(r.outcome === 'not_admitted' && r.reason === 'not_found'))
      problems.push(`Unknown ticket ${r.job.id} answered ${r.outcome}/${r.reason}`)
    if (r.job.kind === 'wrong_pin' && !(r.outcome === 'not_admitted' && r.reason === 'invalid_pin'))
      problems.push(`Wrong PIN for ${r.job.id} answered ${r.outcome}/${r.reason}`)
    if (r.job.kind === 'wrong_pin' && r.doorCount?.status !== 'withheld')
      problems.push(`Wrong PIN for ${r.job.id} was sent the Door count`)
  }

  const expectedTickets = sold.reduce((n, t) => n + t.quantity, 0)
  const admittedTickets = sold
    .filter(t => byTicket.get(t.id).some(s => s.outcome === 'admitted'))
    .reduce((n, t) => n + t.quantity, 0)
  if (!finalCount) warnings.push('Could not read the final Door count from the admin API')
  else {
    if (finalCount.ticketsSold !== expectedTickets) problems.push(`Door count says ${finalCount.ticketsSold} tickets sold; the script sold ${expectedTickets}`)
    if (finalCount.ticketsAdmitted !== admittedTickets) problems.push(`Door count says ${finalCount.ticketsAdmitted} tickets admitted; the Scans admitted ${admittedTickets}`)
  }

  return { problems, warnings, doubleAdmits, neverAdmitted, expectedTickets, admittedTickets }
}

function report({ o, setup, seeding, run, checks, finalCount }) {
  const { results, seconds } = run
  const answered = results.filter(r => r.status === 200)
  const failed = results.filter(r => r.status !== 200)
  const slow = answered.filter(r => r.ms > SCAN_TIMEOUT_MS)
  const countUnavailable = answered.filter(r => r.doorCount?.status === 'unavailable').length
  const outcomes = {}
  for (const r of answered) {
    const key = r.outcome === 'not_admitted' ? `not_admitted/${r.reason}` : r.outcome
    outcomes[key] = (outcomes[key] ?? 0) + 1
  }
  const races = results.filter(r => r.job.copies === 2)
  const raceTickets = new Set(races.map(r => r.job.id)).size

  const firstTen = [...results].sort((a, b) => a.at - b.at).slice(0, 10).map(r => r.ms)

  console.log('\n══ Gate load test ══════════════════════════════════════════')
  console.log(`Deploy        ${baseUrl}`)
  console.log(`Test event    ${setup.name} (${setup.eventId})`)
  console.log(`Settings      ${o.gates} gates · pace ${o.pace} ms · race ${o.race} · rescan ${o.rescan} · ${o.bogus} unknown · ${o.wrongPin} wrong PIN`)
  console.log('\nSelling (setup)')
  console.log(`  ${seeding.sold.length} Reservations, ${checks.expectedTickets} tickets; ${seeding.failures.length} failed`)
  console.log(`  ${latencyLine(seeding.latencies)}`)
  console.log('\nScanning')
  console.log(`  ${results.length} Scans in ${seconds.toFixed(1)} s = ${Math.round(results.length / seconds * 60)} Scans/min (${Math.round(results.length / seconds * 3600)}/h)`)
  console.log(`  ${latencyLine(results.map(r => r.ms))}`)
  console.log(`  First 10 Scans (cold start?): ${firstTen.map(Math.round).join(', ')} ms`)
  console.log(`  Outcomes: ${Object.entries(outcomes).map(([k, v]) => `${k} ${v}`).join(' · ')}`)
  for (const key of Object.keys(outcomes)) {
    const ms = answered.filter(r => (r.outcome === 'not_admitted' ? `not_admitted/${r.reason}` : r.outcome) === key).map(r => r.ms)
    console.log(`    ${key.padEnd(26)} ${latencyLine(ms)}`)
  }
  console.log(`  Same ticket at 2 gates at once: ${raceTickets} tickets`)
  console.log(`  No answer (HTTP error or network): ${failed.length}`)
  console.log(`  Over ${SCAN_TIMEOUT_MS / 1000} s (phone would show Not checked): ${slow.length}`)
  console.log(`  Door count unavailable on the answer (over its 1.5 s cap): ${countUnavailable}`)
  if (finalCount) console.log(`  Final Door count: ${finalCount.ticketsAdmitted} admitted / ${finalCount.ticketsSold} sold`)

  if (failed.length) {
    const kinds = {}
    for (const r of failed) kinds[r.error] = (kinds[r.error] ?? 0) + 1
    console.log('\nErrors')
    for (const [k, v] of Object.entries(kinds)) console.log(`  ${v} × ${k}`)
  }
  if (checks.warnings.length) {
    console.log('\nWarnings')
    for (const w of checks.warnings.slice(0, 20)) console.log(`  ! ${w}`)
  }

  const pass = checks.problems.length === 0 && failed.length === 0 && slow.length === 0
  console.log('\nChecks')
  console.log(`  ${checks.doubleAdmits === 0 ? '✓' : '✗'} No ticket Admitted twice`)
  console.log(`  ${checks.neverAdmitted === 0 ? '✓' : '✗'} Every answered ticket Admitted once`)
  console.log(`  ${failed.length === 0 ? '✓' : '✗'} Every Scan answered`)
  console.log(`  ${slow.length === 0 ? '✓' : '✗'} Every Scan under ${SCAN_TIMEOUT_MS / 1000} s`)
  for (const p of checks.problems.slice(0, 30)) console.log(`  ✗ ${p}`)
  if (checks.problems.length > 30) console.log(`  … and ${checks.problems.length - 30} more`)
  console.log(`\n${pass ? 'PASS' : 'FAIL'}`)
  return pass
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const o = readOptions(process.argv.slice(2))
  if (o.help) { console.log('See the comment at the top of scripts/load-test-gate.mjs.'); return 0 }
  if (!baseUrl || !adminPassword || !gatePassword) {
    console.error('Set LOAD_BASE_URL, LOAD_ADMIN_PASSWORD and LOAD_GATE_PASSWORD. See the top of this file.')
    return 2
  }

  console.log(`Signing in to ${baseUrl}…`)
  const admin = await signIn('admin', adminPassword)
  const gate = await signIn('gate', gatePassword)

  const gatePin = String(1000 + Math.floor(Math.random() * 9000))
  const setup = await createTestEvent(admin, o.reservations * 4, gatePin)
  console.log(`Created test event ${setup.eventId} (gate PIN ${gatePin})`)

  let pass = false
  try {
    console.log(`Selling ${o.reservations} Reservations…`)
    const seeding = await sellReservations(admin, setup.eventId, setup.tierId, o.reservations)
    if (!seeding.sold.length) throw new Error(`No Reservation could be sold — first error: ${seeding.failures[0]}`)

    const plan = planScans(seeding.sold, o, gatePin)
    console.log(`Opening ${o.gates} gates: ${plan.length} people…`)
    const run = await runGates(gate, setup.eventId, plan, o)

    const dc = await call(`/api/admin/events/${setup.eventId}/door-count`, { method: 'GET', cookie: admin })
    const finalCount = dc.status === 200 ? dc.json : null
    const checks = check(seeding.sold, run.results, finalCount)
    if (seeding.failures.length) checks.problems.push(`${seeding.failures.length} Reservations failed to sell — first: ${seeding.failures[0]}`)
    pass = report({ o, setup, seeding, run, checks, finalCount })
  } finally {
    if (o.keep) console.log(`\nKept the test event ${setup.eventId}. Delete it in admin when done.`)
    else {
      const r = await call(`/api/admin/events/${setup.eventId}`, { method: 'DELETE', cookie: admin })
      console.log(r.status === 200
        ? `\nDeleted the test event (hidden under Show deleted; its records are kept).`
        : `\nCould not Delete the test event ${setup.eventId} — Delete it in admin. ${explain(r)}`)
    }
  }
  return pass ? 0 : 1
}

main().then(
  code => process.exit(code),
  err => { console.error(`\nSetup error: ${err.message}`); process.exit(2) },
)
