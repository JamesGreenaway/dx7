import * as host from './vendor/index.mjs';
import { createDx7Library } from './dx7/index.js';

const pattern = `stack(
  note("c3 eb3 g3 bb3").s("dx7_soft_keys")
    .lpf(sine.range(400, 4000).slow(8)).pan(sine.slow(16)).room(0.4),
  note("<[c5, g5] [eb5, bb5]> ~ g5 ~").s("dx7_glass_bell")
    .gain(0.35).room(0.25)
)`;

const play = document.querySelector('#play');
const stop = document.querySelector('#stop');
const status = document.querySelector('#status');
const sounds = document.querySelector('#sounds');
document.querySelector('#pattern').textContent = pattern;

let replReady;
let audioContext;
const dx7 = createDx7Library(host);

async function startAudio() {
  if (!audioContext) {
    audioContext = new AudioContext();
    replReady = (async () => {
      await host.initStrudel({ audioContext });
      await host.initAudio();
      for (const file of ['soft-keys', 'glass-bell']) {
        showSounds(await dx7.load(`./fixtures/${file}.syx`));
      }
    })();
  }
  await audioContext.resume();
  await replReady;
}

function showSounds(entries) {
  for (const { key, name } of entries) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = `Play ${name.trim() || key}`;
    button.addEventListener('click', () => run(`note("c3 eb3 g3 bb3").s("${key}")`));
    item.append(button, ` ${key}`);
    sounds.append(item);
  }
}

async function run(code) {
  play.disabled = true;
  try {
    await startAudio();
    await host.evaluate(code);
    status.textContent = 'Playing';
    stop.disabled = false;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    play.disabled = false;
  }
}

play.addEventListener('click', () => run(pattern));
stop.addEventListener('click', () => {
  host.hush();
  stop.disabled = true;
  status.textContent = 'Stopped';
});

document.querySelector('#patch').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    await startAudio();
    const entries = await dx7.load(file, {
      prefix: `dx7_${file.name.replace(/\.syx$/i, '')}`,
    });
    showSounds(entries);
    status.textContent = `Loaded ${entries.length} voices`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.target.value = '';
  }
});
