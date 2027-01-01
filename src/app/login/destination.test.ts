import { describe, expect, it } from 'vitest'
import { destinationAfterLogin } from './destination'

describe('destinationAfterLogin', () => {
  it.each([
    ['admin', '/events/1', '/admin/events'],
    ['staff', '/events/1', '/events/1'],
    ['staff', null, '/'],
    ['gate', '/gate/ev1?pin=AB12', '/gate/ev1?pin=AB12'],
    // Gate sessions open only gate pages; anywhere else sends them back to sign in.
    ['gate', null, null],
    ['gate', '/', null],
    // Never off this site.
    ['staff', 'https://evil.test', '/'],
    ['staff', '//evil.test', '/'],
    ['staff', '/\\evil.test', '/'],
  ])('%s coming from %s goes to %s', (role, from, to) => {
    expect(destinationAfterLogin(role, from)).toBe(to)
  })
})
