/* Contains Texed source, GPLv3. See THIRD_PARTY.md in the source distribution. */

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/synth.ts
var LG_N = 6;
var N = 1 << LG_N;
function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/sin.ts
var SIN_LG_N_SAMPLES = 10;
var SIN_N_SAMPLES = 1 << SIN_LG_N_SAMPLES;
var SHIFT = 24 - SIN_LG_N_SAMPLES;
var LOWBITS_MASK = (1 << SHIFT) - 1;
var PHASE_INDEX_MASK = SIN_N_SAMPLES - 1 << 1;
var sintab = new Int32Array(SIN_N_SAMPLES << 1);
var initialized = false;
function init() {
  if (initialized) return;
  const dphase = 2 * Math.PI / SIN_N_SAMPLES;
  const c = Math.floor(Math.cos(dphase) * (1 << 30) + 0.5);
  const s = Math.floor(Math.sin(dphase) * (1 << 30) + 0.5);
  const R = 1n << 29n;
  const bc = BigInt(c);
  const bs = BigInt(s);
  let u = 1 << 30;
  let v = 0;
  const half = SIN_N_SAMPLES / 2;
  for (let i = 0; i < half; i++) {
    sintab[(i << 1) + 1] = v + 32 >> 6;
    sintab[(i + half << 1) + 1] = -(v + 32 >> 6);
    const bu = BigInt(u);
    const bv = BigInt(v);
    const t = Number(bu * bs + bv * bc + R >> 30n);
    u = Number(bu * bc - bv * bs + R >> 30n);
    v = t;
  }
  for (let i = 0; i < SIN_N_SAMPLES - 1; i++) {
    sintab[i << 1] = sintab[(i << 1) + 3] - sintab[(i << 1) + 1];
  }
  sintab[(SIN_N_SAMPLES << 1) - 2] = -sintab[(SIN_N_SAMPLES << 1) - 1];
  initialized = true;
}
function lookup(phase) {
  const lowbits = phase & LOWBITS_MASK;
  const phaseInt = phase >> SHIFT - 1 & PHASE_INDEX_MASK;
  const dy = sintab[phaseInt];
  const y0 = sintab[phaseInt + 1];
  return y0 + (dy * lowbits >> SHIFT);
}
var Sin = { init, lookup };

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/engine-accuracy.ts
var current = "hardware";
function isHardwareAccurate() {
  return current === "hardware";
}
var SYSTEM_TICK_PERIOD = 3140;
var E_CLOCK_HZ = 9426300 / 8;
var OCF_TICK_HZ = E_CLOCK_HZ / SYSTEM_TICK_PERIOD;
var SLOW_TICK_HZ = OCF_TICK_HZ / 2;
var EGS_UNITS_PER_OCTAVE = 4096;
var EGS_UNIT_Q24 = (1 << 24) / EGS_UNITS_PER_OCTAVE;

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/lfo.ts
function romLfoIncrement(speed) {
  const a = speed === 0 ? 1 : 165 * speed >> 6;
  return a * (a < 160 ? 11 : 11 + (a - 160 >> 2));
}
var lfoSource = [
  0.062541,
  0.125031,
  0.312393,
  0.43712,
  0.62461,
  0.750694,
  0.93633,
  1.125302,
  1.249609,
  1.436782,
  1.560915,
  1.752081,
  1.875117,
  2.062494,
  2.247191,
  2.374451,
  2.560492,
  2.686728,
  2.873976,
  2.99895,
  3.188013,
  3.36984,
  3.500175,
  3.682224,
  3.812065,
  4.0008,
  4.186202,
  4.310716,
  4.50126,
  4.623209,
  4.814636,
  4.93048,
  5.121901,
  5.315191,
  5.434783,
  5.617346,
  5.750431,
  5.946717,
  6.062811,
  6.248438,
  6.431695,
  6.564264,
  6.74946,
  6.868132,
  7.052186,
  7.25058,
  7.375719,
  7.556294,
  7.687577,
  7.877738,
  7.993605,
  8.181967,
  8.372405,
  8.504848,
  8.685079,
  8.810573,
  8.986341,
  9.122423,
  9.300595,
  9.500285,
  9.607994,
  9.798158,
  9.950249,
  10.117361,
  11.251125,
  11.384335,
  12.562814,
  13.676149,
  13.904338,
  15.092062,
  16.366612,
  16.638935,
  17.869907,
  19.193858,
  19.425019,
  20.833333,
  21.034918,
  22.50225,
  24.003841,
  24.260068,
  25.746653,
  27.173913,
  27.578599,
  29.052876,
  30.693677,
  31.191516,
  32.658393,
  34.31709,
  34.674064,
  36.416606,
  38.197097,
  38.550501,
  40.387722,
  40.749796,
  42.625746,
  44.326241,
  44.883303,
  46.772685,
  48.590865,
  49.261084
];
var U32 = 4294967295;
var unit = 0;
var lforatio = 0;
var Lfo = class {
  phase = 0;
  // Q32 uint
  delta = 0;
  waveform = 0;
  randstate = 0;
  sync = false;
  delaystate = 0;
  delayinc = 0;
  delayinc2 = 0;
  static init(sampleRate3) {
    unit = isHardwareAccurate() ? Math.floor(N * 65536 * OCF_TICK_HZ / sampleRate3 + 0.5) : Math.floor(N * 25190424 / sampleRate3 + 0.5);
    lforatio = Math.trunc(44375e5 * N / sampleRate3);
  }
  reset(params) {
    const rate = params[0];
    this.delta = isHardwareAccurate() ? unit * romLfoIncrement(rate) >>> 0 : Math.trunc(lfoSource[rate] * lforatio) >>> 0;
    let a = 99 - params[1];
    if (a === 99) {
      this.delayinc = U32;
      this.delayinc2 = U32;
    } else {
      a = 16 + (a & 15) << 1 + (a >> 4);
      this.delayinc = Math.imul(unit, a) >>> 0;
      a &= 65408;
      a = a > 128 ? a : 128;
      this.delayinc2 = Math.imul(unit, a) >>> 0;
    }
    this.waveform = params[5];
    this.sync = params[4] !== 0;
  }
  getsample() {
    const prevPhase = this.phase;
    this.phase = this.phase + this.delta >>> 0;
    let x;
    switch (this.waveform) {
      case 0:
        x = this.phase >>> 7;
        x ^= -(this.phase >>> 31);
        x &= (1 << 24) - 1;
        return x;
      case 1:
        return (~this.phase ^ 1 << 31) >>> 8;
      case 2:
        return (this.phase ^ 1 << 31) >>> 8;
      case 3:
        return ~this.phase >>> 7 & 1 << 24;
      case 4:
        return (1 << 23) + (Sin.lookup(this.phase >>> 8) >> 1);
      case 5:
        if (prevPhase >>> 31 === 0 && this.phase >>> 31 === 1) {
          this.randstate = this.randstate * 179 + 17 & 255;
        }
        x = this.randstate ^ 128;
        return x + 1 << 16;
    }
    return 1 << 23;
  }
  getdelay() {
    const delta = this.delaystate < 1 << 31 >>> 0 ? this.delayinc : this.delayinc2;
    const d = this.delaystate + delta;
    if (d > U32) {
      return 1 << 24;
    }
    this.delaystate = d;
    if (d < 1 << 31 >>> 0) {
      return 0;
    }
    return Math.floor(d / 128) & (1 << 24) - 1;
  }
  keydown() {
    if (this.sync) {
      this.phase = (1 << 31) - 1;
    }
    this.delaystate = 0;
  }
  /** Restart only the delay ramp (e.g. after a live DELAY edit). */
  restartDelay() {
    this.delaystate = 0;
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/fixedpoint.ts
function sar64(value, shift) {
  return Math.floor(value / pow2(shift));
}
function shiftRight32(value, n) {
  if (n >= 0) {
    return Math.floor(value / pow2(n)) | 0;
  }
  return value * pow2(-n) | 0;
}
var POW2 = (() => {
  const t = [];
  for (let i = 0; i <= 62; i++) t.push(2 ** i);
  return t;
})();
function pow2(n) {
  return POW2[n];
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/exp2.ts
var EXP2_LG_N_SAMPLES = 10;
var EXP2_N_SAMPLES = 1 << EXP2_LG_N_SAMPLES;
var exp2tab = new Int32Array(EXP2_N_SAMPLES << 1);
function exp2Init() {
  const inc = Math.pow(2, 1 / EXP2_N_SAMPLES);
  let y = 1 << 30;
  for (let i = 0; i < EXP2_N_SAMPLES; i++) {
    exp2tab[(i << 1) + 1] = Math.floor(y + 0.5);
    y *= inc;
  }
  for (let i = 0; i < EXP2_N_SAMPLES - 1; i++) {
    exp2tab[i << 1] = exp2tab[(i << 1) + 3] - exp2tab[(i << 1) + 1];
  }
  exp2tab[(EXP2_N_SAMPLES << 1) - 2] = 2 ** 31 - exp2tab[(EXP2_N_SAMPLES << 1) - 1] | 0;
}
function exp2Lookup(x) {
  const SHIFT2 = 24 - EXP2_LG_N_SAMPLES;
  const lowbits = x & (1 << SHIFT2) - 1;
  const xInt = x >> SHIFT2 - 1 & EXP2_N_SAMPLES - 1 << 1;
  const dy = exp2tab[xInt];
  const y0 = exp2tab[xInt + 1];
  const y = y0 + sar64(dy * lowbits, SHIFT2);
  return shiftRight32(y, 6 - (x >> 24));
}
var Exp2 = { init: exp2Init, lookup: exp2Lookup };

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/fm-op-kernel.ts
var FmOpParams = class {
  levelIn = 0;
  // value to be computed (from level to gain[0])
  gainOut = 0;
  // computed value (gain[1] to gain[0])
  freq = 0;
  phase = 0;
};
function compute(output, input, phase0, freq, gain1, gain2, add) {
  const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
  let gain = gain1;
  let phase = phase0;
  if (add) {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = Sin.lookup(phase + input[i] | 0);
      const y1 = sar64(y * gain, 24);
      output[i] = output[i] + y1 | 0;
      phase = phase + freq | 0;
    }
  } else {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = Sin.lookup(phase + input[i] | 0);
      const y1 = sar64(y * gain, 24);
      output[i] = y1;
      phase = phase + freq | 0;
    }
  }
}
function computePure(output, phase0, freq, gain1, gain2, add) {
  const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
  let gain = gain1;
  let phase = phase0;
  if (add) {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = Sin.lookup(phase);
      const y1 = sar64(y * gain, 24);
      output[i] = output[i] + y1 | 0;
      phase = phase + freq | 0;
    }
  } else {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = Sin.lookup(phase);
      const y1 = sar64(y * gain, 24);
      output[i] = y1;
      phase = phase + freq | 0;
    }
  }
}
function computeFb(output, phase0, freq, gain1, gain2, fbBuf, fbShift, add) {
  const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
  let gain = gain1;
  let phase = phase0;
  let y0 = fbBuf[0];
  let y = fbBuf[1];
  if (add) {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const scaledFb = y0 + y >> fbShift + 1;
      y0 = y;
      y = Sin.lookup(phase + scaledFb | 0);
      y = sar64(y * gain, 24);
      output[i] = output[i] + y | 0;
      phase = phase + freq | 0;
    }
  } else {
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const scaledFb = y0 + y >> fbShift + 1;
      y0 = y;
      y = Sin.lookup(phase + scaledFb | 0);
      y = sar64(y * gain, 24);
      output[i] = y;
      phase = phase + freq | 0;
    }
  }
  fbBuf[0] = y0;
  fbBuf[1] = y;
}
var FmOpKernel = { compute, computePure, computeFb };

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/algorithms.ts
var FmOperatorFlags = {
  OUT_BUS_ONE: 1 << 0,
  OUT_BUS_TWO: 1 << 1,
  OUT_BUS_ADD: 1 << 2,
  IN_BUS_ONE: 1 << 4,
  IN_BUS_TWO: 1 << 5,
  FB_IN: 1 << 6,
  FB_OUT: 1 << 7
};
var algorithms = [
  [193, 17, 17, 20, 1, 20],
  // 1
  [1, 17, 17, 20, 193, 20],
  // 2
  [193, 17, 20, 1, 17, 20],
  // 3
  [193, 17, 148, 1, 17, 20],
  // 4
  [193, 20, 1, 20, 1, 20],
  // 5
  [193, 148, 1, 20, 1, 20],
  // 6
  [193, 17, 5, 20, 1, 20],
  // 7
  [1, 17, 197, 20, 1, 20],
  // 8
  [1, 17, 5, 20, 193, 20],
  // 9
  [1, 5, 20, 193, 17, 20],
  // 10
  [193, 5, 20, 1, 17, 20],
  // 11
  [1, 5, 5, 20, 193, 20],
  // 12
  [193, 5, 5, 20, 1, 20],
  // 13
  [193, 5, 17, 20, 1, 20],
  // 14
  [1, 5, 17, 20, 193, 20],
  // 15
  [193, 17, 2, 37, 5, 20],
  // 16
  [1, 17, 2, 37, 197, 20],
  // 17
  [1, 17, 17, 197, 5, 20],
  // 18
  [193, 20, 20, 1, 17, 20],
  // 19
  [1, 5, 20, 193, 20, 20],
  // 20
  [1, 20, 20, 193, 20, 20],
  // 21
  [193, 20, 20, 20, 1, 20],
  // 22
  [193, 20, 20, 1, 20, 4],
  // 23
  [193, 20, 20, 20, 4, 4],
  // 24
  [193, 20, 20, 4, 4, 4],
  // 25
  [193, 5, 20, 1, 20, 4],
  // 26
  [1, 5, 20, 193, 20, 4],
  // 27
  [4, 193, 17, 20, 1, 20],
  // 28
  [193, 20, 1, 20, 4, 4],
  // 29
  [4, 193, 17, 20, 4, 4],
  // 30
  [193, 20, 4, 4, 4, 4],
  // 31
  [196, 4, 4, 4, 4, 4]
  // 32
];
function isCarrier(algorithm, op) {
  return (algorithms[algorithm][op] & FmOperatorFlags.OUT_BUS_ADD) !== 0;
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/fm-core.ts
var FmCore = class {
  buf0 = new Int32Array(N);
  buf1 = new Int32Array(N);
  // Reused across render calls: this runs on the audio thread, which must not
  // allocate. Safe because there is one core per part and render never nests.
  hasContents = [true, false, false];
  render(output, params, algorithm, fbBuf, feedbackShift) {
    const kLevelThresh = 1120;
    const alg = algorithms[algorithm];
    const hasContents = this.hasContents;
    hasContents[0] = true;
    hasContents[1] = false;
    hasContents[2] = false;
    for (let op = 0; op < 6; op++) {
      const flags = alg[op];
      let add = (flags & FmOperatorFlags.OUT_BUS_ADD) !== 0;
      const param = params[op];
      const inbus = flags >> 4 & 3;
      const outbus = flags & 3;
      const outptr = outbus === 0 ? output : outbus === 1 ? this.buf0 : this.buf1;
      const gain1 = param.gainOut;
      const gain2 = Exp2.lookup(param.levelIn - 14 * (1 << 24));
      param.gainOut = gain2;
      if (gain1 >= kLevelThresh || gain2 >= kLevelThresh) {
        if (!hasContents[outbus]) {
          add = false;
        }
        if (inbus === 0 || !hasContents[inbus]) {
          if ((flags & 192) === 192 && feedbackShift < 16) {
            FmOpKernel.computeFb(
              outptr,
              param.phase,
              param.freq,
              gain1,
              gain2,
              fbBuf,
              feedbackShift,
              add
            );
          } else {
            FmOpKernel.computePure(outptr, param.phase, param.freq, gain1, gain2, add);
          }
        } else {
          const inptr = inbus === 1 ? this.buf0 : this.buf1;
          FmOpKernel.compute(outptr, inptr, param.phase, param.freq, gain1, gain2, add);
        }
        hasContents[outbus] = true;
      } else if (!add) {
        hasContents[outbus] = false;
      }
      param.phase = param.phase + (param.freq << LG_N) | 0;
    }
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/engine-mki.ts
var NEGATIVE_BIT = 32768;
var ENV_BITDEPTH = 14;
var ENV_MAX = 1 << ENV_BITDEPTH;
var SINLOG_BITDEPTH = 10;
var SINLOG_TABLESIZE = 1 << SINLOG_BITDEPTH;
var sinLogTable = new Uint16Array(SINLOG_TABLESIZE);
var SINEXP_BITDEPTH = 10;
var SINEXP_TABLESIZE = 1 << SINEXP_BITDEPTH;
var sinExpTable = new Uint16Array(SINEXP_TABLESIZE);
(function initTables() {
  let bitReso = SINLOG_TABLESIZE;
  for (let i = 0; i < SINLOG_TABLESIZE; i++) {
    const x1 = Math.sin((0.5 + i) / bitReso * (Math.PI / 2));
    sinLogTable[i] = Math.round(-1024 * Math.log2(x1));
  }
  bitReso = SINEXP_TABLESIZE;
  for (let i = 0; i < SINEXP_TABLESIZE; i++) {
    const x1 = (Math.pow(2, i / bitReso) - 1) * 4096;
    sinExpTable[i] = Math.round(x1);
  }
})();
function sinLog(phi) {
  const SINLOG_TABLEFILTER = SINLOG_TABLESIZE - 1;
  const index = phi & SINLOG_TABLEFILTER;
  switch (phi & SINLOG_TABLESIZE * 3) {
    case 0:
      return sinLogTable[index];
    case SINLOG_TABLESIZE:
      return sinLogTable[index ^ SINLOG_TABLEFILTER];
    case SINLOG_TABLESIZE * 2:
      return sinLogTable[index] | NEGATIVE_BIT;
    default:
      return sinLogTable[index ^ SINLOG_TABLEFILTER] | NEGATIVE_BIT;
  }
}
function mkiSin(phase, env) {
  let expVal = sinLog(phase >> 22 - SINLOG_BITDEPTH) + env & 65535;
  const isSigned = expVal & NEGATIVE_BIT;
  expVal &= ~NEGATIVE_BIT & 65535;
  const SINEXP_FILTER = 1023;
  let result = 4096 + sinExpTable[expVal & SINEXP_FILTER ^ SINEXP_FILTER];
  result = result >>> (expVal >> 10);
  if (isSigned) {
    return -result - 1 << 13;
  }
  return result << 13;
}
var EngineMkI = class extends FmCore {
  // Reused copy of the algorithm row, since render patches byte 0 for the
  // feedback variants of algorithms 4 and 6 and must not touch the shared table.
  algBuf = new Uint8Array(6);
  compute(output, input, phase0, freq, gain1, gain2, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = mkiSin(phase + input[i] | 0, gain);
      output[i] = add ? y + output[i] | 0 : y;
      phase = phase + freq | 0;
    }
  }
  computePure(output, phase0, freq, gain1, gain2, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = mkiSin(phase, gain);
      output[i] = add ? y + output[i] | 0 : y;
      phase = phase + freq | 0;
    }
  }
  computeFb(output, phase0, freq, gain1, gain2, fbBuf, fbShift, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    let y0 = fbBuf[0];
    let y = fbBuf[1];
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const scaledFb = y0 + y >> fbShift + 1;
      y0 = y;
      y = mkiSin(phase + scaledFb | 0, gain);
      output[i] = add ? y + output[i] | 0 : y;
      phase = phase + freq | 0;
    }
    fbBuf[0] = y0;
    fbBuf[1] = y;
  }
  // Exclusively used for ALGO 6 with feedback.
  computeFb2(output, parms, gain01, gain02, fbBuf, fbShift) {
    let phase0 = parms[0].phase;
    let phase1 = parms[1].phase;
    let y0 = fbBuf[0];
    let y = fbBuf[1];
    parms[1].gainOut = ENV_MAX - (parms[1].levelIn >> 28 - ENV_BITDEPTH);
    let gain0 = gain01;
    let gain1 = parms[1].gainOut === 0 ? ENV_MAX - 1 : parms[1].gainOut;
    const dgain0 = gain02 - gain01 + (N >> 1) >> LG_N;
    const dgain1 = parms[1].gainOut - (parms[1].gainOut === 0 ? ENV_MAX - 1 : parms[1].gainOut);
    for (let i = 0; i < N; i++) {
      const scaledFb = y0 + y >> fbShift + 1;
      gain0 = gain0 + dgain0 | 0;
      y0 = y;
      y = mkiSin(phase0 + scaledFb | 0, gain0);
      phase0 = phase0 + parms[0].freq | 0;
      gain1 = gain1 + dgain1 | 0;
      y = mkiSin(phase1 + y | 0, gain1);
      phase1 = phase1 + parms[1].freq | 0;
      output[i] = y;
    }
    fbBuf[0] = y0;
    fbBuf[1] = y;
  }
  // Exclusively used for ALGO 4 with feedback.
  computeFb3(output, parms, gain01, gain02, fbBuf, fbShift) {
    let phase0 = parms[0].phase;
    let phase1 = parms[1].phase;
    let phase2 = parms[2].phase;
    let y0 = fbBuf[0];
    let y = fbBuf[1];
    parms[1].gainOut = ENV_MAX - (parms[1].levelIn >> 28 - ENV_BITDEPTH);
    parms[2].gainOut = ENV_MAX - (parms[2].levelIn >> 28 - ENV_BITDEPTH);
    let gain0 = gain01;
    let gain1 = parms[1].gainOut === 0 ? ENV_MAX - 1 : parms[1].gainOut;
    let gain2 = parms[2].gainOut === 0 ? ENV_MAX - 1 : parms[2].gainOut;
    const dgain0 = gain02 - gain01 + (N >> 1) >> LG_N;
    const dgain1 = parms[1].gainOut - (parms[1].gainOut === 0 ? ENV_MAX - 1 : parms[1].gainOut);
    const dgain2 = parms[2].gainOut - (parms[2].gainOut === 0 ? ENV_MAX - 1 : parms[2].gainOut);
    for (let i = 0; i < N; i++) {
      const scaledFb = y0 + y >> fbShift + 1;
      gain0 = gain0 + dgain0 | 0;
      y0 = y;
      y = mkiSin(phase0 + scaledFb | 0, gain0);
      phase0 = phase0 + parms[0].freq | 0;
      gain1 = gain1 + dgain1 | 0;
      y = mkiSin(phase1 + y | 0, gain1);
      phase1 = phase1 + parms[1].freq | 0;
      gain2 = gain2 + dgain2 | 0;
      y = mkiSin(phase2 + y | 0, gain2);
      phase2 = phase2 + parms[2].freq | 0;
      output[i] = y;
    }
    fbBuf[0] = y0;
    fbBuf[1] = y;
  }
  render(output, params, algorithm, fbBuf, feedbackShift) {
    const kLevelThresh = ENV_MAX - 100;
    const src = algorithms[algorithm];
    const alg = this.algBuf;
    for (let i = 0; i < 6; i++) alg[i] = src[i];
    const hasContents = this.hasContents;
    hasContents[0] = true;
    hasContents[1] = false;
    hasContents[2] = false;
    const fbOn = feedbackShift < 16;
    if ((algorithm === 3 || algorithm === 5) && fbOn) {
      alg[0] = 196;
    }
    for (let op = 0; op < 6; op++) {
      const flags = alg[op];
      let add = (flags & 4) !== 0;
      const param = params[op];
      const inbus = flags >> 4 & 3;
      const outbus = flags & 3;
      const outptr = outbus === 0 ? output : outbus === 1 ? this.buf0 : this.buf1;
      const gain1 = param.gainOut === 0 ? ENV_MAX - 1 : param.gainOut;
      const gain2 = ENV_MAX - (param.levelIn >> 28 - ENV_BITDEPTH);
      param.gainOut = gain2;
      if (gain1 <= kLevelThresh || gain2 <= kLevelThresh) {
        if (!hasContents[outbus]) {
          add = false;
        }
        if (inbus === 0 || !hasContents[inbus]) {
          if ((flags & 192) === 192 && fbOn) {
            switch (algorithm) {
              case 3:
                this.computeFb3(
                  outptr,
                  params,
                  gain1,
                  gain2,
                  fbBuf,
                  Math.min(feedbackShift + 2, 16)
                );
                params[1].phase = params[1].phase + (params[1].freq << LG_N) | 0;
                params[2].phase = params[2].phase + (params[2].freq << LG_N) | 0;
                op += 2;
                break;
              case 5:
                this.computeFb2(
                  outptr,
                  params,
                  gain1,
                  gain2,
                  fbBuf,
                  Math.min(feedbackShift + 2, 16)
                );
                params[1].phase = params[1].phase + (params[1].freq << LG_N) | 0;
                op++;
                break;
              case 31:
                this.computeFb(
                  outptr,
                  param.phase,
                  param.freq,
                  gain1,
                  gain2,
                  fbBuf,
                  Math.min(feedbackShift + 2, 16),
                  add
                );
                break;
              default:
                this.computeFb(
                  outptr,
                  param.phase,
                  param.freq,
                  gain1,
                  gain2,
                  fbBuf,
                  feedbackShift,
                  add
                );
                break;
            }
          } else {
            this.computePure(outptr, param.phase, param.freq, gain1, gain2, add);
          }
        } else {
          const inptr = inbus === 1 ? this.buf0 : this.buf1;
          this.compute(outptr, inptr, param.phase, param.freq, gain1, gain2, add);
        }
        hasContents[outbus] = true;
      } else if (!add) {
        hasContents[outbus] = false;
      }
      param.phase = param.phase + (param.freq << LG_N) | 0;
    }
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/engine-opl.ts
var SignBit = 32768;
var sinLogTable2 = [
  2137,
  1731,
  1543,
  1419,
  1326,
  1252,
  1190,
  1137,
  1091,
  1050,
  1013,
  979,
  949,
  920,
  894,
  869,
  846,
  825,
  804,
  785,
  767,
  749,
  732,
  717,
  701,
  687,
  672,
  659,
  646,
  633,
  621,
  609,
  598,
  587,
  576,
  566,
  556,
  546,
  536,
  527,
  518,
  509,
  501,
  492,
  484,
  476,
  468,
  461,
  453,
  446,
  439,
  432,
  425,
  418,
  411,
  405,
  399,
  392,
  386,
  380,
  375,
  369,
  363,
  358,
  352,
  347,
  341,
  336,
  331,
  326,
  321,
  316,
  311,
  307,
  302,
  297,
  293,
  289,
  284,
  280,
  276,
  271,
  267,
  263,
  259,
  255,
  251,
  248,
  244,
  240,
  236,
  233,
  229,
  226,
  222,
  219,
  215,
  212,
  209,
  205,
  202,
  199,
  196,
  193,
  190,
  187,
  184,
  181,
  178,
  175,
  172,
  169,
  167,
  164,
  161,
  159,
  156,
  153,
  151,
  148,
  146,
  143,
  141,
  138,
  136,
  134,
  131,
  129,
  127,
  125,
  122,
  120,
  118,
  116,
  114,
  112,
  110,
  108,
  106,
  104,
  102,
  100,
  98,
  96,
  94,
  92,
  91,
  89,
  87,
  85,
  83,
  82,
  80,
  78,
  77,
  75,
  74,
  72,
  70,
  69,
  67,
  66,
  64,
  63,
  62,
  60,
  59,
  57,
  56,
  55,
  53,
  52,
  51,
  49,
  48,
  47,
  46,
  45,
  43,
  42,
  41,
  40,
  39,
  38,
  37,
  36,
  35,
  34,
  33,
  32,
  31,
  30,
  29,
  28,
  27,
  26,
  25,
  24,
  23,
  23,
  22,
  21,
  20,
  20,
  19,
  18,
  17,
  17,
  16,
  15,
  15,
  14,
  13,
  13,
  12,
  12,
  11,
  10,
  10,
  9,
  9,
  8,
  8,
  7,
  7,
  7,
  6,
  6,
  5,
  5,
  5,
  4,
  4,
  4,
  3,
  3,
  3,
  2,
  2,
  2,
  2,
  1,
  1,
  1,
  1,
  1,
  1,
  1,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0
];
var sinExpTable2 = [
  0,
  3,
  6,
  8,
  11,
  14,
  17,
  20,
  22,
  25,
  28,
  31,
  34,
  37,
  40,
  42,
  45,
  48,
  51,
  54,
  57,
  60,
  63,
  66,
  69,
  72,
  75,
  78,
  81,
  84,
  87,
  90,
  93,
  96,
  99,
  102,
  105,
  108,
  111,
  114,
  117,
  120,
  123,
  126,
  130,
  133,
  136,
  139,
  142,
  145,
  148,
  152,
  155,
  158,
  161,
  164,
  168,
  171,
  174,
  177,
  181,
  184,
  187,
  190,
  194,
  197,
  200,
  204,
  207,
  210,
  214,
  217,
  220,
  224,
  227,
  231,
  234,
  237,
  241,
  244,
  248,
  251,
  255,
  258,
  262,
  265,
  268,
  272,
  276,
  279,
  283,
  286,
  290,
  293,
  297,
  300,
  304,
  308,
  311,
  315,
  318,
  322,
  326,
  329,
  333,
  337,
  340,
  344,
  348,
  352,
  355,
  359,
  363,
  367,
  370,
  374,
  378,
  382,
  385,
  389,
  393,
  397,
  401,
  405,
  409,
  412,
  416,
  420,
  424,
  428,
  432,
  436,
  440,
  444,
  448,
  452,
  456,
  460,
  464,
  468,
  472,
  476,
  480,
  484,
  488,
  492,
  496,
  501,
  505,
  509,
  513,
  517,
  521,
  526,
  530,
  534,
  538,
  542,
  547,
  551,
  555,
  560,
  564,
  568,
  572,
  577,
  581,
  585,
  590,
  594,
  599,
  603,
  607,
  612,
  616,
  621,
  625,
  630,
  634,
  639,
  643,
  648,
  652,
  657,
  661,
  666,
  670,
  675,
  680,
  684,
  689,
  693,
  698,
  703,
  708,
  712,
  717,
  722,
  726,
  731,
  736,
  741,
  745,
  750,
  755,
  760,
  765,
  770,
  774,
  779,
  784,
  789,
  794,
  799,
  804,
  809,
  814,
  819,
  824,
  829,
  834,
  839,
  844,
  849,
  854,
  859,
  864,
  869,
  874,
  880,
  885,
  890,
  895,
  900,
  906,
  911,
  916,
  921,
  927,
  932,
  937,
  942,
  948,
  953,
  959,
  964,
  969,
  975,
  980,
  986,
  991,
  996,
  1002,
  1007,
  1013,
  1018
];
function sinLog2(phi) {
  const index = phi & 255;
  switch (phi & 768) {
    case 0:
      return sinLogTable2[index];
    case 256:
      return sinLogTable2[index ^ 255];
    case 512:
      return sinLogTable2[index] | SignBit;
    default:
      return sinLogTable2[index ^ 255] | SignBit;
  }
}
function oplSin(phase, env) {
  let expVal = sinLog2(phase & 65535) + (env << 3) & 65535;
  const isSigned = expVal & SignBit;
  expVal &= ~SignBit & 65535;
  let result = 1024 + sinExpTable2[expVal & 255 ^ 255];
  result <<= 1;
  result = result >>> (expVal >> 8);
  if (isSigned) {
    return -result - 1;
  }
  return result;
}
var EngineOpl = class extends FmCore {
  compute(output, input, phase0, freq, gain1, gain2, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = oplSin((phase + input[i] | 0) >> 14, gain);
      output[i] = add ? (y << 14) + output[i] | 0 : y << 14 | 0;
      phase = phase + freq | 0;
    }
  }
  computePure(output, phase0, freq, gain1, gain2, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const y = oplSin(phase >> 14, gain);
      output[i] = add ? (y << 14) + output[i] | 0 : y << 14 | 0;
      phase = phase + freq | 0;
    }
  }
  computeFb(output, phase0, freq, gain1, gain2, fbBuf, fbShift, add) {
    const dgain = gain2 - gain1 + (N >> 1) >> LG_N;
    let gain = gain1;
    let phase = phase0;
    let y0 = fbBuf[0];
    let y = fbBuf[1];
    for (let i = 0; i < N; i++) {
      gain = gain + dgain | 0;
      const scaledFb = y0 + y >> fbShift + 1;
      y0 = y;
      y = oplSin((phase + scaledFb | 0) >> 14, gain) << 14;
      output[i] = add ? y + output[i] | 0 : y;
      phase = phase + freq | 0;
    }
    fbBuf[0] = y0;
    fbBuf[1] = y;
  }
  render(output, params, algorithm, fbBuf, feedbackShift) {
    const kLevelThresh = 507;
    const alg = algorithms[algorithm];
    const hasContents = this.hasContents;
    hasContents[0] = true;
    hasContents[1] = false;
    hasContents[2] = false;
    for (let op = 0; op < 6; op++) {
      const flags = alg[op];
      let add = (flags & 4) !== 0;
      const param = params[op];
      const inbus = flags >> 4 & 3;
      const outbus = flags & 3;
      const outptr = outbus === 0 ? output : outbus === 1 ? this.buf0 : this.buf1;
      const gain1 = param.gainOut === 0 ? 511 : param.gainOut;
      const gain2 = 512 - (param.levelIn >> 19);
      param.gainOut = gain2;
      if (gain1 <= kLevelThresh || gain2 <= kLevelThresh) {
        if (!hasContents[outbus]) {
          add = false;
        }
        if (inbus === 0 || !hasContents[inbus]) {
          if ((flags & 192) === 192 && feedbackShift < 16) {
            this.computeFb(
              outptr,
              param.phase,
              param.freq,
              gain1,
              gain2,
              fbBuf,
              feedbackShift,
              add
            );
          } else {
            this.computePure(outptr, param.phase, param.freq, gain1, gain2, add);
          }
        } else {
          const inptr = inbus === 1 ? this.buf0 : this.buf1;
          this.compute(outptr, inptr, param.phase, param.freq, gain1, gain2, add);
        }
        hasContents[outbus] = true;
      } else if (!add) {
        hasContents[outbus] = false;
      }
      param.phase = param.phase + (param.freq << LG_N) | 0;
    }
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/controllers.ts
var kControllerPitch = 128;
var kControllerPitchRangeUp = 129;
var kControllerPitchStep = 130;
var kControllerPitchRangeDn = 131;
var FmMod = class {
  /** Pitch modulation range 0-99 (adds LFO pitch mod). */
  pitchRange = 0;
  /** Amplitude modulation range 0-99 (adds LFO amp mod). */
  ampRange = 0;
  /** EG bias range 0-99 (controller gates operator level). */
  egRange = 0;
  /** Volume range 0-99 (controller attenuates part output; FC1/FC2/MC). */
  volRange = 0;
  /** Pitch bias 0-99, 50 = center/off (BC/AT): directly shifts pitch. */
  pitchBiasRange = 50;
};
var Controllers = class {
  values_ = new Int32Array(132);
  // Six operator on/off flags as '0'/'1' characters, matching the C++ char[7].
  opSwitch = "111111";
  ampMod = 0;
  pitchMod = 0;
  egMod = 0;
  /** Q24 log-frequency offset from BC/AT pitch bias (±1 octave full scale). */
  pitchBiasMod = 0;
  /** 0..1 gain factor from FC1/FC2/MIDI-ctrl volume ranges. */
  volMod = 1;
  aftertouchCc = 0;
  breathCc = 0;
  footCc = 0;
  /**
   * Foot controller 2 (CC 11). Stored value defaults high so an unplugged
   * expression pedal does not silence volume routings; pitch/amp/EG stay off
   * until {@link foot2Seen} (see refresh).
   */
  foot2Cc = 127;
  /** True after the host has sent CC 11 for this part. */
  foot2Seen = false;
  /**
   * "MIDI IN controller" (CC 13 by default). Same volume-vs-mod split as foot2.
   */
  midiCsCc = 127;
  /** True after the host has sent CC 13 for this part. */
  midiCsSeen = false;
  modwheelCc = 0;
  portamentoEnableCc = false;
  portamentoCc = 0;
  portamentoGlissCc = false;
  /** Portamento step 0-12: 0 = smooth, n = glissando in n-semitone steps. */
  portamentoStepCc = 0;
  /** When set, FC1 acts as CS1 (panel slider) and its mod routings are bypassed. */
  fc1AsCs1 = false;
  masterTune = 0;
  wheel = new FmMod();
  foot = new FmMod();
  breath = new FmMod();
  at = new FmMod();
  foot2 = new FmMod();
  midiCs = new FmMod();
  core;
  /**
   * Accumulate one controller into the pitch / amp / EG-bias totals.
   *
   * MOD_PITCH_SUM_MOD_SOURCE and MOD_AMP_SUM_MOD_SOURCE *add* every assigned
   * source and saturate at the register's full scale; msfa took the maximum, so
   * a mod wheel and a breath controller both routed to pitch behaved as one.
   * Our per-source value tops out near 127 against the hardware's 255.
   */
  applyMod(cc, mod) {
    const amount = (range) => Math.trunc(cc * 0.01 * range);
    if (mod.pitchRange) this.pitchMod = Math.min(127, this.pitchMod + amount(mod.pitchRange));
    if (mod.ampRange) this.ampMod = Math.min(127, this.ampMod + amount(mod.ampRange));
    if (mod.egRange) this.egMod = Math.min(127, this.egMod + amount(mod.egRange));
  }
  /** Volume factor for one controller: range 0 → 1.0, full range + cc 0 → 0. */
  volFactor(cc, mod) {
    if (!mod.volRange) return 1;
    return 1 - mod.volRange / 99 * (1 - cc / 127);
  }
  /** Signed pitch bias contribution −1..1 (0-99 range, 50 = center). */
  biasFactor(cc, mod) {
    if (mod.pitchBiasRange === 50) return 0;
    return (mod.pitchBiasRange - 50) / 50 * (cc / 127);
  }
  refresh() {
    this.ampMod = 0;
    this.pitchMod = 0;
    this.egMod = 0;
    this.applyMod(this.modwheelCc, this.wheel);
    this.applyMod(this.breathCc, this.breath);
    if (!this.fc1AsCs1) this.applyMod(this.footCc, this.foot);
    this.applyMod(this.aftertouchCc, this.at);
    this.applyMod(this.foot2Seen ? this.foot2Cc : 0, this.foot2);
    this.applyMod(this.midiCsSeen ? this.midiCsCc : 0, this.midiCs);
    const egAssigned = this.wheel.egRange || this.breath.egRange || this.at.egRange || this.foot2.egRange || this.midiCs.egRange || !this.fc1AsCs1 && this.foot.egRange;
    if (!egAssigned) this.egMod = 127;
    const bias = this.biasFactor(this.breathCc, this.breath) + this.biasFactor(this.aftertouchCc, this.at);
    this.pitchBiasMod = Math.trunc(Math.max(-1, Math.min(1, bias)) * (1 << 24));
    let vol = this.volFactor(this.foot2Cc, this.foot2) * this.volFactor(this.midiCsCc, this.midiCs);
    if (!this.fc1AsCs1) vol *= this.volFactor(this.footCc, this.foot);
    this.volMod = Math.max(0, Math.min(1, vol));
  }
};
function applySupplementToControllers(supp, ctrls) {
  const setMod = (dst, src) => {
    dst.pitchRange = src.pitch;
    dst.ampRange = src.amp;
    dst.egRange = src.eg;
    dst.volRange = src.vol;
    dst.pitchBiasRange = src.pitchBias;
  };
  setMod(ctrls.wheel, supp.wheel);
  setMod(ctrls.foot, supp.foot);
  setMod(ctrls.breath, supp.breath);
  setMod(ctrls.at, supp.at);
  setMod(ctrls.foot2, supp.foot2);
  setMod(ctrls.midiCs, supp.midiCtrl);
  ctrls.fc1AsCs1 = supp.fc1AsCs1;
  ctrls.portamentoStepCc = supp.portamentoStep;
  ctrls.portamentoGlissCc = supp.portamentoStep > 0;
  if (supp.portamentoTime > 0) {
    ctrls.portamentoCc = Math.min(127, Math.round(supp.portamentoTime * 127 / 99));
    ctrls.portamentoEnableCc = true;
  } else {
    ctrls.portamentoCc = 0;
    ctrls.portamentoEnableCc = false;
  }
  if (supp.pitchBendRange > 0) {
    ctrls.values_[kControllerPitch] = 8192;
    ctrls.values_[kControllerPitchRangeUp] = supp.pitchBendRange;
    ctrls.values_[kControllerPitchRangeDn] = supp.pitchBendRange;
  }
  ctrls.values_[kControllerPitchStep] = Math.min(12, supp.pitchBendStep);
  ctrls.refresh();
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/env-tables.ts
var levellut = [0, 5, 9, 13, 17, 20, 23, 25, 27, 29, 31, 33, 35, 37, 39, 41, 42, 43, 45, 46];
var statics = [
  1764e3,
  1764e3,
  1411200,
  1411200,
  1190700,
  1014300,
  992250,
  882e3,
  705600,
  705600,
  584325,
  507150,
  502740,
  441e3,
  418950,
  352800,
  308700,
  286650,
  253575,
  220500,
  220500,
  176400,
  145530,
  145530,
  125685,
  110250,
  110250,
  88200,
  88200,
  74970,
  61740,
  61740,
  55125,
  48510,
  44100,
  37485,
  31311,
  30870,
  27562,
  27562,
  22050,
  18522,
  17640,
  15435,
  14112,
  13230,
  11025,
  9261,
  9261,
  7717,
  6615,
  6615,
  5512,
  5512,
  4410,
  3969,
  3969,
  3439,
  2866,
  2690,
  2249,
  1984,
  1896,
  1808,
  1411,
  1367,
  1234,
  1146,
  926,
  837,
  837,
  705,
  573,
  573,
  529,
  441,
  441
];
var pitchenvRate = [
  1,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  14,
  14,
  15,
  16,
  16,
  17,
  18,
  18,
  19,
  20,
  21,
  22,
  23,
  24,
  25,
  26,
  27,
  28,
  30,
  31,
  33,
  34,
  36,
  37,
  38,
  39,
  41,
  42,
  44,
  46,
  47,
  49,
  51,
  53,
  54,
  56,
  58,
  60,
  62,
  64,
  66,
  68,
  70,
  72,
  74,
  76,
  79,
  82,
  85,
  88,
  91,
  94,
  98,
  102,
  106,
  110,
  115,
  120,
  125,
  130,
  135,
  141,
  147,
  153,
  159,
  165,
  171,
  178,
  185,
  193,
  202,
  211,
  232,
  243,
  254,
  255
];
var pitchenvTab = [
  -128,
  -116,
  -104,
  -95,
  -85,
  -76,
  -68,
  -61,
  -56,
  -52,
  -49,
  -46,
  -43,
  -41,
  -39,
  -37,
  -35,
  -33,
  -32,
  -31,
  -30,
  -29,
  -28,
  -27,
  -26,
  -25,
  -24,
  -23,
  -22,
  -21,
  -20,
  -19,
  -18,
  -17,
  -16,
  -15,
  -14,
  -13,
  -12,
  -11,
  -10,
  -9,
  -8,
  -7,
  -6,
  -5,
  -4,
  -3,
  -2,
  -1,
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  14,
  15,
  16,
  17,
  18,
  19,
  20,
  21,
  22,
  23,
  24,
  25,
  26,
  27,
  28,
  29,
  30,
  31,
  32,
  33,
  34,
  35,
  38,
  40,
  43,
  46,
  49,
  53,
  58,
  65,
  73,
  82,
  92,
  103,
  115,
  127
];
var kbdScalingCurveExp = [
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  11,
  14,
  16,
  19,
  23,
  28,
  33,
  39,
  47,
  57,
  67,
  80,
  95,
  113,
  134,
  160,
  190,
  224,
  255,
  255,
  255,
  255,
  255,
  255,
  255,
  255
];
var kbdScalingCurveLin = [
  0,
  8,
  16,
  24,
  32,
  40,
  48,
  56,
  64,
  72,
  80,
  88,
  96,
  104,
  112,
  120,
  128,
  136,
  144,
  152,
  160,
  168,
  178,
  184,
  192,
  200,
  208,
  216,
  224,
  232,
  240,
  248,
  255,
  255,
  255,
  255
];
var midiVelTable = [
  110,
  100,
  90,
  85,
  80,
  75,
  70,
  65,
  58,
  54,
  50,
  46,
  42,
  38,
  34,
  30,
  28,
  26,
  24,
  22,
  20,
  18,
  16,
  14,
  12,
  10,
  8,
  6,
  4,
  2,
  1,
  0
];
var opVolumeVelocityScale = [
  0,
  4,
  12,
  21,
  30,
  40,
  46,
  52,
  58,
  64,
  70,
  76,
  82,
  88,
  94,
  100,
  103,
  106,
  109,
  112,
  114,
  116,
  118,
  120,
  122,
  124,
  126,
  128,
  130,
  131,
  132,
  133
];
function scaleoutlevel(outlevel) {
  return outlevel >= 20 ? 28 + outlevel : levellut[outlevel];
}
function romScaleValue(v) {
  return 660 * v >> 8;
}
function kbdScaleCurve(group, depth, curve) {
  const table = curve === 0 || curve === 3 ? kbdScalingCurveLin : kbdScalingCurveExp;
  const raw = table[Math.min(group, table.length - 1)];
  const scale = Math.min(127, raw * romScaleValue(depth) >> 8);
  return curve < 2 ? -scale : scale;
}
function velocityAttenuation(velocity, sensitivity) {
  const clamped = velocity < 0 ? 0 : velocity > 127 ? 127 : velocity;
  const internalVel = midiVelTable[clamped >> 2];
  const velScale = opVolumeVelocityScale[internalVel >> 2];
  const lo = sensitivity * 32;
  const hi = ~(sensitivity << 1 | 240) & 255;
  return Math.min(255, (lo * velScale >> 8) + hi);
}
function ampLevelBase(newlevel) {
  return scaleoutlevel(newlevel) >> 1 << 6;
}
function ampIncAt(rate, srMul, rateScaling) {
  let qrate = rate * 41 >> 6;
  qrate += rateScaling;
  if (qrate > 63) qrate = 63;
  return sar64((4 + (qrate & 3) << 2 + LG_N + (qrate >> 2)) * srMul, 24);
}
function ampStaticAt(staticrate, srMul, shortHold) {
  let sc = staticrate < 77 ? statics[staticrate] : 20 * (99 - staticrate);
  if (staticrate < 77 && shortHold) sc = sc / 20 | 0;
  return sar64(sc * srMul, 24);
}
function pitchLevelAt(level) {
  return pitchenvTab[level] << 19;
}
function pitchIncAt(rate, unit3) {
  return pitchenvRate[rate] * unit3;
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/env.ts
var srMultiplier = 1 << 24;
var sampleRate2 = 44100;
var DAMP_MS = 6;
var Env = class {
  initialised = false;
  rates = new Int32Array(4);
  levels = new Int32Array(4);
  outlevel = 0;
  rateScaling = 0;
  // 2^24 is one doubling.
  level = 0;
  targetlevel = 0;
  rising = false;
  ix = 0;
  inc = 0;
  staticcount = 0;
  down = true;
  damping = false;
  static initSr(sr) {
    sampleRate2 = sr;
    srMultiplier = 44100 / sr * (1 << 24);
  }
  init(r, l, ol, rateScaling, continueEnv = false) {
    this.initialised = true;
    this.setParams(r, l, ol, rateScaling);
    if (!continueEnv) this.level = 0;
    this.down = true;
    this.damping = false;
    this.advance(0);
  }
  getsample() {
    if (this.staticcount) {
      this.staticcount -= N;
      if (this.staticcount <= 0) {
        this.staticcount = 0;
        this.advance(this.ix + 1);
      }
    }
    if ((this.ix < 3 || this.ix < 4 && !this.down) && !this.staticcount) {
      if (this.rising) {
        const jumptarget = 1716;
        if (this.level < jumptarget << 16) {
          this.level = jumptarget << 16;
        }
        this.level = this.level + Math.imul((17 << 24) - this.level >> 24, this.inc) | 0;
        if (this.level >= this.targetlevel) {
          this.level = this.targetlevel;
          this.advance(this.ix + 1);
        }
      } else {
        this.level = this.level - this.inc | 0;
        if (this.level <= this.targetlevel) {
          this.level = this.targetlevel;
          this.advance(this.ix + 1);
        }
      }
    }
    return this.level;
  }
  keydown(d) {
    if (this.down !== d) {
      this.down = d;
      this.advance(d ? 0 : 3);
    }
  }
  /**
   * TX802 forced damp: ramp quickly to silence (~DAMP_MS) instead of the note's
   * own release, so a stolen voice can be reclaimed without a click. Drives the
   * existing !rising descent branch toward targetlevel 0, then advance(4).
   */
  forceDamp() {
    this.down = false;
    this.rising = false;
    this.damping = true;
    this.staticcount = 0;
    this.targetlevel = 0;
    this.ix = 3;
    const blocks = Math.max(1, DAMP_MS / 1e3 * sampleRate2 / N | 0);
    this.inc = Math.max(1, this.level / blocks | 0);
  }
  advance(newix) {
    this.ix = newix;
    if (this.ix < 4) {
      const newlevel = this.levels[this.ix];
      let actuallevel = ampLevelBase(newlevel) + this.outlevel - 4256;
      actuallevel = actuallevel < 16 ? 16 : actuallevel;
      this.targetlevel = actuallevel << 16;
      this.rising = this.targetlevel > this.level;
      const shortHold = this.ix === 0 && newlevel === 0 ? 1 : 0;
      if (this.targetlevel === this.level || shortHold) {
        const staticrate = Math.min(99, this.rates[this.ix] + this.rateScaling);
        this.staticcount = ampStaticAt(staticrate, srMultiplier, shortHold);
      } else {
        this.staticcount = 0;
      }
      this.inc = ampIncAt(this.rates[this.ix], srMultiplier, this.rateScaling);
    }
  }
  /** Live edit: a held note simply re-enters the sustain stage with the new
   * parameters, as in msfa; a released one is left to finish its release. */
  update(r, l, ol, rateScaling) {
    this.setParams(r, l, ol, rateScaling);
    if (this.down) this.advance(2);
  }
  setParams(r, l, ol, rateScaling) {
    for (let i = 0; i < 4; i++) {
      this.rates[i] = r[i];
      this.levels[i] = l[i];
    }
    this.outlevel = ol;
    this.rateScaling = rateScaling;
  }
  getPosition() {
    return this.ix;
  }
  isActive() {
    if (this.damping && this.ix >= 4) return false;
    return this.initialised && (this.ix < 4 || this.levels[3] > 0);
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/pitchenv.ts
var unit2 = 0;
function pitchEnvUnit(sampleRate3) {
  return isHardwareAccurate() ? Math.floor(N * EGS_UNIT_Q24 * SLOW_TICK_HZ / sampleRate3 + 0.5) : Math.floor(N * (1 << 24) / (21.3 * sampleRate3) + 0.5);
}
var PitchEnv = class {
  rates = new Int32Array(4);
  levels = new Int32Array(4);
  level = 0;
  targetlevel = 0;
  rising = false;
  ix = 0;
  inc = 0;
  down = true;
  static init(sampleRate3) {
    unit2 = pitchEnvUnit(sampleRate3);
  }
  set(r, l) {
    this.copyParams(r, l);
    this.level = pitchLevelAt(l[3]);
    this.down = true;
    this.advance(0);
  }
  /** Live edit: refresh rates/levels without restarting the running envelope. */
  update(r, l) {
    this.copyParams(r, l);
    this.advance(this.ix);
  }
  getsample() {
    if (this.ix < 3 || this.ix < 4 && !this.down) {
      const up = this.rising;
      this.level += up ? this.inc : -this.inc;
      if (up ? this.level >= this.targetlevel : this.level <= this.targetlevel) {
        this.level = this.targetlevel;
        this.advance(this.ix + 1);
      }
    }
    return this.level;
  }
  copyParams(r, l) {
    for (let i = 0; i < 4; i++) {
      this.rates[i] = r[i];
      this.levels[i] = l[i];
    }
  }
  keydown(d) {
    if (this.down !== d) {
      this.down = d;
      this.advance(d ? 0 : 3);
    }
  }
  advance(newix) {
    this.ix = newix;
    if (this.ix >= 4) return;
    this.targetlevel = pitchLevelAt(this.levels[this.ix]);
    this.rising = this.targetlevel > this.level;
    this.inc = pitchIncAt(this.rates[this.ix], unit2);
  }
  getPosition() {
    return this.ix;
  }
  /** Current Q24-per-octave level (matches env-sim's pitch curve units). */
  getLevel() {
    return this.level;
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/freqlut.ts
var LG_N_SAMPLES = 10;
var N_SAMPLES = 1 << LG_N_SAMPLES;
var SAMPLE_SHIFT = 24 - LG_N_SAMPLES;
var MAX_LOGFREQ_INT = 20;
var lut = new Int32Array(N_SAMPLES + 1);
function init2(sampleRate3) {
  let y = 2 ** (24 + MAX_LOGFREQ_INT) / sampleRate3;
  const inc = Math.pow(2, 1 / N_SAMPLES);
  for (let i = 0; i < N_SAMPLES + 1; i++) {
    lut[i] = Math.floor(y + 0.5);
    y *= inc;
  }
}
function lookup2(logfreq) {
  const ix = (logfreq & 16777215) >> SAMPLE_SHIFT;
  const y0 = lut[ix];
  const y1 = lut[ix + 1];
  const lowbits = logfreq & (1 << SAMPLE_SHIFT) - 1;
  const y = y0 + sar64((y1 - y0) * lowbits, SAMPLE_SHIFT);
  const hibits = logfreq >> 24;
  return shiftRight32(y, MAX_LOGFREQ_INT - hibits);
}
var Freqlut = { init: init2, lookup: lookup2 };

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/porta.ts
var INSTANT = 1 << 30;
function portaStep(rate, distance, glissando) {
  if (glissando || !Porta.distanceScaled) return rate;
  return rate * ((Math.abs(distance) >>> 22) + 1);
}
var Porta = {
  rates: new Int32Array(128),
  ratesGlissando: new Int32Array(128),
  /**
   * True when the caller must scale the step by the remaining distance
   * (`(|delta| >>> 22) + 1`). Only the hardware tables want this; the msfa
   * tables are constant-rate by construction.
   */
  distanceScaled: false,
  initSr(sampleRate3) {
    if (isHardwareAccurate()) {
      const unit3 = N * EGS_UNIT_Q24 * SLOW_TICK_HZ / sampleRate3;
      for (let i = 0; i < 128; i++) {
        const time = Math.min(99, Math.trunc(i * 99 / 127));
        if (time === 0) {
          this.rates[i] = INSTANT;
          this.ratesGlissando[i] = INSTANT;
          continue;
        }
        const rate = pitchenvRate[99 - time];
        this.rates[i] = Math.trunc(0.5 + rate * unit3);
        this.ratesGlissando[i] = Math.trunc(0.5 + 3 * rate * unit3);
      }
      this.distanceScaled = true;
      return;
    }
    this.distanceScaled = false;
    const step = (1 << 24) / 12;
    const fill = (target, baseSps) => {
      for (let i = 0; i < 128; i++) {
        const spp = baseSps * Math.pow(2, -0.062 * i) / sampleRate3 * N;
        target[i] = Math.trunc(0.5 + step * spp);
      }
    };
    fill(this.rates, 2100);
    fill(this.ratesGlissando, 1300);
  }
};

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

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/cartridge.ts
function initVoice() {
  const v = [
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    99,
    99,
    99,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    99,
    0,
    1,
    0,
    7,
    99,
    99,
    99,
    99,
    50,
    50,
    50,
    50,
    0,
    0,
    1,
    35,
    0,
    0,
    0,
    1,
    0,
    3,
    24,
    73,
    78,
    73,
    84,
    32,
    86,
    79,
    73,
    67,
    69
  ];
  const out = new Uint8Array(156);
  out.set(v);
  out[155] = 63;
  return out;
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

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/amem.ts
var AMEM_SLOT_SIZE = 35;
var DEFAULT_AMEM_BYTES = [
  0,
  0,
  0,
  0,
  4,
  8,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  50,
  0,
  0,
  0,
  50,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0
];
function createDefaultAmem() {
  return new Uint8Array(DEFAULT_AMEM_BYTES);
}
function ctrlRanges(a, off, hasVol, hasBias) {
  return {
    pitch: a[off] & 127,
    amp: a[off + 1] & 127,
    eg: a[off + 2] & 127,
    vol: hasVol ? a[off + 3] & 127 : 0,
    pitchBias: hasBias ? a[off + 3] & 127 : 50
  };
}
var VoiceSupplement = class {
  raw;
  /** Per-op scaling mode (0 normal, 1 fractional), index 0 = OP6 … 5 = OP1. */
  scalingMode;
  /** True when any operator uses fractional key scaling. */
  fksEnabled;
  /** AMS 0–7 per operator (index 0 = OP6 … 5 = OP1). */
  ams;
  /** Random pitch fluctuation depth 0-7 (0 = off … 7 ≈ ±41 cents). */
  randomPitchDepth;
  pitchEgVelSens;
  /** LFO key trigger: false = single (one LFO per part), true = multi (retrigger per note). */
  lfoKeyTrigger;
  pitchEgRange;
  mono;
  unison;
  pitchBendRange;
  pitchBendStep;
  /** 0 normal, 1 low, 2 high, 3 key-on. */
  pitchBendMode;
  portamentoMode;
  /** Portamento step 0-12: 0 = smooth, n = glissando quantized to n semitones. */
  portamentoStep;
  portamentoTime;
  pitchEgScaleRate;
  unisonDetune;
  /** Foot controller 1 doubles as CS1 (front-panel slider); FC1 mod routings bypassed. */
  fc1AsCs1;
  wheel;
  foot;
  breath;
  at;
  foot2;
  midiCtrl;
  constructor(amem = createDefaultAmem()) {
    this.raw = amem;
    const a = amem;
    this.scalingMode = [
      a[0] & 1,
      a[0] >> 1 & 1,
      a[0] >> 2 & 1,
      a[0] >> 3 & 1,
      a[0] >> 4 & 1,
      a[0] >> 5 & 1
    ];
    this.fksEnabled = (a[0] & 63) !== 0;
    this.ams = [
      a[1] & 7,
      a[1] >> 3 & 7,
      a[2] & 7,
      a[2] >> 3 & 7,
      a[3] & 7,
      a[3] >> 3 & 7
    ];
    this.randomPitchDepth = a[4] >> 4 & 7;
    this.pitchEgVelSens = (a[4] & 8) !== 0;
    this.lfoKeyTrigger = (a[4] & 4) !== 0;
    this.pitchEgRange = a[4] & 3;
    this.mono = (a[5] & 1) !== 0;
    this.unison = (a[5] & 2) !== 0;
    this.pitchBendRange = a[5] >> 2 & 15;
    this.pitchBendStep = a[6] & 15;
    this.pitchBendMode = a[6] >> 4 & 3;
    this.portamentoMode = a[7] & 1;
    this.portamentoStep = a[7] >> 1 & 15;
    this.portamentoTime = a[8] & 127;
    this.wheel = ctrlRanges(a, 9, false, false);
    this.foot = ctrlRanges(a, 12, true, false);
    this.breath = ctrlRanges(a, 16, false, true);
    this.at = ctrlRanges(a, 20, false, true);
    this.pitchEgScaleRate = a[24] & 7;
    this.foot2 = ctrlRanges(a, 26, true, false);
    this.midiCtrl = ctrlRanges(a, 30, true, false);
    this.unisonDetune = a[34] & 7;
    this.fc1AsCs1 = (a[34] & 8) !== 0;
  }
  /** Extended AMS sensitivity table index 0–7 for ampmodsenstab lookup. */
  amsIndex(op) {
    return Math.min(7, Math.max(0, this.ams[op]));
  }
};
var extendedAmsTable = [
  0,
  // 0
  2171169,
  // 1  (~depth 33)
  4342338,
  // 2  (= DX7 AMS 1)
  5263440,
  // 3  (~depth 80)
  6250335,
  // 4  (~depth 95)
  7171437,
  // 5  (= DX7 AMS 2)
  11974327,
  // 6 (~depth 182)
  16777216
  // 7 (= DX7 AMS 3)
];

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/dx7note.ts
var FEEDBACK_BITDEPTH = 8;
var coarsemul = [
  -16777216,
  0,
  16777216,
  26591258,
  33554432,
  38955489,
  43368474,
  47099600,
  50331648,
  53182516,
  55732705,
  58039632,
  60145690,
  62083076,
  63876816,
  65546747,
  67108864,
  68576247,
  69959732,
  71268397,
  72509921,
  73690858,
  74816848,
  75892776,
  76922906,
  77910978,
  78860292,
  79773775,
  80654032,
  81503396,
  82323963,
  83117622
];
function logfreqRoundSemi(freq, semis) {
  const base = 50857777;
  const step = Math.trunc((1 << 24) / 12 * semis);
  const rem = ((freq - base) % step + step) % step;
  return freq - rem;
}
var randomPitchCents = [0, 5, 11, 17, 23, 29, 35, 41];
var velocityData = [
  0,
  70,
  86,
  97,
  106,
  114,
  121,
  126,
  132,
  138,
  142,
  148,
  152,
  156,
  160,
  163,
  166,
  170,
  173,
  174,
  178,
  181,
  184,
  186,
  189,
  190,
  194,
  196,
  198,
  200,
  202,
  205,
  206,
  209,
  211,
  214,
  216,
  218,
  220,
  222,
  224,
  225,
  227,
  229,
  230,
  232,
  233,
  235,
  237,
  238,
  240,
  241,
  242,
  243,
  244,
  246,
  246,
  248,
  249,
  250,
  251,
  252,
  253,
  254
];
function scaleVelocity(velocity, sensitivity) {
  if (isHardwareAccurate()) {
    return 15 - velocityAttenuation(velocity, sensitivity) << 4;
  }
  const velValue = velocityData[clamp(velocity, 0, 127) >> 1] - 239;
  return sensitivity * velValue + 7 >> 3 << 4;
}
function scaleRate(midinote, sensitivity) {
  const x = Math.min(31, Math.max(0, Math.trunc(midinote / 3) - 7));
  return sensitivity * x >> 3;
}
var expScaleData = [
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  11,
  14,
  16,
  19,
  23,
  27,
  33,
  39,
  47,
  56,
  66,
  80,
  94,
  110,
  126,
  142,
  158,
  174,
  190,
  206,
  222,
  238,
  250
];
function scaleCurve(group, depth, curve) {
  if (isHardwareAccurate()) return kbdScaleCurve(group, depth, curve);
  let scale;
  if (curve === 0 || curve === 3) {
    scale = group * depth * 329 >> 12;
  } else {
    const rawExp = expScaleData[Math.min(group, expScaleData.length - 1)];
    scale = rawExp * depth * 329 >> 15;
  }
  if (curve < 2) scale = -scale;
  return scale;
}
function scaleLevel(midinote, breakPt, leftDepth, rightDepth, leftCurve, rightCurve) {
  const offset = midinote - breakPt - 17;
  if (offset >= 0) {
    return scaleCurve(Math.trunc((offset + 1) / 3), rightDepth, rightCurve);
  }
  return scaleCurve(Math.trunc(-(offset - 1) / 3), leftDepth, leftCurve);
}
var OUTLEVEL_MAX = 4240;
var OUTLEVEL_MIN = 224;
function operatorOutLevel(patch, off, midinote, velocity) {
  const levelScaling = scaleLevel(
    midinote,
    patch[off + 8],
    patch[off + 9],
    patch[off + 10],
    patch[off + 11],
    patch[off + 12]
  );
  const scaled = clamp(scaleoutlevel(patch[off + 16]) + levelScaling, 0, 127);
  const outlevel = (scaled << 5) + scaleVelocity(velocity, patch[off + 15]);
  return clamp(outlevel, OUTLEVEL_MIN, OUTLEVEL_MAX);
}
var pitchmodsenstab = [0, 10, 20, 33, 55, 92, 153, 255];
var pegRangeShift = [0, 2, 3, 4];
var Dx7Note = class {
  tuningState;
  supplement = null;
  params = [];
  env = [];
  pitchenv = new PitchEnv();
  basepitch = new Int32Array(6);
  // Portamento is a property of the voice, not of each operator: the EGS holds
  // one gliding voice frequency and the OPS adds the per-operator ratio on top.
  // Gliding each operator separately (as msfa does) makes glissando quantise on
  // a different phase per operator, so the ratios drift by up to a semitone
  // mid-glide.
  notePitch = 0;
  portaCur = 0;
  opMode = new Int32Array(6);
  ampmodsens = new Int32Array(6);
  fbBuf = new Int32Array(2);
  algorithm = 0;
  fbShift = 0;
  pitchmoddepth = 0;
  pitchmodsens = 0;
  ampmoddepth = 0;
  // DX7II supplement (AMEM) state, latched at note-on.
  pegShift = 0;
  pegVelScale = 1;
  randPitchOffset = 0;
  initialised = false;
  /** Pitch-bend gate for DX7II bend modes (LOW/HIGH/K.ON); set by the Part. */
  bendGate = true;
  constructor(tuningState) {
    this.tuningState = tuningState;
    for (let op = 0; op < 6; op++) {
      this.params.push(new FmOpParams());
      this.env.push(new Env());
    }
  }
  setTuningState(state) {
    this.tuningState = state;
  }
  setSupplement(sup) {
    this.supplement = sup;
  }
  /** Amp-mod sensitivity depth for one operator: the voice's own 0-3 setting,
   * or the supplement's when that holds a DX7II-only value above 3. */
  ampModSens(op, patch) {
    let ams = patch[op * 21 + 14] & 3;
    if (this.supplement) {
      const ext = this.supplement.amsIndex(op);
      if (ext > 3) ams = ext;
    }
    return extendedAmsTable[ams];
  }
  oscFreq(midinote, mode, coarse, fine, detune) {
    let logfreq;
    if (mode === 0) {
      logfreq = this.tuningState.midinoteToLogfreq(midinote);
      const detuneRatio = 0.0209 * Math.exp(-0.396 * (Math.fround(logfreq) / (1 << 24))) / 7;
      logfreq = Math.trunc(logfreq + detuneRatio * logfreq * (detune - 7));
      logfreq += coarsemul[coarse & 31];
      if (fine) {
        logfreq += Math.floor(24204406323123e-6 * Math.log(1 + 0.01 * fine) + 0.5);
      }
    } else {
      logfreq = 4458616 * ((coarse & 3) * 100 + fine) >> 3;
      logfreq += 13457 * (detune - 7);
    }
    return logfreq | 0;
  }
  /** Latch one operator's oscillator mode, pitch and amp-mod sensitivity. */
  loadOscillator(op, patch, midinote) {
    const off = op * 21;
    const mode = patch[off + 17];
    const freq = this.oscFreq(midinote, mode, patch[off + 18], patch[off + 19], patch[off + 20]);
    this.opMode[op] = mode;
    this.basepitch[op] = freq + (mode === 0 ? this.randPitchOffset : 0);
    this.ampmodsens[op] = this.ampModSens(op, patch);
  }
  init(patch, midinote, velocity, continueEnv = false) {
    this.initialised = true;
    this.bendGate = true;
    const rates = new Int32Array(4);
    const levels = new Int32Array(4);
    const sup = this.supplement;
    this.pegShift = sup ? pegRangeShift[sup.pitchEgRange & 3] : 0;
    this.pegVelScale = sup?.pitchEgVelSens ? Math.max(1, velocity) / 127 : 1;
    const rndCents = randomPitchCents[sup ? sup.randomPitchDepth & 7 : 0];
    this.randPitchOffset = rndCents ? Math.trunc((Math.random() * 2 - 1) * ((1 << 24) / 1200 * rndCents)) : 0;
    for (let op = 0; op < 6; op++) {
      const off = op * 21;
      for (let i = 0; i < 4; i++) {
        rates[i] = patch[off + i];
        levels[i] = patch[off + 4 + i];
      }
      const outlevel = operatorOutLevel(patch, off, midinote, velocity);
      const rateScaling = scaleRate(midinote, patch[off + 13]);
      this.env[op].init(rates, levels, outlevel, rateScaling, continueEnv);
      this.loadOscillator(op, patch, midinote);
    }
    this.notePitch = this.tuningState.midinoteToLogfreq(midinote) + this.randPitchOffset;
    this.portaCur = this.notePitch;
    this.loadPitchEg(patch, midinote, rates, levels, "set");
    this.applyVoiceModParams(patch);
  }
  /** Seed the glide from where the previous note currently is (portamento RETAIN). */
  initPortamento(src) {
    this.portaCur = src.portaCur;
  }
  compute(buf, lfoVal, lfoDelay, ctrls) {
    const senslfo = this.pitchmodsens * (lfoVal - (1 << 23)) | 0;
    const pitchModFactor = Math.min(
      255,
      (this.pitchmoddepth * lfoDelay >>> 24) + ctrls.pitchMod * 2
    );
    let pitchMod = Math.abs(sar64(pitchModFactor * senslfo, 15));
    let peg = this.pitchenv.getsample();
    if (this.pegShift) peg >>= this.pegShift;
    if (this.pegVelScale !== 1) peg = Math.trunc(peg * this.pegVelScale);
    pitchMod = peg + pitchMod * (senslfo < 0 ? -1 : 1);
    const pitchbend = ctrls.values_[kControllerPitch];
    let pb = this.bendGate ? pitchbend - 8192 : 0;
    if (pb !== 0) {
      if (ctrls.values_[kControllerPitchStep] === 0) {
        const range = ctrls.values_[pb >= 0 ? kControllerPitchRangeUp : kControllerPitchRangeDn];
        pb = Math.trunc((pb << 11) * range / 12);
      } else {
        const stp = Math.trunc(12 / ctrls.values_[kControllerPitchStep]);
        pb = Math.trunc(pb * stp / 8191);
        pb = pb * Math.trunc(8191 / stp) << 11;
      }
    }
    const pitchBase = pb + ctrls.masterTune + ctrls.pitchBiasMod | 0;
    pitchMod += pitchBase;
    const FULL = 1 << 24;
    const lfoValAmp = FULL - lfoVal;
    const bias = FULL - (ctrls.egMod + 1 << 17);
    let amdMod = Math.min(FULL, sar64(this.ampmoddepth * lfoDelay, 8) + (ctrls.ampMod << 17));
    amdMod = Math.min(FULL, amdMod + bias) - bias;
    amdMod = Math.min(FULL, sar64(amdMod * lfoValAmp, 24) + bias);
    let portaRate;
    if (ctrls.portamentoEnableCc) {
      portaRate = ctrls.portamentoGlissCc ? Porta.ratesGlissando[ctrls.portamentoCc] : Porta.rates[ctrls.portamentoCc];
    } else {
      portaRate = Porta.rates[0];
    }
    let portaOffset = 0;
    if (this.portaCur !== this.notePitch) {
      const cur = this.portaCur;
      const dst = this.notePitch;
      const glide = ctrls.portamentoGlissCc ? logfreqRoundSemi(cur, Math.max(1, ctrls.portamentoStepCc)) : cur;
      portaOffset = glide - dst;
      const rate = portaStep(portaRate, dst - cur, ctrls.portamentoGlissCc);
      const goingUp = cur < dst;
      const next = cur + (goingUp ? rate : -rate);
      this.portaCur = goingUp ? Math.min(next, dst) : Math.max(next, dst);
    }
    for (let op = 0; op < 6; op++) {
      if (ctrls.opSwitch[op] === "0") {
        this.env[op].getsample();
        this.params[op].levelIn = 0;
      } else {
        const basepitch = this.basepitch[op];
        if (this.opMode[op]) {
          this.params[op].freq = Freqlut.lookup(basepitch + pitchBase);
        } else {
          this.params[op].freq = Freqlut.lookup(basepitch + portaOffset + pitchMod);
        }
        let level = this.env[op].getsample();
        if (this.ampmodsens[op] !== 0) {
          const sensamp = sar64(amdMod * this.ampmodsens[op], 24);
          const pt = Math.min(
            4294967295,
            Math.trunc(Math.exp(Math.fround(sensamp) / 262144 * 0.07 + 12.2))
          );
          const ldiff = Number(BigInt(level) * BigInt(pt) << 4n >> 28n);
          level -= ldiff;
          if (level < 0) level = 0;
        }
        this.params[op].levelIn = level;
      }
    }
    ctrls.core.render(buf, this.params, this.algorithm, this.fbBuf, this.fbShift);
  }
  keyup() {
    for (let op = 0; op < 6; op++) {
      this.env[op].keydown(false);
    }
    this.pitchenv.keydown(false);
  }
  /** TX802 forced damp: ramp all operators quickly to silence (see Env.forceDamp). */
  forceDamp() {
    for (let op = 0; op < 6; op++) {
      this.env[op].forceDamp();
    }
  }
  update(patch, midinote, velocity) {
    const rates = new Int32Array(4);
    const levels = new Int32Array(4);
    for (let op = 0; op < 6; op++) {
      const off = op * 21;
      this.loadOscillator(op, patch, midinote);
      for (let i = 0; i < 4; i++) {
        rates[i] = patch[off + i];
        levels[i] = patch[off + 4 + i];
      }
      const outlevel = operatorOutLevel(patch, off, midinote, velocity);
      const rateScaling = scaleRate(midinote, patch[off + 13]);
      this.env[op].update(rates, levels, outlevel, rateScaling);
    }
    this.notePitch = this.tuningState.midinoteToLogfreq(midinote) + this.randPitchOffset;
    this.loadPitchEg(patch, midinote, rates, levels, "update");
    this.applyVoiceModParams(patch);
  }
  loadPitchEg(patch, midinote, rates, levels, mode) {
    const pegRateAdj = this.supplement?.pitchEgScaleRate ? scaleRate(midinote, this.supplement.pitchEgScaleRate & 7) : 0;
    for (let i = 0; i < 4; i++) {
      rates[i] = Math.min(99, patch[126 + i] + pegRateAdj);
      levels[i] = patch[130 + i];
    }
    if (mode === "set") this.pitchenv.set(rates, levels);
    else this.pitchenv.update(rates, levels);
  }
  applyVoiceModParams(patch) {
    this.algorithm = patch[134];
    const feedback = patch[135];
    this.fbShift = feedback !== 0 ? FEEDBACK_BITDEPTH - feedback : 16;
    this.pitchmoddepth = patch[139] * 165 >> 6;
    this.pitchmodsens = pitchmodsenstab[patch[143] & 7];
    this.ampmoddepth = patch[140] * 165 >> 6;
  }
  peekVoiceStatus(status) {
    for (let i = 0; i < 6; i++) {
      status.amp[i] = Exp2.lookup(this.params[i].levelIn - 14 * (1 << 24));
      status.ampStep[i] = this.env[i].getPosition();
      status.level[i] = this.params[i].levelIn;
    }
    status.pitchStep = this.pitchenv.getPosition();
    status.pitchLevel = this.pitchenv.getLevel();
  }
  transferPhase(src) {
    for (let i = 0; i < 6; i++) {
      this.params[i].phase = src.params[i].phase;
    }
  }
  oscSync() {
    for (let i = 0; i < 6; i++) {
      this.params[i].gainOut = 0;
      this.params[i].phase = 0;
    }
  }
  isPlaying() {
    if (!this.initialised) return false;
    for (let i = 0; i < 6; i++) {
      if (isCarrier(this.algorithm, i) && this.env[i].isActive()) {
        return true;
      }
    }
    return false;
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/microtuning.ts
var MICRO_UNITS_PER_OCTAVE = 1024;

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/tuning.ts
var BASE = 50857777;
var OCTAVE_Q24 = 1 << 24;
var SEMITONE_Q24 = Math.trunc(OCTAVE_Q24 / 12);
var MICRO_UNIT_Q24 = Math.trunc(OCTAVE_Q24 / MICRO_UNITS_PER_OCTAVE);
var TableTuning = class {
  table = new Int32Array(128);
  masterTuneCents = 0;
  rebuildTable() {
    const tuneOffset = Math.trunc(this.masterTuneCents / 100 * SEMITONE_Q24);
    for (let mn = 0; mn < 128; mn++) {
      this.table[mn] = this.untuned(mn) + tuneOffset;
    }
  }
  setMasterTuneCents(cents) {
    this.masterTuneCents = cents;
    this.rebuildTable();
  }
  midinoteToLogfreq(midinote) {
    const clamped = Math.max(0, Math.min(127, midinote));
    const lo = Math.floor(clamped);
    const hi = Math.min(127, lo + 1);
    const frac = clamped - lo;
    if (frac === 0) return this.table[lo];
    return Math.trunc(this.table[lo] * (1 - frac) + this.table[hi] * frac);
  }
  isStandardTuning() {
    return this.masterTuneCents === 0;
  }
};
var StandardTuning = class extends TableTuning {
  constructor() {
    super();
    this.rebuildTable();
  }
  untuned(mn) {
    return BASE + SEMITONE_Q24 * mn;
  }
};
function createStandardTuning() {
  return new StandardTuning();
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/part.ts
var MAX_ACTIVE_NOTES = 32;
var EngineType = { Modern: 0, MarkI: 1, Opl: 2 };
var Part = class {
  tuningState = createStandardTuning();
  controllers = new Controllers();
  lfo = new Lfo();
  engines;
  voices = [];
  data = initVoice();
  supplement = new VoiceSupplement(createDefaultAmem());
  monoMode = false;
  currentNote = 0;
  nextKeydownSeq = 0;
  lastActiveVoice = 0;
  sustain = false;
  hold2 = false;
  /** Performance-level transpose (semitones) added to engine pitch only; does
   * not affect note-on/off matching. Set by SynthRack from the part's noteShift. */
  extraTranspose = 0;
  /** Performance-level detune in cents (−7..+7). Set by SynthRack from PartConfig.detune. */
  extraDetune = 0;
  /** TX802 EG Forced Damp. ON (default): a stolen voice restarts its envelope
   * from 0 (entire attack reproduced). OFF: the new note continues from the
   * stolen note's current envelope level. Set by SynthRack from PartConfig. */
  forcedDamp = true;
  lastLfoValue = 0;
  lastLfoDelay = 0;
  // Increments each time the LFO is (re)triggered, so the UI can restart its
  // LFO position sweep at the exact note-on that restarted the LFO.
  lfoRestartSeq = 0;
  peekStatus = {
    amp: [0, 0, 0, 0, 0, 0],
    ampStep: [0, 0, 0, 0, 0, 0],
    level: [0, 0, 0, 0, 0, 0],
    pitchStep: 0,
    pitchLevel: 0
  };
  // See getStatus: reused so the audio thread does not allocate to report state.
  status = {
    amps: [0, 0, 0, 0, 0, 0],
    steps: [4, 4, 4, 4, 4, 4],
    levels: [0, 0, 0, 0, 0, 0],
    pitchStep: 4,
    pitchLevel: 0,
    lfo: 0,
    lfoRestart: 0
  };
  extraBuf = new Float32Array(N);
  extraBufSize = 0;
  audiobuf = new Int32Array(N);
  sumbuf = new Float32Array(N);
  constructor() {
    const modern = new FmCore();
    const mki = new EngineMkI();
    const opl = new EngineOpl();
    this.engines = [modern, mki, opl];
    this.controllers.core = mki;
    for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
      this.voices.push({
        dx7Note: new Dx7Note(this.tuningState),
        midiNote: -1,
        velocity: 0,
        channel: 1,
        keydown: false,
        sustained: false,
        sostenuto: false,
        hold2: false,
        live: false,
        keydownSeq: -1,
        damping: false
      });
    }
    this.controllers.values_[kControllerPitch] = 8192;
    this.controllers.values_[kControllerPitchRangeUp] = 3;
    this.controllers.values_[kControllerPitchRangeDn] = 3;
    this.controllers.values_[kControllerPitchStep] = 0;
    this.controllers.masterTune = 0;
    this.controllers.wheel.pitchRange = 99;
    this.controllers.at.ampRange = 99;
    this.controllers.refresh();
    this.lfo.reset(this.data.subarray(G.lfoSpeed));
  }
  setEngineType(type) {
    this.controllers.core = this.engines[type] ?? this.engines[EngineType.MarkI];
  }
  loadVoice(patch) {
    this.loadVoiceData(patch);
  }
  /** Load VMEM + AMEM together (DX7II bank slot). */
  loadVoiceSlot(vmem, amem) {
    this.loadVoiceData(vmem, amem);
  }
  loadVoiceData(vmem, amem) {
    this.clearActiveVoices();
    this.data.set(vmem.subarray(0, 156));
    if (amem) this.supplement = new VoiceSupplement(amem);
    this.monoMode = this.supplement.mono;
    this.applySupplementToControllers();
    this.refreshVoices();
  }
  getSupplementData() {
    return this.supplement.raw.slice();
  }
  /** Edit one byte of the 35-byte AMEM supplement and re-apply it. */
  setSupplementParam(offset, value) {
    if (offset < 0 || offset >= AMEM_SLOT_SIZE) return;
    if (this.supplement.raw[offset] === value) return;
    const raw = createDefaultAmem();
    raw.set(this.supplement.raw.subarray(0, AMEM_SLOT_SIZE));
    raw[offset] = value & 127;
    this.supplement = new VoiceSupplement(raw);
    this.monoMode = this.supplement.mono;
    this.applySupplementToControllers();
    this.refreshVoices();
  }
  applySupplementToControllers() {
    applySupplementToControllers(this.supplement, this.controllers);
    for (const v of this.voices) {
      v.dx7Note.setSupplement(this.supplement);
    }
  }
  /** Retunes in place: the voices already share this part's tuning table. */
  setMasterTuneCents(cents) {
    this.tuningState.setMasterTuneCents(cents);
  }
  /** Swap the whole tuning table (standard or a micro-tuning). */
  setTuning(state) {
    this.tuningState = state;
    for (const v of this.voices) {
      v.dx7Note.setTuningState(state);
    }
  }
  setVoiceParam(offset, value) {
    if (offset < 0 || offset > 155) return;
    if (this.data[offset] === value) return;
    this.data[offset] = value;
    this.refreshVoices();
    if (offset === G.lfoDelay) this.lfo.restartDelay();
  }
  getVoiceData() {
    return this.data.slice();
  }
  /** Silence all active voices before a full program/voice swap (matches desktop Dexed). */
  clearActiveVoices() {
    for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
      const v = this.voices[i];
      if (!v.live) continue;
      v.keydown = false;
      v.sustained = false;
      v.sostenuto = false;
      v.hold2 = false;
      v.damping = false;
      v.dx7Note.keyup();
      v.live = false;
      v.midiNote = -1;
    }
  }
  refreshVoices() {
    this.controllers.opSwitch = Array.from(
      { length: 6 },
      (_, op) => this.data[G.opEnable] & 1 << op ? "1" : "0"
    ).join("");
    for (const v of this.voices) {
      if (v.live) v.dx7Note.update(this.data, this.enginePitch(v.midiNote), v.velocity);
    }
    this.lfo.reset(this.data.subarray(G.lfoSpeed));
  }
  // ==== MIDI handling ====
  chooseNote(pitch) {
    let bestNote = this.currentNote;
    let bestScore = -1;
    let note = this.currentNote;
    for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
      let score = 0;
      if (!this.voices[note].dx7Note.isPlaying()) score += 4;
      if (!this.voices[note].keydown) score += 2;
      if (this.voices[note].midiNote === pitch) score += 1;
      if (score > bestScore || score === bestScore && this.voices[note].keydownSeq < this.voices[bestNote].keydownSeq) {
        bestNote = note;
        bestScore = score;
      }
      note = (note + 1) % MAX_ACTIVE_NOTES;
    }
    return bestNote;
  }
  transpositionShift() {
    return this.data[G.transpose] - 24 + this.extraTranspose;
  }
  enginePitch(midiNote) {
    return midiNote + this.transpositionShift() + this.extraDetune / 100;
  }
  noteOn(pitch, velocity, channel = 1) {
    if (velocity === 0) {
      this.noteOff(pitch, channel);
      return;
    }
    if (this.monoMode) {
      for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
        if (this.voices[i].keydown) {
          this.voices[i].keydown = false;
          this.voices[i].dx7Note.keyup();
        }
      }
    }
    if (this.hold2 && !this.anyKeyDown()) {
      for (const v of this.voices) {
        if (!v.hold2) continue;
        v.hold2 = false;
        this.maybeRelease(v);
      }
    }
    if (this.supplement.lfoKeyTrigger || !this.anyKeyDown()) {
      this.lfo.keydown();
      this.lfoRestartSeq++;
    }
    if (this.supplement.unison) {
      const spreadCents = (this.supplement.unisonDetune + 1) * 5;
      for (const k of [-1.5, -0.5, 0.5, 1.5]) {
        this.triggerVoice(pitch, velocity, channel, k * spreadCents);
      }
    } else {
      this.triggerVoice(pitch, velocity, channel, 0);
    }
  }
  triggerVoice(pitch, velocity, channel, detuneCents) {
    const note = this.chooseNote(pitch);
    this.currentNote = (note + 1) % MAX_ACTIVE_NOTES;
    const v = this.voices[note];
    v.channel = channel;
    v.midiNote = pitch;
    v.velocity = velocity;
    v.sustained = this.sustain;
    v.sostenuto = false;
    v.hold2 = false;
    v.keydown = true;
    v.damping = false;
    v.keydownSeq = this.nextKeydownSeq++;
    const voiceSteal = v.dx7Note.isPlaying();
    const continueEnv = voiceSteal && !this.forcedDamp;
    v.dx7Note.setSupplement(this.supplement);
    v.dx7Note.init(this.data, this.enginePitch(pitch) + detuneCents / 100, velocity, continueEnv);
    if (this.data[G.oscKeySync] && !voiceSteal) {
      v.dx7Note.oscSync();
    }
    if (this.voices[this.lastActiveVoice].midiNote !== -1 && this.controllers.portamentoEnableCc && this.controllers.portamentoCc > 0) {
      v.dx7Note.initPortamento(this.voices[this.lastActiveVoice].dx7Note);
    }
    if (!this.data[G.oscKeySync]) {
      for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
        if (i !== note && this.voices[i].dx7Note.isPlaying() && this.voices[i].midiNote === pitch) {
          v.dx7Note.transferPhase(this.voices[i].dx7Note);
          break;
        }
      }
    }
    v.live = true;
    this.lastActiveVoice = note;
  }
  noteOff(pitch, channel = 1) {
    let released = false;
    for (let note = 0; note < MAX_ACTIVE_NOTES; note++) {
      const v = this.voices[note];
      if (v.midiNote === pitch && v.keydown && v.channel === channel) {
        this.keyUp(v);
        released = true;
      }
    }
    if (released) return;
    for (let note = 0; note < MAX_ACTIVE_NOTES; note++) {
      const v = this.voices[note];
      if (v.midiNote === pitch && v.keydown) this.keyUp(v);
    }
  }
  anyKeyDown() {
    for (const v of this.voices) if (v.keydown) return true;
    return false;
  }
  keyUp(v) {
    v.keydown = false;
    if (this.sustain) v.sustained = true;
    if (this.hold2) v.hold2 = true;
    this.maybeRelease(v);
  }
  /** Let a voice go once no pedal is still holding it. */
  maybeRelease(v) {
    if (!v.keydown && !v.sustained && !v.sostenuto && !v.hold2) v.dx7Note.keyup();
  }
  controlChange(ctrl, value) {
    switch (ctrl) {
      case 1:
        this.controllers.modwheelCc = value;
        this.controllers.refresh();
        break;
      case 2:
        this.controllers.breathCc = value;
        this.controllers.refresh();
        break;
      case 4:
        this.controllers.footCc = value;
        this.controllers.refresh();
        break;
      case 5:
        this.controllers.portamentoCc = value;
        break;
      case 11:
        this.controllers.foot2Cc = value;
        this.controllers.foot2Seen = true;
        this.controllers.refresh();
        break;
      case 13:
        this.controllers.midiCsCc = value;
        this.controllers.midiCsSeen = true;
        this.controllers.refresh();
        break;
      case 64:
        this.setSustain(value > 63);
        break;
      case 65:
        this.controllers.portamentoEnableCc = value >= 64;
        break;
      case 66:
        this.setSostenuto(value > 63);
        break;
      case 69:
        this.setHold2(value > 63);
        break;
      case 120:
      case 123:
        this.panic();
        break;
    }
  }
  setMonoMode(on) {
    this.monoMode = on;
  }
  setSustain(on) {
    this.sustain = on;
    if (on) return;
    for (const v of this.voices) {
      if (!v.sustained) continue;
      v.sustained = false;
      this.maybeRelease(v);
    }
  }
  /** Sostenuto captures the keys that are down right now and holds only those. */
  setSostenuto(on) {
    for (const v of this.voices) {
      if (on) {
        if (v.live && v.keydown) v.sostenuto = true;
      } else if (v.sostenuto) {
        v.sostenuto = false;
        this.maybeRelease(v);
      }
    }
  }
  setHold2(on) {
    this.hold2 = on;
    if (on) return;
    for (const v of this.voices) {
      if (!v.hold2) continue;
      v.hold2 = false;
      this.maybeRelease(v);
    }
  }
  aftertouch(value) {
    this.controllers.aftertouchCc = value;
    this.controllers.refresh();
  }
  pitchBend(value14) {
    this.controllers.values_[kControllerPitch] = value14 & 16383;
  }
  panic() {
    for (let i = 0; i < MAX_ACTIVE_NOTES; i++) {
      this.voices[i].midiNote = -1;
      this.voices[i].keydown = false;
      this.voices[i].sustained = false;
      this.voices[i].sostenuto = false;
      this.voices[i].hold2 = false;
      this.voices[i].damping = false;
      this.voices[i].live = false;
      this.voices[i].dx7Note.keyup();
      this.voices[i].dx7Note.oscSync();
    }
  }
  // ==== Shared-budget voice stealing (used by SynthRack) ====
  /** Number of voices currently producing sound and counting toward the
   * polyphony budget. Voices in a forced-damp fade are excluded - they are on
   * their way out and must not cause further steals. */
  activeVoiceCount() {
    let n = 0;
    for (const v of this.voices) if (v.live && !v.damping && v.dx7Note.isPlaying()) n++;
    return n;
  }
  /** This part's best steal victim: a released (key-up) voice if there is one,
   * else a held one, and the oldest within either class. */
  stealVoice() {
    let best = null;
    for (const v of this.voices) {
      if (!v.live || v.damping || !v.dx7Note.isPlaying()) continue;
      if (!best || !v.keydown && best.keydown || v.keydown === best.keydown && v.keydownSeq < best.keydownSeq) {
        best = v;
      }
    }
    return best;
  }
  /** Describes this part's steal candidate so SynthRack can rank the parts
   * against each other. Returns {seq, released} or null. */
  stealCandidate() {
    const v = this.stealVoice();
    return v ? { seq: v.keydownSeq, released: !v.keydown } : null;
  }
  /** Free the steal candidate for a cross-part steal. Starts a short
   * forced-damp fade (click-free) rather than an instant cut; the slot is
   * reclaimed by the render-loop reaper once the fade completes. */
  killOldest() {
    const v = this.stealVoice();
    if (!v) return;
    v.keydown = false;
    v.damping = true;
    v.dx7Note.forceDamp();
  }
  // ==== Status ====
  /**
   * Current envelope/LFO state for the meters. Called from the audio thread, so
   * it fills and returns a reused object instead of allocating. Callers must read
   * the result before the next render; hold a copy if you need a snapshot.
   */
  getStatus() {
    let voice = this.voices[this.lastActiveVoice].live ? this.voices[this.lastActiveVoice] : null;
    if (!voice) {
      for (const v of this.voices) {
        if (v.live) {
          voice = v;
          break;
        }
      }
    }
    const { amps, steps, levels } = this.status;
    if (voice) {
      voice.dx7Note.peekVoiceStatus(this.peekStatus);
      for (let op = 0; op < 6; op++) {
        const a = this.peekStatus.amp[op];
        amps[op] = a > 1024 ? Math.min(1, (Math.log2(a) - 10) / 16) : 0;
        steps[op] = this.peekStatus.ampStep[op];
        levels[op] = this.peekStatus.level[op];
      }
      this.status.pitchStep = this.peekStatus.pitchStep;
      this.status.pitchLevel = this.peekStatus.pitchLevel;
    } else {
      for (let op = 0; op < 6; op++) {
        amps[op] = 0;
        steps[op] = 4;
        levels[op] = 0;
      }
      this.status.pitchStep = 4;
      this.status.pitchLevel = 0;
    }
    const ramp = this.lastLfoDelay / (1 << 24);
    this.status.lfo = 0.5 + (this.lastLfoValue / (1 << 24) - 0.5) * ramp;
    this.status.lfoRestart = this.lfoRestartSeq;
    return this.status;
  }
  /**
   * DX7II pitch bend modes (AMEM PBM): gate which live voices respond to the
   * bend wheel. NORMAL = all; LOW/HIGH = lowest/highest held note only;
   * K.ON = physically held keys only (not footswitch-sustained sound).
   */
  updateBendGates() {
    const mode = this.supplement.pitchBendMode;
    if (mode === 0) {
      for (const v of this.voices) v.dx7Note.bendGate = true;
      return;
    }
    if (mode === 3) {
      for (const v of this.voices) v.dx7Note.bendGate = v.keydown;
      return;
    }
    let extreme = -1;
    for (const v of this.voices) {
      if (!v.live || !v.keydown || v.midiNote < 0) continue;
      if (extreme === -1 || (mode === 1 ? v.midiNote < extreme : v.midiNote > extreme)) {
        extreme = v.midiNote;
      }
    }
    for (const v of this.voices) {
      v.dx7Note.bendGate = v.keydown && v.midiNote === extreme;
    }
  }
  // ==== Render (mono, no FX) ====
  /** Render `numSamples` mono samples into `channelData` (overwrites). */
  render(channelData, numSamples) {
    this.updateBendGates();
    let i = 0;
    for (i = 0; i < numSamples && i < this.extraBufSize; i++) {
      channelData[i] = this.extraBuf[i];
    }
    if (this.extraBufSize > numSamples) {
      for (let j = 0; j < this.extraBufSize - numSamples; j++) {
        this.extraBuf[j] = this.extraBuf[j + numSamples];
      }
      this.extraBufSize -= numSamples;
    } else {
      for (; i < numSamples; i += N) {
        const audiobuf = this.audiobuf;
        const sumbuf = this.sumbuf;
        audiobuf.fill(0);
        sumbuf.fill(0);
        const lfovalue = this.lfo.getsample();
        const lfodelay = this.lfo.getdelay();
        this.lastLfoValue = lfovalue;
        this.lastLfoDelay = lfodelay;
        for (let note = 0; note < MAX_ACTIVE_NOTES; note++) {
          const v = this.voices[note];
          if (v.live) {
            if (v.damping && !v.dx7Note.isPlaying()) {
              v.live = false;
              v.damping = false;
              v.midiNote = -1;
              continue;
            }
            v.dx7Note.compute(audiobuf, lfovalue, lfodelay, this.controllers);
            for (let j = 0; j < N; j++) {
              const val = audiobuf[j] >> 4;
              const clipVal = val < -(1 << 24) ? 32768 : val >= 1 << 24 ? 32767 : val >> 9;
              sumbuf[j] += clipVal / 32768;
              audiobuf[j] = 0;
            }
          }
        }
        const vol = this.controllers.volMod;
        if (vol !== 1) {
          for (let j = 0; j < N; j++) sumbuf[j] *= vol;
        }
        const jmax = numSamples - i;
        for (let j = 0; j < N; j++) {
          if (j < jmax) {
            channelData[i + j] = sumbuf[j];
          } else {
            this.extraBuf[j - jmax] = sumbuf[j];
          }
        }
      }
      this.extraBufSize = i - numSamples;
    }
  }
};

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/approx.ts
var HALF_PI = Math.PI / 2;

// ../../tmp/dx7-texed/texed-ts/packages/dx7-engine/src/synth-unit.ts
var tablesInited = false;
function initTablesOnce() {
  if (tablesInited) return;
  Exp2.init();
  Sin.init();
  tablesInited = true;
}
var lastSampleRate = 44100;
function initSynthTables(sampleRate3) {
  initTablesOnce();
  lastSampleRate = sampleRate3;
  Freqlut.init(sampleRate3);
  Lfo.init(sampleRate3);
  PitchEnv.init(sampleRate3);
  Env.initSr(sampleRate3);
  Porta.initSr(sampleRate3);
}

// ../../tmp/dx7-texed/texed-ts/packages/dx7-format/src/supplement.ts
var CTRL_OFFSETS = {
  wheel: 9,
  foot: 12,
  breath: 16,
  at: 20,
  foot2: 26,
  midiCtrl: 30
};

// src/processor.js
initSynthTables(sampleRate);
var Dx7VoiceProcessor = class extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "aftertouch", defaultValue: 0, minValue: 0, maxValue: 1 }];
  }
  constructor({ processorOptions }) {
    super();
    const { voice, pitch, velocity, startFrame, releaseFrame, aftertouchPitch } = processorOptions;
    this.part = new Part();
    this.part.loadVoice(voice);
    if (aftertouchPitch !== void 0) {
      this.part.setSupplementParam(CTRL_OFFSETS.at, aftertouchPitch);
      this.part.setSupplementParam(CTRL_OFFSETS.at + 1, 0);
    }
    this.pressure = 0;
    this.pitch = pitch;
    this.velocity = velocity;
    this.startFrame = startFrame;
    this.releaseFrame = releaseFrame;
    this.tailLimit = releaseFrame + 30 * sampleRate;
    this.fadeFrames = Math.ceil(sampleRate * 0.01);
    this.stopFrame = Infinity;
    this.block = new Float32Array(N);
    this.position = N;
    this.started = false;
    this.released = false;
    this.port.onmessage = ({ data: frame }) => {
      this.stopFrame = Math.min(this.stopFrame, frame);
    };
  }
  finish() {
    this.port.postMessage("ended");
    this.port.close();
    return false;
  }
  process(_inputs, outputs, { aftertouch }) {
    const output = outputs[0][0];
    const first = Math.max(0, this.startFrame - currentFrame);
    const endFrame = Math.min(this.stopFrame, this.tailLimit);
    if (endFrame <= currentFrame) return this.finish();
    for (let i = first; i < output.length; i++) {
      const frame = currentFrame + i;
      if (frame >= endFrame) return this.finish();
      if (!this.started) {
        this.started = true;
        this.part.noteOn(this.pitch, this.velocity);
      }
      if (this.position === N) {
        if (this.released && this.part.activeVoiceCount() === 0) return this.finish();
        if (!this.released && frame >= this.releaseFrame) {
          this.part.noteOff(this.pitch);
          this.released = true;
        }
        const pressure = Math.round(aftertouch[aftertouch.length === 1 ? 0 : i] * 127);
        if (pressure !== this.pressure) {
          this.part.aftertouch(pressure);
          this.pressure = pressure;
        }
        this.part.render(this.block, N);
        this.position = 0;
      }
      const fade = Math.min(1, (endFrame - frame) / this.fadeFrames);
      output[i] = this.block[this.position++] * fade;
    }
    return true;
  }
};
registerProcessor("dx7-performance-voice", Dx7VoiceProcessor);
