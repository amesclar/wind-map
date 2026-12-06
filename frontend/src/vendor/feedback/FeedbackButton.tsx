export interface FeedbackButtonProps {
  onOpen: () => void;
  /** False when the deployment has no tracker credentials, so the control is not offered at all. */
  enabled?: boolean;
}

/**
 * The toolbar control. Its `aria-label` is the contract: the rules place this button in the toolbar's
 * upper right, beside settings, and an app that renames the control makes the rule unfindable.
 */
export function FeedbackButton({ onOpen, enabled = true }: FeedbackButtonProps) {
  if (!enabled) return null;
  return (
    <button type="button" aria-label="Send feedback" title="Send feedback" onClick={onOpen} data-testid="feedback-button">
      Feedback
    </button>
  );
}
