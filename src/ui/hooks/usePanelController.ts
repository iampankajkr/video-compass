import { useCallback, useEffect, useReducer } from 'react';
import { browser } from 'wxt/browser';
import { PanelEventSchema } from '../../domain/messages';
import type { ProviderId } from '../../domain/digest';
import { VideoContextSchema } from '../../domain/video';
import { getProviderConfig } from '../../providers/config';
import { initialPanelState, panelReducer } from '../state/panelReducer';

export function usePanelController() {
  const [state, dispatch] = useReducer(panelReducer, initialPanelState);

  const refresh = useCallback(async () => {
    try {
      const settings = (await browser.runtime.sendMessage({ type: 'GET_SETTINGS' })) as {
        ok?: boolean;
        data?: {
          connection: { provider: ProviderId; model: string; remember: boolean } | null;
          captionLanguage: string;
        };
      };
      const publicSettings = settings?.data ?? { connection: null, captionLanguage: 'en' };
      dispatch({ type: 'SETTINGS', ...publicSettings });
      if (!publicSettings.connection) return;
      const response = (await browser.runtime.sendMessage({ type: 'GET_VIDEO_CONTEXT' })) as {
        ok?: boolean;
        data?: unknown;
        error?: { message?: string };
      };
      const context = VideoContextSchema.safeParse(response?.data);
      dispatch({
        type: 'CONTEXT',
        context: context.success ? context.data : null,
        ...(response?.error?.message ? { message: response.error.message } : {}),
      });
    } catch {
      dispatch({ type: 'CONTEXT', context: null });
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timeout);
  }, [refresh]);

  useEffect(() => {
    const listener = (message: unknown) => {
      const parsed = PanelEventSchema.safeParse(message);
      if (!parsed.success) return;
      const event = parsed.data;
      if (event.type === 'VIDEO_CONTEXT_UPDATED') {
        dispatch({ type: 'CONTEXT', context: event.context });
      } else if (event.type === 'TRANSCRIPT_READY') {
        dispatch({
          type: 'TRANSCRIPT',
          operationId: event.operationId,
          videoId: event.videoId,
          segments: event.segments,
        });
      } else if (event.type === 'GENERATION_PROGRESS') {
        dispatch({
          type: 'PROGRESS',
          operationId: event.operationId,
          videoId: event.videoId,
          stage: event.stage,
          completed: event.completed,
          total: event.total,
        });
      } else if (event.type === 'DIGEST_READY') {
        dispatch({
          type: 'COMPLETE',
          operationId: event.operationId,
          videoId: event.videoId,
          digest: event.digest,
          cached: event.cached,
        });
      } else if (event.type === 'OPERATION_FAILED') {
        dispatch({
          type: 'FAILED',
          operationId: event.operationId,
          videoId: event.videoId,
          error: event.error,
        });
      }
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  const generate = () => {
    if (!('context' in state)) return;
    const operationId = crypto.randomUUID();
    const { video, selectedTrackId } = state.context;
    dispatch({ type: 'START', operationId });
    void browser.runtime
      .sendMessage({
        type: 'GENERATE_DIGEST',
        videoId: video.videoId,
        trackId: selectedTrackId,
        operationId,
      })
      .catch(() => undefined);
  };

  return {
    state,
    refresh,
    generate,
    cancel: () => {
      if (state.status === 'generating') {
        void browser.runtime
          .sendMessage({
            type: 'CANCEL_OPERATION',
            operationId: state.operationId,
          })
          .catch(() => undefined);
        void refresh();
      }
    },
    seek: (milliseconds: number) => {
      if ('context' in state) {
        void browser.runtime
          .sendMessage({
            type: 'SEEK',
            videoId: state.context.video.videoId,
            seconds: milliseconds / 1_000,
          })
          .catch(() => undefined);
      }
    },
    selectTrack: (trackId: string) => dispatch({ type: 'SELECT_TRACK', trackId }),
    requestPermission: (provider: ProviderId) =>
      browser.permissions.request({ origins: [getProviderConfig(provider).origin] }),
    connect: async (input: {
      provider: ProviderId;
      model: string;
      apiKey: string;
      remember: boolean;
    }) =>
      (await browser.runtime.sendMessage({ type: 'CONNECT_PROVIDER', ...input })) as
        { ok: true } | { ok: false; error: { message: string } },
    setCaptionLanguage: async (captionLanguage: string) => {
      await browser.runtime.sendMessage({ type: 'SAVE_SETTINGS', captionLanguage });
      await refresh();
    },
    disconnect: async () => {
      await browser.runtime.sendMessage({ type: 'DISCONNECT_PROVIDER' });
      await refresh();
    },
    clearCache: async () => {
      await browser.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    },
  };
}

export type PanelController = ReturnType<typeof usePanelController>;
