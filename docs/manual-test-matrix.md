# Manual test matrix

The automated suite covers parsers, provider contracts, cache identity, stale operations, UI states, and an installed-extension flow with synthetic data. Before publishing a tagged release, run `pnpm test:live` against real YouTube, then repeat these checks in a clean Chrome 114+ profile.

| Case                                          | Expected result                                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Manually authored English captions            | Manual badge, complete overview, clickable chapters                                      |
| Automatic English captions                    | Automatic badge, rolling text normalized without repeated phrases                        |
| Multiple caption languages                    | Every track appears; preferred language is preselected; a substituted language is named  |
| Long captioned lecture                        | Map progress advances; final guide is chronological and grounded                         |
| Video without captions                        | Clear captions-unavailable state; no provider request                                    |
| Navigate during generation                    | Old request is cancelled; no old result or cache write                                   |
| OpenAI connection                             | Metadata validation succeeds and structured output renders                               |
| Gemini connection                             | Metadata validation succeeds and structured output renders                               |
| Session-only key                              | Key is unavailable after the browser session ends                                        |
| Remembered key and disconnect                 | Key survives restart, then disappears from local and session storage on disconnect       |
| Open a video from the YouTube home page       | Panel shows the video without a reload                                                   |
| Extension installed with YouTube already open | Transcript and jumps work without reloading the tab                                      |
| Switch between two video tabs                 | Each tab keeps its own guide, answers and transcript                                     |
| Two Chrome windows                            | Each panel follows its own window                                                        |
| Redo a saved guide                            | A new guide is written; the old one stays if it fails                                    |
| Ask something the video does not cover        | The answer says so and cites nothing                                                     |
| Take a quiz, then ask for new questions       | Answers are explained and linked; the new questions are different                        |
| Open in a larger window, then change video    | Questions and quiz carry over; the window follows the browser window it came from        |
| Song with lyrics in its captions, no AI key   | Lyrics open at once and the current line follows the music; selecting a line jumps to it |
| Next song in a mix, including an ad before it | The new lyrics replace the old ones; no line is highlighted during the ad                |
| Scroll the lyrics by hand                     | They stop following until “Follow the song” is selected                                  |
| “Show the guide instead” on a music video     | Guide, Quiz and Transcript appear; “Show lyrics” goes back                               |
| Guide for a song                              | Described as a song, a few sections, nothing essential, no quoted lyrics                 |
| Instrumental music with “[Music]” captions    | The panel says there are no lyrics; no provider request                                  |

Never record a real key, signed caption URL, private video, or account identity in test evidence.
