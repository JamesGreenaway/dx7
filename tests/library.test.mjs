import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createDx7Library, parseDx7 } from '../public/dx7/index.js';

const single = await readFile(new URL('../fixtures/soft-keys.syx', import.meta.url));
const bell = await readFile(new URL('../fixtures/glass-bell.syx', import.meta.url));

function bank() {
  const result = new Uint8Array(4104);
  result.set([0xf0, 0x43, 0x0e, 9, 32, 0]);
  for (let slot = 0; slot < 32; slot++) {
    result.set(new TextEncoder().encode(`Sound ${String(slot + 1).padStart(2, '0')}`), 6 + slot * 128 + 118);
  }
  const sum = result.subarray(6, 4102).reduce((a, b) => a + b, 0);
  result.set([-sum & 127, 0xf7], 4102);
  return result;
}

test('reads single and bank data with original frame bytes intact', () => {
  const input = Uint8Array.from([...single, ...bank()]);
  const parsed = parseDx7(input);
  assert.deepEqual(parsed.bytes, input);
  assert.equal(parsed.patches.length, 33);
  assert.equal(parsed.patches[0].name, 'Soft Keys ');
  assert.equal(parsed.patches[1].name, 'Sound 01  ');
  assert.equal(parsed.patches[32].name, 'Sound 32  ');
  assert.equal(parsed.patches[32].slot, 31);
  assert.equal(parsed.patches[32].frameOffset, 163);
  assert.equal(parsed.patches[0].voice[155], 63);
});

test('rejects checksum errors, malformed envelopes, unsupported types and stray bytes', () => {
  const changed = (index, byte) => Uint8Array.from(single, (value, i) => i === index ? byte : value);
  assert.throws(() => parseDx7(changed(7, single[7] ^ 1)), /checksum/);
  assert.throws(() => parseDx7(changed(2, 0x10)), /header/);
  assert.throws(() => parseDx7(changed(3, 0x02)), /Unsupported/);
  assert.throws(() => parseDx7(changed(5, 0)), /length/);
  assert.throws(() => parseDx7(changed(7, 0xff)), /data bytes/);
  assert.throws(() => parseDx7(single.subarray(0, -1)), /length/);
  assert.throws(() => parseDx7(Uint8Array.from([...single, 0])), /unexpected data/);
});

test('coalesces library reads and rejects a collision before registering any entry', async () => {
  const sounds = new Map();
  let moduleLoads = 0;
  let reads = 0;
  const context = { audioWorklet: { addModule: async () => { moduleLoads++; } } };
  const file = { arrayBuffer: async () => {
    reads++;
    return Uint8Array.from([...bell, ...single]).buffer;
  } };
  const library = createDx7Library({
    getAudioContext: () => context,
    getSound: (name) => sounds.get(name),
    registerSound: (name, trigger, data) => sounds.set(name, { trigger, data }),
  });
  const [first, second] = await Promise.all([
    library.load(file, { prefix: 'One' }),
    library.load(file, { prefix: 'Two', aliases: { 1: 'alias' } }),
  ]);
  assert.equal(first[0].key, 'one_glass_bell');
  assert.equal(second[1].key, 'two_alias');
  assert.equal(second[1].name, 'Soft Keys ');
  assert.equal(moduleLoads, 1);
  assert.equal(reads, 1);
  await assert.rejects(library.load(file, { prefix: 'One', aliases: { 0: 'other' } }), /Duplicate/);
  assert.equal(sounds.has('one_other'), false);
});
