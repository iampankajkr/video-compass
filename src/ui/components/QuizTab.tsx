import { useEffect, useRef } from 'react';
import type { Settings, VideoSession } from '../state/panelReducer';
import { formatTime } from '../utils/formatTime';
import { Elapsed } from './Elapsed';
import { Icon } from './Icon';
import { Notice } from './Notice';

export type QuizTabProps = {
  session: VideoSession;
  settings: Settings;
  onStart(): void;
  onAnswer(option: number): void;
  onNext(): void;
  onRestart(): void;
  onSeek(ms: number): void;
  onSettings(): void;
};

export function QuizTab(props: QuizTabProps) {
  const { session, settings, onStart, onSettings } = props;
  const { quiz, digest } = session;

  if (!settings.connection || !settings.hasKey) {
    return (
      <section className="lead">
        <h2>Check what you learned</h2>
        <p>Get a short quiz about this video, with links back to the parts you missed.</p>
        <button className="button primary" type="button" onClick={onSettings}>
          Add an AI key
        </button>
      </section>
    );
  }
  if (quiz.status === 'loading') {
    return (
      <section className="quiz" aria-live="polite">
        <p className="thinking">
          Writing your questions <Elapsed />
        </p>
        <div className="skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </section>
    );
  }
  if (quiz.status === 'failed') {
    return <Notice error={quiz.error} onRetry={onStart} onSettings={onSettings} />;
  }
  if (quiz.status === 'idle') {
    const isLesson = !digest || digest.kind === 'lesson';
    return (
      <section className="lead">
        <h2>{isLesson ? 'Check what you learned' : 'This video is not really a lesson'}</h2>
        <p>
          {isLesson
            ? 'Answer a few questions about this video. Each one links to the part that explains it.'
            : digest.kind === 'song'
              ? 'It looks like a song. You can still take a quiz about its themes and story.'
              : 'You can still take a quiz about what happens in it.'}
        </p>
        <button className={isLesson ? 'button primary' : 'button'} type="button" onClick={onStart}>
          {isLesson ? 'Start quiz' : 'Quiz me anyway'}
        </button>
      </section>
    );
  }
  return quiz.position >= quiz.quiz.questions.length ? (
    <Result {...props} quiz={quiz} />
  ) : (
    <Question key={quiz.position} {...props} quiz={quiz} />
  );
}

type Ready = Extract<VideoSession['quiz'], { status: 'ready' }>;

function Question({
  quiz: { quiz, answers, position },
  onAnswer,
  onNext,
  onSeek,
}: QuizTabProps & { quiz: Ready }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const total = quiz.questions.length;
  const { question, options, correct, explanation, startMs } = quiz.questions[position]!;
  const chosen = answers[position];
  const answered = chosen !== undefined;

  // Without this, keyboard focus is lost when the "Next" button disappears.
  useEffect(() => {
    if (position > 0) heading.current?.focus();
  }, [position]);

  return (
    <section className="quiz">
      <div className="quiz-progress">
        <span>
          Question {position + 1} of {total}
        </span>
        <progress value={position + (answered ? 1 : 0)} max={total} aria-label="Quiz progress" />
      </div>
      <h2 ref={heading} tabIndex={-1}>
        {question}
      </h2>
      <ol className="options">
        {options.map((option, index) => {
          const mark = !answered
            ? ''
            : index === correct
              ? 'right'
              : index === chosen
                ? 'wrong'
                : 'other';
          return (
            <li key={option}>
              <button
                className={`option ${mark}`}
                type="button"
                disabled={answered}
                onClick={() => onAnswer(index)}
              >
                <span>{option}</span>
                {mark === 'right' ? <Icon name="check" /> : null}
                {mark === 'wrong' ? <Icon name="close" /> : null}
                {mark === 'right' ? <span className="sr-only">, correct answer</span> : null}
                {mark === 'wrong' ? (
                  <span className="sr-only">, your answer, not correct</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
      <div aria-live="polite">
        {answered ? (
          <div className="quiz-feedback">
            <p className="notice-title">{chosen === correct ? 'Correct' : 'Not quite'}</p>
            <p>{explanation}</p>
            <div className="notice-actions">
              <button className="button primary" type="button" onClick={onNext}>
                {position + 1 === total ? 'See your score' : 'Next question'}
              </button>
              {startMs === null ? null : (
                <button className="button" type="button" onClick={() => onSeek(startMs)}>
                  Watch this part <span className="time">{formatTime(startMs)}</span>
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Result({
  quiz: { quiz, answers },
  onStart,
  onRestart,
  onSeek,
}: QuizTabProps & { quiz: Ready }) {
  const missed = quiz.questions.filter(({ correct }, index) => answers[index] !== correct);
  const total = quiz.questions.length;
  return (
    <section className="quiz">
      <div>
        <h2 className="score">
          {total - missed.length} of {total} correct
        </h2>
        <p className="hint">
          {missed.length === 0
            ? 'You understood everything this quiz asked about.'
            : 'These parts of the video explain what you missed.'}
        </p>
      </div>
      {missed.length > 0 ? (
        <ul className="missed">
          {missed.map(({ question, options, correct, startMs }) => (
            <li key={question}>
              <p className="missed-question">{question}</p>
              <p>{options[correct]}</p>
              {startMs === null ? null : (
                <button className="link" type="button" onClick={() => onSeek(startMs)}>
                  Watch from {formatTime(startMs)}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="notice-actions">
        <button className="button primary" type="button" onClick={onStart}>
          New questions
        </button>
        <button className="button" type="button" onClick={onRestart}>
          Same questions again
        </button>
      </div>
    </section>
  );
}
