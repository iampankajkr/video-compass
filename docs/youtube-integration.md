# YouTube integration and breakage risks

YouTube captions are the least stable boundary in Video Compass. There is no supported public browser API that provides the active video's complete caption manifest for this use case.

## How v1 obtains captions

1. The content script reports the 11-character video ID when YouTube SPA navigation completes.
2. The background worker executes a small probe in the page's main JavaScript world.
3. The probe first checks `window.ytInitialPlayerResponse`.
4. It next tries `#movie_player.getPlayerResponse()`.
5. If neither contains the requested video, it uses the page's own InnerTube configuration for a same-origin player request.
6. Only sanitized video metadata and caption-track fields cross into extension code. The signed `baseUrl` stays out of panel messages.
7. Immediately before generation, the worker repeats the probe and confirms that the selected track still belongs to the current video.
8. The content script requests `fmt=json3`, parses timed events, normalizes rolling automatic captions, and returns segment IDs, text, and timing.
9. If that request returns nothing, it opens YouTube's transcript panel, reads the rows as they are, and closes it. Requests for the same video that overlap share one read.

The probe also reads `microformat.playerMicroformatRenderer.category`. `Music` opens the Lyrics view; if the field disappears, songs open with the guide like any other video.

## Changes that can break it

- Removal or renaming of `ytInitialPlayerResponse`
- Removal or behavior changes in `getPlayerResponse()`
- InnerTube configuration, endpoint, or authentication changes
- Caption-track manifest field changes
- Changes to the transcript panel's elements, or to the category in the player response
- Signed caption URLs requiring different credentials or becoming single-use
- Removal or format changes to JSON3 caption events
- Stricter main-world script execution or content-security behavior
- New player types for live, embedded, age-gated, or restricted media
- SPA navigation events changing from `yt-navigate-finish`

## Maintenance approach

Keep captured fixtures small, synthetic, and free of signed URLs. Add the changed shape as a failing test before updating the parser. Preserve explicit error categories (`CAPTIONS_UNAVAILABLE`, `CAPTION_SCHEMA_CHANGED`, and `CAPTION_REQUEST_REJECTED`) so a YouTube change is visible rather than misreported as an AI failure.

The deterministic browser fixture exercises page probing, JSON3 caption retrieval, SPA navigation, cancellation, and seeking without depending on YouTube's live site.
