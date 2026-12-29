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
  Provider -->|structured draft with line numbers| Worker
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
  B->>A: Structured request with numbered lines
  A-->>B: Draft chapters using line numbers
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

The panel keeps one session per video (guide, transcript, questions, quiz) while it is open, so switching tabs loses nothing. Finished questions and quizzes are also written to session storage, so they survive closing the panel. It follows the active tab of its own window through `tabs` events and includes its window ID in every command, because each Chrome window has its own panel. YouTube changes the address before the page, so the worker retries the caption probe for a short time after navigation.

Chrome controls the width of a side panel, so the larger view is a separate window. It opens the same page with `?window=<id>`, the browser window whose active tab it follows. The button is disabled while a request is running, because the reply belongs to the page that sent it.

Transcripts are read only when the viewer opens the transcript, creates a guide, asks a question or starts a quiz, since reading one can briefly open YouTube's transcript panel. Songs are the exception: their lyrics are the first thing shown, so the captions are read as soon as the panel sees the song.

## Questions

A question is sent with the transcript and up to four earlier questions from the same video. The model returns an answer and line numbers. The worker looks those lines up in the transcript and drops any that do not exist, so a citation always points to a real caption line.

## Quizzes

The model returns each right answer separately from the wrong ones, and the extension does the rest:

- **Order and length.** It shuffles the options and picks wrong answers so that the right one is not usually the longest. Models put the right answer in the same place and write it in more detail, which gives it away.
- **Links.** The model copies a few words from the caption that explains the point. The extension finds where those words were said, because models miscount lines in a long transcript by several minutes. If the words are not found, the line number is used; if that does not exist, the question has no link. The copied words are never shown or saved.
- **New questions.** Earlier questions are sent along, and each further quiz is pointed at other parts of the video. Questions that repeat an earlier one are dropped, and `NO_NEW_QUESTIONS` is reported when nothing new is left.

Questions with fewer than two different wrong answers are dropped.

## Lyrics

The caption probe reads the category of the video, and `Music` opens the Lyrics view instead of the guide. No provider is involved. If the guide of any other video classifies it as a song, the panel offers the lyrics as well.

YouTube joins several lyric lines into one caption row and gives a time only for the row. `src/ui/utils/lyrics.ts` restores the lines from what the text shows, in this order: note marks, capital letters at the start of a line, punctuation, and otherwise lines of similar length. Each line then gets a share of the row's time by its length. Rows with too many words for their time usually hold a translation as well, so they are highlighted as a whole. Long stretches without words are shown as music.

The panel reads the playback position four times a second while lyrics are open, and once a second otherwise.

## Videos that are not lessons

Before writing a guide, the model classifies the video as a lesson, a song or something else. The prompt asks for a description instead of advice when it is not a lesson, and the extension removes every essential mark. The number of chapters depends on the length of the video, so a three-minute song does not get one for every line.

Captions of instrumental music hold only marks, or one misheard word repeated many times. The worker counts different words before contacting a provider, and stops with `NO_SPEECH` when there are too few to describe.

## Busy models

Gemini models are often overloaded, and free limits apply to each model separately. The adapter waits 30 seconds for a first reply, then alternates between the chosen model and one backup, at most four attempts in about two minutes. A guide records the model that actually wrote it. If Gemini refuses the response schema as too complex, the schema is described in the prompt instead; the reply is validated locally either way.

Calling an extension API every 20 seconds keeps Chrome from stopping the worker while a slow reply is pending.
