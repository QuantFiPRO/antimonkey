/** Keep source links readable in existing text fields without displaying long
 * PDF/filing addresses as product copy. The full URL remains available on hover. */
export function SourcedText({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/[^\s,]+)/g).map((part, index) => part.startsWith("https://") || part.startsWith("http://")
    ? <a key={index} href={part} title={part} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>Source</a>
    : part)}</>;
}
