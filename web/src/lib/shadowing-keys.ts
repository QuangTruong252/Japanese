import { isTypingTarget } from './shadowing.ts';

interface KeyTarget {
  tagName?: string;
  getAttribute?: (name: string) => string | null;
}

export interface ShadowingKeyEvent {
  key: string;
  target: EventTarget | null;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

const SPACE_ROLES = new Set(['button', 'link', 'checkbox', 'switch', 'tab', 'menuitem', 'option', 'radio']);
const SPACE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);

const ARROW_ROLES = new Set(['slider', 'tab', 'radio', 'menuitem', 'option', 'listbox', 'spinbutton', 'tablist']);

export function shouldHandleShadowingKey(e: ShadowingKeyEvent, hasTrack: boolean): boolean {
  if (!hasTrack) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (isTypingTarget(e.target)) return false;

  const el = (e.target ?? {}) as KeyTarget;
  const tag = el.tagName?.toUpperCase();
  const role = el.getAttribute?.('role') ?? '';

  if (e.key === ' ' && ((tag && SPACE_TAGS.has(tag)) || SPACE_ROLES.has(role))) return false;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && ARROW_ROLES.has(role)) return false;
  return true;
}
