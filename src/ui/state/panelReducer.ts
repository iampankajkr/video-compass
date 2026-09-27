import type { AppError } from '../../domain/errors';
import type { VideoDigest } from '../../domain/digest';
import type { TranscriptSegment } from '../../domain/transcript';
import type { VideoContext } from '../../domain/video';

export type Connection = {
  provider: 'openai' | 'gemini';
  model: string;
  remember: boolean;
};

type Base = { connection: Connection | null; captionLanguage: string };
export type PanelState =
  | (Base & { status: 'loadingContext' })
  | (Base & { status: 'setup' })
  | (Base & { status: 'unsupported'; message: string })
  | (Base & { status: 'ready'; context: VideoContext })
  | (Base & {
      status: 'generating';
      context: VideoContext;
      operationId: string;
      stage: string;
      completed: number;
      total: number;
      segments: TranscriptSegment[];
    })
  | (Base & {
      status: 'complete';
      context: VideoContext;
      operationId: string;
      digest: VideoDigest;
      segments: TranscriptSegment[];
      cached: boolean;
    })
  | (Base & { status: 'error'; context?: VideoContext; error: AppError });

export type PanelAction =
  | { type: 'SETTINGS'; connection: Connection | null; captionLanguage: string }
  | { type: 'CONTEXT'; context: VideoContext | null; message?: string }
  | { type: 'START'; operationId: string }
  | { type: 'TRANSCRIPT'; operationId: string; videoId: string; segments: TranscriptSegment[] }
  | {
      type: 'PROGRESS';
      operationId: string;
      videoId: string;
      stage: string;
      completed: number;
      total: number;
    }
  | {
      type: 'COMPLETE';
      operationId: string;
      videoId: string;
      digest: VideoDigest;
      cached: boolean;
    }
  | { type: 'FAILED'; operationId: string; videoId: string; error: AppError }
  | { type: 'SELECT_TRACK'; trackId: string };

export const initialPanelState: PanelState = {
  status: 'loadingContext',
  connection: null,
  captionLanguage: 'en',
};

function base(state: PanelState): Base {
  return { connection: state.connection, captionLanguage: state.captionLanguage };
}

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  if (action.type === 'SETTINGS') {
    if (!action.connection) {
      return { status: 'setup', connection: null, captionLanguage: action.captionLanguage };
    }
    return { ...state, connection: action.connection, captionLanguage: action.captionLanguage };
  }
  if (action.type === 'CONTEXT') {
    if (!state.connection) return { ...base(state), status: 'setup' };
    return action.context
      ? { ...base(state), status: 'ready', context: action.context }
      : {
          ...base(state),
          status: 'unsupported',
          message: action.message ?? 'Open a captioned YouTube video to begin.',
        };
  }
  if (action.type === 'SELECT_TRACK' && 'context' in state) {
    return { ...state, context: { ...state.context, selectedTrackId: action.trackId } };
  }
  if (action.type === 'START' && (state.status === 'ready' || state.status === 'complete')) {
    return {
      ...base(state),
      status: 'generating',
      context: state.context,
      operationId: action.operationId,
      stage: 'captions',
      completed: 0,
      total: 1,
      segments: [],
    };
  }
  if (state.status === 'generating') {
    const current =
      action.type === 'TRANSCRIPT' || action.type === 'PROGRESS' || action.type === 'COMPLETE'
        ? action.operationId === state.operationId && action.videoId === state.context.video.videoId
        : action.type === 'FAILED'
          ? action.operationId === state.operationId &&
            action.videoId === state.context.video.videoId
          : false;
    if (!current) return state;
    if (action.type === 'TRANSCRIPT') return { ...state, segments: action.segments };
    if (action.type === 'PROGRESS') {
      return {
        ...state,
        stage: action.stage,
        completed: action.completed,
        total: action.total,
      };
    }
    if (action.type === 'COMPLETE') {
      return {
        ...base(state),
        status: 'complete',
        context: state.context,
        operationId: state.operationId,
        digest: action.digest,
        segments: state.segments,
        cached: action.cached,
      };
    }
    if (action.type === 'FAILED') {
      return { ...base(state), status: 'error', context: state.context, error: action.error };
    }
  }
  return state;
}
