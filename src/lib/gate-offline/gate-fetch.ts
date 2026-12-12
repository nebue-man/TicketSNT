// Why a Gate phone's request to the gate API failed, in words gate staff can act on.

/** What the phone got back: null when there was no reply (offline, blocked or timed out). */
export type GateReply = { ok: boolean; status: number; redirected: boolean } | null

export type GateFetchFailure = 'no_connection' | 'invalid_pin' | 'signed_out' | 'event_gone' | 'server_error'

export function gateFetchFailure(res: GateReply): GateFetchFailure | null {
  if (!res) return 'no_connection'
  // An ended session sends the request to the login page (middleware redirect).
  if (res.redirected || res.status === 401) return 'signed_out'
  if (res.ok) return null
  if (res.status === 403) return 'invalid_pin'
  if (res.status === 404) return 'event_gone'
  return 'server_error'
}

export function downloadFailureMessage(failure: GateFetchFailure, status: number | null): string {
  switch (failure) {
    case 'no_connection': return "Couldn't reach the server. Check this phone's connection and try again."
    case 'invalid_pin':   return 'Gate PIN no longer valid — ask the organiser for the new gate link.'
    case 'signed_out':    return 'This phone was signed out. Reload the page, sign in again, then download the gate list.'
    case 'event_gone':    return 'This event no longer exists. Ask the organiser for the current gate link.'
    case 'server_error':  return `The server couldn't prepare the gate list${status ? ` (error ${status})` : ''}. Try again in a minute; if it keeps failing, tell the organiser.`
  }
}

/** For Go online: the Offline scans stay on the phone whatever went wrong. */
export function uploadFailureMessage(failure: GateFetchFailure, status: number | null, scanCount: number): string {
  const kept = `Your ${scanCount} scan${scanCount === 1 ? ' is' : 's are'} kept on this phone`
  switch (failure) {
    case 'no_connection': return `Still offline — couldn't reach the server. ${kept}; check the connection and try again.`
    case 'invalid_pin':   return `Still offline — gate PIN no longer valid. ${kept}. Ask the organiser.`
    case 'signed_out':    return `Still offline — this phone was signed out. ${kept}. Reload the page, sign in again, then go online.`
    case 'event_gone':    return `Still offline — this event no longer exists. ${kept}. Tell the organiser.`
    case 'server_error':  return `Still offline — the server couldn't take the upload${status ? ` (error ${status})` : ''}. ${kept}; try again in a minute.`
  }
}
