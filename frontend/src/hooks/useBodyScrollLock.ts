import { useEffect } from 'react';

type BodyStyle = Pick<CSSStyleDeclaration, 'position' | 'top' | 'left' | 'right' | 'width' | 'overflow'>;

const LOCKED_PROPERTIES = ['position', 'top', 'left', 'right', 'width', 'overflow'] as const;

/**
 * Stops the document scrolling while a dialog is open (SCRUM-391). iOS Chrome ignores
 * `overflow: hidden` on the root scroller when a dialog field takes focus, so the body is pinned
 * instead: the page underneath cannot move, and nothing is left scrolled once the dialog closes.
 */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const body = document.body;
    const previous: Partial<BodyStyle> = {};
    for (const property of LOCKED_PROPERTIES) previous[property] = body.style[property];

    body.style.position = 'fixed';
    body.style.top = '0';
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';

    return () => {
      for (const property of LOCKED_PROPERTIES) body.style[property] = previous[property] ?? '';
      if (typeof window !== 'undefined') window.scrollTo(0, 0);
    };
  }, [locked]);
}
