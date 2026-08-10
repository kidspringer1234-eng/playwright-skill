#!/usr/bin/env node
/**
 * Self-test for the telephony audio path. No microphone, no network, no models.
 *
 *   node scripts/audio-selftest.mjs
 *
 * Run this after changing anything in lib/voice/audio.mjs. A bug in here is
 * close to undiagnosable from a live call - it sounds like "the agent is a bit
 * crackly" or "it keeps cutting me off", not like a stack trace.
 */

import {
  FRAME_BYTES, TELEPHONY_RATE, createSentenceChunker, createVad, decodeMulaw, encodeMulaw,
  frameEnergy, linearToMulaw, mulawToLinear, parseWav, pcmToTelephonyFrames, resample, toFrames, toWav,
} from '../lib/voice/audio.mjs';
import { c } from '../lib/io.mjs';

let passed = 0;
let failed = 0;

function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  ${c.green('pass')}  ${label}`); }
  else { failed++; console.log(`  ${c.red('FAIL')}  ${label}${detail ? c.dim(`  ${detail}`) : ''}`); }
}

console.log(c.bold('\nG.711 mu-law codec\n'));

// All 256 codes must survive decode -> encode. 0x7f is negative zero, which
// legitimately collapses onto 0xff; the reference implementations do the same.
let roundTripBad = 0;
for (let b = 0; b < 256; b++) {
  if (b === 0x7f) continue;
  if (linearToMulaw(mulawToLinear(b)) !== b) roundTripBad++;
}
check('all 256 codes survive decode -> encode', roundTripBad === 0, `${roundTripBad} bad`);
check('negative zero (0x7f) folds onto 0xff', linearToMulaw(mulawToLinear(0x7f)) === 0xff);

// Spot values computed from the ITU-T G.711 definition.
check('silence encodes to 0xff', linearToMulaw(0) === 0xff);
check('full positive scale encodes to 0x80', linearToMulaw(32767) === 0x80);
check('full negative scale encodes to 0x00', linearToMulaw(-32768) === 0x00);
check('mid-scale 8031 encodes to 0xa0', linearToMulaw(8031) === 0xa0);

// mu-law is logarithmic: relative error stays bounded across the range.
let worst = 0;
for (let s = -32000; s <= 32000; s += 37) {
  if (Math.abs(s) < 200) continue;
  worst = Math.max(worst, Math.abs(mulawToLinear(linearToMulaw(s)) - s) / Math.abs(s));
}
check(`relative error stays under 10% (worst ${(worst * 100).toFixed(1)}%)`, worst < 0.1);

// Encoding is monotonic, so louder input never encodes quieter.
let monotonic = true;
for (let s = 0; s < 32000; s += 101) {
  if (mulawToLinear(linearToMulaw(s + 101)) < mulawToLinear(linearToMulaw(s))) monotonic = false;
}
check('encoding is monotonic', monotonic);

console.log(c.bold('\nResampling\n'));

const sr = 22050;
const tone = (freq, rate, n) => Int16Array.from({ length: n }, (_, i) => Math.round(10000 * Math.sin((2 * Math.PI * freq * i) / rate)));

const down = resample(tone(1000, sr, sr), sr, TELEPHONY_RATE);
check('22050 -> 8000 produces the right sample count', Math.abs(down.length - TELEPHONY_RATE) < 5, `got ${down.length}`);

let crossings = 0;
for (let i = 1; i < down.length; i++) if ((down[i - 1] < 0) !== (down[i] < 0)) crossings++;
check(`1 kHz tone stays 1 kHz (measured ${Math.round(crossings / 2)} Hz)`, Math.abs(crossings / 2 - 1000) < 25);

// A 6 kHz tone is above the 4 kHz Nyquist. Without a low pass it folds down to
// 2 kHz as a loud phantom tone, which is very audible on a phone.
const aliasEnergy = frameEnergy(resample(tone(6000, sr, sr), sr, TELEPHONY_RATE));
check(`above-Nyquist content is suppressed (${aliasEnergy.toFixed(0)} vs 7071 source)`, aliasEnergy < 1500);

check('upsampling 8000 -> 16000 doubles the samples', resample(tone(400, 8000, 8000), 8000, 16000).length === 16000);

console.log(c.bold('\nFraming\n'));

const frames = pcmToTelephonyFrames(tone(440, sr, sr), sr);
check(`one second becomes ~50 frames (got ${frames.length})`, Math.abs(frames.length - 50) <= 1);
check(`every frame is exactly ${FRAME_BYTES} bytes`, frames.every((f) => f.length === FRAME_BYTES));
check('a partial tail frame is padded, not dropped', toFrames(Buffer.alloc(170)).length === 2 && toFrames(Buffer.alloc(170)).every((f) => f.length === FRAME_BYTES));
check('buffer codec matches the scalar codec', (() => {
  const pcm = tone(300, 8000, 400);
  const back = decodeMulaw(encodeMulaw(pcm));
  return back.every((v, i) => Math.abs(v - pcm[i]) / 10000 < 0.08);
})());

console.log(c.bold('\nWAV\n'));
const wav = parseWav(toWav(tone(440, sr, 1000), sr));
check('wav round trip preserves rate and samples', wav.sampleRate === sr && wav.pcm.length === 1000);
check('non-RIFF input is rejected clearly', (() => {
  try { parseWav(Buffer.from('not audio at all, probably an error message')); return false; }
  catch (err) { return /RIFF|WAVE/.test(err.message); }
})());

console.log(c.bold('\nVoice activity detection\n'));

const noiseFrame = (amp) => Int16Array.from({ length: FRAME_BYTES }, () => Math.round((Math.random() * 2 - 1) * amp));
const speechFrame = (amp) => Int16Array.from({ length: FRAME_BYTES }, (_, i) => Math.round(amp * Math.sin(i / 3) + (Math.random() * 2 - 1) * amp * 0.3));

{
  const vad = createVad();
  const events = [];
  for (let i = 0; i < 50; i++) { const e = vad.push(noiseFrame(120)); if (e) events.push([i, e]); }
  for (let i = 0; i < 60; i++) { const e = vad.push(speechFrame(6000)); if (e) events.push([50 + i, e]); }
  for (let i = 0; i < 60; i++) { const e = vad.push(noiseFrame(120)); if (e) events.push([110 + i, e]); }
  check('detects one speech start and one end', events.length === 2, JSON.stringify(events));
  check('start fires within ~100ms of speech', events[0]?.[1] === 'speech-start' && events[0][0] <= 56);
  check('end fires after the hangover, not instantly', events[1]?.[1] === 'speech-end' && events[1][0] >= 135);
}

{
  // A hands-free in a van: loud constant noise must not read as speech.
  const vad = createVad();
  let triggered = false;
  for (let i = 0; i < 100; i++) if (vad.push(noiseFrame(900))) triggered = true;
  check('loud steady line noise does not trigger speech', !triggered);
  let heard = false;
  for (let i = 0; i < 40; i++) if (vad.push(speechFrame(9000)) === 'speech-start') heard = true;
  check('real speech over that noise still triggers', heard);
}

{
  // Ordinary gaps between words must not end the caller's turn.
  const vad = createVad();
  let premature = 0;
  for (let i = 0; i < 20; i++) vad.push(noiseFrame(100));
  for (let w = 0; w < 4; w++) {
    for (let i = 0; i < 25; i++) if (vad.push(speechFrame(6000)) === 'speech-end') premature++;
    for (let i = 0; i < 10; i++) if (vad.push(noiseFrame(100)) === 'speech-end') premature++;
  }
  check('200ms pauses between words do not end the turn', premature === 0, `${premature} premature ends`);
}

console.log(c.bold('\nSentence chunking\n'));

{
  const chunker = createSentenceChunker();
  const tokens = ['Hi', ', this', ' is Sam', ' calling for Mr', '. Rivera', ' at Rivera Web', ' Studio. You asked', ' us to call', ' about the site', '. Is now', ' a good time?'];
  const out = [];
  for (const t of tokens) out.push(...chunker.push(t));
  out.push(...chunker.flush());

  check('emits before the reply is finished', out.length > 1, `${out.length} chunks`);
  check('does not split on the abbreviation "Mr."', out.every((s) => !s.endsWith('Mr.')));
  check('loses no text', out.join(' ').replace(/\s+/g, ' ') === tokens.join('').replace(/\s+/g, ' ').trim());
}

{
  const chunker = createSentenceChunker();
  check('short fragments are held back, not spoken alone', chunker.push('Hi, ').length === 0);
  check('flush returns the remainder', chunker.flush().join('') === 'Hi,');
}

console.log(`\n${failed === 0 ? c.green(c.bold(`All ${passed} checks passed.`)) : c.red(c.bold(`${failed} failed, ${passed} passed.`))}\n`);
process.exit(failed === 0 ? 0 : 1);
