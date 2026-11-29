/**
 * Answering a page's model calls with the app's own model (`createHarness({ sample })`): each round the daemon sends
 * (`sample.create`) goes to an OpenAI-compatible Chat Completions endpoint, streamed back as it is written.
 *
 *   HARNESS_NODE_MODEL_URL=https://api.openai.com/v1 HARNESS_NODE_MODEL_KEY=sk-… HARNESS_NODE_MODEL=gpt-5-mini \
 *     node examples/harness-node/main.mjs
 *
 * Without `HARNESS_NODE_MODEL_URL` and `HARNESS_NODE_MODEL` the host declares no `sample` cap and the daemon never
 * asks it. A local model that needs no key leaves `HARNESS_NODE_MODEL_KEY` out.
 *
 * It declares one model for every tier (`tiers: ['default']`: the daemon says so to the page), no images and no native
 * tools (the daemon then describes page tools in the text). The daemon keeps consent, limits, the cache and the tool
 * rounds; this only answers the round it is given.
 */

/** `{ caps, run }` for `createHarness({ sample })` from the environment, or `undefined` when it names no endpoint. */
export function modelFromEnv(env = process.env) {
  const baseUrl = env.HARNESS_NODE_MODEL_URL?.trim();
  const model = env.HARNESS_NODE_MODEL?.trim();
  if (!baseUrl || !model) return undefined;
  return openAiSample({ baseUrl, model, apiKey: env.HARNESS_NODE_MODEL_KEY?.trim() || undefined });
}

/** A round's turns as Chat Completions messages. Tool turns only come with native tools, which this does not declare. */
function messagesOf(round) {
  const messages = round.system ? [{ role: 'system', content: round.system }] : [];
  for (const turn of round.turns) {
    if (turn.role === 'tool') messages.push({ role: 'user', content: turn.results.map((r) => `Tool result ${r.id}: ${r.content}`).join('\n\n') });
    else messages.push({ role: turn.role, content: turn.content });
  }
  return messages;
}

/** An error the kit answers with this `data.code` (`rate_limited`, `unavailable`); others answer a failed round. */
const refusal = (code, message) => Object.assign(new Error(message), { code });

/** Answers rounds from `baseUrl`'s `/chat/completions` with `model`. */
export function openAiSample({ baseUrl, model, apiKey }) {
  return {
    caps: { tiers: ['default'], stream: true },
    async run(round, { onText, signal }) {
      let response;
      try {
        response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
          body: JSON.stringify({ model, messages: messagesOf(round), max_tokens: round.maxOutputTokens, stream: true, stream_options: { include_usage: true } }),
          signal,
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw refusal('unavailable', `${baseUrl} could not be reached: ${error.message}`);
      }
      if (response.status === 429) throw refusal('rate_limited', `${baseUrl} is rate limiting (HTTP 429).`);
      if (!response.ok || !response.body) throw refusal(response.status >= 500 ? 'unavailable' : 'error', `${baseUrl} answered HTTP ${response.status}.`);

      // Server-sent events: one `data: {…}` line per chunk, `data: [DONE]` at the end.
      let text = '';
      let finish = null;
      let answeredBy;
      let usage;
      let buffer = '';
      const decoder = new TextDecoder();
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const data = line.startsWith('data:') ? line.slice(5).trim() : '';
          if (!data || data === '[DONE]') continue;
          const event = JSON.parse(data);
          answeredBy ??= event.model;
          if (event.usage) usage = { input: event.usage.prompt_tokens ?? 0, output: event.usage.completion_tokens ?? 0 };
          const choice = event.choices?.[0];
          const delta = choice?.delta?.content;
          if (delta) {
            text += delta;
            onText(delta);
          }
          if (choice?.finish_reason) finish = choice.finish_reason;
        }
      }
      const stop = finish === 'length' ? 'length' : finish === 'content_filter' ? 'refusal' : 'end';
      return { text, stop, model: answeredBy || model, ...(usage ? { usage } : {}) };
    },
  };
}
