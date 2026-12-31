# Antimonkey

Everything about United States Antimony (UAMY) in one place: live price charts, a timeline of events, a 3D model of
the Thompson Falls smelter, a worldwide antimony map and a financial book you can page through.

Live at [antimonkey.app](https://antimonkey.app). Free, with no tracking.

Two apps share this code: a public website and a Windows desktop app built with Tauri.

## Run it

You need Node 24 or newer and pnpm 10.15.1.

```sh
pnpm install --frozen-lockfile
pnpm dev:web          # website at http://localhost:5175
```

No keys are needed. Prices come from the bundled history plus Yahoo Finance.

| Command | What it does |
| --- | --- |
| `pnpm dev:web` | Website, with live reload |
| `pnpm build:web` | Builds the website into `dist-public/` and checks nothing private is in it |
| `pnpm serve:web` | Serves that build at http://127.0.0.1:5174 |
| `pnpm tauri dev` | Desktop app (also needs Rust, the Windows MSVC build tools and WebView2) |
| `pnpm test` | All tests |

## What is not here

Transcripts, photographs, maps, company logos and portraits stay on antimonkey.app. Those pages work here, but show up
empty or without pictures. `NOTICE.md` says why.

To fill them with your own records, copy `.env.example` to `.env` and point `ANTIMONKEY_PB_URL` at your own PocketBase.
Every other setting in that file is optional too.

## Where things are

- `src/public/` is the website and `src/desktop/` is the desktop app.
- `src/shared/` holds the pages, charts and data both use.
- `src/foundry/` is the smelter model and `src/financial-book/` is the financial book.
- `src-tauri/` is the desktop shell in Rust.
- `worker/` is the small Cloudflare Worker that serves live quotes.

The website must never import from `src/desktop/`. The build fails if it does.

## License

MIT for the code. `NOTICE.md` lists what that does not cover.

Nothing here is investment advice.
