import { useIsPresent } from "motion/react";
import { useCallback, useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** What Tab can actually reach: visible, enabled, and only the selected radio of a group. */
function tabbable(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.getClientRects().length === 0) return false;
    if (el instanceof HTMLInputElement && el.type === "radio" && !el.checked) {
      const group = container.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]`);
      return ![...group].some((r) => r.checked);
    }
    return true;
  });
}

/** Where each open dialog will send focus back to (so a dialog opened from inside another can inherit it). */
const returnTo = new WeakMap<Element, HTMLElement | null>();

/**
 * Focus handling for a modal dialog: moves focus to `initial` when it opens,
 * keeps Tab inside `container`, and returns focus to where it was when it
 * closes. Returns the keydown handler to put on the container.
 * (Escape is handled globally, see useInteractionKeys.)
 *
 * Closing: the dialog may fade out for a moment (AnimatePresence). The moment
 * it starts closing it becomes inert — nothing in it can be focused, clicked
 * or tabbed into — and focus goes straight back, rather than lingering in a
 * dialog that's on its way out.
 */
export function useDialogFocus(container: RefObject<HTMLElement | null>, initial: RefObject<HTMLElement | null>) {
  const present = useIsPresent();
  const previous = useRef<HTMLElement | null>(null);
  const restored = useRef(false);

  const restore = useCallback(() => {
    if (restored.current) return;
    restored.current = true;
    const p = previous.current;
    const here = container.current;
    const focusInside = !!here && here.contains(document.activeElement);
    // Only move focus if it's still ours to move (in the dialog, or lost to the page).
    if (!focusInside && document.activeElement && document.activeElement !== document.body) return;
    if (p && document.contains(p) && !here?.contains(p)) p.focus({ preventScroll: true });
    else if (focusInside) (document.activeElement as HTMLElement).blur();
  }, [container]);

  useEffect(() => {
    restored.current = false;
    const active = document.activeElement as HTMLElement | null;
    // Opened while focus was in another dialog (one replacing the other): inherit its way back.
    const other = active?.closest('[role="dialog"]');
    previous.current = other && returnTo.has(other) ? (returnTo.get(other) ?? null) : active;
    if (container.current) returnTo.set(container.current, previous.current);
    initial.current?.focus({ preventScroll: true });
    return restore;
  }, [initial, restore, container]);

  useEffect(() => {
    if (present) return;
    container.current?.setAttribute("inert", "");
    restore();
  }, [present, container, restore]);

  return useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== "Tab" || !container.current) return;
      const items = tabbable(container.current);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !container.current.contains(active) || active === initial.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [container, initial],
  );
}
