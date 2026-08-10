/**
 * Local text to speech.
 *
 * Why this is worth doing for phone work specifically: the call is 8 kHz
 * narrowband by the time anyone hears it. Most of what a premium cloud voice
 * buys you - air, sibilance, room tone - lives above 4 kHz and is discarded on
 * the way out. A good local voice at 22 kHz downsampled to 8 kHz lands much
 * closer to a cloud voice than the same two files compared on headphones.
 *
 * Engines, in the order they are tried:
 *
 *   piper     MIT. Fast on CPU, ~60 MB per voice, the sensible default.
 *   kokoro    Apache 2.0. Better prosody, needs Python and more CPU.
 *   espeak-ng GPL. Unmistakably robotic, but instant and always available.
 *   say       macOS built in. Decent, no install, macOS only.
 *   custom    Any command you like, via TTS_COMMAND.
 *
 * Licence note: XTTS-v2 and several other voice-cloning models are released
 * under non-commercial terms. Selling calls made with them is a licence
 * breach. Piper and Kokoro are both fine commercially.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, mkdtempSync, readFileSync as read, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWav } from './audio.mjs';

const has = (cmd) => {
  const probe = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' });
  return new Promise((resolve) => {
    probe.on('close', (code) => resolve(code === 0));
    probe.on('error', () => resolve(false));
  });
};

/** Run a command, feed it text on stdin, collect stdout as a Buffer. */
function run(command, args, { input = '', timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    const stdout = [];
    const stderr = [];
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => stdout.push(chunk));
    child.stderr.on('data', (chunk) => stderr.push(chunk));
    child.on('error', (err) => { clearTimeout(timer); reject(new Error(`${command} failed to start: ${err.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        return reject(new Error(`${command} exited ${code}: ${Buffer.concat(stderr).toString().slice(0, 300)}`));
      }
      resolve(Buffer.concat(stdout));
    });

    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

function bufferToPcm(buffer) {
  const pcm = new Int16Array(Math.floor(buffer.length / 2));
  for (let i = 0; i < pcm.length; i++) pcm[i] = buffer.readInt16LE(i * 2);
  return pcm;
}

/** Piper ships each voice with a JSON config that carries its sample rate. */
function piperSampleRate(modelPath) {
  for (const candidate of [`${modelPath}.json`, modelPath.replace(/\.onnx$/, '.onnx.json')]) {
    if (existsSync(candidate)) {
      try {
        return JSON.parse(readFileSync(candidate, 'utf8'))?.audio?.sample_rate || 22050;
      } catch { /* fall through to the default */ }
    }
  }
  return 22050;
}

const ENGINES = {
  piper: {
    async available() { return (await has('piper')) && Boolean(process.env.PIPER_MODEL); },
    create({ model = process.env.PIPER_MODEL }) {
      if (!model || !existsSync(model)) {
        throw new Error(`PIPER_MODEL is not set or missing: ${model}. Download a voice from https://huggingface.co/rhasspy/piper-voices`);
      }
      const sampleRate = piperSampleRate(model);
      return {
        name: `piper (${model.split('/').pop()})`,
        sampleRate,
        commercialUse: true,
        async synthesize(text) {
          // --output-raw gives headerless s16le, which skips a WAV parse per sentence.
          return bufferToPcm(await run('piper', ['--model', model, '--output-raw'], { input: text }));
        },
      };
    },
  },

  kokoro: {
    async available() { return Boolean(process.env.KOKORO_COMMAND); },
    create({ voice = process.env.KOKORO_VOICE || 'af_heart' }) {
      const template = process.env.KOKORO_COMMAND;
      return {
        name: `kokoro (${voice})`,
        sampleRate: Number(process.env.KOKORO_RATE) || 24000,
        commercialUse: true,
        async synthesize(text) {
          const [cmd, ...args] = template.split(' ');
          const filled = args.map((a) => a.replace('{voice}', voice));
          return bufferToPcm(await run(cmd, filled, { input: text }));
        },
      };
    },
  },

  'espeak-ng': {
    async available() { return has('espeak-ng'); },
    create({ voice = process.env.ESPEAK_VOICE || 'en-us', rate = Number(process.env.ESPEAK_RATE) || 165 }) {
      return {
        name: `espeak-ng (${voice})`,
        sampleRate: 22050,
        commercialUse: true,
        robotic: true,
        async synthesize(text) {
          const wav = await run('espeak-ng', ['-v', voice, '-s', String(rate), '--stdout'], { input: text });
          return parseWav(wav).pcm;
        },
      };
    },
  },

  say: {
    async available() { return process.platform === 'darwin' && has('say'); },
    create({ voice = process.env.SAY_VOICE || 'Samantha' }) {
      return {
        name: `say (${voice})`,
        sampleRate: 22050,
        commercialUse: true,
        async synthesize(text) {
          // `say` will not write audio to stdout, so it goes via a temp file.
          const dir = mkdtempSync(join(tmpdir(), 'tts-'));
          const file = join(dir, 'out.wav');
          try {
            await run('say', ['-v', voice, '-o', file, '--data-format=LEI16@22050', text]);
            return parseWav(read(file)).pcm;
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      };
    },
  },

  custom: {
    async available() { return Boolean(process.env.TTS_COMMAND); },
    create() {
      const template = process.env.TTS_COMMAND;
      const sampleRate = Number(process.env.TTS_RATE) || 22050;
      const format = process.env.TTS_FORMAT || 'wav'; // 'wav' | 'raw'
      return {
        name: `custom (${template.split(' ')[0]})`,
        sampleRate,
        commercialUse: true,
        async synthesize(text) {
          const [cmd, ...args] = template.split(' ');
          const out = await run(cmd, args, { input: text });
          return format === 'raw' ? bufferToPcm(out) : parseWav(out).pcm;
        },
      };
    },
  },
};

export const ENGINE_NAMES = Object.keys(ENGINES);

/** Which engines could run on this machine right now. */
export async function detectEngines() {
  const found = [];
  for (const [name, engine] of Object.entries(ENGINES)) {
    if (await engine.available()) found.push(name);
  }
  return found;
}

/**
 * Build a TTS engine. Pass a name, or let it pick the best available.
 * Order reflects quality, not convenience - espeak is last for a reason.
 */
export async function createTts({ engine, ...options } = {}) {
  if (engine && engine !== 'auto') {
    if (!ENGINES[engine]) throw new Error(`Unknown TTS engine "${engine}". Options: ${ENGINE_NAMES.join(', ')}`);
    if (!(await ENGINES[engine].available())) {
      throw new Error(`TTS engine "${engine}" is not available on this machine. See references/local-voice.md`);
    }
    return ENGINES[engine].create(options);
  }

  for (const name of ['piper', 'kokoro', 'custom', 'say', 'espeak-ng']) {
    if (await ENGINES[name].available()) return ENGINES[name].create(options);
  }
  throw new Error('No local TTS engine found. Install piper (recommended) or espeak-ng - see references/local-voice.md');
}
