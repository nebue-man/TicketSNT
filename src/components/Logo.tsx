// The SNT logo in white, for the app's dark screens. The artwork is trimmed from
// public/logo-white.png (public/logo-black.png is the same logo for light backgrounds).
//
// Plain <img>s of imported files: they're served from /_next/static, so they load
// before sign-in and the gate service worker keeps them for offline use (ADR-0004).
// next/image's /_next/image URLs aren't cached there.
/* eslint-disable @next/next/no-img-element */
import mark from '@/assets/logo-mark-white.png'
import full from '@/assets/logo-full-white.png'

export const LOGO_MARK_SRC = mark.src

/** The diamond alone, for small sizes. Decorative unless given an `alt`. */
export function LogoMark({ alt = '', className = '' }: { alt?: string; className?: string }) {
  return <img src={mark.src} width={mark.width} height={mark.height} alt={alt} className={`mark ${className}`} />
}

/** The diamond with the company name under it; needs room for the name to be readable. */
export function LogoFull({ className = '' }: { className?: string }) {
  return <img src={full.src} width={full.width} height={full.height} alt="SNT Entertainments" className={className} />
}
