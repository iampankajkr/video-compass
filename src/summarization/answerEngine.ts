import type { VideoAnswer } from '../domain/digest';
import type { TranscriptSegment } from '../domain/transcript';
import type { ProviderAdapter } from '../providers/provider';
import { SYSTEM_INSTRUCTION, answerPrompt, type AnsweredQuestion } from './prompts';
import { AnswerDraftSchema } from './schemas';

export type AnswerInput = {
  segments: TranscriptSegment[];
  question: string;
  history: AnsweredQuestion[];
  model: string;
  apiKey: string;
  adapter: ProviderAdapter;
};

/** Citations are looked up locally, so a segment the model invents is dropped, never shown. */
export async function answerQuestion(input: AnswerInput): Promise<VideoAnswer> {
  const draft = await input.adapter.generateStructured(
    {
      apiKey: input.apiKey,
      model: input.model,
      instructions: SYSTEM_INSTRUCTION,
      prompt: answerPrompt(input.segments, input.question, input.history),
      schemaName: 'video_answer',
    },
    AnswerDraftSchema,
  );
  const byId = new Map(input.segments.map((segment) => [segment.id, segment]));
  const citations = [...new Set(draft.segmentIds)].flatMap((id) => {
    const segment = byId.get(id);
    return segment ? [{ startMs: segment.startMs, text: segment.text }] : [];
  });
  return { answer: draft.answer, citations };
}
