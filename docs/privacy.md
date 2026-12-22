# Privacy model

## Data processed

Video Compass reads the active video's public player metadata, available caption-track metadata, and the selected caption text. It also processes the provider/model choice, API key, generated guide, and local preferences.

## Where data goes

- **YouTube:** caption requests go to the signed URL supplied by the active YouTube player. If that returns nothing, the transcript is read from YouTube's own transcript panel on the page.
- **Selected provider:** when you create a guide or ask a question, the caption text, segment IDs, your question with recent questions and answers about that video, and fixed instructions go directly from the extension background worker to OpenAI or Gemini.
- **Project operator:** nothing. This repository includes no hosted API, analytics endpoint, telemetry, or project-owned database.

## Storage

- API keys use `chrome.storage.session` by default.
- Remembered keys use `chrome.storage.local` only after explicit opt-in. Video Compass does not add encryption to that storage.
- Public settings and generated digests use extension-local storage.
- Disconnect removes both session and persistent copies of the key. Guides can be deleted one at a time or all together. Questions and answers are kept in memory only while the panel is open.

## Provider behavior

OpenAI generation requests set `store: false`. Gemini requests use the configured generate-content endpoint. Provider retention, abuse monitoring, billing, and account policies still apply; consult the chosen provider's terms. On Gemini's free tier, Google may use submitted content to improve its products.

## Permissions

Required permissions are `sidePanel`, `storage`, and `scripting`, plus `https://www.youtube.com/*`. Provider origins are optional and requested only when connecting that provider.

## Logs and errors

The UI receives categorized errors, not raw provider bodies, signed caption URLs, or keys. Safe provider request IDs may be retained in an error for support. The release audit rejects credential-like strings and unexpected permissions from production artifacts.
