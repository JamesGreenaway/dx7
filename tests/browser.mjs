import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.DX7_TEST_URL ?? 'http://localhost:3000';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage();
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('404 (Not Found)')) {
      failures.push(message.text());
    }
  });
  await page.goto(base);
  const report = await page.evaluate(async () => {
    const host = await import('/vendor/index.mjs');
    const { createDx7Library } = await import('/dx7/index.js');
    const library = createDx7Library(host);
    const rate = 48000;
    const first = { note: 'a4', s: 'dx7_soft_keys', gain: 0.45 };
    const second = { note: 'e5', s: 'dx7_glass_bell', gain: 0.35 };
    const start = 4321;
    const later = start + 4703;
    const length = 8449;

    async function render(schedule, sampleRate = rate) {
      const context = new OfflineAudioContext(2, sampleRate, sampleRate);
      host.setAudioContext(context);
      host.setSuperdoughAudioController(null);
      host.resetGlobalEffects();
      await host.initAudio();
      await library.prepare();
      if (!host.getSound(first.s)) {
        await library.load('/fixtures/soft-keys.syx');
        await library.load('/fixtures/glass-bell.syx');
        await library.load('/fixtures/press-keys.syx', { aftertouchPitch: 99 });
      }
      await schedule(sampleRate);
      return context.startRendering();
    }

    const trigger = (value, onset = start, duration = length, sr = rate) =>
      host.superdough({ ...value }, onset / sr, duration / sr);
    const dry = (await render(() => trigger(first))).getChannelData(0);
    const shifted = (await render(() => trigger(first, later))).getChannelData(0);
    const bell = (await render(() => trigger(second, later))).getChannelData(0);
    const sameNote = (await render(() => trigger(first, later, length + 3100))).getChannelData(0);
    const overlap = (await render(() => Promise.all([
      trigger(first),
      trigger(first, later, length + 3100),
    ]))).getChannelData(0);
    const stacked = (await render(() => Promise.all([
      trigger(first),
      trigger(second, later),
    ]))).getChannelData(0);
    const filtered = (await render(() => trigger({ ...first, cutoff: 120 }))).getChannelData(0);
    const panned = await render(() => trigger({ ...first, pan: 1 }));
    const wet = (await render(() => trigger({ ...first, dry: 0, room: 0.7, roomlp: 0 }))).getChannelData(0);
    const long = (await render(() => trigger(first, start, length + 8000))).getChannelData(0);
    const alternateRate = (await render((sr) => trigger(first, start, length, sr), 44100)).getChannelData(0);

    const pattern = host.stack(
      host.note(host.mini('c3 eb3 g3 bb3')).s(first.s)
        .lpf(host.sine.range(400, 4000).slow(8)).pan(host.sine.slow(16)).room(0.4),
      host.note(host.mini('[e5,g5] ~ b5 ~')).s(second.s).gain(0.35),
    );
    const haps = pattern.queryArc(0, 1).filter((hap) => hap.hasOnset());
    const sequence = (await render(() => Promise.all(haps.map((hap) => (
      host.webaudioOutput(hap, start / rate + 0.5 * Number(hap.whole.begin), 2)
    ))))).getChannelData(0);

    host.registerControl('dx7aftertouch');
    host.registerControl('dx7aftertouchend');
    const heldNote = host.note('a4').s('dx7_press_keys').dx7aftertouch(0);
    const held = async (pattern) => {
      const [hap] = pattern.queryArc(0, 1);
      return (await render(() => host.webaudioOutput(hap, start / rate, 1.5))).getChannelData(0);
    };
    const steady = await held(heldNote);
    const expressive = await held(heldNote.dx7aftertouchend(1));
    const periodSpread = (channel, begin, end) => {
      const periods = [];
      let previous;
      for (let i = begin; i < end; i++) {
        if (channel[i - 1] > 0 || channel[i] <= 0) continue;
        if (previous !== undefined) periods.push(i - previous);
        previous = i;
      }
      return Math.max(...periods) - Math.min(...periods);
    };

    const rms = (channel, begin, end) => Math.sqrt(
      channel.subarray(begin, end).reduce((sum, value) => sum + value * value, 0) / (end - begin),
    );
    const difference = (from, to, calculate) => {
      let peak = 0;
      for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(calculate(i)));
      return peak;
    };
    const estimatePitch = (channel, sr) => {
      let crossings = 0;
      for (let i = start + 1001; i <= start + 8000; i++) {
        if (channel[i - 1] <= 0 && channel[i] > 0) crossings++;
      }
      return crossings * sr / 7000;
    };
    return {
      before: rms(dry, 0, start),
      dry: rms(dry, start + 200, start + length),
      onsetShiftError: difference(start, start + length, (i) => dry[i] - shifted[i + later - start]),
      release: rms(dry, start + length + 64, start + length + 600),
      late: rms(dry, 39000, 47000),
      firstReleaseDifference: dry.findIndex((sample, i) => Math.abs(sample - long[i]) > 1e-6),
      expectedReleaseFrame: start + Math.ceil(length / 64) * 64,
      bell: rms(bell, later + 200, later + length),
      mixError: difference(later, later + length, (i) => stacked[i] - dry[i] - bell[i]),
      repeatedError: difference(later, later + length + 3000, (i) => overlap[i] - dry[i] - sameNote[i]),
      filtered: rms(filtered, start + 200, start + length),
      panLeft: rms(panned.getChannelData(0), start + 200, start + length),
      panRight: rms(panned.getChannelData(1), start + 200, start + length),
      wetTail: rms(wet, start + length + 7000, start + length + 13000),
      pitch48k: estimatePitch(dry, rate),
      pitch44k: estimatePitch(alternateRate, 44100),
      haps: haps.length,
      sequence: rms(sequence, start + 200, 28000),
      pressureOnsetError: difference(start, start + 64, (i) => steady[i] - expressive[i]),
      steadyPeriodSpread: periodSpread(steady, 22000, 32000),
      expressivePeriodSpread: periodSpread(expressive, 22000, 32000),
      pressureHeldRms: rms(expressive, 22000, 32000),
    };
  });
  console.log(JSON.stringify(report, null, 2));
  assert.equal(report.before, 0);
  assert.ok(report.dry > 0.002);
  assert.ok(report.onsetShiftError < 1e-6);
  assert.ok(report.release > 1e-5 && report.late < report.release * 0.01);
  assert.ok(report.firstReleaseDifference >= report.expectedReleaseFrame);
  assert.ok(report.firstReleaseDifference < report.expectedReleaseFrame + 16);
  assert.ok(report.bell > 0.002 && report.mixError < 1e-6);
  assert.ok(report.repeatedError < 1e-6);
  assert.ok(report.filtered < report.dry * 0.4);
  assert.ok(report.panLeft < 1e-6 && Math.abs(report.panRight - report.dry) < 1e-6);
  assert.ok(report.wetTail > 1e-5);
  for (const pitch of [report.pitch44k, report.pitch48k]) {
    assert.ok(Math.abs(pitch - 440) < 8);
  }
  assert.equal(report.haps, 7);
  assert.ok(report.sequence > 0.005);
  assert.equal(report.pressureOnsetError, 0);
  assert.ok(report.steadyPeriodSpread <= 2);
  assert.ok(report.expressivePeriodSpread > report.steadyPeriodSpread + 2);
  assert.ok(report.pressureHeldRms > 0.002);

  await page.reload();
  await page.getByRole('button', { name: 'Play demo pattern' }).click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Playing');
  await page.evaluate(async () => {
    const host = await import('/vendor/index.mjs');
    const analyser = host.getAudioContext().createAnalyser();
    host.getSuperdoughAudioController().output.destinationGain.connect(analyser);
    window.demoAnalyser = analyser;
  });
  await page.waitForFunction(() => {
    const waveform = new Float32Array(window.demoAnalyser.fftSize);
    window.demoAnalyser.getFloatTimeDomainData(waveform);
    return waveform.some((sample) => Math.abs(sample) > 0.001);
  });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  assert.equal(await page.locator('#status').textContent(), 'Stopped');
  await page.locator('#patch').setInputFiles('fixtures/soft-keys.syx');
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Loaded 1 voices');
  assert.ok((await page.locator('#sounds').textContent()).includes('dx7_soft_keys_soft_keys'));
  assert.deepEqual(failures, []);
  console.log('Chromium audio and demo checks passed');
} finally {
  await browser.close();
}
