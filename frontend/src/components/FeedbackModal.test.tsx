import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FeedbackModal, resetWindowScroll } from './FeedbackModal';
import { ApiError, submitFeedback } from '../api/client';
import { SHRINK_FAILED_MESSAGE, shrinkScreenshot } from '../utils/screenshotPaste';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client');
  return { ...actual, submitFeedback: vi.fn() };
});

// The shrink loop itself is covered by screenshotPaste.test; here only the wiring matters.
vi.mock('../utils/screenshotPaste', async () => {
  const actual =
    await vi.importActual<typeof import('../utils/screenshotPaste')>('../utils/screenshotPaste');
  return { ...actual, shrinkScreenshot: vi.fn() };
});

const submit = vi.mocked(submitFeedback);
const shrink = vi.mocked(shrinkScreenshot);

function renderModal(isOpen = true, onClose = vi.fn()) {
  render(<FeedbackModal isOpen={isOpen} onClose={onClose} />);
  return { onClose };
}

function fill({ type = 'bug', subject = 'Map blank', comments = 'It will not load', email = '' } = {}) {
  if (type) fireEvent.change(screen.getByLabelText('Feedback type'), { target: { value: type } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: subject } });
  fireEvent.change(screen.getByLabelText('Comments'), { target: { value: comments } });
  fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: email } });
}

const send = () => fireEvent.click(screen.getByRole('button', { name: /^(Send|Retry)$/ }));

function png(name = 'shot.png', size = 1024): File {
  const file = new File([new Uint8Array(8)], name, { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const attach = (...files: File[]) =>
  fireEvent.change(screen.getByTestId('feedback-file-input'), { target: { files } });

const scrollTo = vi.fn();

/** jsdom has no visual viewport: this one carries the height the keyboard leaves (SCRUM-533). */
class FakeVisualViewport extends EventTarget {
  offsetTop = 0;

  constructor(public height: number) {
    super();
  }
}

const savedViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');

function installViewport(height: number): FakeVisualViewport {
  const viewport = new FakeVisualViewport(height);
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  return viewport;
}

function restoreViewport(): void {
  if (savedViewport) Object.defineProperty(window, 'visualViewport', savedViewport);
  else delete (window as unknown as { visualViewport?: unknown }).visualViewport;
}

describe('FeedbackModal (SCRUM-179)', () => {
  beforeEach(() => {
    submit.mockReset();
    shrink.mockReset();
    shrink.mockImplementation(async (file: File) => file);
    // jsdom has no scrollTo; replaced for the whole file so every close path is observable (and the
    // delayed reset SCRUM-391 adds cannot reach the unimplemented original after a test ends).
    scrollTo.mockReset();
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo);
  });

  afterEach(() => {
    // A dialog left open by a test would keep the body pinned for the next one.
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
  });

  describe('keeping the top bar on a phone (SCRUM-389, SCRUM-391)', () => {
    it('scrolls the window back to the top when the dialog closes, then again once iOS settles', async () => {
      // iOS scrolls the window when a field takes focus; the offset outlives the dialog and hid
      // the navbar. iOS restores its own offset as the keyboard closes, hence the second reset.
      submit.mockResolvedValue({ issue_key: 'SCRUM-900', issue_url: 'https://example.test/SCRUM-900' });
      const { onClose } = renderModal();
      fill();
      send();
      await waitFor(() => expect(screen.getByText(/SCRUM-900/)).toBeTruthy());

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));

      expect(scrollTo).toHaveBeenCalledWith(0, 0);
      expect(onClose).toHaveBeenCalled();
      await waitFor(() => expect(scrollTo.mock.calls.length).toBeGreaterThanOrEqual(2));
    });

    it('does the same when Escape closes it', () => {
      const { onClose } = renderModal();

      fireEvent.keyDown(window, { key: 'Escape' });

      expect(scrollTo).toHaveBeenCalledWith(0, 0);
      expect(onClose).toHaveBeenCalled();
    });

    it('does not touch a window that is gone when the repeat lands (SCRUM-511)', () => {
      // jsdom is torn down with the test file while the 300 ms repeat is still pending; reading
      // `window` in it threw an unhandled ReferenceError and failed the whole frontend job.
      vi.useFakeTimers();
      try {
        resetWindowScroll();
        vi.stubGlobal('window', undefined);

        expect(() => vi.advanceTimersByTime(400)).not.toThrow();
      } finally {
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    });

    it('fits the panel to the visible window and keeps Done reachable (SCRUM-404, SCRUM-407)', () => {
      // iOS scrolled the page to reveal the textarea because the panel was taller than the window
      // the keyboard left; the panel is now capped to --vv-height, and only the fields scroll so
      // the footer stays on screen (SCRUM-406: Done took hiding the keyboard to reach).
      renderModal();
      const dialog = screen.getByTestId('feedback-modal');
      expect(dialog.style.maxHeight).toBe('calc(var(--vv-height, 100dvh) - 2rem)');
      expect(dialog.className).toContain('flex-col');
      expect(dialog.className).toContain('overflow-hidden');
      // The overlay follows the visible window, not the layout viewport the keyboard shrinks.
      expect((dialog.parentElement as HTMLElement).style.top).toBe('var(--vv-top, 0px)');
      expect((dialog.parentElement as HTMLElement).style.height).toBe('var(--vv-height, 100dvh)');

      const comments = screen.getByLabelText('Comments');
      expect(comments.closest('.overflow-y-auto')).not.toBeNull();
      expect(screen.getByRole('button', { name: 'Send' }).closest('.overflow-y-auto')).toBeNull();

      // jsdom has no scrollIntoView: recording the call is the point.
      const reveal = vi.fn();
      (comments as HTMLElement & { scrollIntoView: unknown }).scrollIntoView = reveal;
      fireEvent.focus(comments);
      expect(reveal).toHaveBeenCalledWith({ block: 'center' });
    });

    it('gives the fields 16 px at every width so iOS does not zoom the page (SCRUM-414, SCRUM-532)', () => {
      // iOS scales the page up for a focused field under 16 px, and that zoom outlived the dialog:
      // the iPhone reports in SCRUM-412 and SCRUM-413 kept scale 1.1 and showed the top bar cropped
      // at both edges. SCRUM-532 showed the iPad did the same at the 14 px `sm:text-sm` kept from
      // 640 px up, so no width goes back under 16 px now.
      renderModal();
      const fields = [
        screen.getByLabelText('Feedback type'),
        screen.getByLabelText('Subject'),
        screen.getByLabelText('Comments'),
        screen.getByLabelText(/Contact email/),
      ];

      for (const field of fields) {
        const classes = field.className.split(/\s+/);
        expect(classes).toContain('text-base');
        expect(classes).not.toContain('text-sm');
        expect(classes).not.toContain('sm:text-sm');
      }
    });

    it('pins the page while the dialog is open so it cannot be scrolled underneath', () => {
      const { rerender } = render(<FeedbackModal isOpen onClose={vi.fn()} />);
      expect(document.body.style.position).toBe('fixed');

      rerender(<FeedbackModal isOpen={false} onClose={vi.fn()} />);

      expect(document.body.style.position).toBe('');
      expect(scrollTo).toHaveBeenCalledWith(0, 0);
    });
  });

  describe('a short visible window (SCRUM-533)', () => {
    afterEach(restoreViewport);

    it('anchors the panel at the top and tightens its chrome when the keyboard leaves little room', () => {
      // A landscape iPad keyboard left about 360 px: centred and padded as before, the panel showed
      // the type field and the footer and the title was clipped under Safari's bar.
      installViewport(360);
      renderModal();

      const dialog = screen.getByTestId('feedback-modal');
      expect(dialog.getAttribute('data-compact')).toBe('true');
      const overlay = dialog.parentElement as HTMLElement;
      expect(overlay.className).toContain('items-start');
      expect(overlay.className).not.toContain('items-center');
      expect(dialog.style.maxHeight).toBe('calc(var(--vv-height, 100dvh) - 1rem)');
      expect((screen.getByLabelText('Comments') as HTMLTextAreaElement).rows).toBe(3);
      const footer = screen.getByRole('button', { name: 'Send' }).closest('div') as HTMLElement;
      expect(footer.className).toContain('py-2');
      expect(footer.className).not.toContain('py-4');
      // SCRUM-539: the title row is gone at 360 px too, so the fields have its space, and the
      // close button sits in the footer rather than in a header.
      expect(screen.getByRole('heading', { name: 'Send feedback' }).className).toContain('sr-only');
      expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
      const fields = screen.getByLabelText('Comments').closest('.overflow-y-auto') as HTMLElement;
      expect(fields.className).toContain('grid-cols-2');
    });

    it('keeps Comments on screen in the 203 px window the report measured (SCRUM-539)', () => {
      // The SCRUM-539 report: Chrome on a landscape iPad left 203 px above its keyboard, so with
      // the title row and two full-width fields the comments box sat below the fold, and the two
      // native controls covered the only part of the panel that could be dragged.
      installViewport(203);
      renderModal();

      const dialog = screen.getByTestId('feedback-modal');
      expect(dialog.getAttribute('data-compact')).toBe('true');
      expect(screen.getByRole('heading', { name: 'Send feedback' }).className).toContain('sr-only');
      expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();

      const comments = screen.getByLabelText('Comments') as HTMLTextAreaElement;
      expect(comments.rows).toBe(2);
      const fields = comments.closest('.overflow-y-auto') as HTMLElement;
      expect(fields.className).toContain('grid-cols-2');
      // Comments spans both columns, so it is followed by the email and the attachments.
      expect(comments.parentElement?.className).toContain('col-span-2');
      const form = dialog.querySelector('form') as HTMLFormElement;
      expect(form.className).toContain('flex-1');
      expect(form.className).toContain('min-h-0');
      // The footer stays outside the scrolling fields.
      const send = screen.getByRole('button', { name: 'Send' }).closest('div') as HTMLElement;
      expect(send.className).not.toContain('overflow-y-auto');
      expect(send.className).toContain('py-2');
    });

    it('keeps the centred layout on a tall window and follows the keyboard as it opens', () => {
      const viewport = installViewport(900);
      renderModal();
      const dialog = screen.getByTestId('feedback-modal');
      expect(dialog.getAttribute('data-compact')).toBeNull();
      expect((screen.getByLabelText('Comments') as HTMLTextAreaElement).rows).toBe(5);

      viewport.height = 360;
      act(() => viewport.dispatchEvent(new Event('resize')));

      expect(dialog.getAttribute('data-compact')).toBe('true');
    });
  });

  it('renders nothing when closed', () => {
    render(<FeedbackModal isOpen={false} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens as a modal dialog with nothing selected and focuses the first field', () => {
    renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const select = screen.getByLabelText('Feedback type') as HTMLSelectElement;
    expect(select.value).toBe('');
    expect(screen.getByRole('option', { name: 'Select a type...' })).toBeTruthy();
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', 'bug', 'new feature', 'comment']);
    expect(document.activeElement).toBe(select);
  });

  it('closes on Escape and from Cancel', () => {
    const { onClose } = renderModal();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes from a tap on the backdrop, and never from inside the panel (SCRUM-540)', () => {
    // The backdrop had no handler at all, so tapping outside the panel left the dialog open and the
    // keyboard up (the SCRUM-540 test: "tapping outside feedback modal has no effect").
    const { onClose } = renderModal();
    const dialog = screen.getByTestId('feedback-modal');

    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('restores focus to the trigger when it closes', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const { rerender } = render(<FeedbackModal isOpen onClose={vi.fn()} />);
    expect(document.activeElement).not.toBe(trigger);
    rerender(<FeedbackModal isOpen={false} onClose={vi.fn()} />);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('blocks a submit without a type and marks the field invalid', () => {
    renderModal();
    fill({ type: '' });
    send();
    expect(submit).not.toHaveBeenCalled();
    const select = screen.getByLabelText('Feedback type');
    expect(select.getAttribute('aria-invalid')).toBe('true');
    const describedBy = select.getAttribute('aria-describedby')!;
    expect(document.getElementById(describedBy)?.textContent).toBe('Choose a feedback type.');
  });

  it('requires a subject and comments and checks the email format', () => {
    renderModal();
    fill({ subject: '  ', comments: '', email: 'nope' });
    send();
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Subject').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Comments').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText(/Contact email/).getAttribute('aria-invalid')).toBe('true');
  });

  it('shows live counters and caps input at 50 and 1000 characters', () => {
    renderModal();
    const subject = screen.getByLabelText('Subject') as HTMLInputElement;
    const comments = screen.getByLabelText('Comments') as HTMLTextAreaElement;
    expect(subject.maxLength).toBe(50);
    expect(comments.maxLength).toBe(1000);
    fireEvent.change(subject, { target: { value: 'abc' } });
    fireEvent.change(comments, { target: { value: 'hello' } });
    expect(screen.getByTestId('subject-count').textContent).toBe('3/50');
    expect(screen.getByTestId('comments-count').textContent).toBe('5/1000');
  });

  it('sends the payload with version, timezone and user agent, then names the issue key', async () => {
    submit.mockResolvedValue({ issue_key: 'SCRUM-321', issue_url: 'https://x/browse/SCRUM-321' });
    const { onClose } = renderModal();
    fill({ type: 'new feature', email: ' me@example.com ' });
    send();
    await screen.findByText('SCRUM-321');
    expect(submit).toHaveBeenCalledTimes(1);
    const payload = submit.mock.calls[0][0];
    expect(payload).toMatchObject({
      type: 'new feature',
      subject: 'Map blank',
      comments: 'It will not load',
      contact_email: 'me@example.com',
    });
    expect(payload.app_version).toBeTruthy();
    expect(payload.user_agent.length).toBeLessThanOrEqual(200);
    expect(typeof payload.timezone).toBe('string');
    // No map is mounted in this render, so no zoom is claimed (SCRUM-320).
    expect(payload.map_zoom).toBeUndefined();
    // The layout numbers travel with every report, so a device-specific shell bug explains itself
    // (SCRUM-399).
    expect(payload.viewport).toContain('win=');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('files the map zoom when the map reports one (SCRUM-320)', async () => {
    submit.mockResolvedValue({ issue_key: 'SCRUM-322', issue_url: '' });
    render(<FeedbackModal isOpen onClose={vi.fn()} mapZoom={14} />);
    fill();
    send();
    await screen.findByText('SCRUM-322');

    expect(submit.mock.calls[0][0].map_zoom).toBe(14);
  });

  it('omits the email when blank', async () => {
    submit.mockResolvedValue({ issue_key: 'SCRUM-1', issue_url: '' });
    renderModal();
    fill();
    send();
    await screen.findByText('SCRUM-1');
    expect(submit.mock.calls[0][0]).not.toHaveProperty('contact_email');
  });

  it('clears the form only after a key is shown, so the next open starts empty', async () => {
    submit.mockResolvedValue({ issue_key: 'SCRUM-2', issue_url: '' });
    const { onClose } = renderModal();
    fill();
    send();
    await screen.findByText('SCRUM-2');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
    expect((screen.getByLabelText('Subject') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Feedback type') as HTMLSelectElement).value).toBe('');
  });

  it('disables submit with aria-busy while the request runs', async () => {
    let resolve!: (v: { issue_key: string; issue_url: string }) => void;
    submit.mockReturnValue(new Promise((r) => (resolve = r)));
    renderModal();
    fill();
    send();
    const button = await screen.findByRole('button', { name: 'Sending…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(submit).toHaveBeenCalledTimes(1);
    resolve({ issue_key: 'SCRUM-3', issue_url: '' });
    await screen.findByText('SCRUM-3');
  });

  it('keeps every field after a failure and retries only when asked', async () => {
    submit.mockRejectedValueOnce(new ApiError('Failed', 502));
    renderModal();
    fill({ email: 'me@example.com' });
    send();
    await screen.findByRole('alert');
    expect((screen.getByLabelText('Subject') as HTMLInputElement).value).toBe('Map blank');
    expect((screen.getByLabelText('Comments') as HTMLTextAreaElement).value).toBe('It will not load');
    expect((screen.getByLabelText('Feedback type') as HTMLSelectElement).value).toBe('bug');
    expect((screen.getByLabelText(/Contact email/) as HTMLInputElement).value).toBe('me@example.com');
    expect(submit).toHaveBeenCalledTimes(1);

    submit.mockResolvedValueOnce({ issue_key: 'SCRUM-4', issue_url: '' });
    send();
    await screen.findByText('SCRUM-4');
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, /Too many reports/],
    [503, /not available/],
    [502, /could not be sent/],
  ])('explains a %s failure', async (status, message) => {
    submit.mockRejectedValueOnce(new ApiError('Failed', status));
    renderModal();
    fill();
    send();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(message));
  });

  it('treats a network error as a retryable failure', async () => {
    submit.mockRejectedValueOnce(new TypeError('network'));
    renderModal();
    fill();
    send();
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be sent/);
  });

  describe('attachments (SCRUM-219)', () => {
    it('adds a picked file with its size and the running total', () => {
      renderModal();
      attach(png('shot.png', 24_576));

      expect(screen.getByTestId('attachment-name').textContent).toBe('shot.png');
      expect(screen.getByText('24.0 KB')).toBeTruthy();
      expect(screen.getByTestId('attachment-total').textContent).toContain('of 12 MB');
    });

    it('accepts a dropped file and highlights the zone while dragging', () => {
      renderModal();
      const zone = screen.getByTestId('feedback-drop-zone');

      fireEvent.dragOver(zone);
      expect(zone.className).toContain('border-sky-400');

      fireEvent.drop(zone, { dataTransfer: { files: [png('dropped.png')] } });
      expect(zone.className).not.toContain('border-sky-400');
      expect(screen.getByTestId('attachment-name').textContent).toBe('dropped.png');
    });

    it('removes a file from the list', () => {
      renderModal();
      attach(png());
      fireEvent.click(screen.getByRole('button', { name: 'Remove shot.png' }));
      expect(screen.queryByTestId('attachment-list')).toBeNull();
    });

    it('refuses a fourth file, an oversize file and a wrong type', () => {
      renderModal();
      attach(png('a.png'), png('b.png'), png('c.png'));
      attach(png('d.png'));
      expect(screen.getByTestId('attachment-error').textContent).toBe('You can attach up to 3 files.');
      expect(screen.getAllByTestId('attachment-name')).toHaveLength(3);

      attach(new File(['MZ'], 'tool.exe', { type: 'application/x-msdownload' }));
      expect(screen.getByTestId('attachment-error').textContent).toMatch(/attach an image, a PDF or a plain-text file/);

      attach(png('huge.png', 5 * 1024 * 1024));
      expect(screen.getByTestId('attachment-error').textContent).toBe('huge.png: each file can be at most 4 MB.');
      expect(screen.getAllByTestId('attachment-name')).toHaveLength(3);
    });

    it('sends the files with the payload and clears them only after the key is shown', async () => {
      submit.mockResolvedValue({ issue_key: 'SCRUM-500', issue_url: '' });
      renderModal();
      fill();
      const file = png('shot.png');
      attach(file);
      send();

      await screen.findByText('SCRUM-500');
      expect(submit.mock.calls[0][0].files).toHaveLength(1);
      expect(submit.mock.calls[0][0].files?.[0].name).toBe('shot.png');

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(screen.queryByTestId('attachment-list')).toBeNull();
    });

    it('keeps the files after a failure so a retry carries them too', async () => {
      submit.mockRejectedValueOnce(new ApiError('Failed', 502));
      renderModal();
      fill();
      attach(png());
      send();

      await screen.findByRole('alert');
      expect(screen.getByTestId('attachment-name').textContent).toBe('shot.png');

      submit.mockResolvedValueOnce({ issue_key: 'SCRUM-501', issue_url: '' });
      send();
      await screen.findByText('SCRUM-501');
      expect(submit.mock.calls[1][0].files).toHaveLength(1);
    });

    it('adds a pasted screenshot under a timestamped name', async () => {
      renderModal();
      const dialog = screen.getByRole('dialog');
      const image = new File(['png'], 'image.png', { type: 'image/png' });

      fireEvent.paste(dialog, { clipboardData: { files: [image] } });
      await waitFor(() => expect(screen.getByTestId('attachment-name')).toBeTruthy());

      const name = screen.getByTestId('attachment-name').textContent!;
      expect(name).toMatch(/^screenshot-\d{8}-\d{6}\.png$/);
      expect(shrink).toHaveBeenCalledTimes(1);
    });

    it('leaves a text paste to the focused field', async () => {
      renderModal();
      const dialog = screen.getByRole('dialog');

      fireEvent.paste(dialog, { clipboardData: { files: [], getData: () => 'hello' } });
      await waitFor(() => expect(shrink).not.toHaveBeenCalled());
      expect(screen.queryByTestId('attachment-list')).toBeNull();
    });

    it('does nothing while the dialog is closed', () => {
      render(<FeedbackModal isOpen={false} onClose={vi.fn()} />);
      fireEvent.paste(document.body, {
        clipboardData: { files: [new File(['png'], 'image.png', { type: 'image/png' })] },
      });
      expect(shrink).not.toHaveBeenCalled();
    });

    it('refuses a pasted screenshot past the three-file limit', async () => {
      renderModal();
      attach(png('a.png'), png('b.png'), png('c.png'));

      fireEvent.paste(screen.getByRole('dialog'), {
        clipboardData: { files: [new File(['png'], 'image.png', { type: 'image/png' })] },
      });

      await waitFor(() =>
        expect(screen.getByTestId('attachment-error').textContent).toBe('You can attach up to 3 files.'),
      );
      expect(screen.getAllByTestId('attachment-name')).toHaveLength(3);
    });

    it('attaches an oversize paste as a shrunk JPEG and says so', async () => {
      shrink.mockImplementation(async (file: File) => {
        const jpeg = new File(['jpg'], file.name.replace(/\.png$/, '.jpg'), { type: 'image/jpeg' });
        Object.defineProperty(jpeg, 'size', { value: 2 * 1024 * 1024 });
        return jpeg;
      });
      renderModal();
      const huge = new File(['png'], 'image.png', { type: 'image/png' });
      Object.defineProperty(huge, 'size', { value: 7.8 * 1024 * 1024 });

      fireEvent.paste(screen.getByRole('dialog'), { clipboardData: { files: [huge] } });

      await waitFor(() => expect(screen.getByTestId('attachment-shrunk')).toBeTruthy());
      expect(screen.getByTestId('attachment-name').textContent).toMatch(/^screenshot-.*\.jpg$/);
      expect(screen.getByTestId('attachment-shrunk').textContent).toContain('shrunk from 7.8 MB');
    });

    it('refuses a paste that cannot be shrunk under the cap', async () => {
      shrink.mockResolvedValue(null);
      renderModal();
      const huge = new File(['png'], 'image.png', { type: 'image/png' });
      Object.defineProperty(huge, 'size', { value: 7.8 * 1024 * 1024 });

      fireEvent.paste(screen.getByRole('dialog'), { clipboardData: { files: [huge] } });

      await waitFor(() =>
        expect(screen.getByTestId('attachment-error').textContent).toBe(SHRINK_FAILED_MESSAGE),
      );
      expect(screen.queryByTestId('attachment-list')).toBeNull();
    });

    it('never re-encodes a picked file, even an oversize one', () => {
      renderModal();
      attach(png('big.png', 5 * 1024 * 1024));
      expect(shrink).not.toHaveBeenCalled();
      expect(screen.getByTestId('attachment-error').textContent).toBe('big.png: each file can be at most 4 MB.');
    });

    it('warns in plain language when the issue was filed without its files', async () => {
      submit.mockResolvedValue({ issue_key: 'SCRUM-502', issue_url: '', attachments_failed: true });
      renderModal();
      fill();
      attach(png());
      send();

      await screen.findByText('SCRUM-502');
      expect(screen.getByTestId('attachments-warning').textContent).toBe(
        "Your files could not be attached. You don't need to send the feedback again.",
      );
    });
  });
});
