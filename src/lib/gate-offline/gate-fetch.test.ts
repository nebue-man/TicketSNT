import { describe, it, expect } from 'vitest'
import { gateFetchFailure, downloadFailureMessage, uploadFailureMessage } from './gate-fetch'

const reply = (status: number, redirected = false) => ({ ok: status >= 200 && status < 300, status, redirected })

describe('gateFetchFailure', () => {
  it('is null for a good reply', () => {
    expect(gateFetchFailure(reply(200))).toBeNull()
  })

  it.each([
    ['no reply at all (offline, blocked or timed out)', null, 'no_connection'],
    ['a wrong gate PIN', reply(403), 'invalid_pin'],
    ['a request sent to the login page because the session ended', reply(200, true), 'signed_out'],
    ['a 401', reply(401), 'signed_out'],
    ['an event that no longer exists', reply(404), 'event_gone'],
    ['a server error', reply(500), 'server_error'],
  ] as const)('tells apart %s', (_name, res, kind) => {
    expect(gateFetchFailure(res)).toBe(kind)
  })
})

describe('downloadFailureMessage', () => {
  it('tells a signed-out phone to sign in again', () => {
    expect(downloadFailureMessage('signed_out', null)).toBe(
      'This phone was signed out. Reload the page, sign in again, then download the gate list.')
  })

  it('shows the error code for a server error, so staff can report it', () => {
    expect(downloadFailureMessage('server_error', 500)).toBe(
      "The server couldn't prepare the gate list (error 500). Try again in a minute; if it keeps failing, tell the organiser.")
  })

  it('points at the connection only when there was no reply', () => {
    expect(downloadFailureMessage('no_connection', null)).toBe(
      "Couldn't reach the server. Check this phone's connection and try again.")
  })
})

describe('uploadFailureMessage', () => {
  it('says the scans are kept and tells a signed-out phone to sign in again', () => {
    expect(uploadFailureMessage('signed_out', null, 3)).toBe(
      'Still offline — this phone was signed out. Your 3 scans are kept on this phone. Reload the page, sign in again, then go online.')
  })

  it('shows the error code for a server error', () => {
    expect(uploadFailureMessage('server_error', 502, 1)).toBe(
      "Still offline — the server couldn't take the upload (error 502). Your 1 scan is kept on this phone; try again in a minute.")
  })

  it('points at the connection only when there was no reply', () => {
    expect(uploadFailureMessage('no_connection', null, 2)).toBe(
      "Still offline — couldn't reach the server. Your 2 scans are kept on this phone; check the connection and try again.")
  })
})
