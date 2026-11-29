/**
 * The attachment part of the feedback form (SCRUM-370): the drop zone, the file picker, the list
 * with each file's size and remove button, and the running total. The rules about what may join and
 * the paste handling live in `useFeedbackAttachments`, so this file is markup only.
 */

import React from 'react';
import { Paperclip, X } from 'lucide-react';
import type { AttachmentItem } from '../hooks/useFeedbackAttachments';
import {
  ATTACHMENT_ACCEPT,
  MAX_FEEDBACK_FILES,
  MAX_FEEDBACK_FILES_BYTES,
  MAX_FEEDBACK_FILE_BYTES,
  formatFileSize,
  totalAttachmentBytes,
} from '../utils/feedbackAttachments';

interface FeedbackAttachmentsProps {
  attachments: AttachmentItem[];
  attachmentError: string | null;
  dragging: boolean;
  onDragChange: (dragging: boolean) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (index: number) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export const FeedbackAttachments: React.FC<FeedbackAttachmentsProps> = ({
  attachments,
  attachmentError,
  dragging,
  onDragChange,
  onAddFiles,
  onRemoveFile,
  fileInputRef,
}) => (
  <div>
    <span className="block text-xs font-medium text-gray-300 mb-1">Attachments (optional)</span>
    <div
      data-testid="feedback-drop-zone"
      onDragOver={(event) => {
        event.preventDefault();
        onDragChange(true);
      }}
      onDragLeave={() => onDragChange(false)}
      onDrop={(event) => {
        event.preventDefault();
        onDragChange(false);
        onAddFiles(event.dataTransfer.files);
      }}
      className={`rounded-lg border border-dashed px-3 py-3 text-center transition ${
        dragging ? 'border-sky-400 bg-sky-500/10' : 'border-dark-600'
      }`}
    >
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-dark-600 bg-dark-700 px-2.5 py-1.5 text-xs font-medium text-gray-200 hover:bg-dark-600"
      >
        <Paperclip className="h-3.5 w-3.5" />
        Attach files
      </button>
      <p className="mt-1 text-[11px] text-gray-500">
        Drag and drop, or up to {MAX_FEEDBACK_FILES} files of {MAX_FEEDBACK_FILE_BYTES / (1024 * 1024)} MB each
      </p>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        data-testid="feedback-file-input"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) onAddFiles(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
    <p className="mt-1 text-[11px] text-gray-500">You can also paste a screenshot.</p>
    {attachments.length > 0 && (
      <ul data-testid="attachment-list" className="mt-2 space-y-1">
        {attachments.map((item, index) => (
          <li key={`${item.file.name}-${index}`} className="flex items-center gap-2 text-xs text-gray-300">
            <span className="min-w-0 flex-1 truncate" data-testid="attachment-name">
              {item.file.name}
            </span>
            {item.shrunkFrom !== undefined && (
              <span className="shrink-0 text-[11px] text-amber-300/80" data-testid="attachment-shrunk">
                shrunk from {formatFileSize(item.shrunkFrom)}
              </span>
            )}
            <span className="shrink-0 text-gray-500">{formatFileSize(item.file.size)}</span>
            <button
              type="button"
              aria-label={`Remove ${item.file.name}`}
              onClick={() => onRemoveFile(index)}
              className="shrink-0 rounded p-0.5 text-gray-500 hover:bg-dark-700 hover:text-gray-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    )}
    {attachments.length > 0 && (
      <p className="mt-1 text-[11px] text-gray-500" data-testid="attachment-total">
        {formatFileSize(totalAttachmentBytes(attachments.map((item) => item.file)))} of{' '}
        {MAX_FEEDBACK_FILES_BYTES / (1024 * 1024)} MB
      </p>
    )}
    {attachmentError && (
      <p role="alert" className="mt-1 text-xs text-red-400" data-testid="attachment-error">
        {attachmentError}
      </p>
    )}
  </div>
);
