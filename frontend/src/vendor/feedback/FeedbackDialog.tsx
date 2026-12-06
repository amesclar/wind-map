import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ATTACHMENT_ACCEPT, formatFileSize, attachmentProblem } from './attachments.ts';
import { DEFAULT_ENDPOINT, FeedbackError, submitFeedback, type FeedbackFields } from './api.ts';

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
  const [files, setFiles] = useState<File[]>([]);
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
      const found = attachmentProblem(next, file);
      if (found) {
        refusal = found;
        continue;
      }
      next.push(file);
    }
    setFiles(next);
    setProblem(refusal);
  }, [files]);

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
      const result = await submitFeedback(fields, files, endpoint);
      setStatus('sent');
      onFiled?.(result.issue_url);
    } catch (error) {
      setStatus('failed');
      setFailure(error instanceof FeedbackError ? error.code : 'feedback_failed');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="feedback-title" data-testid="feedback-dialog">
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
        <label>
          Screenshots or logs
          <input
            name="files"
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            onChange={(event) => addFiles(event.target.files)}
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        {files.length > 0 && (
          <ul aria-label="Attachments">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                {file.name} ({formatFileSize(file.size)})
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
        <div>
          <button ref={closeButton} type="button" onClick={onClose}>
            Close
          </button>
          <button type="submit" disabled={status === 'sending' || subject === '' || comments === ''}>
            {status === 'sending' ? 'Sending…' : 'Send'}
          </button>
        </div>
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
      </form>
    </div>
  );
}
