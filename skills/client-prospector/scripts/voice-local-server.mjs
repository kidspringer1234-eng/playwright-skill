#!/usr/bin/env node
/**
 * Self-hosted voice agent over Twilio Media Streams.
 *
 * This replaces Vapi, Deepgram and ElevenLabs with local processes. It does
 * not replace the carrier: a phone call has to reach the phone network, so
 * Twilio (or any SIP provider) still carries the audio. "Local" here means the
 * intelligence runs on your machine, not that the call avoids the PSTN.
 *
 *   caller -> Twilio -> ws -> [VAD -> STT -> LLM -> TTS] -> ws -> Twilio -> caller
 *                              all of this on your hardware
 *
 * Usage:
 *   node scripts/voice-local-server.mjs --port 8788 --mode receptionist \
 *     --in ./out/prospects.json --index 0 --owner "Manny"
 *
 *   npx cloudflared tunnel --url http://localhost:8788
 *   # point your Twilio number's voice webhook at https://<tunnel>/twiml
 */

import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  FRAME_BYTES, TELEPHONY_RATE, createSentenceChunker, createVad, decodeMulaw, pcmToTelephonyFrames,
} from '../lib/voice/audio.mjs';
import { createTts } from '../lib/voice/tts-local.mjs';
import { createStt } from '../lib/voice/stt-local.mjs';
import { streamReply } from '../lib/voice/llm.mjs';
import { firstMessage, receptionistPrompt, speedToLeadPrompt } from '../lib/voice/prompts.mjs';
import { loadSeller } from '../lib/seller.mjs';
import { c, parseArgs, readJson } from '../lib/io.mjs';

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(`
${c.bold('voice-local-server')} - the whole agent, running on your machine

  --port 8788             Listen here
  --mode receptionist     receptionist | outbound
  --in / --index          Prospect file and position
  --business / --niche    ...or describe the business directly
  --owner "Manny"         Owner's name, for the receptionist
  --tts piper             piper | kokoro | espeak-ng | say | custom | auto
  --stt whisper-cpp       whisper-cpp | faster-whisper | custom | auto
  --greeting-cache        Pre-synthesise the greeting at boot (recommended)
  --out ./out             Where to write the event log

Environment: PIPER_MODEL, WHISPER_MODEL, ANTHROPIC_API_KEY (or LLM_PROVIDER=ollama).
Full setup: references/local-voice.md
`);
  process.exit(0);
}

const port = Number(args.port) || 8788;
const mode = args.mode === 'outbound' ? 'outbound' : 'receptionist';
const outDir = args.out || './out';
const logPath = resolve(outDir, 'local-call-events.jsonl');
const seller = loadSeller(args);

// --- Which business is this agent working for? -------------------------------
let business;
if (args.in) {
  const data = readJson(args.in);
  business = data.prospects[Number(args.index) || 0];
} else if (args.business) {
  business = {
    name: String(args.business), niche: args.niche || 'generic', city: args.city || '',
    address: args.address || '', phone: args.phone || '', hours: args.hours || '',
  };
} else {
  console.error(c.red('Need --in <prospects.json> or --business "Name" --niche plumber'));
  process.exit(1);
}

const systemPrompt = mode === 'receptionist'
  ? receptionistPrompt(business, { hoursText: business.hours || '', ownerName: args.owner === true ? '' : (args.owner || '') })
  : speedToLeadPrompt(business, seller, { demoUrl: args['demo-url'] || '' });

const greeting = firstMessage(mode, { prospect: business, seller, business });

// --- Bring up the local engines before taking any calls ----------------------
console.log(c.dim('Starting local engines...'));
const tts = await createTts({ engine: args.tts === true ? undefined : args.tts });
const stt = await createStt({ engine: args.stt === true ? undefined : args.stt });

console.log(`  ${c.bold('TTS')}  ${tts.name}${tts.robotic ? c.yellow('  (robotic - fine for testing, not for clients)') : ''}`);
console.log(`  ${c.bold('STT')}  ${stt.name}`);
console.log(`  ${c.bold('LLM')}  ${process.env.LLM_PROVIDER === 'ollama' ? `ollama ${process.env.OLLAMA_MODEL || 'llama3.2:3b'}` : process.env.VOICE_MODEL || 'claude-sonnet-5'}`);

/**
 * The greeting is spoken on every single call and never changes, so synthesise
 * it once at boot. It removes the most visible latency in the whole system:
 * the silence after the caller says hello.
 */
let greetingFrames = null;
if (args['greeting-cache'] !== false) {
  const started = Date.now();
  try {
    greetingFrames = pcmToTelephonyFrames(await tts.synthesize(greeting), tts.sampleRate);
    console.log(c.dim(`  greeting cached (${greetingFrames.length} frames, ${Date.now() - started}ms to synthesise)`));
  } catch (err) {
    console.log(c.yellow(`  greeting cache failed: ${err.message}`));
  }
}

mkdirSync(resolve(outDir), { recursive: true });

const logEvent = (event) => {
  try {
    // Append only. Rewriting the file per event loses everything but the last.
    appendFileSync(logPath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
  } catch { /* logging must never take a call down */ }
};

// --- HTTP: TwiML so Twilio knows where to send the audio ---------------------
const server = createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, tts: tts.name, stt: stt.name }));
  }

  if (url.pathname === '/twiml') {
    // <Connect><Stream> is the bidirectional form. <Start><Stream> only listens.
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="wss://${host}/stream" />
  </Connect>
</Response>`;
    res.writeHead(200, { 'Content-Type': 'text/xml' });
    return res.end(xml);
  }

  res.writeHead(404);
  res.end('not found');
});

// --- WebSocket: one connection per call --------------------------------------
const wss = new WebSocketServer({ server, path: '/stream' });

wss.on('connection', (ws) => {
  const call = {
    streamSid: null,
    sid: null,
    vad: createVad(),
    capture: [],          // Int16Array frames of the caller's speech
    listening: false,
    thinking: false,
    speaking: false,
    abort: null,          // aborts an in-flight model stream on barge-in
    history: [],
    turn: 0,
    startedAt: Date.now(),
  };

  const send = (payload) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  };

  /**
   * Twilio buffers everything we send and plays it out in order, so we can push
   * frames as fast as we like. Interruption is handled by `clear`, which
   * discards whatever has not played yet.
   */
  const speak = async (frames) => {
    call.speaking = true;
    for (const frame of frames) {
      if (!call.speaking) return;             // barged in mid-utterance
      send({ event: 'media', streamSid: call.streamSid, media: { payload: frame.toString('base64') } });
    }
    send({ event: 'mark', streamSid: call.streamSid, mark: { name: `turn-${call.turn}` } });
  };

  const bargeIn = () => {
    if (!call.speaking && !call.thinking) return;
    call.speaking = false;
    call.thinking = false;
    call.abort?.abort();
    send({ event: 'clear', streamSid: call.streamSid });
    console.log(c.dim('    (caller interrupted)'));
  };

  /** A complete caller turn: transcribe, think, speak. */
  const handleTurn = async () => {
    const captured = call.capture;
    call.capture = [];
    if (!captured.length) return;

    const total = captured.reduce((n, f) => n + f.length, 0);
    const durationMs = (total / TELEPHONY_RATE) * 1000;
    if (durationMs < 250) return;             // a cough, not a sentence

    const pcm = new Int16Array(total);
    let offset = 0;
    for (const frame of captured) { pcm.set(frame, offset); offset += frame.length; }

    call.thinking = true;
    const controller = new AbortController();
    call.abort = controller;

    try {
      const sttStart = Date.now();
      const text = await stt.transcribe(pcm, TELEPHONY_RATE);
      const sttMs = Date.now() - sttStart;
      if (!text || controller.signal.aborted) { call.thinking = false; return; }

      console.log(`  ${c.cyan('caller')} ${text} ${c.dim(`(${sttMs}ms, ${(durationMs / 1000).toFixed(1)}s audio)`)}`);
      call.history.push({ role: 'user', content: text });
      call.turn++;

      // Speak each sentence as it lands, rather than waiting for the full reply.
      const chunker = createSentenceChunker();
      const queue = [];
      let firstAudioAt = null;
      const llmStart = Date.now();

      const speakSentence = async (sentence) => {
        if (controller.signal.aborted) return;
        const audio = await tts.synthesize(sentence);
        if (controller.signal.aborted) return;
        if (!firstAudioAt) {
          firstAudioAt = Date.now();
          console.log(c.dim(`    first audio in ${firstAudioAt - llmStart}ms`));
        }
        await speak(pcmToTelephonyFrames(audio, tts.sampleRate));
      };

      const { text: reply } = await streamReply({
        systemPrompt,
        messages: call.history,
        signal: controller.signal,
        onDelta: (delta) => {
          for (const sentence of chunker.push(delta)) {
            // Serialise synthesis so sentences play in order.
            queue.push(sentence);
            if (queue.length === 1) {
              (async () => {
                while (queue.length && !controller.signal.aborted) {
                  await speakSentence(queue[0]);
                  queue.shift();
                }
              })();
            }
          }
        },
      });

      for (const rest of chunker.flush()) {
        queue.push(rest);
        if (queue.length === 1) {
          while (queue.length && !controller.signal.aborted) {
            await speakSentence(queue[0]);
            queue.shift();
          }
        }
      }

      if (reply && !controller.signal.aborted) {
        call.history.push({ role: 'assistant', content: reply });
        console.log(`  ${c.green('agent')}  ${reply}`);
        logEvent({ type: 'turn', callSid: call.sid, user: text, agent: reply, sttMs });
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error(c.red(`  turn failed: ${err.message}`));
        logEvent({ type: 'error', callSid: call.sid, error: err.message });
      }
    } finally {
      call.thinking = false;
    }
  };

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    switch (msg.event) {
      case 'start': {
        call.streamSid = msg.start.streamSid;
        call.sid = msg.start.callSid;
        console.log(`\n${c.bold('Call')} ${call.sid} ${c.dim(new Date().toLocaleTimeString())}`);
        logEvent({ type: 'call-start', callSid: call.sid, business: business.name, mode });

        if (greetingFrames) {
          await speak(greetingFrames);
        } else {
          await speak(pcmToTelephonyFrames(await tts.synthesize(greeting), tts.sampleRate));
        }
        call.listening = true;
        break;
      }

      case 'media': {
        if (!call.listening) return;
        const pcm = decodeMulaw(Buffer.from(msg.media.payload, 'base64'));
        const event = call.vad.push(pcm);

        // Only capture once speech has actually started, so we do not feed
        // whisper a minute of line noise.
        if (call.vad.speaking) call.capture.push(pcm);

        if (event === 'speech-start' && (call.speaking || call.thinking)) bargeIn();
        if (event === 'speech-end') await handleTurn();
        break;
      }

      case 'mark':
        call.speaking = false;   // playback of that turn finished
        break;

      case 'stop':
        console.log(c.dim(`Call ended after ${((Date.now() - call.startedAt) / 1000).toFixed(0)}s, ${call.turn} turn(s)`));
        logEvent({ type: 'call-end', callSid: call.sid, seconds: (Date.now() - call.startedAt) / 1000, turns: call.turn });
        break;

      default:
        break;   // 'connected' and anything Twilio adds later
    }
  });

  ws.on('close', () => { call.abort?.abort(); call.listening = false; });
  ws.on('error', (err) => console.error(c.red(`websocket: ${err.message}`)));
});

server.listen(port, () => {
  console.log(`\n${c.green('Local voice agent listening')} on http://localhost:${port}`);
  console.log(`  ${c.bold(business.name)} - ${mode}`);
  console.log(c.dim(`  events -> ${logPath}`));
  console.log(c.dim(`\n  npx cloudflared tunnel --url http://localhost:${port}`));
  console.log(c.dim(`  then set the number's voice webhook to https://<tunnel>/twiml`));
});
