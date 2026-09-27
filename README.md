# Video Compass

Turn a captioned YouTube video into a focused overview, a timestamped learning path, and a searchable transcript—without running a project-owned backend.

![Video Compass demo](docs/assets/demo.gif)

## Why it is useful

Long educational videos often contain a few sections that matter most. Video Compass helps you decide what to watch, jump directly to a chapter, and review the underlying caption text. Every displayed timestamp is derived locally from a real caption segment rather than invented by the model.

| Overview                                        | Timeline                                          |
| ----------------------------------------------- | ------------------------------------------------- |
| ![Generated overview](docs/assets/overview.png) | ![Timestamped timeline](docs/assets/timeline.png) |

## Features

- YouTube caption discovery for manually authored and automatic tracks
- OpenAI and Google Gemini bring-your-own-key support
- Session-only key storage by default, with explicit opt-in for remembered keys
- Structured, schema-validated summaries and learning outcomes
- Clickable chapters grounded to caption timestamps
- Local, case-insensitive transcript search
- Long-video map/reduce summarization with bounded concurrency
- Per-video cache keyed by transcript hash, track, provider, model, and prompt version
- Cancellation and stale-result protection during YouTube SPA navigation
- Light/dark themes, keyboard-friendly controls, and reduced-motion support

## Install

### From a GitHub release

1. Download the Chrome ZIP from the latest GitHub Release and extract it.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the extracted folder.
5. Open a captioned YouTube video and click the Video Compass toolbar icon.

### From source

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm build
```

Load `.output/chrome-mv3` from `chrome://extensions`.

## Connect a provider

Choose OpenAI or Google Gemini, enter a model and API key, then select **Connect provider**. Chrome asks for access only to the selected provider's API origin. Connection validation reads model metadata and does not make a generation request.

The default mode keeps the key in `chrome.storage.session`. **Remember API key** stores it in extension-local storage until you disconnect; Video Compass does not claim that browser storage is encrypted.

![Provider and privacy settings](docs/assets/settings.png)

## Privacy in one minute

Video Compass has no analytics and no project-owned API server. The extension sends the selected caption text and a fixed summarization instruction directly to the provider you chose. The content script never receives your provider key. Generated guides and normalized transcript hashes are cached in extension-local storage. See [the full privacy model](docs/privacy.md).

## Architecture

```mermaid
flowchart LR
  Y[YouTube page] -->|caption manifest| C[Content script]
  C -->|normalized caption segments| B[Background worker]
  P[Side panel] -->|commands only| B
  B -->|structured request + BYOK| L[OpenAI or Gemini]
  L -->|schema-bound draft| B
  B -->|locally grounded timestamps| P
  P -->|seek command| C
```

The background worker owns secrets, provider requests, caching, and operation identity. The content script is limited to video navigation, caption retrieval, and seeking. More detail is in [the architecture guide](docs/architecture.md).

## YouTube compatibility and limitations

YouTube does not provide a stable public captions API for this extension use case. Video Compass reads the player response exposed to the active watch page, tries the player object, and then uses a same-origin player fallback. This can break if YouTube renames those objects, changes caption manifests, restricts signed caption URLs, or replaces JSON3 timing data. Failures are surfaced explicitly instead of silently fabricating a summary.

Other v1 limits:

- Chrome 114+ and YouTube watch pages only
- A video must expose usable captions
- Provider usage is billed to the key owner
- Summary quality follows caption and model quality
- Live streams, members-only media, age gates, and some regional restrictions may not work

See [YouTube integration notes](docs/youtube-integration.md) for the maintenance contract.

## Development

```bash
pnpm dev            # development build and watcher
pnpm test           # unit and component tests
pnpm build:test     # deterministic test extension
pnpm test:e2e       # installed-extension Chromium test
pnpm run ci         # complete local quality gate (`pnpm ci` means install in pnpm)
pnpm demo           # regenerate synthetic screenshots and GIF
pnpm zip            # Chrome release ZIP
pnpm audit:release  # permission, secret, and artifact audit
```

The end-to-end test installs the extension into an isolated Chromium profile and fulfills a synthetic YouTube page and captions. No real key, account, or third-party transcript is used.

## Project notes

- [Timestamp-grounded summarization design](docs/engineering-timestamp-grounded-summaries.md)
- [Manual test matrix](docs/manual-test-matrix.md)
- [Suggested sample cases](docs/sample-cases.md)
- [Chrome Web Store listing draft](docs/chrome-web-store-listing.md)
- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)

## License

MIT
