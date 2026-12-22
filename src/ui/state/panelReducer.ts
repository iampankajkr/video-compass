import type { AppError } from '../../domain/errors';
import type { ProviderId, VideoAnswer, VideoDigest } from '../../domain/digest';
import type { TranscriptSegment } from '../../domain/transcript';
import type { VideoContext } from '../../domain/video';

export type Connection = { provider: ProviderId; model: string; remember: boolean };

export type Settings = {
  connection: Connection | null;
  /** False when a session-only key was cleared by restarting Chrome. */
  hasKey: boolean;
  captionLanguage: string;
  guideLanguage: string;
};

export type GuideWork = { operationId: string; stage: string; completed: number; total: number };

export type TranscriptState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; segments: TranscriptSegment[] }
  | { status: 'failed'; error: AppError };

export type ChatTurn = {
  id: string;
  question: string;
  answer?: VideoAnswer;
  error?: AppError;
};

/** Everything known about one video. Kept while the panel is open, so switching tabs loses nothing. */
export type VideoSession = {
  context: VideoContext;
  digest: VideoDigest | null;
  work: GuideWork | null;
  guideError: AppError | null;
  transcript: TranscriptState;
  chat: ChatTurn[];
  replacedTrackId: string | null;
};

export type Screen =
  { kind: 'loading' } | { kind: 'empty'; error: AppError } | { kind: 'video'; videoId: string };

export type PanelState = {
  settings: Settings | null;
  screen: Screen;
  sessions: Record<string, VideoSession>;
  library: VideoDigest[];
};

export type PanelAction =
  | { type: 'SETTINGS'; settings: Settings }
  | { type: 'LIBRARY'; guides: VideoDigest[] }
  | { type: 'OPENING'; videoId: string | null }
  | { type: 'NO_VIDEO'; error: AppError }
  | { type: 'CONTEXT'; context: VideoContext; saved: VideoDigest | null }
  | { type: 'SELECT_TRACK'; videoId: string; trackId: string }
  | { type: 'GUIDE_START'; videoId: string; operationId: string }
  | ({ type: 'GUIDE_PROGRESS'; videoId: string } & GuideWork)
  | { type: 'GUIDE_READY'; videoId: string; operationId: string; digest: VideoDigest }
  | { type: 'GUIDE_FAILED'; videoId: string; operationId: string; error: AppError }
  | { type: 'GUIDE_REMOVED'; videoId: string | null }
  | { type: 'TRANSCRIPT_LOADING'; videoId: string }
  | { type: 'TRANSCRIPT_READY'; videoId: string; trackId: string; segments: TranscriptSegment[] }
  | { type: 'TRANSCRIPT_FAILED'; videoId: string; error: AppError }
  | { type: 'ASKED'; videoId: string; id: string; question: string }
  | { type: 'ANSWERED'; videoId: string; id: string; answer: VideoAnswer }
  | { type: 'ASK_FAILED'; videoId: string; id: string; error: AppError };

export const initialPanelState: PanelState = {
  settings: null,
  screen: { kind: 'loading' },
  sessions: {},
  library: [],
};

function updateSession(
  state: PanelState,
  videoId: string,
  change: (session: VideoSession) => Partial<VideoSession>,
): PanelState {
  const session = state.sessions[videoId];
  if (!session) return state;
  return {
    ...state,
    sessions: { ...state.sessions, [videoId]: { ...session, ...change(session) } },
  };
}

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'SETTINGS':
      return { ...state, settings: action.settings };
    case 'LIBRARY':
      return { ...state, library: action.guides };
    case 'OPENING':
      if (action.videoId && state.sessions[action.videoId]) {
        return { ...state, screen: { kind: 'video', videoId: action.videoId } };
      }
      return { ...state, screen: { kind: 'loading' } };
    case 'NO_VIDEO':
      return { ...state, screen: { kind: 'empty', error: action.error } };
    case 'CONTEXT': {
      const { videoId } = action.context.video;
      const known = state.sessions[videoId];
      const session: VideoSession = known
        ? {
            ...known,
            // Keep the viewer's own caption choice when the page is read again.
            context: { ...action.context, selectedTrackId: known.context.selectedTrackId },
            digest: known.digest ?? action.saved,
          }
        : {
            context: action.context,
            digest: action.saved,
            work: null,
            guideError: null,
            transcript: { status: 'idle' },
            chat: [],
            replacedTrackId: null,
          };
      return {
        ...state,
        screen: { kind: 'video', videoId },
        sessions: { ...state.sessions, [videoId]: session },
      };
    }
    case 'SELECT_TRACK':
      return updateSession(state, action.videoId, (session) => ({
        context: { ...session.context, selectedTrackId: action.trackId },
        transcript: { status: 'idle' },
        replacedTrackId: null,
      }));
    case 'GUIDE_START':
      return updateSession(state, action.videoId, () => ({
        guideError: null,
        work: { operationId: action.operationId, stage: 'captions', completed: 0, total: 1 },
      }));
    case 'GUIDE_PROGRESS':
      return updateSession(state, action.videoId, (session) =>
        session.work?.operationId === action.operationId
          ? {
              work: {
                operationId: action.operationId,
                stage: action.stage,
                completed: action.completed,
                total: action.total,
              },
            }
          : {},
      );
    case 'GUIDE_READY':
      return updateSession(state, action.videoId, (session) =>
        session.work?.operationId === action.operationId
          ? { work: null, guideError: null, digest: action.digest }
          : {},
      );
    case 'GUIDE_FAILED':
      return updateSession(state, action.videoId, (session) =>
        session.work?.operationId === action.operationId
          ? {
              work: null,
              // Cancelling is the viewer's own choice, not a failure to report.
              guideError: action.error.code === 'OPERATION_CANCELLED' ? null : action.error,
            }
          : {},
      );
    case 'GUIDE_REMOVED': {
      const sessions = Object.fromEntries(
        Object.entries(state.sessions).map(([videoId, session]) => [
          videoId,
          action.videoId === null || action.videoId === videoId
            ? { ...session, digest: null }
            : session,
        ]),
      );
      return { ...state, sessions };
    }
    case 'TRANSCRIPT_LOADING':
      return updateSession(state, action.videoId, () => ({ transcript: { status: 'loading' } }));
    case 'TRANSCRIPT_READY':
      return updateSession(state, action.videoId, (session) => {
        const requested = session.context.selectedTrackId;
        return {
          transcript: { status: 'ready', segments: action.segments },
          context: { ...session.context, selectedTrackId: action.trackId },
          replacedTrackId: action.trackId === requested ? session.replacedTrackId : requested,
        };
      });
    case 'TRANSCRIPT_FAILED':
      return updateSession(state, action.videoId, () => ({
        transcript: { status: 'failed', error: action.error },
      }));
    case 'ASKED':
      return updateSession(state, action.videoId, (session) => ({
        chat: [...session.chat, { id: action.id, question: action.question }],
      }));
    case 'ANSWERED':
      return updateSession(state, action.videoId, (session) => ({
        chat: session.chat.map((turn) =>
          turn.id === action.id ? { ...turn, answer: action.answer } : turn,
        ),
      }));
    case 'ASK_FAILED':
      return updateSession(state, action.videoId, (session) => ({
        chat: session.chat.map((turn) =>
          turn.id === action.id ? { ...turn, error: action.error } : turn,
        ),
      }));
  }
}
