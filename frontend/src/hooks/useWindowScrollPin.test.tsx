import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWindowScrollPin } from './useWindowScrollPin';

function Probe({ active, onSettled }: { active: boolean; onSettled?: () => void }) {
  useWindowScrollPin(active, onSettled, 200);
  return null;
}

const scrollTo = vi.fn();
let scrollY = 0;

describe('useWindowScrollPin (SCRUM-404)', () => {
  beforeEach(() => {
    scrollTo.mockReset();
    scrollY = 0;
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo);
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
    vi.spyOn(window, 'scrollX', 'get').mockImplementation(() => 0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('takes the window back whenever iOS scrolls it to reveal a field', () => {
    // SCRUM-403's report: scroll=321 with the form open, which the shell's offset then counted a
    // second time. A page that arrives scrolled is put back as soon as the dialog opens.
    scrollY = 321;
    render(<Probe active />);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    scrollTo.mockReset();
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('leaves a window that is already at the top alone', () => {
    render(<Probe active />);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('keeps resetting for a settle moment after the dialog closes, then reports the layout', () => {
    // iOS restores its own offset as the keyboard closes, which outlived the single reset at close
    // and left the navbar above the visible window.
    vi.useFakeTimers();
    const settled = vi.fn();
    const { rerender } = render(<Probe active onSettled={settled} />);
    scrollY = 321;
    scrollTo.mockReset();

    rerender(<Probe active={false} onSettled={settled} />);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    scrollTo.mockReset();
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(settled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(settled).toHaveBeenCalledTimes(1);

    // Settled: the app stops fighting the browser and lets the page alone.
    scrollTo.mockReset();
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('records nothing for a page that never opened the dialog', () => {
    // Recording at app start would report "the layout after the feedback dialog closed" for a user
    // who never opened it.
    vi.useFakeTimers();
    const settled = vi.fn();
    render(<Probe active={false} onSettled={settled} />);

    vi.advanceTimersByTime(400);
    expect(settled).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
