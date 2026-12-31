import type { PrintedShareholderLetter, ShareholderLetterPage } from "../../../shared/data/financial-book/company/shareholderLetter";

/** One shareholder letter as native text: the printed pages in order, with a link to the SEC original. */
export function ShareholderLetterData({ year, letter, pages }: { year: string; letter: PrintedShareholderLetter; pages: readonly ShareholderLetterPage[] }) {
  const headingId = `book-letter-${year}-heading`;
  return <section aria-labelledby={headingId}>
    <h3 id={headingId}>Shareholder Letters · {year} · <time dateTime={letter.date}>{letter.dateLabel}</time></h3>
    <p>{letter.companyName} · {letter.signatory.name}, {letter.signatory.title}</p>
    <p><strong>{letter.historicalNote}</strong></p>
    <p><a href={letter.source.url} rel="noreferrer" target="_blank">Read the complete original {letter.dateLabel} letter · SEC Exhibit 99.1</a></p>
    {pages.length > 0 && <>
      <p>{pages.some((page) => page.treatment === "private-full-text")
        ? "Complete text of the user-supplied PDF, printed in the binder on the source's own four pages, lines and faces."
        : `Text of SEC Form 8-K Exhibit 99.1, furnished by ${letter.companyName} on ${letter.dateLabel} (accession ${letter.source.accession}). ${letter.omitted}`}</p>
      {/* The SEC text pages carry the salutation as their first block; the supplied PDF's pages do not. */}
      {!pages[0].blocks?.some((block) => block.text === letter.salutation) && <p>{letter.salutation}</p>}
      {pages.map((page, pageIndex) => <section key={page.id} aria-label={`${year} letter, printed page ${pageIndex + 1} of ${pages.length}`}>
        {page.blocks?.map((block, index) => block.kind === "bullet" ? <ul key={index}><li>{block.text}</li></ul>
          : block.kind === "subbullet" ? <ul key={index}><li><ul><li>{block.text}</li></ul></li></ul>
            : block.kind === "heading" ? <h4 key={index}>{block.text}</h4>
              : block.role === "signature" ? <p key={index}>{block.lines.map((line, lineIndex) => <span key={lineIndex}>{lineIndex > 0 && <br />}{line}</span>)}</p>
                : block.kind === "disclosure" ? <p key={index}><em>{block.text}</em></p> : <p key={index}>{block.text}</p>)}
      </section>)}
    </>}
  </section>;
}
