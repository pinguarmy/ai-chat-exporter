/**
 * Optional access to image hosts that only the extension background can read.
 *
 * - Gemini generated images are served from lh3.googleusercontent.com
 *   (redirecting to lh3.google.com) without CORS headers and only with the
 *   user's Google cookies.
 * - ChatGPT Intelligent UI web-search images are served publicly from
 *   images.openai.com, but without CORS headers, so a PDF cannot draw them.
 *
 * These hosts are optional host permissions: they are requested from the
 * export click itself (a user gesture), in one prompt, and only for the hosts
 * a PDF/ZIP export actually needs. Declining, or a browser without the API,
 * leaves "could not be downloaded" placeholders.
 */
import type { AttachmentAssetRef, Conversation, ExportOptions } from '../core/types'
import {
  hasPendingAssets,
  isChatGptWebImageRef,
  shouldResolveExportAssets,
  type AssetFetchOutcome
} from '../core/asset-resolution'
import { CHATGPT_WEB_IMAGE_ORIGINS } from '../core/dil-images'
import { GEMINI_IMAGE_ORIGINS } from '../providers/gemini/images'
import { GeminiAssetDownloader } from '../providers/gemini/asset-download'
import { ChatGptWebImageDownloader } from '../providers/chatgpt-web-image-download'
import type { HostImageDownloader } from '../providers/asset-download'

interface ImageHostRoute {
  matches(ref: AttachmentAssetRef): boolean
  origins: string[]
  create(): HostImageDownloader
  downloader?: HostImageDownloader
}

const ROUTES: ImageHostRoute[] = [
  {
    matches: ref => ref.provider === 'gemini',
    origins: GEMINI_IMAGE_ORIGINS,
    create: () => new GeminiAssetDownloader()
  },
  {
    matches: isChatGptWebImageRef,
    origins: CHATGPT_WEB_IMAGE_ORIGINS,
    create: () => new ChatGptWebImageDownloader()
  }
]

/** The image hosts this export would download from (empty when none is needed). */
export function exportImageHostOrigins(
  conversation: Conversation | null | undefined,
  options: Pick<ExportOptions, 'format' | 'archiveBundle' | 'includeImages' | 'safeShare'>
): string[] {
  if (!conversation || !shouldResolveExportAssets(options)) return []
  return ROUTES.filter(route => hasPendingAssets(conversation, route.matches)).flatMap(
    route => route.origins
  )
}

/**
 * Ask for the image hosts, in one prompt. Call synchronously from the click
 * handler, before any await, or the browser refuses for lack of a user
 * gesture. Resolves without a prompt when access was already granted; never
 * rejects.
 */
export function requestImageHostAccess(origins: string[]): Promise<boolean> {
  try {
    const request = globalThis.chrome?.permissions?.request
    if (!origins.length || typeof request !== 'function') return Promise.resolve(false)
    return Promise.resolve(chrome.permissions.request({ origins })).then(
      granted => granted === true,
      () => false
    )
  } catch {
    return Promise.resolve(false)
  }
}

/**
 * Request the hosts this export needs, or do nothing (undefined) when it
 * needs none. Same gesture rule as `requestImageHostAccess`.
 */
export function requestExportImageHostAccess(
  conversation: Conversation | null | undefined,
  options: Pick<ExportOptions, 'format' | 'archiveBundle' | 'includeImages' | 'safeShare'>
): Promise<boolean> | undefined {
  const origins = exportImageHostOrigins(conversation, options)
  return origins.length ? requestImageHostAccess(origins) : undefined
}

/** Whether the hosts are currently granted (false when the API is missing). */
export async function hasImageHostAccess(origins: string[]): Promise<boolean> {
  try {
    if (typeof globalThis.chrome?.permissions?.contains !== 'function') return false
    return (await chrome.permissions.contains({ origins })) === true
  } catch {
    return false
  }
}

/**
 * Download one Gemini or ChatGPT web image in this (background) context.
 * Answers `permission_denied` without touching the network when access to
 * that image's hosts is missing.
 */
export async function resolveBackgroundAssetHere(
  ref: AttachmentAssetRef
): Promise<AssetFetchOutcome> {
  const route = ref ? ROUTES.find(candidate => candidate.matches(ref)) : undefined
  if (!route) return { status: 'failed', reason: 'invalid_reference' }
  if (!(await hasImageHostAccess(route.origins)))
    return { status: 'failed', reason: 'permission_denied' }
  route.downloader ??= route.create()
  return route.downloader.download(ref)
}
