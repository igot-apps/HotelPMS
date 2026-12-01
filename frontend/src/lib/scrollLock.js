/**
 * Centralized scroll-lock for mobile overlays.
 *
 * Prevents the background page from scrolling whenever a modal, dialog,
 * blocking popup or mobile drawer is open. Uses a reference count so
 * nested dialogs work correctly.
 *
 * iOS Safari needs `position: fixed` + `top` (not just `overflow: hidden`)
 * to truly block scroll. Android respects `overflow: hidden` alone.
 *
 * Usage (imperative):
 *   import { lock, unlock } from '../../lib/scrollLock';
 *   lock();   // when overlay opens
 *   unlock(); // when overlay closes
 *
 * Usage (auto via MutationObserver):
 *   <ScrollLockProvider /> — detects [aria-modal], .mobile-dialog-overlay,
 *   [role="dialog"] and [role="alertdialog"] automatically.
 */

let lockCount = 0;
let savedScrollY = 0;
let savedStyles = { overflow: '', position: '', top: '', width: '' };

function applyLock() {
  const body = document.body;
  savedScrollY = window.scrollY;
  savedStyles = {
    overflow: body.style.overflow,
    position: body.style.position,
    top: body.style.top,
    width: body.style.width,
  };

  body.style.overflow = 'hidden';
  // iOS: position:fixed + top prevents rubber-band bounce from scrolling the body
  body.style.position = 'fixed';
  body.style.top = `-${savedScrollY}px`;
  body.style.width = '100%';
}

function removeLock() {
  const body = document.body;
  body.style.overflow = savedStyles.overflow;
  body.style.position = savedStyles.position;
  body.style.top = savedStyles.top;
  body.style.width = savedStyles.width;
  window.scrollTo(0, savedScrollY);
}

/**
 * Lock body scroll. Safe to call multiple times — uses a reference counter.
 */
export function lock() {
  if (lockCount === 0) applyLock();
  lockCount++;
}

/**
 * Unlock body scroll. Decrements the reference counter; body is only
 * unlocked when all locks are released.
 */
export function unlock() {
  if (lockCount <= 0) return;
  lockCount--;
  if (lockCount === 0) removeLock();
}

/**
 * Check whether the body is currently scroll-locked.
 */
export function isLocked() {
  return lockCount > 0;
}

/**
 * Debugging: how many active locks exist.
 */
export function getLockCount() {
  return lockCount;
}

/**
 * Reset all locks (useful for tests or emergency recovery).
 */
export function resetLocks() {
  if (lockCount > 0) removeLock();
  lockCount = 0;
}