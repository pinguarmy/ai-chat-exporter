// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { conversationToHtml } from '../../../src/core/export-html'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { t, type Locale } from '../../../src/core/i18n'
import { STRINGS } from '../../helpers/i18n-catalogs'
import type { Conversation, ExportOptions } from '../../../src/core/types'

const LOCALES: Locale[] = ['en', 'zh-CN', 'zh-TW', 'de', 'ja', 'ko']

const imageConversation: Conversation = {
  id: 'c',
  title: 'Images',
  platform: 'claude',
  url: '',
  messages: [
    { id: 'u', role: 'user', content: 'Show me' },
    {
      id: 'm',
      role: 'assistant',
      content: 'Result',
      attachments: [{ type: 'image', name: '', url: '' }]
    }
  ]
}

const baseOptions: ExportOptions = {
  format: 'markdown',
  includeMetadata: true,
  includeImages: true,
  includeCodeBlocks: true,
  exportArtifacts: true
}

describe('exported-document image labels', () => {
  it('labels an unavailable image in English Markdown and HTML', () => {
    expect(conversationToMarkdown(imageConversation, baseOptions)).toContain(
      '- Image attachment (Image unavailable)'
    )
    expect(conversationToHtml(imageConversation, { ...baseOptions, format: 'pdf' })).toContain(
      'Image (image unavailable)'
    )
  })

  it('translates the unavailable-image label for a non-English locale', () => {
    const markdown = conversationToMarkdown(imageConversation, { ...baseOptions, locale: 'de' })
    expect(markdown).toContain(`- ${t('Image attachment', 'de')} (${t('Image unavailable', 'de')})`)
    expect(markdown).not.toContain('Image unavailable)')
  })
})

describe('Platform label', () => {
  it('is translated for every locale and used in exported Markdown', () => {
    const labels = new Map(LOCALES.map(locale => [locale, t('Platform', locale)]))
    expect(labels.get('en')).toBe('Platform')
    expect(labels.get('de')).toBe('Plattform')
    expect(labels.get('ja')).toBe('プラットフォーム')
    expect(labels.get('ko')).toBe('플랫폼')
    for (const locale of LOCALES.filter(locale => locale !== 'en'))
      expect(labels.get(locale)).not.toBe('Platform')
    const linked = { ...imageConversation, url: 'https://claude.ai/chat/c' }
    const markdown = conversationToMarkdown(linked, { ...baseOptions, locale: 'ko' })
    expect(t('Open original chat', 'ko')).not.toBe('Open original chat')
    expect(markdown).toContain(
      `Claude · [${t('Open original chat', 'ko')}](https://claude.ai/chat/c)`
    )
  })
})

describe('new catalogue keys', () => {
  const KEYS = [
    'Settings could not be saved.',
    'Settings could not be saved. Please retry.',
    'Image attachment',
    'image unavailable'
  ] as const

  it.each(KEYS)('%s has a translation in every non-English locale', key => {
    const english = STRINGS.en[key]
    expect(english).toBe(key)
    for (const locale of LOCALES.filter(locale => locale !== 'en')) {
      expect(STRINGS[locale][key], `${locale}: ${key}`).not.toBe(english)
    }
  })
})
