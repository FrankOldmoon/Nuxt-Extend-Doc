import { describe, it, expect } from 'vitest'
import {
  richTextToPlain,
  docReadingTime,
  formatDocDate
} from '../../app/composables/useDoc'

describe('richTextToPlain', () => {
  it('returns empty string for falsy / non-object input', () => {
    expect(richTextToPlain(null)).toBe('')
    expect(richTextToPlain(undefined)).toBe('')
    expect(richTextToPlain('plain string')).toBe('')
    expect(richTextToPlain('')).toBe('')
  })

  it('returns empty string for an object without text nodes', () => {
    expect(richTextToPlain({})).toBe('')
    expect(richTextToPlain({ type: 'doc', content: [] })).toBe('')
  })

  it('extracts text from a flat paragraph', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'World' }] }
      ]
    }
    expect(richTextToPlain(doc)).toBe('Hello World')
  })

  it('walks nested nodes and ignores non-text nodes', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }]
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }]
            }
          ]
        }
      ]
    }
    expect(richTextToPlain(doc)).toBe('Title A B')
  })

  it('collects text across multiple marks in one node', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'The ' },
            { type: 'text', text: 'quick', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' fox' }
          ]
        }
      ]
    }
    expect(richTextToPlain(doc)).toBe('The  quick  fox')
  })
})

describe('docReadingTime', () => {
  it('returns 1 for empty/null/undefined content', () => {
    expect(docReadingTime('')).toBe(1)
    expect(docReadingTime('   ')).toBe(1)
    expect(docReadingTime(null)).toBe(1)
    expect(docReadingTime(undefined)).toBe(1)
  })

  it('estimates ~250 words per minute for CJK-rich text', () => {
    // ~500 CJK chars → ~125 words → 1 min
    expect(docReadingTime('文'.repeat(500))).toBe(1)
    // ~1000 CJK chars → ~250 words → 1 min
    expect(docReadingTime('文'.repeat(1000))).toBe(1)
    // ~1500 CJK chars → ~375 words → 2 min
    expect(docReadingTime('文'.repeat(1500))).toBe(2)
  })

  it('reads from a Tiptap JSON document', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '文'.repeat(1500) }] }] }
    expect(docReadingTime(doc)).toBe(2)
  })
})

describe('formatDocDate', () => {
  it('returns empty string for null/undefined/empty', () => {
    expect(formatDocDate(null)).toBe('')
    expect(formatDocDate(undefined)).toBe('')
    expect(formatDocDate('')).toBe('')
  })

  it('formats a valid ISO date string', () => {
    // Node reactive to the runtime locale (like the host blog module); assert the
    // core components appear rather than a locale-specific shape.
    const result = formatDocDate('2026-03-15T00:00:00.000Z')
    expect(result).toContain('2026')
    expect(result).toContain('15')
  })

  it('accepts a Date instance', () => {
    expect(formatDocDate(new Date('2026-03-15T00:00:00.000Z'))).toContain('2026')
  })
})