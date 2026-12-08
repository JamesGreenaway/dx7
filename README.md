# dx7

Load Yamaha DX7 SysEx patches as playable sounds in Strudel. The embedded host accepts standard single voices and 32-voice banks. The browser renders the voices with Texed's TypeScript DSP. The proof of concept uses Strudel's existing scheduler and audio effects.

See the [technical audit](AUDIT.md) for pinned source links, licence analysis, the architecture comparison and the implementation plan.

## Run the demo

Use Node.js 24, npm, Git and current desktop Chrome or Chromium. Run these commands from the directory containing this README.

```sh
git clone https://github.com/WouterVanNifterick/texed.git ../texed
git -C ../texed checkout --detach 21a92be6b5531e8fce18ba93e0bd84057b87552b
npm ci
npm run build
npm start
```

If you already have the pinned Texed checkout elsewhere, use `TEXED_SOURCE=/path/to/texed npm run build`. The build bundles the two Texed source packages and copies the pinned Strudel browser bundle. Playback is entirely in the browser. The local HTTP server serves static files.

Open **http://localhost:3000** and select **Play demo pattern**. Soft Keys and Glass Bell are original, checksum-valid single-voice files in [fixtures/](fixtures/). Use the file input to load a standard voice or bank exported from your librarian. Each listed voice has its own audition button and Strudel name. Stop halts scheduling. Notes already scheduled and reverb finish normally.

## Use it in the existing Strudel REPL

In the [Strudel REPL](https://strudel.cc/), open **Settings → Prebake**, append the following to your existing script, and select **Save**. Use the Web Audio output. The loader takes the REPL's existing audio functions from its evaluation scope, so `s()` uses the sounds registered by the prebake.

```js
{
  const base = 'https://cdn.jsdelivr.net/gh/JamesGreenaway/dx7@v0.2.0/';
  const { createDx7Library } = await import(base + 'public/dx7/index.js');
  const dx7 = createDx7Library({ registerSound, getSound, getAudioContext, noteToMidi });

  if (!getSound('dx7_soft_keys')) await dx7.load(base + 'fixtures/soft-keys.syx');
  if (!getSound('dx7_glass_bell')) await dx7.load(base + 'fixtures/glass-bell.syx');
}
```

Then evaluate this pattern in the main editor.

```js
stack(
  note("c3 eb3 g3 bb3").s("dx7_soft_keys").lpf(1200).room(0.3),
  note("~ e5 ~ g5").s("dx7_glass_bell").gain(0.35)
)
```

For a library of your own, point `dx7.load` at an HTTPS `.syx` URL that allows CORS. Use single quotes for module and patch URLs because Strudel interprets double-quoted strings as mini-notation. Save your prebake and reload the REPL when replacing already registered patches with the same names.

### Aftertouch on a held note

Use the `v0.2.0` URL above. Add this inside the same Prebake block. The demo voice has nonzero pitch modulation sensitivity so you can hear the pressure change clearly.

```js
registerControl('dx7aftertouch');
registerControl('dx7aftertouchend');

if (!getSound('dx7_press_keys')) {
  await dx7.load(base + 'fixtures/press-keys.syx', { aftertouchPitch: 99 });
}
```

Then try this in the main editor.

```js
note("a4").s("dx7_press_keys")
  .dx7aftertouch(0)
  .dx7aftertouchend(1)
  .gain(0.8)
```

The two controls set normalized pressure (0–1) at note onset and key-up. When an end value is given, pressure ramps during the held note, then holds through its release. The worklet passes the pressure to Texed as MIDI channel pressure at each 64-frame synthesis block. `aftertouchPitch` is a per-library load option in Texed's 0–99 routing range. It routes pressure to the patch's pitch LFO and clears its pressure-to-amplitude route. A voice with zero pitch modulation sensitivity will have no pitch response. The routing is configured in Prebake and leaves the original SysEx bytes intact.

## Use it in your Strudel host

Deploy `public/dx7/index.js` and `public/dx7/processor.js` together. Pass the same Strudel audio module namespace that runs your patterns into `createDx7Library`. This shares the sound registry and AudioContext. Here is the setup used by the demo, condensed into a callback to call from a user gesture.

```js
import * as host from './vendor/index.mjs';
import { createDx7Library } from './dx7/index.js';

const dx7 = createDx7Library(host);

async function start() {
  const audioContext = new AudioContext();
  await audioContext.resume();
  await host.initStrudel({ audioContext });
  await host.initAudio();

  await dx7.load('./fixtures/soft-keys.syx');
  await dx7.load('./fixtures/glass-bell.syx');

  await host.evaluate(`
    stack(
      note("c3 eb3 g3 bb3").s("dx7_soft_keys")
        .lpf(sine.range(400, 4000).slow(8))
        .pan(sine.slow(16))
        .room(0.4),
      note("<[c5, g5] [eb5, bb5]> ~ g5 ~").s("dx7_glass_bell").gain(0.35)
    )
  `);
}
```

In an already-initialized host, create the library and call `await dx7.load(...)` before scheduling your patterns. Call `await dx7.prepare()` again after switching to a new AudioContext. The stock hosted REPL can use the same adapter from its Prebake settings.

### Voice libraries

- `dx7.load(file)` accepts a browser File or Blob. `dx7.load(url)` accepts a URL or URL string. Remote servers must allow CORS. The loader caches each URL or file object in memory and retries failed requests on the next call.
- The loader accepts complete standard Yamaha DX7 VCED and VMEM frames, including several concatenated voice or bank frames. It rejects unsupported formats, incorrect byte counts, stray bytes, non-seven-bit data and checksum failures. Texed normalises out-of-range fields in the playback copy. The original bytes remain intact.
- Registration keys use a lowercase prefix and normalized patch name. A blank name becomes `voice_1` or its corresponding index. Keys are deliberately colon-free because Strudel uses colons for index and gain. The returned metadata preserves the ten-character name (including padding), source frame offset and bank slot.
- Pass `{ prefix: 'dx7_my_bank', aliases: { 0: 'soft_keys', 7: 'slow_bell' } }` to disambiguate names. Alias indices are zero-based across all voices in the file. A collision rejects the entire load before registration. The files remain the portable library.
- `parseDx7(bytes)` exposes a copy of the original bytes plus the parsed patches for hosts that need to inspect a file before registering it.

### Synthesis and timing

Each scheduled hap gets a dry mono Texed Part rendered by an AudioWorklet. This isolates patch state, per-hap effects and repeated pitches. An absolute onset frame is calculated from the same audio clock used by Strudel. Key-up runs on the next Texed 64-sample block boundary relative to the onset, so internal gate delay is between 0 and 63 samples (at most 1.43 ms at 44.1 kHz). The output continues through the patch release. A 30-second limit after key-up bounds patches with audible final levels, with a short fade at the limit.

Strudel `.velocity()` controls gain through SuperDough as usual. A host that needs DX7 velocity sensitivity can set the event field `dx7velocity` in MIDI units using a Strudel control, with 100 as the default. Patch pitch EG, algorithm, transpose, feedback, key scaling and LFO all come from the voice. MIDI-style bend, sustain, live operator edits and shared LFO state across notes are future work. The aftertouch ramp is the first in-note performance control. Full DX7II/TX802 performance files are outside the base DX7 slice.

The worklet is preloaded once per context. Phase and envelopes are rendered by Texed. Independent per-note Parts allocate more than a shared instrument would, and their patch LFOs run independently. Benchmarking dense arrangements, comparing with an FM-1 and testing Safari/iOS are outstanding.

## Verify

With the demo server running, use a locally installed Chromium binary.

```sh
npm test
CHROMIUM=/usr/bin/chromium npm run test:browser
```

Set `DX7_TEST_URL` if you started the server on a different port. Use an installed Chrome/Chromium executable on your platform for `CHROMIUM`. The browser test runs headless, using Chromium's `--no-sandbox` option for the Cloud runner against the local test page.

The parser tests exercise single and bank import, byte preservation, malformed data, request coalescing and collision handling. The browser test passes actual pattern haps through Strudel's Web Audio output, measures rendered onset and release, compares overlapping repeated notes and stacked independent patches to their isolated renders, and checks LPF, pan, room and pitch at 44.1 and 48 kHz. It measures pitch variation due to an aftertouch ramp on a held note. It also checks live scheduled output and local file selection in the demo. Desktop Chromium 156 passed these checks.

## Files

| File | Role |
| --- | --- |
| [src/index.js](src/index.js) | Host adapter, per-context initialization, caching and sound registration |
| [src/sysex.js](src/sysex.js) | Frame validation and Texed patch decoding |
| [src/processor.js](src/processor.js) | AudioWorklet timing and event lifetime around Texed DSP |
| [public/demo.js](public/demo.js) | Minimal Strudel browser harness |
| [scripts/build.mjs](scripts/build.mjs) | Pinned upstream source build |
| [THIRD_PARTY.md](THIRD_PARTY.md) | Upstream source and licence notices |
