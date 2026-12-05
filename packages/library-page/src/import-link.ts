/**
 * Importing an artifact shared to the web from its link: which pasted or dropped text is such a link (the share page's
 * Make a copy link, or the page's own address), and what the page says when a copy fails, by the daemon's error code.
 * No DOM or React here, so the tests run it in Node.
 */
import { parseWebShareCopyLink } from '@openartifactsai/protocol';
import type { Key, Translate } from './i18n.ts';
import { errorCode } from './library/routes.ts';

/** The longest text read as a link: a paste of a page of text is not one. */
const MAX_LINK = 2048;

/** The link in pasted or dropped text, trimmed, when it is the link of an artifact shared to the web; null otherwise. */
export function sharedLinkIn(text: string | null | undefined): string | null {
  const link = typeof text === 'string' ? text.trim() : '';
  // A URL parser drops tabs and line breaks inside an address; text with any space in it is not one link.
  if (!link || link.length > MAX_LINK || /\s/.test(link)) return null;
  return parseWebShareCopyLink(link) ? link : null;
}

/** Whether a drag may carry such a link: it offers text (`text/uri-list` or `text/plain`) and no files, which stay the host's. */
export function dragOffersLink(types: readonly string[]): boolean {
  return !types.includes('Files') && (types.includes('text/uri-list') || types.includes('text/plain'));
}

/** The link a drop carries: the first address of its `text/uri-list` (past `#` comment lines), else its `text/plain`. */
export function droppedLink(getData: (type: string) => string): string | null {
  const first = (getData('text/uri-list') || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  return sharedLinkIn(first) ?? sharedLinkIn(getData('text/plain'));
}

/** Whether an event's target takes text itself (a field, a select, an editable element): a paste there is its own. */
export function isEditableTarget(target: unknown): boolean {
  if (target === null || typeof target !== 'object') return false;
  const element = target as { isContentEditable?: unknown; closest?: (selector: string) => unknown };
  if (element.isContentEditable === true) return true;
  return typeof element.closest === 'function' && element.closest(EDITABLE) != null;
}

/** What takes a paste itself. */
const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** The page's words for each error code the daemon answers a copy with. */
const FAILURES: Record<string, Key> = {
  invalid_argument: 'importLink.invalid',
  not_found: 'importLink.notFound',
  removed: 'importLink.removed',
  copy_not_allowed: 'importLink.notAllowed',
  checksum_mismatch: 'importLink.checksum',
  too_large: 'importLink.tooLarge',
  type_missing: 'importLink.typeMissing',
};

/** What the page says when a copy fails: the words for the daemon's code, else the failure's own words. */
export function importFailure(error: unknown, t: Translate): string {
  const code = errorCode(error);
  if (Object.hasOwn(FAILURES, code)) return t(FAILURES[code]!);
  const message = error instanceof Error ? error.message : String(error);
  return t('importLink.failed', { message });
}
