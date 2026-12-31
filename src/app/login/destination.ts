/**
 * Where to go after signing in; `from` is the page the person was sent here from.
 * null for gate staff who didn't come from a gate link: a gate session opens
 * only gate pages, and each event has its own link, so there is no home for them.
 */
export function destinationAfterLogin(role: string | undefined, from: string | null): string | null {
  // Admin always lands on the dashboard; staff recovers the page they came from.
  if (role === 'admin') return '/admin/events'
  if (role === 'gate') return from?.startsWith('/gate/') ? from : null
  // Only paths on this site: browsers read // and /\ as another host.
  return from && /^\/(?![/\\])/.test(from) ? from : '/'
}
