/* Contains Texed source, GPLv3. See THIRD_PARTY.md in the source distribution. */

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/voice.ts
var G = {
  pitchEgRate: (i) => 126 + i,
  pitchEgLevel: (i) => 130 + i,
  algorithm: 134,
  // 0-31, displayed 1-32
  feedback: 135,
  // 0-7
  oscKeySync: 136,
  // 0-1
  lfoSpeed: 137,
  lfoDelay: 138,
  lfoPmd: 139,
  lfoAmd: 140,
  lfoKeySync: 141,
  // 0-1
  lfoWave: 142,
  // 0-5
  pitchModSens: 143,
  // 0-7
  transpose: 144,
  // 0-48, 24 = C3
  name: 145,
  // 10 chars
  opEnable: 155
  // bitmask, bit i = sysex op index i
};
function readDx7AsciiName(bytes, offset, len = 10) {
  let s = "";
  for (let i = 0; i < len; i++) {
    const c = bytes[offset + i] & 127;
    s += String.fromCharCode(c < 32 ? 32 : c);
  }
  return s;
}
function getVoiceName(voice) {
  return readDx7AsciiName(voice, G.name, 10);
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/cartridge.ts
function sysexChecksum(data, start, size) {
  let sum = 0;
  for (let i = 0; i < size; i++) {
    sum -= data[start + i];
  }
  return sum & 127;
}
var VOICE_MAXES = Uint8Array.from([
  // Six operators, 21 bytes each: EG rates/levels, scaling, curves, rate
  // scaling, AMS, KVS, output level, osc mode, coarse, fine, detune.
  ...Array.from({ length: 6 }, () => [
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    3,
    3,
    7,
    3,
    7,
    99,
    1,
    31,
    99,
    14
  ]).flat(),
  // Pitch EG rates and levels.
  99,
  99,
  99,
  99,
  99,
  99,
  99,
  99,
  31,
  // algorithm
  7,
  // feedback
  1,
  // osc key sync
  99,
  99,
  99,
  99,
  // LFO speed, delay, pitch mod depth, amp mod depth
  1,
  // LFO key sync
  5,
  // LFO waveform
  7,
  // pitch mod sensitivity
  48,
  // transpose
  127,
  127,
  127,
  127,
  127,
  127,
  127,
  127,
  127,
  127,
  // name
  63
  // operator on/off mask
]);
function clampVoice(voice) {
  const n = Math.min(voice.length, VOICE_MAXES.length);
  for (let i = 0; i < n; i++) {
    if (voice[i] > VOICE_MAXES[i]) voice[i] = VOICE_MAXES[i];
  }
}
var Cartridge = class _Cartridge {
  // 6-byte header + 32 * 128 packed voices + checksum + 0xF7 = 4104.
  voiceData = new Uint8Array(4104);
  /**
   * Parse raw SysEx bytes into a Cartridge. Accepts a 32-voice bulk dump
   * (>= 4104 bytes starting with 0xF0) or a raw 4096-byte packed block.
   * Returns null if the data cannot be interpreted.
   */
  static fromSyx(bytes) {
    if (bytes.length >= 4104 && bytes[0] === 240) {
      const cart = new _Cartridge();
      cart.voiceData.set(bytes.subarray(0, 4104));
      return cart;
    }
    if (bytes.length === 4096) {
      const cart = new _Cartridge();
      cart.voiceData.set([240, 67, 0, 9, 32, 0], 0);
      cart.voiceData.set(bytes, 6);
      return cart;
    }
    return null;
  }
  /** Unpack packed voice `idx` (0..31) into a 156-byte editable voice. */
  unpackProgram(idx) {
    const out = new Uint8Array(156);
    const bulk = 6 + idx * 128;
    const d = this.voiceData;
    for (let op = 0; op < 6; op++) {
      const pp = bulk + op * 17;
      const up = op * 21;
      for (let i = 0; i < 11; i++) {
        out[up + i] = d[pp + i];
      }
      const leftrightcurves = d[pp + 11] & 15;
      out[up + 11] = leftrightcurves & 3;
      out[up + 12] = leftrightcurves >> 2 & 3;
      const detuneRs = d[pp + 12] & 127;
      out[up + 13] = detuneRs & 7;
      const kvsAms = d[pp + 13] & 31;
      out[up + 14] = kvsAms & 3;
      out[up + 15] = kvsAms >> 2 & 7;
      out[up + 16] = d[pp + 14] & 127;
      const fcoarseMode = d[pp + 15] & 63;
      out[up + 17] = fcoarseMode & 1;
      out[up + 18] = fcoarseMode >> 1 & 31;
      out[up + 19] = d[pp + 16] & 127;
      out[up + 20] = detuneRs >> 3 & 127;
    }
    for (let i = 0; i < 8; i++) {
      out[126 + i] = d[bulk + 102 + i] & 127;
    }
    out[134] = d[bulk + 110] & 31;
    const oksFb = d[bulk + 111] & 15;
    out[135] = oksFb & 7;
    out[136] = oksFb >> 3;
    out[137] = d[bulk + 112] & 127;
    out[138] = d[bulk + 113] & 127;
    out[139] = d[bulk + 114] & 127;
    out[140] = d[bulk + 115] & 127;
    const lpmsLfwLks = d[bulk + 116] & 127;
    out[141] = lpmsLfwLks & 1;
    out[142] = lpmsLfwLks >> 1 & 7;
    out[143] = lpmsLfwLks >> 4;
    out[144] = d[bulk + 117] & 127;
    for (let n = 0; n < 10; n++) {
      out[145 + n] = d[bulk + 118 + n] & 127;
    }
    out[155] = 63;
    clampVoice(out);
    return out;
  }
  /** The 10-character program name for voice `idx`. */
  programName(idx) {
    const bulk = 6 + idx * 128;
    return readDx7AsciiName(this.voiceData, bulk + 118, 10).trimEnd();
  }
  programNames() {
    return Array.from({ length: 32 }, (_, i) => this.programName(i));
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/amem.ts
var AMEM_BULK_SIZE = 1120;
var AMEM_SLOT_SIZE = 35;
function looksLikeAmemBulk(data) {
  if (data.length !== AMEM_BULK_SIZE) return false;
  let markers = 0;
  for (let i = 0; i < 32; i++) {
    if (data[i * AMEM_SLOT_SIZE + 5] === 8) markers++;
  }
  return markers >= 16;
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/sysex.ts
var SysexKind = {
  Voice: "voice",
  Cartridge: "cartridge",
  Aced: "aced",
  AcedBank: "acedBank",
  Amem: "amem",
  Dx5Performance: "dx5Performance",
  Performance: "performance",
  Dx7iiPerformance: "dx7iiPerformance",
  Dx7iiPerformanceEdit: "dx7iiPerformanceEdit",
  FractionalScale: "fractionalScale",
  Microtune: "microtune",
  SystemSetup: "systemSetup",
  ParamChange: "paramChange",
  Unknown: "unknown"
};
function splitSysex(bytes) {
  const frames = [];
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    if (bytes[i] !== 240) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n && bytes[j] !== 247) j++;
    if (j < n) {
      frames.push(bytes.subarray(i, j + 1));
      i = j + 1;
    } else {
      frames.push(bytes.subarray(i, n));
      break;
    }
  }
  return frames;
}
function readFormatId(frame) {
  let s = "";
  for (let k = 6; k < 16 && k < frame.length; k++) {
    s += String.fromCharCode(frame[k] & 127);
  }
  return s;
}
function verifyChecksum(frame, dataStart, dataLen) {
  const cksumIdx = dataStart + dataLen;
  if (cksumIdx >= frame.length) return false;
  return sysexChecksum(frame, dataStart, dataLen) === (frame[cksumIdx] & 127);
}
var NAMED_KINDS = {
  "8952PM": SysexKind.Dx7iiPerformance,
  "8952PE": SysexKind.Dx7iiPerformanceEdit,
  "8973PM": SysexKind.Dx7iiPerformance,
  "8973PE": SysexKind.Dx7iiPerformanceEdit,
  "8973AE": SysexKind.Aced,
  "8973AM": SysexKind.AcedBank,
  "8973S": SysexKind.SystemSetup,
  FKSYEM: SysexKind.FractionalScale,
  FKSYC: SysexKind.FractionalScale,
  MCRYE: SysexKind.Microtune,
  MCRYM: SysexKind.Microtune
};
function compactFormatKey(formatId) {
  const trimmed = formatId.replace(/^LM/, "").replace(/[\s-]/g, "");
  for (const key of Object.keys(NAMED_KINDS)) {
    if (trimmed.startsWith(key)) return key;
  }
  return trimmed;
}
var TX802_PERF_BLOCK = 140;
function isTx802PerformancePayload(data) {
  if (data.length !== TX802_PERF_BLOCK * 8) return false;
  if (looksLikeAmemBulk(data)) return false;
  for (let t = 0; t < 8; t++) {
    const blk = data.subarray(t * TX802_PERF_BLOCK, (t + 1) * TX802_PERF_BLOCK);
    if ((blk[5] & 3) !== 0 || (blk[22] & 127) > 0) return true;
  }
  return false;
}
function identifyFrame(frame) {
  const base = { kind: SysexKind.Unknown, raw: frame, channel: 0 };
  if (frame.length < 4 || frame[0] !== 240 || frame[1] !== 67) return base;
  const sub = frame[2];
  base.channel = sub & 15;
  if ((sub & 240) === 16) {
    return { ...base, kind: SysexKind.ParamChange };
  }
  if ((sub & 240) !== 0) return base;
  const format = frame[3];
  base.format = format;
  switch (format) {
    case 0:
      return { ...base, kind: SysexKind.Voice, checksumOk: verifyChecksum(frame, 6, 155) };
    case 9:
      return { ...base, kind: SysexKind.Cartridge, checksumOk: verifyChecksum(frame, 6, 4096) };
    case 2: {
      const size = frame[4] << 7 | frame[5];
      return {
        ...base,
        kind: SysexKind.Dx5Performance,
        checksumOk: verifyChecksum(frame, 6, size)
      };
    }
    case 6: {
      const size = frame[4] << 7 | frame[5];
      const data = frame.subarray(6, 6 + size);
      const kind = size === 1120 && !isTx802PerformancePayload(data) ? SysexKind.Amem : SysexKind.Performance;
      return { ...base, kind, checksumOk: verifyChecksum(frame, 6, size) };
    }
    case 126: {
      const size = frame[4] << 7 | frame[5];
      const formatId = readFormatId(frame);
      const kind = NAMED_KINDS[compactFormatKey(formatId)] ?? SysexKind.Unknown;
      return { ...base, kind, formatId, checksumOk: verifyChecksum(frame, 6, size) };
    }
    default:
      return base;
  }
}
function voiceFromRawVced(data) {
  let out;
  if (data.length === 155) {
    out = new Uint8Array(156);
    out.set(data);
    out[155] = 63;
  } else if (data.length === 156) {
    out = data.slice();
  } else {
    return null;
  }
  clampVoice(out);
  return out;
}
function voiceFromVced(frame) {
  if (frame.length < 6 + 155) return null;
  return voiceFromRawVced(frame.subarray(6, 6 + 155));
}

// src/sysex.js
function parseDx7(input) {
  const bytes = new Uint8Array(input instanceof ArrayBuffer ? new Uint8Array(input) : input);
  const frames = splitSysex(bytes);
  const patches = [];
  let offset = 0;
  for (const frame of frames) {
    if (frame.byteOffset !== offset || frame[1] !== 67 || frame[2] > 15) {
      throw new Error(`Invalid Yamaha DX7 bulk header at byte ${offset}`);
    }
    const format = frame[3];
    const payloadLength = format === 0 ? 155 : format === 9 ? 4096 : 0;
    if (!payloadLength) {
      throw new Error(`Unsupported Yamaha bulk format at byte ${offset}`);
    }
    if (frame.length !== payloadLength + 8 || (frame[4] << 7 | frame[5]) !== payloadLength || frame.at(-1) !== 247 || frame.subarray(1, -1).some((byte) => byte > 127)) {
      throw new Error(`Invalid DX7 frame length or data bytes at byte ${offset}`);
    }
    if (!identifyFrame(frame).checksumOk) {
      throw new Error(`Invalid DX7 checksum at byte ${offset}`);
    }
    const bank = format === 9 ? Cartridge.fromSyx(frame) : null;
    const count = bank ? 32 : 1;
    for (let slot = 0; slot < count; slot++) {
      const voice = bank ? bank.unpackProgram(slot) : voiceFromVced(frame);
      patches.push({ name: getVoiceName(voice), frameOffset: offset, slot, voice });
    }
    offset += frame.length;
  }
  if (!patches.length || offset !== bytes.length) {
    throw new Error(`Expected complete DX7 SysEx frames, unexpected data at byte ${offset}`);
  }
  return { bytes, patches };
}

// src/index.js
var processorName = "dx7-performance-voice";
var workletUrl = new URL("./processor.js", import.meta.url);
var loadedModules = /* @__PURE__ */ new WeakMap();
var readyContexts = /* @__PURE__ */ new WeakSet();
function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
function createDx7Library(host) {
  const urlCache = /* @__PURE__ */ new Map();
  const fileCache = /* @__PURE__ */ new WeakMap();
  function prepare(context = host.getAudioContext()) {
    if (!context.audioWorklet) {
      throw new Error("DX7 playback requires AudioWorklet on a secure origin");
    }
    if (!loadedModules.has(context)) {
      const ready = context.audioWorklet.addModule(workletUrl.href).then(() => {
        readyContexts.add(context);
      }).catch((error) => {
        loadedModules.delete(context);
        throw error;
      });
      loadedModules.set(context, ready);
    }
    return loadedModules.get(context);
  }
  function read(source) {
    if (typeof source === "string" || source instanceof URL) {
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
  async function load(source, { prefix = "dx7", aliases = {}, aftertouchPitch } = {}) {
    if (aftertouchPitch !== void 0 && (!Number.isInteger(aftertouchPitch) || aftertouchPitch < 0 || aftertouchPitch > 99)) {
      throw new RangeError("DX7 aftertouchPitch must be an integer from 0 to 99");
    }
    const context = host.getAudioContext();
    const [{ patches }] = await Promise.all([read(source), prepare(context)]);
    const namespace = slug(prefix);
    if (!namespace) throw new Error("DX7 prefix must contain a letter or number");
    const entries = patches.map((patch, index) => {
      const name = slug(aliases[index] ?? patch.name) || `voice_${index + 1}`;
      return { ...patch, key: `${namespace}_${name}`, index };
    });
    const seen = /* @__PURE__ */ new Set();
    for (const { key } of entries) {
      if (seen.has(key) || host.getSound(key)) {
        throw new Error(`Duplicate DX7 sound "${key}". Use an alias or a different prefix.`);
      }
      seen.add(key);
    }
    return entries.map(({ key, index, name, slot, frameOffset, voice }) => {
      const metadata = { type: "synth", tag: "dx7", name, index, slot, frameOffset };
      host.registerSound(key, (time, value, onEnded) => {
        const activeContext = host.getAudioContext();
        if (!readyContexts.has(activeContext)) {
          throw new Error("Call and await DX7 prepare() for the active AudioContext before playing");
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
    duration,
    freq,
    note = 60,
    octave = 0,
    dx7velocity = 100,
    dx7aftertouch = 0,
    dx7aftertouchend
  } = value;
  const midi = freq === void 0 ? typeof note === "string" ? host.noteToMidi(note) : note : 69 + 12 * Math.log2(freq / 440);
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
      releaseFrame: Math.max(startFrame + 1, toFrame(time + duration))
    }
  });
  const pressure = node.parameters.get("aftertouch");
  const clampPressure = (amount) => Math.min(1, Math.max(0, amount));
  pressure.setValueAtTime(Number.isFinite(dx7aftertouch) ? clampPressure(dx7aftertouch) : 0, time);
  if (Number.isFinite(dx7aftertouchend)) {
    pressure.linearRampToValueAtTime(clampPressure(dx7aftertouchend), time + duration);
  }
  const handle = {
    node,
    stop(endTime) {
      node.port.postMessage(toFrame(endTime));
    }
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
export {
  createDx7Library,
  parseDx7
};
