/**
 * Local speech to text.
 *
 * Whisper is not a streaming model: it wants a complete utterance. That suits a
 * phone call, where the VAD already tells us when someone stopped talking, and
 * it means transcription latency lands entirely after the caller finishes -
 * where it is least noticeable.
 *
 * Use the .en models. They are meaningfully faster and more accurate on English
 * than the multilingual ones at the same size, and phone audio needs the help.
 *
 *   base.en   ~140 MB   good balance, the default
 *   small.en  ~460 MB   noticeably better on accents and noise, ~2x slower
 *   tiny.en   ~75 MB    only if the machine is very weak
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resample, toWav } from './audio.mjs';

const WHISPER_RATE = 16000;

const has = (cmd) => new Promise((resolve) => {
  const probe = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' });
  probe.on('close', (code) => resolve(code === 0));
  probe.on('error', () => resolve(false));
});

function run(command, args, { timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    const stdout = [];
    const stderr = [];
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`${command} timed out`)); }, timeoutMs);
    child.stdout.on('data', (c) => stdout.push(c));
    child.stderr.on('data', (c) => stderr.push(c));
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`${command} exited ${code}: ${Buffer.concat(stderr).toString().slice(0, 300)}`));
      resolve(Buffer.concat(stdout).toString('utf8'));
    });
    child.stdin.end();
  });
}

/** Whisper emits bracketed non-speech markers; none of it belongs in a transcript. */
function clean(text) {
  return text
    .replace(/\[[^\]]*\]/g, ' ')      // [BLANK_AUDIO], [MUSIC]
    .replace(/\([^)]*\)/g, ' ')       // (wind blowing)
    .replace(/^\s*[-–]\s*/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whisper hallucinates stock phrases on silence. Drop the common ones. */
const HALLUCINATIONS = [
  /^thank you\.?$/i,
  /^thanks for watching!?\.?$/i,
  /^you\.?$/i,
  /^bye\.?$/i,
  /^\.+$/,
  /^subtitles by/i,
  /^please subscribe/i,
];

function plausible(text) {
  if (!text || text.length < 2) return false;
  return !HALLUCINATIONS.some((pattern) => pattern.test(text));
}

const ENGINES = {
  'whisper-cpp': {
    async available() {
      return (await has(process.env.WHISPER_BIN || 'whisper-cli')) && Boolean(process.env.WHISPER_MODEL);
    },
    create({ model = process.env.WHISPER_MODEL, bin = process.env.WHISPER_BIN || 'whisper-cli', threads = Number(process.env.WHISPER_THREADS) || 4 }) {
      if (!model || !existsSync(model)) {
        throw new Error(`WHISPER_MODEL is not set or missing: ${model}. Get one with: bash models/download-ggml-model.sh base.en`);
      }
      return {
        name: `whisper.cpp (${model.split('/').pop()})`,
        async transcribe(pcm, sampleRate) {
          const dir = mkdtempSync(join(tmpdir(), 'stt-'));
          const wavPath = join(dir, 'turn.wav');
          try {
            writeFileSync(wavPath, toWav(resample(pcm, sampleRate, WHISPER_RATE), WHISPER_RATE));
            const out = await run(bin, [
              '-m', model,
              '-f', wavPath,
              '-t', String(threads),
              '--no-timestamps',
              '--no-prints',
              '--language', 'en',
            ]);
            const text = clean(out);
            return plausible(text) ? text : '';
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      };
    },
  },

  'faster-whisper': {
    async available() { return Boolean(process.env.FASTER_WHISPER) && has('python3'); },
    create({ model = process.env.FASTER_WHISPER_MODEL || 'base.en' }) {
      return {
        name: `faster-whisper (${model})`,
        async transcribe(pcm, sampleRate) {
          const dir = mkdtempSync(join(tmpdir(), 'stt-'));
          const wavPath = join(dir, 'turn.wav');
          try {
            writeFileSync(wavPath, toWav(resample(pcm, sampleRate, WHISPER_RATE), WHISPER_RATE));
            const script = `
import sys
from faster_whisper import WhisperModel
m = WhisperModel(${JSON.stringify(model)}, device="auto", compute_type="int8")
segs, _ = m.transcribe(sys.argv[1], language="en", vad_filter=True)
print(" ".join(s.text for s in segs))`;
            const out = await run('python3', ['-c', script, wavPath]);
            const text = clean(out);
            return plausible(text) ? text : '';
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      };
    },
  },

  custom: {
    async available() { return Boolean(process.env.STT_COMMAND); },
    create() {
      const template = process.env.STT_COMMAND; // e.g. "my-stt --file {file}"
      return {
        name: `custom (${template.split(' ')[0]})`,
        async transcribe(pcm, sampleRate) {
          const dir = mkdtempSync(join(tmpdir(), 'stt-'));
          const wavPath = join(dir, 'turn.wav');
          try {
            writeFileSync(wavPath, toWav(resample(pcm, sampleRate, WHISPER_RATE), WHISPER_RATE));
            const [cmd, ...args] = template.split(' ');
            const out = await run(cmd, args.map((a) => a.replace('{file}', wavPath)));
            const text = clean(out);
            return plausible(text) ? text : '';
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      };
    },
  },
};

export const STT_ENGINE_NAMES = Object.keys(ENGINES);

export async function detectSttEngines() {
  const found = [];
  for (const [name, engine] of Object.entries(ENGINES)) {
    if (await engine.available()) found.push(name);
  }
  return found;
}

export async function createStt({ engine, ...options } = {}) {
  if (engine && engine !== 'auto') {
    if (!ENGINES[engine]) throw new Error(`Unknown STT engine "${engine}". Options: ${STT_ENGINE_NAMES.join(', ')}`);
    if (!(await ENGINES[engine].available())) throw new Error(`STT engine "${engine}" is not available here.`);
    return ENGINES[engine].create(options);
  }
  for (const name of ['whisper-cpp', 'faster-whisper', 'custom']) {
    if (await ENGINES[name].available()) return ENGINES[name].create(options);
  }
  throw new Error('No local STT engine found. Install whisper.cpp - see references/local-voice.md');
}
