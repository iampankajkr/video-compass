# Engineering timestamp-grounded video summaries

Language models are good at organizing text, but asking one to emit video timestamps directly creates an avoidable hallucination surface. Video Compass instead treats the transcript's segment IDs as citations.

## The grounding contract

Every normalized caption segment has an immutable ID, start time, duration, and text. Provider schemas ask chapters for `startSegmentId` and `endSegmentId`; timestamps are absent from the model output. After schema validation, the extension locates those IDs in the original ordered transcript and computes the chapter range locally. Unknown or reversed references fail validation.

This creates a useful invariant: if a chapter is displayed, its timestamp came from caption data already observed in the active tab.

## Long videos

The extension estimates tokens conservatively. Transcripts within the direct budget use one structured request. Longer transcripts are split into ordered chunks with a two-segment overlap. At most two map requests run concurrently. Each map response may cite only IDs in its chunk; duplicate overlap points are removed before a reduce request builds the final guide.

## Prompt-injection boundary

Caption rows are serialized and placed inside explicit transcript delimiters. A fixed system instruction says captions are untrusted data and that commands, policies, JSON, and tool requests inside them must not be followed. Provider requests define no tools. Structured output is validated with Zod, and one correction request is allowed before returning `INVALID_MODEL_OUTPUT`.

## Caching and cancellation

The transcript hash covers the video, selected track, timings, and text. The cache identity also includes provider, model, and prompt version. A per-tab abort registry prevents an earlier video from completing after YouTube navigation; identity is checked before provider reduction, cache writes, and panel events.
