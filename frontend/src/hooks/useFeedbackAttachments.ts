import { useState } from 'react';
import { attachmentProblem } from '../utils/feedbackAttachments';
import { SHRINK_FAILED_MESSAGE, screenshotFileName, shrinkScreenshot } from '../utils/screenshotPaste';

export interface AttachmentItem {
  file: File;
  /** The pasted screenshot's original size when it had to be re-encoded (SCRUM-220). */
  shrunkFrom?: number;
}

/**
 * The attachment list of the feedback form (SCRUM-370): what was picked or dropped, what was pasted
 * as a screenshot, the cap that refused it and the drag state that highlights the drop zone. Kept
 * apart from `FeedbackModal` so the form markup stays readable; every rule about sizes and types
 * lives in `utils/feedbackAttachments`.
 */
export function useFeedbackAttachments() {
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  /** Add what passes the caps and the type list; a refusal is reported and the rest still joins. */
  const addFiles = (incoming: FileList | File[]) => {
    const next = [...attachments];
    let problem: string | null = null;
    for (const file of Array.from(incoming)) {
      const found = attachmentProblem(
        next.map((item) => item.file),
        file,
      );
      if (found) {
        problem = found;
        continue;
      }
      next.push({ file });
    }
    setAttachments(next);
    setAttachmentError(problem);
  };

  /** A pasted screenshot joins the list, shrunk to a JPEG when it is over the 4 MiB cap (SCRUM-220). */
  const handlePaste = async (event: React.ClipboardEvent) => {
    const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith('image/'));
    // Pasted text still goes into the focused field as usual: only an image takes over the paste.
    if (images.length === 0) return;
    event.preventDefault();
    const now = new Date();
    const next = [...attachments];
    let problem: string | null = null;
    for (const [index, image] of images.entries()) {
      const named = new File([image], screenshotFileName(now, index), {
        type: image.type || 'image/png',
      });
      const shrunk = await shrinkScreenshot(named);
      if (!shrunk) {
        problem = SHRINK_FAILED_MESSAGE;
        continue;
      }
      const found = attachmentProblem(
        next.map((item) => item.file),
        shrunk,
      );
      if (found) {
        problem = found;
        continue;
      }
      next.push({ file: shrunk, shrunkFrom: shrunk === named ? undefined : image.size });
    }
    setAttachments(next);
    setAttachmentError(problem);
  };

  const removeFile = (index: number) => {
    setAttachments((files) => files.filter((_, position) => position !== index));
    setAttachmentError(null);
  };

  /** Clears the list after a filed ticket, so the next report starts empty. */
  const reset = () => {
    setAttachments([]);
    setAttachmentError(null);
    setDragging(false);
  };

  return { attachments, attachmentError, dragging, setDragging, addFiles, handlePaste, removeFile, reset };
}
