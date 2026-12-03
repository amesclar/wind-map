import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OfflineNotice } from './OfflineNotice';

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

function report(event: 'online' | 'offline'): void {
  act(() => {
    window.dispatchEvent(new Event(event));
  });
}

afterEach(() => {
  setOnline(true);
});

describe('OfflineNotice (SCRUM-522)', () => {
  it('says the data is the last that loaded while the link is down', () => {
    setOnline(false);

    render(<OfflineNotice />);

    expect(screen.getByTestId('offline-notice').textContent).toContain('last data that loaded');
  });

  it('clears itself when the browser comes back online', () => {
    setOnline(false);
    render(<OfflineNotice />);

    setOnline(true);
    report('online');

    expect(screen.queryByTestId('offline-notice')).toBeNull();
  });

  it('renders nothing while the link is up', () => {
    render(<OfflineNotice />);

    expect(screen.queryByTestId('offline-notice')).toBeNull();
  });
});
