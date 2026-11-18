type Props = {
  original?: {name: string; preview: string};
  onJump?: () => void;
};

/** Quote content comes only from the current conversation's retained history. */
export default function ReplyQuote({original, onJump}: Props) {
  return <button type="button" className="reply-quote" disabled={!original || !onJump} aria-label="Open original message" onClick={onJump}>
    <strong>{original ? original.name || 'Original message' : 'Original message unavailable'}</strong>
    <span>{original?.preview || 'It may have been removed from this device.'}</span>
  </button>;
}
