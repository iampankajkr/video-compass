# Chrome Web Store listing draft

## Short description

See what is in a YouTube video before you watch it: a short guide, answers with timestamps, and a searchable transcript.

## Detailed description

Video Compass opens beside a YouTube video. Read a short summary, see which chapters are essential and how long they take, ask questions, and jump to the moment something was said. Searching the transcript needs no AI key.

Your OpenAI or Gemini key connects directly from the extension to the selected provider. Session-only storage is the default. Video Compass operates without a project-owned backend or analytics service.

## Single purpose

Summarize, search and answer questions about the active YouTube video from its captions.

## Permission justifications

- `sidePanel`: displays the learning guide beside the video.
- `storage`: saves settings, optional remembered credentials, and generated guides.
- `scripting`: reads the active YouTube player's caption list, and starts the extension in YouTube tabs that were already open when it was installed.
- `youtube.com`: detects videos, retrieves selected captions, and seeks playback.
- Optional OpenAI/Gemini origins: contacts only the provider selected by the user.

## Publishing checklist

- Replace repository placeholders with the final GitHub and support links.
- Publish a hosted privacy-policy page based on `docs/privacy.md`.
- Upload the 128px icon and synthetic screenshots.
- Complete the store's data-use disclosure consistently with the privacy document.
- Run the manual release matrix on the exact ZIP submitted.
