# Security policy

## Supported version

Security fixes target the latest release on the `main` branch.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting feature. Do not open a public issue containing API keys, signed caption URLs, private transcripts, or account data.

## Security model

- Provider keys stay in the extension background context. Session storage is the default; persistent extension storage is opt-in and is not described as encrypted.
- Provider access uses optional, provider-specific host permissions.
- Content scripts never receive provider keys or public settings.
- Caption URLs are re-discovered in the active YouTube tab and are never sent to the panel.
- Provider output is schema-validated, and timestamps are derived from known caption segment IDs.
- Navigation and tab closure abort active operations, preventing stale results from being shown or cached.

See [docs/privacy.md](docs/privacy.md) for the data-flow details.
