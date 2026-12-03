import React, { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { submitFeedback, ApiError } from '../api/client';
import { clientInfo, noteDialogClosed } from '../utils/clientInfo';
import type { FeedbackType } from '../types';
import { useFeedbackAttachments } from '../hooks/useFeedbackAttachments';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { COMPACT_HEIGHT_PX, TIGHT_WINDOW_PX, useVisibleHeight } from '../hooks/useVisibleHeight';
import { useWindowScrollPin } from '../hooks/useWindowScrollPin';
import { FeedbackAttachments } from './FeedbackAttachments';

export const MAX_SUBJECT = 50;
export const MAX_COMMENTS = 1000;
export const MAX_EMAIL = 254;

const TYPE_OPTIONS: { value: FeedbackType; label: string }[] = [
  { value: 'bug', label: 'Bug' },
  { value: 'new feature', label: 'New feature' },
  { value: 'comment', label: 'Comment' },
];

const EMAIL_PATTERN = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

/**
 * iOS scrolls the whole window to keep a focused field above the keyboard, which hides the navbar
 * once the dialog is gone (SCRUM-389, SCRUM-391). Drop the keyboard first and put the window back at
 * the top; the repeat after the animation covers the offset iOS restores by itself as the keyboard
 * closes.
 */
export function resetWindowScroll(): void {
  if (typeof window === 'undefined') return;
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
  window.scrollTo(0, 0);
  // The repeat lands 300 ms later, after the dialog is gone and - in a test environment torn down
  // with the page, or a closed tab - after the window itself, where reading it threw and failed the
  // run (SCRUM-511).
  window.setTimeout(() => {
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  }, 300);
}

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The live map zoom, filed with the ticket (SCRUM-320). */
  mapZoom?: number | null;
}

type FieldName = 'type' | 'subject' | 'comments' | 'email';
type Errors = Partial<Record<FieldName, string>>;

function validate(type: string, subject: string, comments: string, email: string): Errors {
  const errors: Errors = {};
  if (!type) errors.type = 'Choose a feedback type.';
  if (!subject.trim()) errors.subject = 'Enter a subject.';
  if (!comments.trim()) errors.comments = 'Enter your comments.';
  if (email.trim() && !EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address.';
  return errors;
}

function failureMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Too many reports from this device. Please try again later.';
    if (err.status === 503) return 'Feedback is not available right now.';
  }
  return 'Your feedback could not be sent. Your text is still here, so you can try again.';
}

/**
 * Feedback form (SCRUM-179). Submitting files a Jira issue through POST /api/feedback. A failure
 * keeps every field as typed and waits for the user to retry: a silent retry could duplicate a ticket.
 */
export const FeedbackModal: React.FC<FeedbackModalProps> = ({ isOpen, onClose, mapZoom = null }) => {
  const [type, setType] = useState('');
  const [subject, setSubject] = useState('');
  const [comments, setComments] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [issueKey, setIssueKey] = useState<string | null>(null);
  const { attachments, attachmentError, dragging, setDragging, addFiles, handlePaste, removeFile, reset } =
    useFeedbackAttachments();
  const [attachmentsFailed, setAttachmentsFailed] = useState(false);
  const firstFieldRef = useRef<HTMLSelectElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;

  useBodyScrollLock(isOpen);
  // A landscape iPad keyboard leaves a few hundred pixels (SCRUM-533): the panel is anchored at the
  // top of that window and its chrome shrinks, or only the type field stays above the footer.
  const visibleHeight = useVisibleHeight();
  const compact = visibleHeight !== null && visibleHeight < COMPACT_HEIGHT_PX;
  // Under 320 px even two columns need the title row's space: Close moves into the footer
  // (SCRUM-539; the report had a 203 px window with the keyboard up).
  const tight = visibleHeight !== null && visibleHeight < TIGHT_WINDOW_PX;
  // iOS scrolls the window itself to reveal a focused field, which the scroll lock cannot stop
  // (SCRUM-404). Pin it while the form is open and for a moment after it closes, then record what
  // the layout settled to, so the next report can describe the state after Done.
  useWindowScrollPin(isOpen, noteDialogClosed);

  // Focus the first field on open and give focus back to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    const trigger = document.activeElement as HTMLElement | null;
    firstFieldRef.current?.focus();
    return () => trigger?.focus?.();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      resetWindowScroll();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (issueKey) doneRef.current?.focus();
  }, [issueKey]);

  if (!isOpen) return null;

  const close = () => {
    if (issueKey) {
      setType('');
      setSubject('');
      setComments('');
      setEmail('');
      reset();
      setAttachmentsFailed(false);
    }
    setErrors({});
    setFailure(null);
    setIssueKey(null);
    setDragging(false);
    resetWindowScroll();
    noteDialogClosed();
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const found = validate(type, subject, comments, email);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const client = clientInfo();
      const result = await submitFeedback({
        type: type as FeedbackType,
        subject: subject.trim(),
        comments: comments.trim(),
        ...(email.trim() ? { contact_email: email.trim() } : {}),
        app_version: client.app_version,
        timezone: client.timezone,
        user_agent: client.user_agent,
        ...(mapZoom != null ? { map_zoom: mapZoom } : {}),
        viewport: client.viewport,
        ...(attachments.length > 0 ? { files: attachments.map((item) => item.file) } : {}),
      });
      setIssueKey(result.issue_key);
      setAttachmentsFailed(result.attachments_failed === true);
    } catch (err) {
      setFailure(failureMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldProps = (name: FieldName) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? id(`${name}-error`) : undefined,
  });
  const fieldError = (name: FieldName) =>
    errors[name] ? (
      <p id={id(`${name}-error`)} className="mt-1 text-xs text-red-400">
        {errors[name]}
      </p>
    ) : null;
  // 16 px stops iOS zooming the page when a field takes focus; that zoom outlived the dialog and
  // left the iPhone cropped at both edges (SCRUM-414). `sm:text-sm` kept 14 px from 640 px up, so
  // the iPad zoomed too and its top bar was cut off (SCRUM-532); every width keeps 16 px now.
  const inputClass = `w-full bg-dark-900 text-gray-100 text-base border border-dark-600 rounded-lg ${
    compact ? 'px-2 py-1.5' : 'px-3 py-2'
  } focus:outline-hidden focus:border-sky-500`;
  const labelClass = `block font-medium text-gray-300 ${
    compact ? 'text-[10px] leading-none mb-0.5' : 'text-xs mb-1'
  }`;
  // Reveal a focused field inside the panel. Left to the browser, iOS scrolls the whole window to
  // it, which is what hid the navbar (SCRUM-404); `center` keeps it away from the keyboard edge
  // that makes the browser scroll the page instead (SCRUM-407).
  const revealField = (event: React.FocusEvent<HTMLDivElement>) => {
    (event.target as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  };

  return (
    // The overlay follows the visible window rather than the layout viewport, so the panel is never
    // taller than what the keyboard leaves on screen — the height iOS scrolled the page to find.
    <div
      className={`fixed inset-x-0 top-0 z-50 flex justify-center bg-black/60 backdrop-blur-xs ${
        compact ? 'items-start p-2' : 'items-center p-4'
      }`}
      style={{ top: 'var(--vv-top, 0px)', height: 'var(--vv-height, 100dvh)' }}
      onClick={(event) => {
        // A tap on the backdrop closes as Cancel does (SCRUM-540): it had no handler at all, so
        // tapping outside the panel left the dialog open and the keyboard up.
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id('title')}
        data-testid="feedback-modal"
        data-compact={compact ? 'true' : undefined}
        onPaste={handlePaste}
        onFocus={revealField}
        style={{
          maxHeight: compact
            ? 'calc(var(--vv-height, 100dvh) - 1rem)'
            : 'calc(var(--vv-height, 100dvh) - 2rem)',
        }}
        className="w-full max-w-md bg-dark-800 border border-dark-600 rounded-xl shadow-2xl flex flex-col overflow-hidden"
      >
        {compact ? (
          // The keyboard leaves too little for a title row (SCRUM-539): the heading stays for
          // screen readers and Close moves into the footer, which gives the fields about 40 px.
          <h2 id={id('title')} className="sr-only">
            Send feedback
          </h2>
        ) : (
          <div className="flex items-center justify-between px-5 py-4 border-b border-dark-600 shrink-0">
            <h2 id={id('title')} className="text-base font-semibold text-gray-100">
              Send feedback
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="p-1 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-dark-700 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {issueKey ? (
          <>
            <div className="px-5 py-4 text-sm text-gray-300 overflow-y-auto" role="status">
              Thanks! Your feedback was filed as <span className="font-semibold text-sky-400">{issueKey}</span>.
              {attachmentsFailed && (
                <p className="mt-2 text-amber-300" data-testid="attachments-warning">
                  Your files could not be attached. You don't need to send the feedback again.
                </p>
              )}
            </div>
            <div
              className={`flex justify-end px-5 border-t border-dark-600 shrink-0 ${
                compact ? 'py-2' : 'py-4'
              }`}
            >
              {compact && (
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="mr-auto p-1 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-dark-700 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                ref={doneRef}
                type="button"
                onClick={close}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-sm font-medium transition"
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
            {/* Only the fields scroll: with the keyboard up the footer has to stay on screen, or
                Done and Send are unreachable without hiding the keyboard (SCRUM-407). */}
            <div
              className={`overflow-y-auto overscroll-contain min-h-0 flex-1 ${
                compact
                  ? 'px-3 py-1.5 grid grid-cols-2 gap-2 content-start'
                  : 'px-5 py-4 space-y-4'
              }`}
            >
              <div className={compact ? 'min-w-0' : undefined}>
                <label htmlFor={id('type')} className={labelClass}>
                  Feedback type
                </label>
                <select
                  id={id('type')}
                  ref={firstFieldRef}
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  required
                  className={inputClass}
                  {...fieldProps('type')}
                >
                  <option value="" disabled>
                    Select a type...
                  </option>
                  {TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {fieldError('type')}
              </div>

              <div className={compact ? 'min-w-0' : undefined}>
                <label htmlFor={id('subject')} className={labelClass}>
                  Subject
                </label>
                <input
                  id={id('subject')}
                  type="text"
                  value={subject}
                  maxLength={MAX_SUBJECT}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                  className={inputClass}
                  {...fieldProps('subject')}
                />
                <div className="flex justify-between">
                  <div>{fieldError('subject')}</div>
                  <span className="mt-1 text-xs text-gray-500" data-testid="subject-count">
                    {subject.length}/{MAX_SUBJECT}
                  </span>
                </div>
              </div>

              <div className={compact ? 'col-span-2 min-w-0' : undefined}>
                <label htmlFor={id('comments')} className={labelClass}>
                  Comments
                </label>
                <textarea
                  id={id('comments')}
                  rows={tight ? 2 : compact ? 3 : 5}
                  value={comments}
                  maxLength={MAX_COMMENTS}
                  onChange={(e) => setComments(e.target.value)}
                  required
                  className={`${inputClass} resize-y`}
                  {...fieldProps('comments')}
                />
                <div className="flex justify-between">
                  <div>{fieldError('comments')}</div>
                  <span className="mt-1 text-xs text-gray-500" data-testid="comments-count">
                    {comments.length}/{MAX_COMMENTS}
                  </span>
                </div>
              </div>

              <div className={compact ? 'col-span-2 min-w-0' : undefined}>
                <label htmlFor={id('email')} className={labelClass}>
                  Contact email (optional)
                </label>
                <input
                  id={id('email')}
                  type="email"
                  value={email}
                  maxLength={MAX_EMAIL}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  {...fieldProps('email')}
                />
                {fieldError('email')}
              </div>

              <div className={compact ? 'col-span-2 min-w-0' : undefined}>
                <FeedbackAttachments
                  attachments={attachments}
                  attachmentError={attachmentError}
                  dragging={dragging}
                  onDragChange={setDragging}
                  onAddFiles={addFiles}
                  onRemoveFile={removeFile}
                  fileInputRef={fileInputRef}
                />
              </div>

              {failure && (
                <p role="alert" className={`text-sm text-red-400${compact ? ' col-span-2' : ''}`}>
                  {failure}
                </p>
              )}
            </div>
            <div
              className={`flex justify-end gap-2 px-5 border-t border-dark-600 shrink-0 ${
                compact ? 'py-2' : 'py-4'
              }`}
            >
              {compact && (
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="mr-auto p-1 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-dark-700 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={close}
                className="px-4 py-2 rounded-lg bg-dark-700 hover:bg-dark-600 text-gray-200 text-sm font-medium transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-sm font-medium transition disabled:opacity-60 disabled:cursor-wait"
              >
                {submitting ? 'Sending…' : failure ? 'Retry' : 'Send'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
