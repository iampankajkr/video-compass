# Manual test matrix

The automated suite covers parsers, provider contracts, cache identity, stale operations, UI states, and an installed-extension flow with synthetic data. Before publishing a tagged release, repeat these checks in a clean Chrome 114+ profile.

| Case                               | Expected result                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| Manually authored English captions | Manual badge, complete overview, clickable chapters                                |
| Automatic English captions         | Automatic badge, rolling text normalized without repeated phrases                  |
| Multiple caption languages         | Every track appears; selected language drives transcript and cache identity        |
| Long captioned lecture             | Map progress advances; final guide is chronological and grounded                   |
| Video without captions             | Clear captions-unavailable state; no provider request                              |
| Navigate during generation         | Old request is cancelled; no old result or cache write                             |
| OpenAI connection                  | Metadata validation succeeds and structured output renders                         |
| Gemini connection                  | Metadata validation succeeds and structured output renders                         |
| Session-only key                   | Key is unavailable after the browser session ends                                  |
| Remembered key and disconnect      | Key survives restart, then disappears from local and session storage on disconnect |

Never record a real key, signed caption URL, private video, or account identity in test evidence.
