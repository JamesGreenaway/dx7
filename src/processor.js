import { Part } from '@texed/dx7-engine/part';
import { N } from '@texed/dx7-engine/synth';
import { initSynthTables } from '@texed/dx7-engine/synth-unit';

initSynthTables(sampleRate);

class Dx7VoiceProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    const { voice, pitch, velocity, startFrame, releaseFrame } = processorOptions;
    this.part = new Part();
    this.part.loadVoice(voice);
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
    this.port.postMessage('ended');
    this.port.close();
    return false;
  }

  process(_inputs, outputs) {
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
        this.part.render(this.block, N);
        this.position = 0;
      }

      const fade = Math.min(1, (endFrame - frame) / this.fadeFrames);
      output[i] = this.block[this.position++] * fade;
    }
    return true;
  }
}

registerProcessor('dx7-voice', Dx7VoiceProcessor);
