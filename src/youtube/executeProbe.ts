import { browser } from 'wxt/browser';
import { appError } from '../domain/errors';
import {
  CaptionProbeResultSchema,
  probeYouTubePage,
  type CaptionProbeResult,
} from './captionProbe';

type ScriptResult = { result?: unknown };
type ScriptExecutor = {
  executeScript: (options: {
    target: { tabId: number };
    world: 'MAIN';
    func: typeof probeYouTubePage;
    args: [string];
  }) => Promise<ScriptResult[]>;
};

export async function executeCaptionProbe(
  tabId: number,
  videoId: string,
  scripting: ScriptExecutor = browser.scripting as unknown as ScriptExecutor,
): Promise<CaptionProbeResult> {
  try {
    const executions = await scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: probeYouTubePage,
      args: [videoId],
    });
    const parsed = CaptionProbeResultSchema.safeParse(executions[0]?.result);
    if (!parsed.success) {
      return {
        ok: false,
        error: appError(
          'CAPTION_SCHEMA_CHANGED',
          'The YouTube caption probe returned an unsupported result.',
        ),
      };
    }
    return parsed.data;
  } catch {
    return {
      ok: false,
      error: appError('CAPTION_REQUEST_REJECTED', 'The YouTube tab could not be inspected.', true),
    };
  }
}
