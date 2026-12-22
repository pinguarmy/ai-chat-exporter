import { mergeExtensionSettings, type ExtensionSettings } from '../../src/core/types'
import { describe, expect, it } from 'vitest'
import {
  isPrivateReferenceUrl,
  renderableMessageReferences,
  sanitizeReferenceUrl
} from '../../src/core/message-references'

describe('message reference privacy', () => {
  it('sanitizes at rendering and suppresses empty source entries', () => {
    expect(
      renderableMessageReferences(
        [
          { type: 'web', title: '', private: false },
          { type: 'web', title: 'Unsafe', url: 'javascript:alert(1)', private: false },
          {
            type: 'web',
            title: 'Public',
            url: 'https://user:password@example.com/doc',
            private: false
          },
          { type: 'web', title: 'Mail', url: 'https://mail.google.com/mail/u/0', private: false }
        ],
        'safe-links'
      )
    ).toEqual([
      { title: 'Unsafe' },
      { title: 'Public', url: 'https://example.com/doc' },
      { title: 'Mail' }
    ])
  })

  it('accepts only HTTP(S) URLs and removes credentials', () => {
    expect(sanitizeReferenceUrl('javascript:alert(1)')).toBeUndefined()
    expect(sanitizeReferenceUrl('file:///tmp/private')).toBeUndefined()
    expect(sanitizeReferenceUrl('https://user:pass@example.com/doc')).toBe(
      'https://example.com/doc'
    )
  })

  it('classifies account-scoped connector links as private', () => {
    expect(isPrivateReferenceUrl('https://mail.google.com/mail/u/0/#all/abc')).toBe(true)
    expect(isPrivateReferenceUrl('https://tenant.sharepoint.com/sites/private/doc')).toBe(true)
    expect(isPrivateReferenceUrl('https://example.com/public')).toBe(false)
  })

  it('treats DNS trailing-dot hostnames as the same private hosts', () => {
    expect(isPrivateReferenceUrl('https://mail.google.com./mail/u/0/#all/abc')).toBe(true)
    expect(isPrivateReferenceUrl('https://tenant.sharepoint.com./sites/private/doc')).toBe(true)
    expect(sanitizeReferenceUrl('https://mail.google.com./mail/u/0/#all/abc')).toBe(
      'https://mail.google.com/mail/u/0/#all/abc'
    )
    expect(
      renderableMessageReferences(
        [
          {
            type: 'file',
            title: 'Mail thread',
            url: 'https://mail.google.com./mail/u/0/#all/abc',
            private: true
          }
        ],
        'safe-links'
      )
    ).toEqual([{ title: 'Mail thread' }])
  })

  it('keeps unknown connector URLs out of safe-links exports', () => {
    expect(
      renderableMessageReferences(
        [{ type: 'unknown', title: 'Internal wiki', url: 'https://wiki.corp/page', private: true }],
        'safe-links'
      )
    ).toEqual([{ title: 'Internal wiki' }])
  })

  it('does not treat unset private as a public safe-links URL', () => {
    expect(
      renderableMessageReferences(
        [{ type: 'file', title: 'Account file', url: 'https://files.corp.example/doc' }],
        'safe-links'
      )
    ).toEqual([{ title: 'Account file' }])
  })

  it('defaults to titles and only exposes private URLs after explicit opt-in', () => {
    const references = [
      { type: 'web' as const, title: 'Public', url: 'https://example.com/public', private: false },
      {
        type: 'file' as const,
        title: 'Private',
        url: 'https://mail.google.com/mail/#all/abc',
        private: true
      }
    ]

    expect(renderableMessageReferences(references)).toEqual([
      { title: 'Public' },
      { title: 'Private' }
    ])
    expect(renderableMessageReferences(references, 'safe-links')).toEqual([
      { title: 'Public', url: 'https://example.com/public' },
      { title: 'Private' }
    ])
    expect(renderableMessageReferences(references, 'all-links')).toEqual([
      { title: 'Public', url: 'https://example.com/public' },
      { title: 'Private', url: 'https://mail.google.com/mail/#all/abc' }
    ])
  })
})

describe('default source reference setting', () => {
  const shown = (settings?: Partial<ExtensionSettings>) =>
    renderableMessageReferences(
      [
        { type: 'web', title: 'Public', url: 'https://example.com/a', private: false },
        {
          type: 'web',
          title: 'Mail',
          url: 'https://mail.google.com/mail/u/0/#inbox/1',
          private: false
        },
        { type: 'unknown', title: 'Unknown', url: 'https://example.com/b' }
      ],
      mergeExtensionSettings(settings).referenceExportMode
    ).map(reference => [reference.title, reference.url])

  it('links public sources and keeps private and unknown ones as titles', () => {
    expect(shown()).toEqual([
      ['Public', 'https://example.com/a'],
      ['Mail', undefined],
      ['Unknown', undefined]
    ])
  })

  it('keeps a stored choice of titles only', () => {
    expect(shown({ referenceExportMode: 'titles' }).every(([, url]) => url === undefined)).toBe(
      true
    )
  })
})
