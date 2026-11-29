import { describe, expect, it, vi } from 'vitest'
import { clearSiteCookiesOnce } from './first-visit-cookie-cleanup'

describe('clearSiteCookiesOnce', () => {
  it('clears visible site cookies and records completion once', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    }
    const writes: string[] = []
    const doc = {
      get cookie() {
        return 'session=abc; preference=dark'
      },
      set cookie(value: string) {
        writes.push(value)
      },
    }
    const location = { hostname: 'howoork.github.io', pathname: '/howork/', protocol: 'https:' }

    expect(clearSiteCookiesOnce(doc, storage, location)).toBe(true)
    expect(writes.length).toBeGreaterThan(0)
    expect(writes.some((value) => value.includes('Domain=howoork.github.io'))).toBe(true)
    expect(writes.some((value) => value.includes('Domain=.github.io'))).toBe(false)
    expect(clearSiteCookiesOnce(doc, storage, location)).toBe(false)
    expect(writes.length).toBeGreaterThan(0)
  })

  it('does not clear cookies when persistent storage is unavailable', () => {
    const setter = vi.fn()
    const doc = { cookie: 'session=abc' }
    const storage = {
      getItem: () => { throw new Error('storage blocked') },
      setItem: setter,
    }

    expect(
      clearSiteCookiesOnce(doc, storage, {
        hostname: 'howoork.github.io',
        pathname: '/howork/',
        protocol: 'https:',
      }),
    ).toBe(false)
    expect(setter).not.toHaveBeenCalled()
  })
})
