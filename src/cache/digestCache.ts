import { z } from 'zod';
import { ProviderIdSchema, VideoDigestSchema, type VideoDigest } from '../domain/digest';

const CACHE_KEY = 'videoCompassDigestCache';
const MAX_ENTRIES = 100;

export const DigestCacheIdentitySchema = z.object({
  videoId: z.string().min(1),
  trackLanguage: z.string().min(1),
  trackKind: z.enum(['manual', 'automatic']),
  transcriptHash: z.string().regex(/^[a-f0-9]{64}$/),
  provider: ProviderIdSchema,
  model: z.string().min(1),
  promptVersion: z.string().min(1),
});

export type DigestCacheIdentity = z.infer<typeof DigestCacheIdentitySchema>;

const CacheEntrySchema = z.object({
  identity: DigestCacheIdentitySchema,
  digest: VideoDigestSchema,
  cachedAt: z.string().datetime(),
});

const CacheSchema = z.record(z.string(), CacheEntrySchema);

type StorageArea = {
  get(keys?: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
};

function identityKey(identity: DigestCacheIdentity): string {
  return [
    identity.videoId,
    identity.trackLanguage,
    identity.trackKind,
    identity.transcriptHash,
    identity.provider,
    identity.model,
    identity.promptVersion,
  ]
    .map(encodeURIComponent)
    .join('|');
}

export function createDigestCache(storage: StorageArea) {
  const read = async () => {
    const value = (await storage.get(CACHE_KEY))[CACHE_KEY];
    const parsed = CacheSchema.safeParse(value);
    return parsed.success ? parsed.data : {};
  };
  return {
    async get(identity: DigestCacheIdentity): Promise<VideoDigest | null> {
      const valid = DigestCacheIdentitySchema.parse(identity);
      return (await read())[identityKey(valid)]?.digest ?? null;
    },
    async put(identity: DigestCacheIdentity, digest: VideoDigest): Promise<void> {
      const validIdentity = DigestCacheIdentitySchema.parse(identity);
      const validDigest = VideoDigestSchema.parse(digest);
      const entries = await read();
      entries[identityKey(validIdentity)] = {
        identity: validIdentity,
        digest: validDigest,
        cachedAt: new Date().toISOString(),
      };
      const kept = Object.entries(entries)
        .sort(([, left], [, right]) => right.cachedAt.localeCompare(left.cachedAt))
        .slice(0, MAX_ENTRIES);
      await storage.set({ [CACHE_KEY]: Object.fromEntries(kept) });
    },
    /** The newest guide for each video, newest first. */
    async list(): Promise<VideoDigest[]> {
      const newestFirst = Object.values(await read()).sort((left, right) =>
        right.cachedAt.localeCompare(left.cachedAt),
      );
      const byVideo = new Map<string, VideoDigest>();
      for (const { identity, digest } of newestFirst) {
        if (!byVideo.has(identity.videoId)) byVideo.set(identity.videoId, digest);
      }
      return [...byVideo.values()];
    },
    async clearVideo(videoId: string): Promise<void> {
      const entries = await read();
      for (const [key, entry] of Object.entries(entries)) {
        if (entry.identity.videoId === videoId) delete entries[key];
      }
      await storage.set({ [CACHE_KEY]: entries });
    },
    async clearAll(): Promise<void> {
      await storage.remove(CACHE_KEY);
    },
  };
}

export type DigestCache = ReturnType<typeof createDigestCache>;
