# Privacy model

## Data processed

Video Compass reads the active video's public player metadata, available caption-track metadata, and the selected caption text. It also processes the provider/model choice, API key, generated guide, and local preferences.

## Where data goes

- **YouTube:** caption requests go to the signed URL supplied by the active YouTube player. If that returns nothing, the transcript is read from YouTube's own transcript panel on the page.
- **Lyrics and transcript search:** nothing is sent to an AI provider. For a video YouTube files under Music, the captions are read as soon as the panel shows it.
- **Selected provider:** when you create a guide, ask a question or start a quiz, the caption text, your question with recent questions and answers about that video, the questions of the quiz you just took when you ask for new ones, and fixed instructions go directly from the extension background worker to OpenAI or Gemini.
- **Project operator:** nothing. This repository includes no hosted API, analytics endpoint, telemetry, or project-owned database.

## Storage

- API keys use `chrome.storage.session` by default.
- Remembered keys use `chrome.storage.local` only after explicit opt-in. Video Compass does not add encryption to that storage.
- Public settings and generated digests use extension-local storage.
- Disconnect removes both session and persistent copies of the key. Guides can be deleted one at a time or all together. Questions, answers and quizzes use `chrome.storage.session`, which Chrome keeps in memory and clears when it closes.

## Provider behavior

OpenAI generation requests set `store: false`. Gemini requests use the configured generate-content endpoint. Provider retention, abuse monitoring, billing, and account policies still apply; consult the chosen provider's terms. On Gemini's free tier, Google may use submitted content to improve its products.

## Permissions

Required permissions are `sidePanel`, `storage`, and `scripting`, plus `https://www.youtube.com/*`. Provider origins are optional and requested only when connecting that provider.

## Logs and errors

The UI receives categorized errors, never signed caption URLs or keys. A provider's own error text is shown in the panel, on your computer only, with key-like text removed. Safe provider request IDs may be retained in an error for support. The release audit rejects credential-like strings and unexpected permissions from production artifacts.
