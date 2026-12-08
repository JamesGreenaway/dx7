import { parseDx7 } from './sysex.js';

export { parseDx7 };

const processorName = 'dx7-performance-voice';
const workletUrl = new URL('./processor.js', import.meta.url);
const loadedModules = new WeakMap();
const readyContexts = new WeakSet();

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function createDx7Library(host) {
  const urlCache = new Map();
  const fileCache = new WeakMap();

  function prepare(context = host.getAudioContext()) {
    if (!context.audioWorklet) {
      throw new Error('DX7 playback requires AudioWorklet on a secure origin');
    }
    if (!loadedModules.has(context)) {
      const ready = context.audioWorklet.addModule(workletUrl.href)
        .then(() => { readyContexts.add(context); })
        .catch((error) => {
          loadedModules.delete(context);
          throw error;
        });
      loadedModules.set(context, ready);
    }
    return loadedModules.get(context);
  }

  function read(source) {
    if (typeof source === 'string' || source instanceof URL) {
      const url = new URL(source, document.baseURI).href;
      if (!urlCache.has(url)) {
        const loading = fetch(url).then(async (response) => {
          if (!response.ok) throw new Error(`DX7 library fetch failed (${response.status}): ${url}`);
          return parseDx7(await response.arrayBuffer());
        }).catch((error) => {
          urlCache.delete(url);
          throw error;
        });
        urlCache.set(url, loading);
      }
      return urlCache.get(url);
    }

    if (!fileCache.has(source)) {
      const loading = source.arrayBuffer().then(parseDx7).catch((error) => {
        fileCache.delete(source);
        throw error;
      });
      fileCache.set(source, loading);
    }
    return fileCache.get(source);
  }

  async function load(source, { prefix = 'dx7', aliases = {}, aftertouchPitch } = {}) {
    if (aftertouchPitch !== undefined &&
        (!Number.isInteger(aftertouchPitch) || aftertouchPitch < 0 || aftertouchPitch > 99)) {
      throw new RangeError('DX7 aftertouchPitch must be an integer from 0 to 99');
    }
    const context = host.getAudioContext();
    const [{ patches }] = await Promise.all([read(source), prepare(context)]);
    const namespace = slug(prefix);
    if (!namespace) throw new Error('DX7 prefix must contain a letter or number');

    const entries = patches.map((patch, index) => {
      const name = slug(aliases[index] ?? patch.name) || `voice_${index + 1}`;
      return { ...patch, key: `${namespace}_${name}`, index };
    });
    const seen = new Set();
    for (const { key } of entries) {
      if (seen.has(key) || host.getSound(key)) {
        throw new Error(`Duplicate DX7 sound "${key}". Use an alias or a different prefix.`);
      }
      seen.add(key);
    }

    return entries.map(({ key, index, name, slot, frameOffset, voice }) => {
      const metadata = { type: 'synth', tag: 'dx7', name, index, slot, frameOffset };
      host.registerSound(key, (time, value, onEnded) => {
        const activeContext = host.getAudioContext();
        if (!readyContexts.has(activeContext)) {
          throw new Error('Call and await DX7 prepare() for the active AudioContext before playing');
        }
        return playVoice(host, activeContext, voice, aftertouchPitch, time, value, onEnded);
      }, metadata);
      return { key, ...metadata };
    });
  }

  return { load, prepare };
}

function playVoice(host, context, voice, aftertouchPitch, time, value, onEnded) {
  const {
    duration, freq, note = 60, octave = 0, dx7velocity = 100,
    dx7aftertouch = 0, dx7aftertouchend,
  } = value;
  const midi = freq === undefined
    ? (typeof note === 'string' ? host.noteToMidi(note) : note)
    : 69 + 12 * Math.log2(freq / 440);
  const pitch = midi + 12 * octave;
  if (!Number.isFinite(pitch) || pitch < 0 || pitch > 127 || !Number.isFinite(duration) || duration <= 0) return;
  if (!Number.isFinite(dx7velocity) || dx7velocity <= 0) return;

  const toFrame = (seconds) => Math.round(seconds * context.sampleRate);
  const startFrame = toFrame(time);
  const node = new AudioWorkletNode(context, processorName, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: {
      voice,
      aftertouchPitch,
      pitch,
      velocity: Math.min(127, Math.max(1, Math.round(dx7velocity))),
      startFrame,
      releaseFrame: Math.max(startFrame + 1, toFrame(time + duration)),
    },
  });
  const pressure = node.parameters.get('aftertouch');
  const clampPressure = (amount) => Math.min(1, Math.max(0, amount));
  pressure.setValueAtTime(Number.isFinite(dx7aftertouch) ? clampPressure(dx7aftertouch) : 0, time);
  if (Number.isFinite(dx7aftertouchend)) {
    pressure.linearRampToValueAtTime(clampPressure(dx7aftertouchend), time + duration);
  }

  const handle = {
    node,
    stop(endTime) {
      node.port.postMessage(toFrame(endTime));
    },
  };
  function finish() {
    handle.node.port.onmessage = null;
    handle.node.onprocessorerror = null;
    handle.node.port.close();
    onEnded();
  }
  node.port.onmessage = finish;
  node.onprocessorerror = finish;
  return handle;
}
