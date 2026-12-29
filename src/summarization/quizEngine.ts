import type { VideoQuiz } from '../domain/digest';
import { appError } from '../domain/errors';
import type { TranscriptSegment } from '../domain/transcript';
import type { ProviderAdapter } from '../providers/provider';
import { SYSTEM_INSTRUCTION, quizPrompt } from './prompts';
import { generateWithRepair } from './repair';
import { QuizDraftSchema, type QuizDraft } from './schemas';

export type QuizInput = {
  segments: TranscriptSegment[];
  language: string;
  /** Questions already asked, so a new quiz is really new. */
  avoid: string[];
  model: string;
  apiKey: string;
  adapter: ProviderAdapter;
  random?: () => number;
};

const LONG_VIDEO_MS = 45 * 60_000;
const PARTS_PER_QUESTION = 3;

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

const wordsOf = (text: string) =>
  new Set(text.toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);

/** True when two questions share most of their words, so rewording one does not make it new. */
export function isSameQuestion(first: string, second: string): boolean {
  const a = wordsOf(first);
  const b = wordsOf(second);
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / Math.max(1, a.size + b.size - shared) >= 0.45;
}

/**
 * Picks three wrong answers so that the right one can be the longest, the shortest or in between.
 * Models write the right answer longest most of the time, which would give it away.
 */
export function balanceLengths(answer: string, wrong: string[], random: () => number): string[] {
  const longer = wrong.filter((option) => option.length > answer.length);
  const others = wrong.filter((option) => option.length <= answer.length);
  const wanted = Math.min(longer.length, Math.floor(random() * 4));
  const picked = [...longer.slice(0, wanted), ...others.slice(0, 3 - wanted)];
  const spare = wrong.filter((option) => !picked.includes(option));
  return [...picked, ...spare].slice(0, 3);
}

/**
 * Models return to the same main topics however they are asked for new ones, so each further quiz is
 * pointed at parts of the video that the earlier ones were not. Empty for the first quiz and for
 * videos too short to divide.
 */
export function partsForQuiz(lineCount: number, count: number, round: number): [number, number][] {
  const size = lineCount / (count * PARTS_PER_QUESTION);
  if (round === 0 || size < 2) return [];
  const offset = round % PARTS_PER_QUESTION;
  return Array.from({ length: count }, (_, index) => {
    const start = (index * PARTS_PER_QUESTION + offset) * size;
    return [Math.floor(start) + 1, Math.floor(start + size)];
  });
}

const pairsOf = (text: string) => {
  const words = text.toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.slice(1).map((word, index) => `${words[index]} ${word}`);
};

/**
 * Finds when a point was really explained. Models name the right topic but miscount lines in a long
 * transcript, by minutes, so the words they copied decide and the line number is only a tie-breaker.
 */
export function findMoment(
  segments: TranscriptSegment[],
  evidence: string,
  line: number,
): number | null {
  const wanted = pairsOf(evidence);
  let best = { index: line - 1, score: 0 };
  if (wanted.length > 0) {
    segments.forEach(({ text }, index) => {
      // A sentence can run on into the next caption.
      const said = new Set(pairsOf(`${text} ${segments[index + 1]?.text ?? ''}`));
      const score = wanted.filter((pair) => said.has(pair)).length / wanted.length;
      const isCloser = Math.abs(index + 1 - line) < Math.abs(best.index + 1 - line);
      if (score > best.score || (score === best.score && score > 0 && isCloser)) {
        best = { index, score };
      }
    });
  }
  const index = best.score >= 0.6 ? best.index : line - 1;
  return segments[index]?.startMs ?? null;
}

/** A full stop on one option only would give the answer away. */
const tidy = (option: string) => option.replace(/[.。।]+$/u, '').trim();

/**
 * The model gives the right answer apart from the wrong ones, and they are mixed here. Models tend to
 * put the right answer in the same place, and lose count when asked for its position.
 */
export async function createQuiz(input: QuizInput): Promise<VideoQuiz> {
  const random = input.random ?? Math.random;
  const usable = (draft: QuizDraft) => {
    const asked = [...input.avoid];
    return draft.questions.flatMap((item) => {
      const answer = tidy(item.answer);
      const seen = new Set([answer.toLocaleLowerCase()]);
      const wrong = item.wrongAnswers.map(tidy).filter((option) => {
        const key = option.toLocaleLowerCase();
        return key !== '' && !seen.has(key) && seen.add(key);
      });
      const isRepeat = asked.some((question) => isSameQuestion(question, item.question));
      if (!answer || wrong.length < 2 || isRepeat) return [];
      asked.push(item.question);
      return [{ ...item, answer, wrong }];
    });
  };

  const isAnotherQuiz = input.avoid.length > 0;
  const duration = (input.segments.at(-1)?.startMs ?? 0) - (input.segments[0]?.startMs ?? 0);
  const count = duration > LONG_VIDEO_MS ? 8 : 5;
  const round = Math.ceil(input.avoid.length / count);
  const { value } = await generateWithRepair(
    input.adapter,
    {
      apiKey: input.apiKey,
      model: input.model,
      instructions: SYSTEM_INSTRUCTION,
      prompt: quizPrompt(input.segments, {
        count,
        parts: partsForQuiz(input.segments.length, count, round),
        language: input.language,
        avoid: input.avoid,
      }),
      schemaName: 'video_quiz',
    },
    QuizDraftSchema,
    (draft) => usable(draft).length >= (isAnotherQuiz ? 2 : 1),
  ).catch((error: unknown) => {
    const { code } = (error ?? {}) as { code?: unknown };
    if (isAnotherQuiz && code === 'INVALID_MODEL_OUTPUT') {
      throw appError('NO_NEW_QUESTIONS', 'Every new question repeated an earlier one.', true);
    }
    throw error;
  });
  return {
    questions: usable(value).map(({ question, answer, wrong, explanation, evidence, line }) => {
      const options = shuffle([answer, ...balanceLengths(answer, wrong, random)], random);
      return {
        question,
        options,
        correct: options.indexOf(answer),
        explanation,
        // A made-up line number loses the link to the video, not the question.
        startMs: findMoment(input.segments, evidence, line),
      };
    }),
  };
}
