'use client'

import { useState, type ReactNode } from 'react'
import { LogoMark } from '@/components/Logo'

// An event's Flyer (see GLOSSARY.md), filling its parent box. With no Flyer,
// or one that can't be loaded (e.g. the linked image was moved), it shows
// `fallback`, by default the SNT mark centred.
export function Flyer({ url, eventName, fallback }: {
  url: string | null
  eventName: string
  fallback?: ReactNode
}) {
  const src = url?.trim() || null
  // Remembers which URL failed, so a replaced Flyer gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    return fallback ?? (
      <div className="w-full h-full grid place-content-center bg-surface">
        <LogoMark />
      </div>
    )
  }

  return (
    // A plain <img>: Flyers are linked from any site, so next/image's host allow-list doesn't fit.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`${eventName} flyer`} onError={() => setFailedSrc(src)}
      // The page is server-rendered, so the image may already have failed before
      // React attached onError; a finished load with no width means it did.
      ref={img => { if (img?.complete && img.naturalWidth === 0) setFailedSrc(src) }}
      className="w-full h-full object-cover" />
  )
}
