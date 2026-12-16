// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { StatusBadge } from './StatusBadge'

afterEach(cleanup)

describe('StatusBadge', () => {
  it.each([
    ['published', 'Published'],
    ['closed', 'Closed'],
    ['archived', 'Archived'],
  ] as const)('labels a %s event %j', (status, label) => {
    expect(render(<StatusBadge status={status} />).container.textContent).toBe(label)
  })

  it('shows a leftover draft as Published, since drafts sell like any Published event', () => {
    expect(render(<StatusBadge status="draft" />).container.textContent).toBe('Published')
  })
})
