const activeCloseHandlers: Array<() => void> = [];

/**
 * Registers an open modal/drawer close callback in a LIFO stack so Android hardware
 * back presses dismiss the topmost modal or drawer before navigating away from the route.
 */
export function registerModalCloseHandler(onClose: () => void): () => void {
  activeCloseHandlers.push(onClose);
  return () => {
    const idx = activeCloseHandlers.lastIndexOf(onClose);
    if (idx !== -1) {
      activeCloseHandlers.splice(idx, 1);
    }
  };
}

export function consumeTopModalClose(): boolean {
  const top = activeCloseHandlers[activeCloseHandlers.length - 1];
  if (!top) return false;
  top();
  return true;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Traps Tab and Shift+Tab keyboard navigation within an open dialog or drawer container.
 */
export function trapFocusInContainer(
  event: KeyboardEvent,
  container: HTMLElement | null
): void {
  if (event.key !== 'Tab' || !container) return;

  const focusables = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);

  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;

  if (event.shiftKey) {
    if (!active || active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}
