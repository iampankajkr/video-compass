# Contributing

Thanks for helping improve Video Compass.

## Local setup

1. Install Node.js 22+ and pnpm 11.
2. Run `pnpm install --frozen-lockfile`.
3. Run `pnpm dev` and load `.output/chrome-mv3-dev` as an unpacked extension.
4. Before opening a pull request, run `pnpm run ci`, `pnpm zip`, and `pnpm audit:release`.

## Pull requests

- Keep changes focused and add tests for behavior changes.
- Never commit provider keys, signed caption URLs, real transcripts, or browser-profile data.
- Preserve the trust boundary: content scripts may read captions and seek, but API keys and provider calls stay in the background worker.
- If YouTube parsing changes, add a minimized synthetic fixture and update `docs/youtube-integration.md`.
- Include accessible labels and keyboard behavior for UI changes.

By contributing, you agree that your contribution is licensed under the MIT License.
