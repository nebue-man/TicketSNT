// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { Flyer } from './Flyer'

afterEach(cleanup)

describe('Flyer', () => {
  it("shows the event's Flyer image", () => {
    render(<Flyer url="https://snt.example/closure.jpg" eventName="Closure" />)
    expect(screen.getByRole('img', { name: 'Closure flyer' }).getAttribute('src'))
      .toBe('https://snt.example/closure.jpg')
  })

  it.each([null, '', '   '])('shows the SNT mark when the event has no Flyer (%j)', url => {
    const { container } = render(<Flyer url={url} eventName="Closure" />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(container.querySelector('img.mark')).not.toBeNull()
  })

  it("falls back to the SNT mark when the Flyer can't be loaded", () => {
    const { container } = render(<Flyer url="https://snt.example/gone.jpg" eventName="Closure" />)
    fireEvent.error(screen.getByRole('img', { name: 'Closure flyer' }))
    expect(screen.queryByRole('img')).toBeNull()
    expect(container.querySelector('img.mark')).not.toBeNull()
  })

  it('falls back to the SNT mark when the Flyer had already failed before the page came alive', () => {
    // A server-rendered <img> can fail before React attaches onError: the browser
    // then reports it as finished loading with no width.
    const proto = HTMLImageElement.prototype
    const complete = vi.spyOn(proto, 'complete', 'get').mockReturnValue(true)
    const width = vi.spyOn(proto, 'naturalWidth', 'get').mockReturnValue(0)
    try {
      const { container } = render(<Flyer url="https://snt.example/gone.jpg" eventName="Closure" />)
      expect(screen.queryByRole('img')).toBeNull()
      expect(container.querySelector('img.mark')).not.toBeNull()
    } finally {
      complete.mockRestore()
      width.mockRestore()
    }
  })

  it('shows the new Flyer after a broken one is replaced', () => {
    const { rerender } = render(<Flyer url="https://snt.example/gone.jpg" eventName="Closure" />)
    fireEvent.error(screen.getByRole('img', { name: 'Closure flyer' }))
    rerender(<Flyer url="https://snt.example/new.jpg" eventName="Closure" />)
    expect(screen.getByRole('img', { name: 'Closure flyer' }).getAttribute('src'))
      .toBe('https://snt.example/new.jpg')
  })
})
