/**
 * Telephony audio primitives.
 *
 * Phone calls are 8 kHz G.711 mu-law, 20 ms frames, 160 bytes per frame. That
 * constraint is the reason a local voice is viable at all: everything you send
 * gets crushed to narrowband before the other person hears it, so the gap
 * between a $0.20/min cloud voice and a free local one narrows a long way.
 *
 * Every function here is pure and synchronous. They run on every 20 ms frame of
 * every call, so they are written to allocate little and finish fast.
 */

export const TELEPHONY_RATE = 8000;
export const FRAME_MS = 20;
export const FRAME_BYTES = (TELEPHONY_RATE / 1000) * FRAME_MS; // 160

const BIAS = 0x84;

// The standard encoder works in a 14-bit domain, so these are 14-bit constants.
// Encoding in 16 bits and skipping the shift lands one LSB out on ~0.6% of
// samples, which is inaudible but drifts from what every other G.711
// implementation produces. Verified byte-for-byte against Python's audioop.
const SEG_UEND = [0x3f, 0x7f, 0xff, 0x1ff, 0x3ff, 0x7ff, 0xfff, 0x1fff];
const CLIP_14BIT = 8159;
const BIAS_14BIT = BIAS >> 2;

/** 16-bit signed PCM sample -> one mu-law byte (ITU-T G.711). */
export function linearToMulaw(sample) {
  const clamped = sample > 32767 ? 32767 : sample < -32768 ? -32768 : sample;

  let val = clamped >> 2;
  let mask;
  if (val < 0) { val = -val; mask = 0x7f; } else { mask = 0xff; }
  if (val > CLIP_14BIT) val = CLIP_14BIT;
  val += BIAS_14BIT;

  let seg = 8;
  for (let i = 0; i < 8; i++) {
    if (val <= SEG_UEND[i]) { seg = i; break; }
  }
  if (seg >= 8) return 0x7f ^ mask;
  return ((seg << 4) | ((val >> (seg + 1)) & 0x0f)) ^ mask;
}

/** One mu-law byte -> 16-bit signed PCM sample. */
export function mulawToLinear(byte) {
  const u = ~byte & 0xff;
  let t = ((u & 0x0f) << 3) + BIAS;
  t <<= (u & 0x70) >> 4;
  return (u & 0x80) !== 0 ? BIAS - t : t - BIAS;
}

// Both directions are called per-sample at 8 kHz, so precompute the small one.
const MULAW_DECODE = new Int16Array(256);
for (let i = 0; i < 256; i++) MULAW_DECODE[i] = mulawToLinear(i);

export function decodeMulaw(buffer) {
  const pcm = new Int16Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) pcm[i] = MULAW_DECODE[buffer[i]];
  return pcm;
}

export function encodeMulaw(pcm) {
  const out = Buffer.allocUnsafe(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = linearToMulaw(pcm[i]);
  return out;
}

/**
 * Windowed-sinc low pass. Downsampling without one folds everything above the
 * new Nyquist back into the audible band, which on a phone sounds like the
 * speaker has a lisp.
 */
function lowPassKernel(cutoffHz, sampleRate, taps = 31) {
  const kernel = new Float32Array(taps);
  const fc = cutoffHz / sampleRate;
  const mid = (taps - 1) / 2;
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const n = i - mid;
    const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
    const window = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1)); // Hamming
    kernel[i] = sinc * window;
    sum += kernel[i];
  }
  for (let i = 0; i < taps; i++) kernel[i] /= sum; // unity gain at DC
  return kernel;
}

const KERNEL_CACHE = new Map();
function cachedKernel(cutoffHz, sampleRate) {
  const key = `${cutoffHz}@${sampleRate}`;
  if (!KERNEL_CACHE.has(key)) KERNEL_CACHE.set(key, lowPassKernel(cutoffHz, sampleRate));
  return KERNEL_CACHE.get(key);
}

/**
 * Resample Int16 PCM. Anti-aliases first when downsampling, then interpolates.
 * Cutoff is 3.4 kHz - the top of the telephony band - so we are not spending
 * effort on detail the network is about to discard anyway.
 */
export function resample(pcm, fromRate, toRate) {
  if (fromRate === toRate) return pcm;

  let source = pcm;
  if (toRate < fromRate) {
    const kernel = cachedKernel(Math.min(3400, toRate / 2 - 100), fromRate);
    const filtered = new Int16Array(pcm.length);
    const mid = (kernel.length - 1) / 2;
    for (let i = 0; i < pcm.length; i++) {
      let acc = 0;
      for (let k = 0; k < kernel.length; k++) {
        const idx = i + k - mid;
        if (idx >= 0 && idx < pcm.length) acc += pcm[idx] * kernel[k];
      }
      filtered[i] = Math.max(-32768, Math.min(32767, Math.round(acc)));
    }
    source = filtered;
  }

  const ratio = fromRate / toRate;
  const outLength = Math.floor(source.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const low = Math.floor(pos);
    const high = Math.min(low + 1, source.length - 1);
    const frac = pos - low;
    out[i] = Math.round(source[low] * (1 - frac) + source[high] * frac);
  }
  return out;
}

/** Split a mu-law buffer into the 160-byte frames Twilio expects. */
export function toFrames(mulawBuffer, frameBytes = FRAME_BYTES) {
  const frames = [];
  for (let offset = 0; offset < mulawBuffer.length; offset += frameBytes) {
    const slice = mulawBuffer.subarray(offset, offset + frameBytes);
    if (slice.length === frameBytes) {
      frames.push(slice);
    } else {
      // Pad the tail with mu-law silence so the last frame is still well formed.
      const padded = Buffer.alloc(frameBytes, 0xff);
      slice.copy(padded);
      frames.push(padded);
    }
  }
  return frames;
}

/** PCM at any rate -> telephony-ready 20 ms mu-law frames. */
export function pcmToTelephonyFrames(pcm, sourceRate) {
  return toFrames(encodeMulaw(resample(pcm, sourceRate, TELEPHONY_RATE)));
}

/** Read Int16 PCM out of a RIFF/WAVE buffer. Returns { pcm, sampleRate }. */
export function parseWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file - the TTS engine may have written an error to stdout.');
  }
  let offset = 12;
  let sampleRate = 22050;
  let channels = 1;
  let bitsPerSample = 16;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;

    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(body + 2);
      sampleRate = buffer.readUInt32LE(body + 4);
      bitsPerSample = buffer.readUInt16LE(body + 14);
    } else if (id === 'data') {
      const end = Math.min(body + size, buffer.length);
      if (bitsPerSample !== 16) throw new Error(`Expected 16-bit PCM, got ${bitsPerSample}-bit.`);
      const sampleCount = Math.floor((end - body) / 2);
      let pcm = new Int16Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) pcm[i] = buffer.readInt16LE(body + i * 2);

      if (channels > 1) {
        // Downmix to mono; phone audio is mono and TTS stereo is just duplication.
        const mono = new Int16Array(Math.floor(sampleCount / channels));
        for (let i = 0; i < mono.length; i++) {
          let sum = 0;
          for (let ch = 0; ch < channels; ch++) sum += pcm[i * channels + ch];
          mono[i] = Math.round(sum / channels);
        }
        pcm = mono;
      }
      return { pcm, sampleRate };
    }
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  throw new Error('WAVE file has no data chunk.');
}

/** Wrap Int16 PCM in a WAV header, for auditioning a voice on your own machine. */
export function toWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  const dataBytes = pcm.length * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  const body = Buffer.allocUnsafe(dataBytes);
  for (let i = 0; i < pcm.length; i++) body.writeInt16LE(pcm[i], i * 2);
  return Buffer.concat([header, body]);
}

export function frameEnergy(pcm) {
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  return Math.sqrt(sum / pcm.length);
}

/**
 * Energy VAD with an adaptive noise floor.
 *
 * Phone lines have wildly different noise levels - a hands-free in a van is not
 * an office handset - so a fixed threshold either clips speech or never stops
 * listening. The floor tracks quiet frames and speech is anything sufficiently
 * above it, with a hangover so ordinary pauses between words do not end a turn.
 */
export function createVad({
  speechFactor = 3.0,
  minSpeechFrames = 3,     // ~60 ms, enough to ignore a click
  hangoverFrames = 35,     // ~700 ms of silence ends the turn
  floorFloor = 60,         // never trust a floor below this
} = {}) {
  let noiseFloor = 200;
  let speechFrames = 0;
  let silenceFrames = 0;
  let speaking = false;

  return {
    /** Feed one 20 ms frame of Int16 PCM. Returns an event or null. */
    push(pcm) {
      const energy = frameEnergy(pcm);
      const isSpeech = energy > Math.max(noiseFloor * speechFactor, floorFloor * speechFactor);

      if (!isSpeech) {
        // Track the floor only on quiet frames, and adapt slowly.
        noiseFloor = noiseFloor * 0.95 + energy * 0.05;
      }

      if (isSpeech) {
        speechFrames++;
        silenceFrames = 0;
        if (!speaking && speechFrames >= minSpeechFrames) {
          speaking = true;
          return 'speech-start';
        }
      } else {
        silenceFrames++;
        if (speaking && silenceFrames >= hangoverFrames) {
          speaking = false;
          speechFrames = 0;
          return 'speech-end';
        }
        if (!speaking) speechFrames = 0;
      }
      return null;
    },
    get speaking() { return speaking; },
    get noiseFloor() { return noiseFloor; },
    reset() { speechFrames = 0; silenceFrames = 0; speaking = false; },
  };
}

/**
 * Split streaming model output at clause boundaries so the first audio starts
 * before the sentence is finished. On a phone this is most of the perceived
 * latency: waiting for a full reply costs a second you cannot spare.
 */
export function createSentenceChunker({ minChars = 24 } = {}) {
  let buffer = '';
  const ABBREVIATIONS = /\b(mr|mrs|ms|dr|st|ave|rd|inc|ltd|co|approx|vs|etc|e\.g|i\.e)\.$/i;

  return {
    push(text) {
      buffer += text;
      const out = [];
      let match;
      // Break after . ! ? or a comma that is far enough in to be worth speaking.
      const boundary = /([.!?]+["')\]]?\s)|(,\s)/g;
      let lastIndex = 0;
      while ((match = boundary.exec(buffer)) !== null) {
        const candidate = buffer.slice(lastIndex, match.index + match[0].length);
        const trimmed = candidate.trim();
        if (trimmed.length < minChars) continue;
        if (ABBREVIATIONS.test(trimmed)) continue;      // "Mr." is not a sentence
        if (/\b\d+\.$/.test(trimmed)) continue;          // "no. 5." mid-number
        out.push(trimmed);
        lastIndex = match.index + match[0].length;
      }
      buffer = buffer.slice(lastIndex);
      return out;
    },
    /** Whatever is left when the model stops. */
    flush() {
      const rest = buffer.trim();
      buffer = '';
      return rest ? [rest] : [];
    },
  };
}
