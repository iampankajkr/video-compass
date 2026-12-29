import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import path from 'node:path';

const extensionPath = path.resolve('.output/chrome-mv3-testing');

// Chrome derives the ID of an unpacked extension from its folder. Working it out here avoids waiting
// for the background worker, whose start event can be missed.
const extensionId = [...createHash('sha256').update(extensionPath).digest('hex').slice(0, 32)]
  .map((digit) => String.fromCharCode('a'.charCodeAt(0) + parseInt(digit, 16)))
  .join('');

export function launchWithExtension(args: string[] = []): Promise<BrowserContext> {
  return chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      ...args,
    ],
  });
}

/** Opens the side panel's page in a tab. */
export async function openPanel(context: BrowserContext): Promise<Page> {
  const panel = await context.newPage();
  await expect(async () => {
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  }).toPass({ timeout: 30_000 });
  return panel;
}
