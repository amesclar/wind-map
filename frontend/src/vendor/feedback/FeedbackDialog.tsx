import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { ATTACHMENT_ACCEPT, formatFileSize, attachmentProblem } from './attachments.ts';
import { DEFAULT_ENDPOINT, FeedbackError, submitFeedback, type FeedbackFields } from './api.ts';
import {
  SHRINK_FAILED_MESSAGE,
  screenshotExtension,
  screenshotFileName,
  shrinkScreenshot,
} from './screenshotPaste.ts';

export interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
  /** The version the app shows, `X.Y.Z-<hash>` from the release rule's one file. */
  appVersion: string;
  /** The app's own fields (a map zoom, a record id); they land on the issue as extra lines. */
  extra?: Record<string, string | number>;
  endpoint?: string;
  /** Called with the filed issue, so the app can link to it. */
  onFiled?: (issueUrl: string) => void;
}

const TYPES = [
  { value: 'bug', label: 'Something is wrong' },
  { value: 'new feature', label: 'Something is missing' },
  { value: 'comment', label: 'A comment' },
];

interface AttachmentItem {
  file: File;
  /** The pasted screenshot's original size when it had to be re-encoded (SCRUM-220). */
  shrunkFrom?: number;
}

/**
 * The feedback dialog: three questions, optional files, and a reply that says what happened. Every
 * cap it applies is also applied by the server; this one exists so a refusal arrives before a slow
 * upload rather than after it.
 */
export function FeedbackDialog({ open, onClose, appVersion, extra, endpoint = DEFAULT_ENDPOINT, onFiled }: FeedbackDialogProps) {
  const [type, setType] = useState('bug');
  const [subject, setSubject] = useState('');
  const [comments, setComments] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [files, setFiles] = useState<AttachmentItem[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [failure, setFailure] = useState<string | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const addFiles = useCallback((incoming: FileList | null) => {
    if (!incoming) return;
    const next = [...files];
    let refusal: string | null = null;
    for (const file of Array.from(incoming)) {
      const found = attachmentProblem(next.map((item) => item.file), file);
      if (found) {
        refusal = found;
        continue;
      }
      next.push({ file });
    }
    setFiles(next);
    setProblem(refusal);
  }, [files]);

  /** A pasted screenshot joins the list, shrunk to a JPEG when it is over the cap (SCRUM-220). */
  const handlePaste = useCallback(
    async (event: ClipboardEvent<HTMLDivElement>) => {
      const images = Array.from(event.clipboardData?.files ?? []).filter((file) =>
        file.type.startsWith('image/'),
      );
      // Pasted text still goes into the focused field as usual: only an image takes over the paste.
      if (images.length === 0) return;
      event.preventDefault();
      const now = new Date();
      const next = [...files];
      let refusal: string | null = null;
      for (const [index, image] of images.entries()) {
        const named = new File(
          [image],
          screenshotFileName(now, index, screenshotExtension(image.type)),
          { type: image.type || 'image/png' },
        );
        const shrunk = await shrinkScreenshot(named);
        if (!shrunk) {
          refusal = SHRINK_FAILED_MESSAGE;
          continue;
        }
        const found = attachmentProblem(next.map((item) => item.file), shrunk);
        if (found) {
          refusal = found;
          continue;
        }
        next.push({ file: shrunk, shrunkFrom: shrunk === named ? undefined : image.size });
      }
      setFiles(next);
      setProblem(refusal);
    },
    [files],
  );

  /** Dropped files take the picker's path and checks; they are never re-encoded (SCRUM-783). */
  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    if (event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
  };

  const reset = () => {
    setSubject('');
    setComments('');
    setContactEmail('');
    setFiles([]);
    setProblem(null);
    setFailure(null);
    setStatus('idle');
  };

  if (!open) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus('sending');
    setFailure(null);
    const fields: FeedbackFields = {
      type,
      subject,
      comments,
      contactEmail: contactEmail || undefined,
      appVersion,
      extra,
    };
    try {
      const result = await submitFeedback(fields, files.map((item) => item.file), endpoint);
      setStatus('sent');
      onFiled?.(result.issue_url);
    } catch (error) {
      setStatus('failed');
      setFailure(error instanceof FeedbackError ? error.code : 'feedback_failed');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-title"
      data-testid="feedback-dialog"
      onPaste={handlePaste}
    >
      <h2 id="feedback-title">Send feedback</h2>
      <form onSubmit={submit}>
        <label>
          What is this about?
          <select value={type} onChange={(event) => setType(event.target.value)} name="type">
            {TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Subject
          <input
            name="subject"
            value={subject}
            maxLength={50}
            required
            onChange={(event) => setSubject(event.target.value)}
          />
        </label>
        <label>
          What happened?
          <textarea
            name="comments"
            value={comments}
            maxLength={1000}
            required
            rows={5}
            onChange={(event) => setComments(event.target.value)}
          />
        </label>
        <label>
          Your email, if you want a reply
          <input
            name="contact_email"
            type="email"
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
          />
        </label>
        <label onDrop={handleDrop} onDragOver={handleDragOver}>
          Screenshots or logs
          <input
            name="files"
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            onChange={(event) => addFiles(event.target.files)}
          />
        </label>
        <p>You can also paste a screenshot.</p>
        {problem && <p role="alert">{problem}</p>}
        {files.length > 0 && (
          <ul aria-label="Attachments">
            {files.map((item, index) => (
              <li key={`${item.file.name}-${index}`}>
                {item.file.name} ({formatFileSize(item.file.size)})
                {item.shrunkFrom !== undefined && (
                  <span data-testid="attachment-shrunk">
                    {' '}
                    shrunk from {formatFileSize(item.shrunkFrom)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFiles(files.filter((_, position) => position !== index));
                    setProblem(null);
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <p data-testid="feedback-version">Version {appVersion}</p>
        {status === 'sent' && <p role="status">Thanks: your report was filed.</p>}
        {status === 'failed' && <p role="alert">The report could not be filed ({failure}).</p>}
        {/* One row at the dialog's end: dismiss, then commit, with the sent-state Done beside Send.
            The DOM order is Close → Send so the tab order still reads dismiss, then commit. */}
        <div
          data-testid="feedback-actions"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <button ref={closeButton} type="button" onClick={onClose}>
            Close
          </button>
          <button type="submit" disabled={status === 'sending' || subject === '' || comments === ''}>
            {status === 'sending' ? 'Sending…' : 'Send'}
          </button>
          {status === 'sent' && (
            <button
              type="button"
              onClick={() => {
                reset();
                onClose();
              }}
            >
              Done
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
