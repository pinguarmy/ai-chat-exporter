/**
 * Optional access to Gemini's generated-image hosts.
 *
 * Gemini images are served from lh3.googleusercontent.com (redirecting to
 * lh3.google.com) without CORS headers and only with the user's Google
 * cookies, so only the extension background can download them. The two hosts
 * are optional host permissions: they are requested from the export click
 * itself (a user gesture), and only when a Gemini PDF/ZIP export contains
 * images. Declining, or a browser without the API, leaves placeholders.
 */
import type { AttachmentAssetRef, Conversation, ExportOptions } from '../core/types'
import {
  hasPendingAssets,
  shouldResolveExportAssets,
  type AssetFetchOutcome
} from '../core/asset-resolution'
import { GEMINI_IMAGE_ORIGINS } from '../providers/gemini/images'
import { GeminiAssetDownloader } from '../providers/gemini/asset-download'

const ACCESS = { origins: GEMINI_IMAGE_ORIGINS }

/** True when this export would download Gemini images (so the hosts are needed). */
export function exportNeedsGeminiImageAccess(
  conversation: Conversation | null | undefined,
  options: Pick<ExportOptions, 'format' | 'archiveBundle' | 'includeImages' | 'safeShare'>
): boolean {
  return (
    !!conversation &&
    conversation.platform === 'gemini' &&
    shouldResolveExportAssets(options) &&
    hasPendingAssets(conversation, 'gemini')
  )
}

/**
 * Ask for the image hosts. Call synchronously from the click handler, before
 * any await, or the browser refuses for lack of a user gesture. Resolves
 * without a prompt when access was already granted; never rejects.
 */
export function requestGeminiImageAccess(): Promise<boolean> {
  try {
    const request = globalThis.chrome?.permissions?.request
    if (typeof request !== 'function') return Promise.resolve(false)
    return Promise.resolve(chrome.permissions.request(ACCESS)).then(
      granted => granted === true,
      () => false
    )
  } catch {
    return Promise.resolve(false)
  }
}

/** Whether the image hosts are currently granted (false when the API is missing). */
export async function hasGeminiImageAccess(): Promise<boolean> {
  try {
    if (typeof globalThis.chrome?.permissions?.contains !== 'function') return false
    return (await chrome.permissions.contains(ACCESS)) === true
  } catch {
    return false
  }
}

let downloader: GeminiAssetDownloader | undefined

/**
 * Download one Gemini image in this (background) context. Answers
 * `permission_denied` without touching the network when access is missing.
 */
export async function resolveGeminiAssetHere(ref: AttachmentAssetRef): Promise<AssetFetchOutcome> {
  if (ref?.provider !== 'gemini') return { status: 'failed', reason: 'invalid_reference' }
  if (!(await hasGeminiImageAccess())) return { status: 'failed', reason: 'permission_denied' }
  downloader ??= new GeminiAssetDownloader()
  return downloader.download(ref)
}
