import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Settings, VideoSession } from '../state/panelReducer';
import { describeError } from '../utils/describeError';
import { formatTime } from '../utils/formatTime';
import { Elapsed } from './Elapsed';
import { Icon } from './Icon';
import { ErrorDetail } from './Notice';

const SONG_STARTERS = ['What is this song about?', 'What does the chorus mean?'];
const STARTERS = ['What is this video about?', 'What is the main point?'];

export function AskTab({
  session,
  settings,
  onAsk,
  onSeek,
  onSettings,
}: {
  session: VideoSession;
  settings: Settings;
  onAsk(question: string): void;
  onSeek(ms: number): void;
  onSettings(): void;
}) {
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const { chat } = session;
  const waiting = chat.some((turn) => !turn.answer && !turn.error);
  const connected = settings.connection !== null && settings.hasKey;
  const settled = chat.filter((turn) => turn.answer ?? turn.error).length;

  useEffect(() => {
    if (chat.length > 0) end.current?.scrollIntoView?.({ block: 'end' });
  }, [chat.length, settled]);

  if (!connected) {
    return (
      <section className="lead">
        <h2>Ask this video anything</h2>
        <p>Answers come from the captions, with links to the moment they were said.</p>
        <button className="button primary" type="button" onClick={onSettings}>
          Add an AI key
        </button>
      </section>
    );
  }

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || waiting) return;
    setDraft('');
    onAsk(text);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(draft);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      ask(draft);
    }
  };
  const suggestions = session.digest?.suggestedQuestions.length
    ? session.digest.suggestedQuestions
    : session.context.isMusic
      ? SONG_STARTERS
      : STARTERS;

  return (
    <section className="ask">
      <div className="ask-body">
        {chat.length === 0 ? (
          <div className="lead">
            <h2>Ask this video anything</h2>
            <p>Answers come from the captions, with links to the moment they were said.</p>
            <ul className="suggestions">
              {suggestions.map((question) => (
                <li key={question}>
                  <button className="button" type="button" onClick={() => ask(question)}>
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <ol className="chat" aria-live="polite">
          {chat.map((turn) => (
            <li key={turn.id}>
              <p className="question">{turn.question}</p>
              {turn.answer ? (
                <div className="answer">
                  <p>{turn.answer.answer}</p>
                  {turn.answer.citations.length > 0 ? (
                    <ul className="citations">
                      {turn.answer.citations.map((citation) => (
                        <li key={citation.startMs}>
                          <button
                            type="button"
                            onClick={() => onSeek(citation.startMs)}
                            aria-label={`Jump to ${formatTime(citation.startMs)}`}
                          >
                            <span className="time">{formatTime(citation.startMs)}</span>
                            <span className="quote">{citation.text}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : turn.error ? (
                <div className="answer failed">
                  <p>
                    {describeError(turn.error).title}. {describeError(turn.error).help}
                  </p>
                  <ErrorDetail error={turn.error} />
                  <button className="button" type="button" onClick={() => ask(turn.question)}>
                    Ask again
                  </button>
                </div>
              ) : (
                <p className="answer thinking">
                  Finding the answer <Elapsed />
                </p>
              )}
            </li>
          ))}
        </ol>
        <div ref={end} />
      </div>
      <form className="ask-form" onSubmit={submit}>
        <textarea
          aria-label="Your question"
          placeholder="Ask about this video"
          rows={1}
          maxLength={1_000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          className="button primary round"
          type="submit"
          aria-label="Send question"
          disabled={waiting || !draft.trim()}
        >
          <Icon name="send" />
        </button>
      </form>
    </section>
  );
}
