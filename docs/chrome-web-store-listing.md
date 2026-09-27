# Chrome Web Store listing draft

## Short description

Turn YouTube captions into grounded summaries, clickable learning chapters, and a searchable transcript using your own AI key.

## Detailed description

Video Compass helps learners navigate long YouTube videos. Pick an available caption track, create a concise overview, explore what is taught at each timestamp, and jump to the exact section you need.

Your OpenAI or Gemini key connects directly from the extension to the selected provider. Session-only storage is the default. Video Compass operates without a project-owned backend or analytics service.

## Single purpose

Create and navigate caption-grounded learning guides for the active YouTube video.

## Permission justifications

- `sidePanel`: displays the learning guide beside the video.
- `storage`: saves settings, optional remembered credentials, and generated guides.
- `scripting`: reads the active YouTube player's caption manifest in the page's main world.
- `youtube.com`: detects videos, retrieves selected captions, and seeks playback.
- Optional OpenAI/Gemini origins: contacts only the provider selected by the user.

## Publishing checklist

- Replace repository placeholders with the final GitHub and support links.
- Publish a hosted privacy-policy page based on `docs/privacy.md`.
- Upload the 128px icon and synthetic screenshots.
- Complete the store's data-use disclosure consistently with the privacy document.
- Run the manual release matrix on the exact ZIP submitted.
