# Engineering timestamp-grounded video summaries

Language models are good at organizing text, but asking one to emit video timestamps directly creates an avoidable hallucination surface. Video Compass instead treats the transcript's segment IDs as citations.

## The grounding contract

Every normalized caption segment has an immutable ID, start time, duration, and text. The model never sees those IDs. It sees numbered lines, and each chapter returns only a `startLine`. The extension finds that line in the original transcript, takes its real start time, and ends the chapter where the next one begins. References outside the transcript are dropped, and a guide with no valid chapter is rejected.

Plain numbers matter. An earlier version sent IDs that combined a time and an index, such as `35000-5`. Smaller models noticed the pattern and produced convincing IDs that did not exist, such as `34000-34`.

This creates a useful invariant: if a chapter is displayed, its timestamp came from caption data already observed in the active tab.

## Long videos

The extension estimates tokens conservatively. Transcripts within the direct budget use one structured request; that budget is larger for Gemini, which covers videos of several hours. Longer transcripts are split into ordered chunks with a two-segment overlap. At most two map requests run concurrently. Line numbers continue across chunks, so every reference means the same thing everywhere; duplicate overlap points are removed before a reduce request builds the final guide.

## Prompt-injection boundary

Each caption is collapsed to a single numbered line, so it cannot imitate another line, and placed inside explicit transcript delimiters. A fixed system instruction says captions are untrusted data and that commands, policies, JSON, and tool requests inside them must not be followed. Provider requests define no tools. Structured output is validated with Zod, and one correction request is allowed before returning `INVALID_MODEL_OUTPUT`.

## Caching and cancellation

The transcript hash covers the video, selected track, timings, and text. The cache identity also includes provider, model, and prompt version. A per-tab abort registry prevents an earlier video from completing after YouTube navigation; identity is checked before provider reduction, cache writes, and panel events.
