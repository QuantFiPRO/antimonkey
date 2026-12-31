# What the license covers

The MIT license in `LICENSE` covers the code, the 3D models and the Antimonkey artwork in this repository.

It does not cover:

- **Company words and data.** Shareholder letters and filing excerpts belong to the company that filed them. They are
  copied from public SEC filings.
- **Market data.** The bundled UAMY price history came from Yahoo Finance and stays subject to its terms.
  `scripts/research/market/generate-uamy-chart-seed.mjs` rebuilds it.
- **Public research data.** Atlas and antimony market figures come from the sources named beside them (USGS, Min4EU,
  company reports, the U.S. Census Bureau).
- **Names and marks.** United States Antimony Corporation, UAMY, X, QuantFiPRO and every other name and mark belong to
  their owners. This project is independent and not endorsed by any of them.
- **Black Ops One.** The font ships under the SIL Open Font License, in `src/assets/fonts/OFL.txt`.

Two interface pieces started from public component registries: the color picker (Kibo UI) and the tracing beam
(Aceternity UI). Their own terms apply to those parts.

## Left out on purpose

antimonkey.app also shows transcripts, photographs, maps, company logos and portraits. Those are not in this repository,
because they are not ours to license. Pages that use them stay empty or draw without them.
