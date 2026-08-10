# Running the voice locally

Replacing Vapi, Deepgram and ElevenLabs with processes on your own machine.

## What "local" can and cannot mean

A phone call has to reach the phone network. You cannot self-host the PSTN, so
a carrier stays in the picture no matter what:

```
caller -> Twilio -> websocket -> [ VAD -> STT -> LLM -> TTS ] -> Twilio -> caller
                                  everything here is yours
```

What you remove is the orchestration platform and the per-character speech
billing. What you keep is about 1.4 cents a minute of carrier time.

## The argument for local TTS on phone calls specifically

Phone audio is 8 kHz G.711 mu-law. Everything above 4 kHz is discarded before
the caller hears a thing, and most of what a premium cloud voice sells you -
air, sibilance, breath, room tone - lives up there.

Compare two files on headphones and ElevenLabs wins clearly. Compare the same
two after the phone network has had them and the gap narrows a long way. That
is why `voice-local-check.mjs` writes both:

```bash
node scripts/voice-local-check.mjs --say "Good morning, Delgado Plumbing."
# out/preview-studio.wav      raw engine output
# out/preview-telephony.wav   what the caller actually hears  <- judge on this one
```

Judge on the second file. If you would take that call, you are done.

## Cost

Per minute, roughly, for a receptionist taking real calls:

| | Cloud stack | Local stack |
| --- | --- | --- |
| Orchestration (Vapi) | ~$0.05 | $0 |
| STT | ~$0.004 | $0 |
| TTS | ~$0.05-0.20 | $0 |
| Model | ~$0.005 | $0 with Ollama |
| Twilio carrier | ~$0.014 | ~$0.014 |
| **Total** | **~$0.12-0.27** | **~$0.014** |

Verify these against current pricing before quoting anyone.

At one client taking 40 calls a month of 3 minutes, that is about $20/mo of
cloud cost against $1.70 local. Against $300/mo of revenue neither number
decides anything. **Local pays off on control and privacy long before it pays
off on price** - and at ten clients it is the difference between $200/mo of
vendor bills and a machine you already own.

## Install

### TTS: Piper (recommended)

MIT licensed, fast on CPU, about 60 MB per voice.

```bash
# macOS
brew install piper-tts
# Linux
pipx install piper-tts     # or download a release binary from the repo

# Grab a voice - "medium" quality is the right trade-off for phone
mkdir -p ~/piper-voices && cd ~/piper-voices
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json

export PIPER_MODEL=~/piper-voices/en_US-lessac-medium.onnx
```

Audition several voices before you pick. `amy`, `lessac`, `ryan` and `joe` are
all reasonable for US business calls; `alba` and `northern_english_male` for UK.
The `.onnx.json` file must sit next to the model - it carries the sample rate.

### TTS: the others

- **Kokoro** - Apache 2.0, better prosody, needs Python. Wire it up with
  `KOKORO_COMMAND` pointing at a script that reads text on stdin and writes raw
  s16le to stdout.
- **espeak-ng** - `sudo apt install espeak-ng`. Unmistakably robotic. Perfect
  for testing the pipeline, never put it in front of a client.
- **macOS `say`** - already installed, sounds fine, macOS only.

**Licence warning:** XTTS-v2 and several other voice-cloning models ship under
non-commercial terms (CPML). Charging for calls made with them breaches the
licence. Piper and Kokoro are both fine commercially. Check before you clone
anyone's voice, and never clone a real person's voice without written consent.

### STT: whisper.cpp

```bash
git clone https://github.com/ggerganov/whisper.cpp && cd whisper.cpp
cmake -B build && cmake --build build -j --config Release
bash ./models/download-ggml-model.sh base.en

export WHISPER_BIN=$PWD/build/bin/whisper-cli
export WHISPER_MODEL=$PWD/models/ggml-base.en.bin
```

Use the `.en` models - they beat the multilingual ones on English at the same
size, and phone audio needs the help. `base.en` is the right default;
`small.en` is noticeably better on strong accents and noise at roughly double
the time.

### The model

Keep Claude unless you have a reason not to:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

A three minute call is a few thousand tokens - well under a cent, against
fourteen cents of carrier time. Running the model locally saves almost nothing
and costs you conversational quality, which on a sales call is the one thing
you cannot afford to lose.

Go fully offline when you want no third party in the loop at all:

```bash
ollama pull llama3.2:3b
export LLM_PROVIDER=ollama OLLAMA_MODEL=llama3.2:3b
```

A 3B model can run a receptionist that takes a name, a number and a reason. It
will not handle a sceptical tradesperson pushing back on price. Use a larger
model on a GPU if you want the outbound agent to hold up.

## Run it

```bash
node scripts/voice-local-check.mjs        # what is installed, and how fast
node scripts/audio-selftest.mjs           # verify the DSP after any change

node scripts/voice-local-server.mjs --port 8788 --mode receptionist \
  --in ./out/prospects.json --index 0 --owner "Manny"

npx cloudflared tunnel --url http://localhost:8788
```

Then set the Twilio number's **voice webhook** to `https://<tunnel>/twiml` and
call it.

## The latency budget

Past about 1.5 seconds of silence, callers start talking over the agent. The
budget on a mid-range laptop:

| Stage | Typical | How to cut it |
| --- | --- | --- |
| VAD hangover | 700 ms | Drop to ~500 ms if callers get cut off |
| Transcription (base.en, 3s audio) | 300-600 ms | tiny.en, or more threads |
| Model first token | 300-600 ms | Shorter prompt; smaller local model |
| First sentence of speech | 100-300 ms | Piper medium over high |
| **Total to first audio** | **~1.4-2.2 s** | |

Three things in the code already buy most of what is available:

1. **The greeting is synthesised once at boot**, not per call. It is the same
   words every time and it removes the most noticeable pause in the call.
2. **Replies are spoken sentence by sentence** as the model streams, so audio
   starts before the reply is finished.
3. **Barge-in is immediate** - caller speech aborts the model stream and sends
   Twilio a `clear` to drop queued audio.

If you are still over budget, the first sentence of the prompt is the cheapest
thing to shorten.

## Where this breaks

- **Whisper hallucinates on silence.** It emits "Thank you." or "Thanks for
  watching!" when handed near-silence. `stt-local.mjs` filters the common ones;
  add to that list if you see others.
- **Energy VAD is not a speech classifier.** A barking dog or a loud television
  reads as speech. It is the right trade for phone work - it costs nothing and
  adds no latency - but a caller in a noisy pub will interrupt the agent
  constantly. Swap in Silero VAD if that is your customer base.
- **Whisper is not streaming.** Transcription starts only after the caller
  stops, so a long rambling turn is a long pause. The hangover is the knob.
- **One call at a time per process, in practice.** Each turn spawns whisper and
  piper. Two simultaneous calls on four cores will both sound slow. Run one
  process per concurrent call, or move to a GPU.
- **No echo cancellation, and none needed.** `<Connect><Stream>` sends only the
  inbound track, so the agent never hears itself.

## Which parts to actually localise

If you localise one thing, localise **TTS**. It is the largest line item, the
quality gap is smallest on 8 kHz audio, and Piper is genuinely fast on a CPU.

If you localise two, add **STT**. Whisper on your own machine is good, and the
audio never leaves the building - which is a real selling point for a client
whose callers describe medical or financial problems.

Localise the **model** last, and only for privacy or offline operation. It is
the cheapest component and the one where quality matters most.
