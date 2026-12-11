/**
 * Clears cookies belonging to this site once per browser profile.
 *
 * The completion marker lives in localStorage (not cookies), so removing cookies
 * does not remove the marker and a refresh/return visit will not repeat cleanup.
 * JavaScript cannot see or remove HttpOnly cookies. Cookies belonging to other
 * hosts are never touched; on shared hosts (for example *.github.io), parent
 * domains are deliberately not targeted.
 */
const CLEANUP_MARKER_PREFIX = 'howork-cookie-cleanup-v1:'

function getCookiePaths(pathname: string): string[] {
  const segments = pathname.split('/').filter(Boolean)
  const paths = new Set<string>(['/'])
  let current = ''

  for (const segment of segments) {
    current += `/${segment}`
    paths.add(current)
    paths.add(`${current}/`)
  }

  return [...paths]
}

/** Returns true if this call performed the one-time cleanup. */
export function clearSiteCookiesOnce(
  doc: Pick<Document, 'cookie'>,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  location: Pick<Location, 'hostname' | 'pathname' | 'protocol'>,
): boolean {
  const marker = `${CLEANUP_MARKER_PREFIX}${location.hostname}${location.pathname.replace(/\/$/, '') || '/'}`

  // Do not clear cookies if the marker cannot be read: otherwise every reload
  // could repeat the cleanup in browsers with blocked storage.
  try {
    if (storage.getItem(marker) === 'done') return false
  } catch {
    return false
  }

  const names = doc.cookie
    .split(';')
    .map((part) => part.trim().split('=')[0])
    .filter((name) => name.length > 0)

  const expires = 'Thu, 01 Jan 1970 00:00:00 GMT'
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  const paths = getCookiePaths(location.pathname)

  for (const name of names) {
    for (const path of paths) {
      const encodedName = name.trim()
      doc.cookie = `${encodedName}=; Max-Age=0; Expires=${expires}; Path=${path}; SameSite=Lax${secure}`
      // Also target cookies explicitly scoped to this exact host, but never
      // .github.io or any other parent domain shared by unrelated sites.
      doc.cookie = `${encodedName}=; Max-Age=0; Expires=${expires}; Path=${path}; Domain=${location.hostname}; SameSite=Lax${secure}`
    }
  }

  try {
    storage.setItem(marker, 'done')
  } catch {
    // If persistent storage is unavailable, do not claim one-time completion.
    return false
  }

  return true
}
