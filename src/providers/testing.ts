import type { ProviderAdapter } from './provider';

const TEST_DRAFT = {
  kind: 'lesson',
  summary: 'A synthetic lesson explaining tokens, prediction, and attention.',
  keyIdeas: ['Text becomes tokens', 'Models predict likely continuations'],
  intendedAudience: 'People beginning to learn about language models',
  chapters: [
    {
      title: 'Tokens and prediction',
      startLine: 1,
      summary: 'The lesson introduces tokens and next-token prediction.',
      essential: true,
    },
    {
      title: 'Attention',
      startLine: 3,
      summary: 'Attention connects useful context.',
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
      const reply = (value: unknown) => ({ value: schema.parse(value), model: input.model });
      if (input.schemaName === 'transcript_chunk_outline') {
        return reply({
          points: [{ title: 'Synthetic point', startLine: 1, summary: 'Test point' }],
        });
      }
      if (input.schemaName === 'video_answer') {
        return reply({
          answer: 'It learns by predicting the next token.',
          lines: [2],
        });
      }
      if (input.schemaName === 'video_quiz') {
        return reply({
          questions: [
            {
              question: 'What does a language model learn to predict?',
              answer: 'The next token',
              wrongAnswers: ['The speaker', 'The video length', 'The final word only'],
              explanation: 'Predicting the next token teaches it the patterns in text.',
              evidence: 'learn patterns by predicting the next token',
              line: 2,
            },
            {
              question: 'What does attention do?',
              answer: 'It connects relevant context',
              wrongAnswers: ['It removes tokens', 'It plays the video', 'It translates text'],
              explanation: 'Attention lets each token use the context that matters to it.',
              evidence: 'Attention connects relevant context',
              line: 3,
            },
          ],
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
      return reply(TEST_DRAFT);
    },
  };
}
