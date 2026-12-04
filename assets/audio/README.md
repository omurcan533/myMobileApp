# Native sound effects

28 PCM WAV clips rendered from the project's own `lib/soundEffects.ts` Web Audio synthesizer on 4 December 2026. Mono, 44.1 kHz, signed 16-bit PCM. No third-party samples or remote download.

`soundEffects.native.ts` is selected by Metro on iOS/Android; the existing synthesizer remains selected on web. Each effect reuses one native player. Muting cancels pending playback and releases players; entering the background also releases them. iPhone silent mode is respected. Recording/microphone and background playback are disabled in app configuration.

Tests verify API coverage, assets, mute cancellation and player lifecycle. Listening, latency and interrupted playback must still be checked on physical devices using the final native build.
