#!/usr/bin/env node
/**
 * Check what the local stack can do, and let you hear it before you commit.
 *
 *   node scripts/voice-local-check.mjs
 *   node scripts/voice-local-check.mjs --say "Hi, this is Robin at Delgado Plumbing."
 *
 * Writes two files. Listen to both:
 *   preview-studio.wav      the raw engine output
 *   preview-telephony.wav   the same audio after 8 kHz mu-law, which is what
 *                           your caller actually hears
 *
 * The second one is the only one that matters, and the gap between them is
 * usually much smaller than people expect.
 */

import { detectEngines, createTts, ENGINE_NAMES } from '../lib/voice/tts-local.mjs';
import { detectSttEngines, createStt } from '../lib/voice/stt-local.mjs';
import { decodeMulaw, encodeMulaw, resample, toWav, TELEPHONY_RATE, FRAME_BYTES, pcmToTelephonyFrames } from '../lib/voice/audio.mjs';
import { c, parseArgs, writeFile } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));
const line = args.say && args.say !== true
  ? String(args.say)
  : 'Good morning, Delgado and Sons Plumbing, this is Robin speaking. How can I help?';

console.log(c.bold('\nLocal voice stack\n'));

const [ttsFound, sttFound] = await Promise.all([detectEngines(), detectSttEngines()]);

console.log(`  ${c.bold('TTS engines')}  ${ttsFound.length ? c.green(ttsFound.join(', ')) : c.red('none found')}`);
console.log(c.dim(`               known: ${ENGINE_NAMES.join(', ')}`));
console.log(`  ${c.bold('STT engines')}  ${sttFound.length ? c.green(sttFound.join(', ')) : c.red('none found')}`);

const llm = process.env.LLM_PROVIDER === 'ollama'
  ? `ollama ${process.env.OLLAMA_MODEL || 'llama3.2:3b'} ${process.env.OLLAMA_HOST ? '' : '(default host)'}`
  : process.env.ANTHROPIC_API_KEY ? `anthropic ${process.env.VOICE_MODEL || 'claude-sonnet-5'}` : c.red('no ANTHROPIC_API_KEY and LLM_PROVIDER is not ollama');
console.log(`  ${c.bold('LLM')}          ${llm}`);

console.log(c.bold('\nEnvironment\n'));
for (const key of ['PIPER_MODEL', 'WHISPER_MODEL', 'KOKORO_COMMAND', 'TTS_COMMAND', 'STT_COMMAND', 'OLLAMA_MODEL']) {
  const value = process.env[key];
  console.log(`  ${key.padEnd(16)} ${value ? c.green(value.length > 48 ? `${value.slice(0, 45)}...` : value) : c.dim('not set')}`);
}

if (!ttsFound.length) {
  console.log(c.yellow('\nNo TTS engine. Quickest fix:'));
  console.log(c.dim(process.platform === 'darwin'
    ? '  say is built in on macOS - it should have been detected. Try: which say'
    : '  sudo apt install espeak-ng      # rough but instant\n  or install piper for a voice you would put in front of a client'));
  console.log(c.dim('  Full setup: references/local-voice.md'));
  process.exit(1);
}

// --- Synthesise, and time it ------------------------------------------------
console.log(c.bold('\nSynthesising\n'));
console.log(c.dim(`  "${line}"\n`));

const tts = await createTts({ engine: args.tts === true ? undefined : args.tts });
console.log(`  engine: ${c.bold(tts.name)} at ${tts.sampleRate} Hz`);
if (tts.robotic) console.log(c.yellow('  this engine sounds robotic - fine for testing, do not put it in front of a client'));

const started = Date.now();
const pcm = await tts.synthesize(line);
const synthMs = Date.now() - started;
const audioSeconds = pcm.length / tts.sampleRate;

console.log(`  produced ${audioSeconds.toFixed(2)}s of audio in ${synthMs}ms`);

const realtimeFactor = synthMs / (audioSeconds * 1000);
const verdict = realtimeFactor < 0.3 ? c.green('comfortable for live calls')
  : realtimeFactor < 0.7 ? c.yellow('usable, but tight')
    : c.red('too slow for live calls - use a smaller voice or faster machine');
console.log(`  realtime factor ${realtimeFactor.toFixed(2)}x  ${verdict}`);

// --- Write both versions so the difference is audible ------------------------
const outDir = args.out || './out';
const studioPath = writeFile(`${outDir}/preview-studio.wav`, toWav(pcm, tts.sampleRate));

// Round trip through exactly what the phone network does to it.
const frames = pcmToTelephonyFrames(pcm, tts.sampleRate);
const telephonyMulaw = Buffer.concat(frames);
const telephonyPcm = decodeMulaw(telephonyMulaw);
const telephonyPath = writeFile(`${outDir}/preview-telephony.wav`, toWav(telephonyPcm, TELEPHONY_RATE));

console.log(c.bold('\nListen to these\n'));
console.log(`  ${studioPath}          ${c.dim('raw engine output')}`);
console.log(`  ${telephonyPath}   ${c.dim('what the caller hears')}`);
console.log(c.dim(`\n  ${frames.length} frames of ${FRAME_BYTES} bytes - ${(frames.length * 20 / 1000).toFixed(1)}s of call time`));

// --- Latency budget ----------------------------------------------------------
console.log(c.bold('\nLatency budget\n'));
console.log(c.dim('  A caller starts talking over the agent past about 1.5s of silence.\n'));

const perSentence = synthMs / Math.max(1, line.split(/[.!?]/).filter((s) => s.trim()).length);
const rows = [
  ['speech detection (VAD hangover)', 700],
  ['transcription', sttFound.length ? 400 : null],
  ['model first token', process.env.LLM_PROVIDER === 'ollama' ? 400 : 500],
  ['first sentence synthesis', Math.round(perSentence)],
];

let total = 0;
for (const [label, ms] of rows) {
  if (ms === null) { console.log(`  ${label.padEnd(34)} ${c.dim('unknown - no STT engine')}`); continue; }
  total += ms;
  console.log(`  ${label.padEnd(34)} ${String(ms).padStart(5)} ms`);
}
console.log(`  ${'-'.repeat(34)} ${'-'.repeat(8)}`);
const budgetColour = total < 1200 ? c.green : total < 1800 ? c.yellow : c.red;
console.log(`  ${'estimated first audio'.padEnd(34)} ${budgetColour(`${String(total).padStart(5)} ms`)}`);

if (total >= 1500) {
  console.log(c.yellow('\n  Over budget. In order of effect:'));
  console.log(c.dim('   - cache the greeting (already on by default)'));
  console.log(c.dim('   - smaller whisper model (base.en, or tiny.en)'));
  console.log(c.dim('   - shorter first sentence in the prompt, so synthesis starts sooner'));
  console.log(c.dim('   - drop the VAD hangover to ~500ms if callers are cutting off'));
}

if (sttFound.length) {
  console.log(c.bold('\nRound trip check\n'));
  const stt = await createStt({ engine: args.stt === true ? undefined : args.stt });
  const sttStart = Date.now();
  const heard = await stt.transcribe(resample(pcm, tts.sampleRate, TELEPHONY_RATE), TELEPHONY_RATE);
  console.log(`  ${stt.name} transcribed its own output in ${Date.now() - sttStart}ms:`);
  console.log(`  ${c.cyan(heard || '(nothing)')}`);
  console.log(c.dim('  This is a sanity check, not an accuracy test - real callers are much harder.'));
}

console.log('');
