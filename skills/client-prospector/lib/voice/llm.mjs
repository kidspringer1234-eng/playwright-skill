/**
 * Streaming model access for the voice loop.
 *
 * Two providers: Claude, and Ollama for a fully offline stack.
 *
 * On which to pick - the model is the cheapest part of a phone call by a wide
 * margin. A three minute call is a few thousand tokens, well under a cent,
 * against roughly fourteen cents of carrier time. Running it locally saves
 * almost nothing and costs you conversational quality, which is the one thing
 * on a sales call you cannot afford to lose.
 *
 * Localise the model when you want no third party in the loop at all, or when
 * you are offline. Otherwise localise the speech and keep the good brain.
 */

const sentenceSafe = (text) => text.replace(/\s+/g, ' ');

/**
 * Streams a reply, calling onDelta(text) as tokens arrive.
 * Returns the complete text, and any tool call the model requested.
 */
export async function streamReply({
  provider = process.env.LLM_PROVIDER || 'anthropic',
  systemPrompt,
  messages,
  tools = [],
  onDelta = () => {},
  signal,
  maxTokens = 150,        // a spoken turn is short; this is also a runaway guard
}) {
  if (provider === 'ollama') return streamOllama({ systemPrompt, messages, onDelta, signal, maxTokens });
  return streamAnthropic({ systemPrompt, messages, tools, onDelta, signal, maxTokens });
}

async function streamAnthropic({ systemPrompt, messages, tools, onDelta, signal, maxTokens }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set (or set LLM_PROVIDER=ollama for a fully local stack).');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.VOICE_MODEL || 'claude-sonnet-5',
      max_tokens: maxTokens,
      system: systemPrompt,
      messages,
      stream: true,
      ...(tools.length && { tools }),
    }),
  });

  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);

  let text = '';
  let toolUse = null;
  let toolJson = '';

  for await (const event of sseEvents(res.body, signal)) {
    if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
      toolUse = { id: event.content_block.id, name: event.content_block.name, input: {} };
    } else if (event.type === 'content_block_delta') {
      if (event.delta?.type === 'text_delta') {
        text += event.delta.text;
        onDelta(event.delta.text);
      } else if (event.delta?.type === 'input_json_delta') {
        toolJson += event.delta.partial_json || '';
      }
    }
  }

  if (toolUse && toolJson) {
    try { toolUse.input = JSON.parse(toolJson); } catch { toolUse.input = {}; }
  }
  return { text: sentenceSafe(text), toolUse };
}

async function streamOllama({ systemPrompt, messages, onDelta, signal, maxTokens }) {
  const host = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
  const model = process.env.OLLAMA_MODEL || 'llama3.2:3b';

  const res = await fetch(`${host}/api/chat`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: true,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      options: { temperature: 0.3, num_predict: maxTokens },
    }),
  });

  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}. Is 'ollama serve' running?`);

  let text = '';
  const decoder = new TextDecoder();
  let buffer = '';

  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const payload = JSON.parse(line);
        const piece = payload.message?.content || '';
        if (piece) { text += piece; onDelta(piece); }
      } catch { /* partial line, wait for more */ }
    }
  }
  return { text: sentenceSafe(text), toolUse: null };
}

/** Minimal SSE reader over a fetch body stream. */
async function* sseEvents(body, signal) {
  const decoder = new TextDecoder();
  let buffer = '';

  for await (const chunk of body) {
    if (signal?.aborted) return;
    buffer += decoder.decode(chunk, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      for (const line of block.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try { yield JSON.parse(data); } catch { /* ignore malformed keepalives */ }
      }
    }
  }
}
