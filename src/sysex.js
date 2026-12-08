import { Cartridge } from '@texed/dx7-format/cartridge';
import { identifyFrame, splitSysex, voiceFromVced } from '@texed/dx7-format/sysex';
import { getVoiceName } from '@texed/dx7-format/voice';

export function parseDx7(input) {
  const bytes = new Uint8Array(input instanceof ArrayBuffer ? new Uint8Array(input) : input);
  const frames = splitSysex(bytes);
  const patches = [];
  let offset = 0;

  for (const frame of frames) {
    if (frame.byteOffset !== offset || frame[1] !== 0x43 || frame[2] > 15) {
      throw new Error(`Invalid Yamaha DX7 bulk header at byte ${offset}`);
    }

    const format = frame[3];
    const payloadLength = format === 0 ? 155 : format === 9 ? 4096 : 0;
    if (!payloadLength) {
      throw new Error(`Unsupported Yamaha bulk format at byte ${offset}`);
    }
    if (
      frame.length !== payloadLength + 8 ||
      ((frame[4] << 7) | frame[5]) !== payloadLength ||
      frame.at(-1) !== 0xf7 ||
      frame.subarray(1, -1).some((byte) => byte > 127)
    ) {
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
