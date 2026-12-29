# Video Compass

A Chrome side panel that tells you what is in a YouTube video before you watch all of it. Get a short guide, ask questions, and search everything that was said. Bring your own AI key; there is no server.

![Video Compass demo](docs/assets/demo.gif)

## What you can do

- **Decide if a video is worth your time.** Read a short summary and see which chapters are essential and how long they take.
- **Jump to the right part.** A map of the video shows every chapter to scale and follows playback.
- **Ask questions.** Answers come from the captions and link to the moment they were said.
- **Check what you learned.** Take a short quiz. Each answer is explained and links to the part of the video that covers it.
- **Follow the lyrics.** Songs open as lyrics that move with the music. Select a line to jump to it. This needs no AI key.
- **Search the transcript.** This needs no AI key either.
- **Read in your language.** Choose the language guides and quizzes are written in, whatever the video uses.
- **Keep your notes.** Guides are saved on your computer, and copy or download as Markdown with timestamp links.

| Guide                               | Ask                             | Quiz                              | Transcript                                    |
| ----------------------------------- | ------------------------------- | --------------------------------- | --------------------------------------------- |
| ![Guide tab](docs/assets/guide.png) | ![Ask tab](docs/assets/ask.png) | ![Quiz tab](docs/assets/quiz.png) | ![Transcript tab](docs/assets/transcript.png) |

Need more room? Drag the edge of the side panel, or use the button at the top to open it in its own larger window. It keeps following the video.

<img src="docs/assets/lyrics.png" alt="Lyrics that follow a song" width="300">

Lyrics come from the captions of the video. YouTube gives a time for each caption, not for each line, so lines inside a long caption are timed by their length and can be a second or two off.

Films and other videos that are not lessons get a description of what happens in them, and nothing in them is marked essential.

Timestamps are never written by the AI. It points to caption lines, and the extension looks up when those lines were said. Unknown references are rejected or dropped.

## Install

Video Compass is not in the Chrome Web Store yet, so build it from source. You need Node.js 22+ and pnpm 11.

```bash
git clone https://github.com/iampankajkr/video-compass.git
cd video-compass
corepack enable
pnpm install --frozen-lockfile
pnpm build
```

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select the `.output/chrome-mv3` folder.
4. Open a captioned YouTube video and click the Video Compass toolbar icon.

## Connect a provider

Open **Settings** in the panel, choose Google Gemini (which has a [free tier](https://ai.google.dev/gemini-api/docs/pricing)) or OpenAI, paste your key, and select **Connect**. Chrome asks for access to that provider only. Checking the key does not generate anything.

By default the key is kept until Chrome closes. **Remember my key on this computer** stores it in extension storage, without encryption, until you disconnect.

The default Gemini model is the fastest one. You can pick a more detailed model in **Settings**; if the one you chose is busy, the other is used for that request, and each guide says which model wrote it.

## Privacy in one minute

Video Compass has no analytics and no project-owned API server. When you create a guide, ask a question or start a quiz, the caption text, your question and fixed instructions go directly to the provider you chose. On Gemini's free tier, Google may use that content to improve its products. The content script never receives your provider key. Generated guides and normalized transcript hashes are cached in extension-local storage. See [the full privacy model](docs/privacy.md).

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

YouTube does not provide a stable public captions API for this extension use case. Video Compass reads the player response exposed to the active watch page, tries the player object, and then uses a same-origin player fallback. This can break if YouTube renames those objects, changes caption manifests, restricts signed caption URLs, or replaces JSON3 timing data. When YouTube answers a caption request with an empty response, which is common, the extension opens YouTube's own transcript panel, reads it, and closes it again. That panel only offers the video's default caption language; if you picked another one, the panel says which language it used. Failures are surfaced explicitly instead of silently fabricating a summary.

Other limits:

- Chrome 114+ and full-length YouTube videos only, not Shorts
- A video must expose usable captions. Many music videos have none, or only marks such as “[Music]”; the panel then says there are no lyrics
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

Synthetic pages cannot notice a YouTube change, so run `pnpm test:live` before a release. It reads transcripts from real YouTube videos with a synthetic AI provider and no key.

## Project notes

- [Timestamp-grounded summarization design](docs/engineering-timestamp-grounded-summaries.md)
- [Manual test matrix](docs/manual-test-matrix.md)
- [Suggested sample cases](docs/sample-cases.md)
- [Chrome Web Store listing draft](docs/chrome-web-store-listing.md)
- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)

## License

MIT
