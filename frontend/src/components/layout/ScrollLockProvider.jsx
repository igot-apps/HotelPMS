import { useEffect } from 'react';
import { lock, unlock, getLockCount, resetLocks } from '../../lib/scrollLock';

/**
 * CSS selectors that identify an overlay that should lock body scroll.
 * Covers all dialog patterns used across the app:
 *   - [aria-modal="true"]   — ARIA modals
 *   - .mobile-dialog-overlay — the app's own dialog wrapper class
 *   - [role="dialog"]       — generic dialog role
 *   - [role="alertdialog"]  — alert/confirm dialogs
 *
 * Excludes [role="region"] and [role="presentation"] so the AiChat
 * floating panel and inert wrappers don't accidentally trigger a lock.
 */
const OVERLAY_SELECTOR = '[aria-modal="true"], .mobile-dialog-overlay, [role="dialog"], [role="alertdialog"]';

/**
 * ScrollLockProvider
 *
 * Sets up a MutationObserver on document.body that watches for overlay
 * elements appearing or disappearing. When at least one overlay is
 * present the body scroll is locked; when none remain it is unlocked.
 *
 * Handles nested dialogs correctly: the lock count tracks the actual
 * number of matching elements, so closing one dialog while another is
 * still open keeps the body locked.
 *
 * Renders nothing — place once near the app root.
 */
export default function ScrollLockProvider() {
  useEffect(() => {
    // Guard against SSR / no document
    if (typeof document === 'undefined') return;

    // If any dialogs are already in the DOM, sync the lock count.
    const initialCount = document.querySelectorAll(OVERLAY_SELECTOR).length;
    for (let i = 0; i < initialCount; i++) lock();

    const observer = new MutationObserver(() => {
      const count = document.querySelectorAll(OVERLAY_SELECTOR).length;
      const currentLock = getLockCount();

      if (count > currentLock) {
        // More overlays than locks — lock for each new one
        for (let i = currentLock; i < count; i++) lock();
      } else if (count < currentLock) {
        // Fewer overlays than locks — unlock extras
        for (let i = currentLock; i > count; i--) unlock();
      }
      // count === currentLock — no change needed
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false, // we only care about elements appearing/disappearing
    });

    return () => {
      observer.disconnect();
      resetLocks();
    };
  }, []);

  return null;
}