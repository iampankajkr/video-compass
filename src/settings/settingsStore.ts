import { z } from 'zod';
import { ProviderIdSchema, type ProviderId } from '../domain/digest';

const PUBLIC_SETTINGS_KEY = 'videoCompassSettings';
const SESSION_SECRET_KEY = 'videoCompassSessionSecret';
const LOCAL_SECRET_KEY = 'videoCompassRememberedSecret';

const ConnectionSettingsSchema = z.object({
  provider: ProviderIdSchema,
  model: z.string().trim().min(1).max(200),
  remember: z.boolean(),
});

function defaultGuideLanguage(): string {
  try {
    const base = navigator.language.split('-')[0]!;
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(base) ?? 'English';
  } catch {
    return 'English';
  }
}

const PublicSettingsSchema = z.object({
  connection: ConnectionSettingsSchema.nullable(),
  captionLanguage: z.string().trim().min(1).max(35),
  guideLanguage: z.string().trim().min(1).max(60).default(defaultGuideLanguage),
});

const SecretSchema = z.object({
  provider: ProviderIdSchema,
  apiKey: z.string().min(1),
});

export type PublicSettings = z.infer<typeof PublicSettingsSchema>;

type StorageArea = {
  get: (
    keys?: string | string[] | Record<string, unknown> | null,
  ) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
  clear: () => Promise<void>;
  setAccessLevel?: (options: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void>;
};

export type ExtensionStorage = {
  local: StorageArea;
  session?: StorageArea;
};

export type SaveConnectionInput = {
  provider: ProviderId;
  model: string;
  apiKey: string;
  remember: boolean;
  validated: boolean;
};

const defaultSettings = (): PublicSettings =>
  PublicSettingsSchema.parse({ connection: null, captionLanguage: 'en' });

export function createSettingsStore(storage: ExtensionStorage) {
  const requireSession = () => {
    if (!storage.session) throw new Error('This browser does not support secure session storage.');
    return storage.session;
  };

  const getPublicSettings = async (): Promise<PublicSettings> => {
    const stored = await storage.local.get(PUBLIC_SETTINGS_KEY);
    const parsed = PublicSettingsSchema.safeParse(stored[PUBLIC_SETTINGS_KEY]);
    return parsed.success ? parsed.data : defaultSettings();
  };

  return {
    async initializeSecurity(): Promise<void> {
      const session = requireSession();
      await Promise.all([
        storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }),
        session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }),
      ]);
    },

    getPublicSettings,

    async saveConnection(input: SaveConnectionInput): Promise<void> {
      if (!input.validated)
        throw new Error('A provider connection must be validated before saving.');
      const apiKey = input.apiKey.trim();
      const model = input.model.trim();
      if (!apiKey || !model) throw new Error('Provider key and model are required.');

      const secret = SecretSchema.parse({ provider: input.provider, apiKey });
      if (input.remember) {
        await storage.local.set({ [LOCAL_SECRET_KEY]: secret });
        await requireSession().remove(SESSION_SECRET_KEY);
      } else {
        await requireSession().set({ [SESSION_SECRET_KEY]: secret });
        await storage.local.remove(LOCAL_SECRET_KEY);
      }

      const current = await getPublicSettings();
      await storage.local.set({
        [PUBLIC_SETTINGS_KEY]: PublicSettingsSchema.parse({
          ...current,
          connection: { provider: input.provider, model, remember: input.remember },
        }),
      });
    },

    async getApiKey(): Promise<string | null> {
      const settings = await getPublicSettings();
      if (!settings.connection) return null;
      const area = settings.connection.remember ? storage.local : requireSession();
      const key = settings.connection.remember ? LOCAL_SECRET_KEY : SESSION_SECRET_KEY;
      const stored = await area.get(key);
      const parsed = SecretSchema.safeParse(stored[key]);
      if (!parsed.success || parsed.data.provider !== settings.connection.provider) return null;
      return parsed.data.apiKey;
    },

    async forgetConnection(): Promise<void> {
      await Promise.all([
        storage.local.remove(LOCAL_SECRET_KEY),
        requireSession().remove(SESSION_SECRET_KEY),
      ]);
      const current = await getPublicSettings();
      await storage.local.set({
        [PUBLIC_SETTINGS_KEY]: PublicSettingsSchema.parse({ ...current, connection: null }),
      });
    },

    async savePreferences(preferences: {
      captionLanguage?: string | undefined;
      guideLanguage?: string | undefined;
      model?: string | undefined;
    }): Promise<void> {
      const current = await getPublicSettings();
      await storage.local.set({
        [PUBLIC_SETTINGS_KEY]: PublicSettingsSchema.parse({
          ...current,
          captionLanguage: preferences.captionLanguage ?? current.captionLanguage,
          guideLanguage: preferences.guideLanguage ?? current.guideLanguage,
          connection: current.connection && {
            ...current.connection,
            model: preferences.model ?? current.connection.model,
          },
        }),
      });
    },

    async clearAll(): Promise<void> {
      await Promise.all([
        storage.local.remove([PUBLIC_SETTINGS_KEY, LOCAL_SECRET_KEY]),
        requireSession().remove(SESSION_SECRET_KEY),
      ]);
    },
  };
}
