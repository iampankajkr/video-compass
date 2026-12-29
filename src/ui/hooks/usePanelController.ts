import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import {
  VideoAnswerSchema,
  VideoDigestSchema,
  VideoQuizSchema,
  type ProviderId,
  type VideoDigest,
} from '../../domain/digest';
import { AppErrorSchema, appError, type AppError } from '../../domain/errors';
import { PanelEventSchema, type PanelCommand } from '../../domain/messages';
import { TranscriptSegmentSchema } from '../../domain/transcript';
import { VideoContextSchema } from '../../domain/video';
import { getProviderConfig } from '../../providers/config';
import { parseWatchVideoId } from '../../youtube/parseVideoUrl';
import { ActivitySchema, activityKey } from '../state/activity';
import { initialPanelState, panelReducer, type Settings } from '../state/panelReducer';

type Result = { ok: true; data?: unknown } | { ok: false; error: AppError };
type Command = z.input<typeof import('../../domain/messages').PanelCommandSchema>;

const TranscriptReplySchema = z.object({
  trackId: z.string(),
  segments: z.array(TranscriptSegmentSchema),
});
const PlaybackReplySchema = z.object({ currentMs: z.number().nonnegative() }).nullable();
const UNREACHABLE = appError('INTERNAL_ERROR', 'Video Compass stopped responding.', true);
const REFRESH_DELAY_MS = 150;
const WINDOW_SIZE = { width: 760, height: 900 };

/** Set when the panel was opened as its own window: the browser window whose video it follows. */
function followedWindow(): number | undefined {
  const id = Number(new URLSearchParams(window.location.search).get('window'));
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

export type ConnectInput = {
  provider: ProviderId;
  model: string;
  apiKey: string;
  remember: boolean;
};

export function usePanelController() {
  const [state, dispatch] = useReducer(panelReducer, initialPanelState);
  const [detached] = useState(() => followedWindow() !== undefined);
  const windowId = useRef<number | undefined>(followedWindow());
  const latestRefresh = useRef(0);

  const send = useCallback(async (command: Command): Promise<Result> => {
    try {
      const response: unknown = await browser.runtime.sendMessage({
        ...command,
        windowId: windowId.current,
      });
      if (typeof response === 'object' && response !== null && 'ok' in response) {
        if (response.ok) return { ok: true, data: 'data' in response ? response.data : undefined };
        const error = AppErrorSchema.safeParse('error' in response ? response.error : null);
        if (error.success) return { ok: false, error: error.data };
      }
    } catch {
      // Reported below.
    }
    return { ok: false, error: UNREACHABLE };
  }, []);

  const loadSettings = useCallback(async () => {
    const reply = await send({ type: 'GET_SETTINGS' });
    if (reply.ok) dispatch({ type: 'SETTINGS', settings: reply.data as Settings });
  }, [send]);

  const loadLibrary = useCallback(async () => {
    const reply = await send({ type: 'LIST_GUIDES' });
    const guides = z.array(VideoDigestSchema).safeParse(reply.ok ? reply.data : null);
    if (guides.success) dispatch({ type: 'LIBRARY', guides: guides.data });
  }, [send]);

  const refresh = useCallback(async () => {
    const request = ++latestRefresh.current;
    const isLatest = () => request === latestRefresh.current;
    windowId.current ??= (await browser.windows.getCurrent().catch(() => undefined))?.id;
    const [tab] = await browser.tabs
      .query({
        active: true,
        ...(windowId.current === undefined
          ? { currentWindow: true }
          : { windowId: windowId.current }),
      })
      .catch(() => []);
    if (!isLatest()) return;
    dispatch({ type: 'OPENING', videoId: tab?.url ? parseWatchVideoId(tab.url) : null });

    const reply = await send({ type: 'GET_VIDEO_CONTEXT' });
    if (!isLatest()) return;
    const context = VideoContextSchema.safeParse(reply.ok ? reply.data : null);
    if (!context.success) {
      dispatch({ type: 'NO_VIDEO', error: reply.ok ? UNREACHABLE : reply.error });
      return;
    }
    const key = activityKey(context.data.video.videoId);
    const [saved, stored] = await Promise.all([
      send({ type: 'GET_SAVED_GUIDE', videoId: context.data.video.videoId }),
      browser.storage.session.get(key).catch(() => ({})),
    ]);
    if (!isLatest()) return;
    const activity = ActivitySchema.safeParse((stored as Record<string, unknown>)[key]);
    const digest = VideoDigestSchema.safeParse(saved.ok ? saved.data : null);
    dispatch({
      type: 'CONTEXT',
      context: context.data,
      saved: digest.success ? digest.data : null,
      activity: activity.success ? activity.data : null,
    });
  }, [send]);

  useEffect(() => {
    let timer = 0;
    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refresh(), REFRESH_DELAY_MS);
    };
    const onActivated = (tab: { windowId: number }) => {
      if (windowId.current === undefined || tab.windowId === windowId.current) refreshSoon();
    };
    const onUpdated = (
      _tabId: number,
      change: { url?: string | undefined; status?: string | undefined },
      tab: { active: boolean; windowId: number },
    ) => {
      if (!tab.active || !(change.url || change.status === 'complete')) return;
      onActivated(tab);
    };
    const onMessage = (message: unknown) => {
      const parsed = PanelEventSchema.safeParse(message);
      if (!parsed.success) return;
      const event = parsed.data;
      if (event.type === 'TAB_CHANGED') refreshSoon();
      else if (event.type === 'TRANSCRIPT_READY') dispatch({ ...event, type: 'TRANSCRIPT_READY' });
      else if (event.type === 'GENERATION_PROGRESS') dispatch({ ...event, type: 'GUIDE_PROGRESS' });
      else if (event.type === 'DIGEST_READY') {
        dispatch({ ...event, type: 'GUIDE_READY' });
        void loadLibrary();
      } else dispatch({ ...event, type: 'GUIDE_FAILED' });
    };

    refreshSoon();
    void loadSettings();
    void loadLibrary();
    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.runtime.onMessage.addListener(onMessage);
    return () => {
      window.clearTimeout(timer);
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.runtime.onMessage.removeListener(onMessage);
    };
  }, [loadLibrary, loadSettings, refresh]);

  const videoId = state.screen.kind === 'video' ? state.screen.videoId : null;
  const session = videoId ? (state.sessions[videoId] ?? null) : null;

  const chat = session?.chat;
  const quiz = session?.quiz;
  const asked = session?.asked;
  useEffect(() => {
    if (!videoId || !chat || !quiz || !asked) return;
    // Anything still waiting for a reply belongs to this page and cannot be picked up by another.
    const activity = {
      chat: chat.filter((turn) => turn.answer),
      quiz: quiz.status === 'ready' ? quiz : null,
      asked,
    };
    if (activity.chat.length === 0 && !activity.quiz) return;
    void browser.storage.session.set({ [activityKey(videoId)]: activity }).catch(() => undefined);
  }, [asked, chat, quiz, videoId]);

  const seek = useCallback(
    (milliseconds: number) => {
      if (videoId) void send({ type: 'SEEK', videoId, seconds: milliseconds / 1_000 });
    },
    [send, videoId],
  );

  const readPlayback = useCallback(async (): Promise<number | null> => {
    if (!videoId) return null;
    const reply = await send({ type: 'GET_PLAYBACK', videoId });
    const playback = PlaybackReplySchema.safeParse(reply.ok ? reply.data : null);
    return playback.success ? (playback.data?.currentMs ?? null) : null;
  }, [send, videoId]);

  const loadTranscript = useCallback(async () => {
    if (!videoId || !session) return;
    dispatch({ type: 'TRANSCRIPT_LOADING', videoId });
    const reply = await send({
      type: 'GET_TRANSCRIPT',
      videoId,
      trackId: session.context.selectedTrackId,
    });
    const transcript = TranscriptReplySchema.safeParse(reply.ok ? reply.data : null);
    if (transcript.success) dispatch({ type: 'TRANSCRIPT_READY', videoId, ...transcript.data });
    else {
      dispatch({
        type: 'TRANSCRIPT_FAILED',
        videoId,
        error: reply.ok ? UNREACHABLE : reply.error,
      });
    }
  }, [send, session, videoId]);

  const actions = useMemo(
    () => ({
      requestPermission: (provider: ProviderId) =>
        browser.permissions.request({ origins: [getProviderConfig(provider).origin] }),
      connect: async (input: ConnectInput) => {
        const reply = await send({ type: 'CONNECT_PROVIDER', ...input });
        if (reply.ok) await loadSettings();
        return reply;
      },
      savePreferences: async (preferences: {
        captionLanguage?: string;
        guideLanguage?: string;
        model?: string;
      }) => {
        await send({ type: 'SAVE_SETTINGS', ...preferences });
        await loadSettings();
      },
      disconnect: async () => {
        await send({ type: 'DISCONNECT_PROVIDER' });
        await loadSettings();
      },
      openVideo: (target: string | null) => void send({ type: 'OPEN_VIDEO', videoId: target }),
      removeGuide: async (target: string | null) => {
        await send({ type: 'CLEAR_CACHE', ...(target ? { videoId: target } : {}) });
        dispatch({ type: 'GUIDE_REMOVED', videoId: target });
        await loadLibrary();
      },
    }),
    [loadLibrary, loadSettings, send],
  );

  return {
    settings: state.settings,
    screen: state.screen,
    session,
    library: state.library as VideoDigest[],
    detached,
    /** Chrome sets the side panel's width, so a larger view has to be its own window. */
    openWindow: async () => {
      const source = windowId.current ?? (await browser.windows.getCurrent()).id;
      await browser.windows.create({
        url: `${browser.runtime.getURL('/sidepanel.html')}?window=${source}`,
        type: 'popup',
        width: WINDOW_SIZE.width,
        height: Math.min(WINDOW_SIZE.height, window.screen.availHeight),
      });
      window.close();
    },
    refresh,
    seek,
    readPlayback,
    loadTranscript,
    ...actions,
    generate: async (force = false) => {
      if (!videoId || !session) return;
      const operationId = crypto.randomUUID();
      dispatch({ type: 'GUIDE_START', videoId, operationId });
      const reply = await send({
        type: 'GENERATE_DIGEST',
        videoId,
        trackId: session.context.selectedTrackId,
        operationId,
        force,
      });
      if (!reply.ok) dispatch({ type: 'GUIDE_FAILED', videoId, operationId, error: reply.error });
    },
    cancel: () => {
      if (!videoId || !session?.work) return;
      const { operationId } = session.work;
      void send({ type: 'CANCEL_OPERATION', operationId });
      dispatch({
        type: 'GUIDE_FAILED',
        videoId,
        operationId,
        error: appError('OPERATION_CANCELLED', 'Cancelled.'),
      });
    },
    selectTrack: (trackId: string) => {
      if (videoId) dispatch({ type: 'SELECT_TRACK', videoId, trackId });
    },
    startQuiz: async () => {
      if (!videoId || !session) return;
      dispatch({ type: 'QUIZ_LOADING', videoId });
      const reply = await send({
        type: 'MAKE_QUIZ',
        videoId,
        trackId: session.context.selectedTrackId,
        avoid: session.asked,
      });
      const made = VideoQuizSchema.safeParse(reply.ok ? reply.data : null);
      if (made.success) dispatch({ type: 'QUIZ_READY', videoId, quiz: made.data });
      else {
        dispatch({ type: 'QUIZ_FAILED', videoId, error: reply.ok ? UNREACHABLE : reply.error });
      }
    },
    answerQuiz: (option: number) => {
      if (videoId) dispatch({ type: 'QUIZ_ANSWERED', videoId, option });
    },
    nextQuestion: () => {
      if (videoId) dispatch({ type: 'QUIZ_NEXT', videoId });
    },
    restartQuiz: () => {
      if (videoId) dispatch({ type: 'QUIZ_RESTARTED', videoId });
    },
    ask: async (question: string) => {
      if (!videoId || !session) return;
      const id = crypto.randomUUID();
      dispatch({ type: 'ASKED', videoId, id, question });
      const history = session.chat
        .flatMap((turn) =>
          turn.answer ? [{ question: turn.question, answer: turn.answer.answer }] : [],
        )
        .slice(-4);
      const reply = await send({
        type: 'ASK_VIDEO',
        videoId,
        trackId: session.context.selectedTrackId,
        question,
        history,
      });
      const answer = VideoAnswerSchema.safeParse(reply.ok ? reply.data : null);
      if (answer.success) dispatch({ type: 'ANSWERED', videoId, id, answer: answer.data });
      else {
        dispatch({
          type: 'ASK_FAILED',
          videoId,
          id,
          error: reply.ok ? UNREACHABLE : reply.error,
        });
      }
    },
  };
}

export type PanelController = ReturnType<typeof usePanelController>;
export type { PanelCommand };
