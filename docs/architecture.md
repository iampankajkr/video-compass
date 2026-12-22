# Architecture

Video Compass is a Manifest V3 extension with three runtime surfaces and no project-owned backend.

```mermaid
flowchart TB
  subgraph Browser
    Panel[React side panel]
    Worker[MV3 background worker]
    Content[YouTube content script]
    Session[(Session secret storage)]
    Local[(Settings and digest cache)]
  end
  YouTube[YouTube player page]
  Provider[Selected model provider]

  Panel -->|validated commands| Worker
  Worker -->|context, caption fetch, seek| Content
  Content --> YouTube
  Content -->|segments only| Worker
  Worker --> Session
  Worker --> Local
  Worker -->|fixed origin, key header, structured request| Provider
  Provider -->|structured draft with segment IDs| Worker
  Worker -->|grounded digest and progress| Panel
```

## Trust boundaries

The side panel never supplies a trusted tab ID, page URL, video title, or signed caption URL. The worker resolves the active tab, parses its watch URL, and re-probes the page immediately before fetching captions. The chosen caption ID must still exist in that fresh manifest.

The content script receives a signed caption URL only for the duration of a caption request. If YouTube returns an empty response, it reads the page's own transcript panel instead, after confirming the page shows the requested video. It never receives provider settings or credentials. The worker is the only context that reads API keys and contacts providers.

## Generation sequence

```mermaid
sequenceDiagram
  participant U as User
  participant P as Side panel
  participant B as Background worker
  participant C as Content script
  participant A as AI provider

  U->>P: Create learning guide
  P->>B: GENERATE_DIGEST(video ID, track ID, operation ID)
  B->>B: Resolve active tab and re-probe player
  B->>C: FETCH_TRANSCRIPT(fresh signed track)
  C-->>B: Normalized segments
  B->>B: Hash transcript and check exact cache identity
  B->>A: Structured request with segment IDs
  A-->>B: Draft chapters using segment IDs
  B->>B: Validate schema and derive times locally
  B-->>P: DIGEST_READY
  U->>P: Select 01:05 chapter
  P->>B: SEEK(video ID, 65 seconds)
  B->>C: SEEK_CONTENT
  C->>C: Verify current video and seek
```

## Stale-result protection

Each tab has at most one active operation. A new operation, tab close, or different video ID aborts the previous controller. The worker checks identity after every asynchronous boundary and again before cache writes and terminal UI events.

## Cache identity

The digest cache key includes video ID, caption language and kind, transcript SHA-256, provider, model, and prompt version. Cached values are parsed through the same digest schema used for fresh output.

## Panel state

The panel keeps one session per video (guide, transcript, questions) while it is open, so switching tabs loses nothing. It follows the active tab of its own window through `tabs` events and includes its window ID in every command, because each Chrome window has its own panel. YouTube changes the address before the page, so the worker retries the caption probe for a short time after navigation.

Transcripts are read only when the viewer opens the transcript, creates a guide or asks a question, since reading one can briefly open YouTube's transcript panel.

## Questions

A question is sent with the transcript and up to four earlier questions from the same video. The model returns an answer and segment IDs. The worker looks those IDs up in the transcript and drops any it does not recognize, so a citation always points to a real caption line.
