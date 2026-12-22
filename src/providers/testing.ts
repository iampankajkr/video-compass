import type { ProviderAdapter } from './provider';

const TEST_DRAFT = {
  summary: 'A synthetic lesson explaining tokens, prediction, and attention.',
  keyIdeas: ['Text becomes tokens', 'Models predict likely continuations'],
  intendedAudience: 'People beginning to learn about language models',
  learningOutcomes: ['Explain next-token prediction'],
  chapters: [
    {
      title: 'Tokens and prediction',
      startSegmentId: '0-0',
      endSegmentId: '15000-1',
      summary: 'The lesson introduces tokens and next-token prediction.',
      learningOutcome: 'Describe how token prediction trains a model.',
      essential: true,
    },
    {
      title: 'Attention',
      startSegmentId: '65000-2',
      endSegmentId: '65000-2',
      summary: 'Attention connects useful context.',
      learningOutcome: 'State why attention matters.',
      essential: false,
    },
  ],
  suggestedQuestions: ['How does a model learn from text?'],
};

export function createTestingAdapter(): ProviderAdapter {
  return {
    id: 'openai',
    async validateConnection(input) {
      return { model: input.model };
    },
    async generateStructured(input, schema) {
      if (input.schemaName === 'transcript_chunk_outline') {
        return schema.parse({
          points: [{ title: 'Synthetic point', segmentIds: ['0-0'], summary: 'Test point' }],
        });
      }
      if (input.schemaName === 'video_answer') {
        return schema.parse({
          answer: 'It learns by predicting the next token.',
          segmentIds: ['15000-1'],
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
      return schema.parse(TEST_DRAFT);
    },
  };
}
