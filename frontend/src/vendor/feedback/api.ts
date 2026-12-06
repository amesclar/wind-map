/**
 * The client for the feedback endpoint. Two shapes: JSON when there is nothing to attach, multipart
 * when there are files, because both are what `POST /api/feedback` accepts.
 */

export const DEFAULT_ENDPOINT = '/api/feedback';

export interface FeedbackFields {
  type: string;
  subject: string;
  comments: string;
  contactEmail?: string;
  appVersion?: string;
  timezone?: string;
  userAgent?: string;
  viewport?: string;
  /** The app's own fields; the server lists them after the standard breadcrumbs. */
  extra?: Record<string, string | number>;
}

export interface FeedbackResult {
  issue_key: string;
  issue_url: string;
  attachments_failed?: boolean;
}

export interface Capability {
  enabled: boolean;
  missing: string[];
}

export class FeedbackError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'FeedbackError';
    this.code = code;
  }
}

const FIELDS: [keyof FeedbackFields, string][] = [
  ['type', 'type'],
  ['subject', 'subject'],
  ['comments', 'comments'],
  ['contactEmail', 'contact_email'],
  ['appVersion', 'app_version'],
  ['timezone', 'timezone'],
  ['userAgent', 'user_agent'],
  ['viewport', 'viewport'],
];

/** The endpoint's field names, so a form and a server never drift on the wire name. */
export function wireFields(fields: FeedbackFields): Record<string, string> {
  const wire: Record<string, string> = {};
  for (const [key, name] of FIELDS) {
    const value = fields[key];
    if (value !== undefined && value !== '') wire[name] = String(value);
  }
  if (fields.extra && Object.keys(fields.extra).length > 0) {
    wire.extra = JSON.stringify(fields.extra);
  }
  return wire;
}

function codeFrom(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const detail = (body as { detail?: unknown }).detail;
    if (detail && typeof detail === 'object' && typeof (detail as { code?: unknown }).code === 'string') {
      return (detail as { code: string }).code;
    }
  }
  return fallback;
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Whether this deployment can file feedback, so the control can hide itself when it cannot. */
export async function probeFeedback(endpoint: string = DEFAULT_ENDPOINT): Promise<Capability> {
  const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
  if (!response.ok) return { enabled: false, missing: [] };
  const body = (await readBody(response)) as Partial<Capability> | null;
  return { enabled: body?.enabled === true, missing: body?.missing ?? [] };
}

/** File one report. Throws FeedbackError carrying the server's code, never its prose. */
export async function submitFeedback(
  fields: FeedbackFields,
  files: File[] = [],
  endpoint: string = DEFAULT_ENDPOINT,
): Promise<FeedbackResult> {
  const wire = wireFields(fields);
  let response: Response;
  if (files.length === 0) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(wire),
    });
  } else {
    // The `extra` field stays JSON text inside the form; the server parses it the same way.
    const form = new FormData();
    for (const [name, value] of Object.entries(wire)) form.append(name, value);
    for (const file of files) form.append('files', file, file.name);
    response = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: form });
  }
  const body = await readBody(response);
  if (!response.ok) throw new FeedbackError(codeFrom(body, `http_${response.status}`));
  return body as FeedbackResult;
}
