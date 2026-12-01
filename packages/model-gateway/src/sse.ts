/** A server-sent events reader over a fetch body, as the OpenAI- and Gemini-compatible streams send them. */

/** One event: its `event:` name (absent: a plain message) and its `data:` lines joined. */
export interface SseMessage {
  event?: string;
  data: string;
}

/**
 * The events of `body`, in order. `onChunk` runs on every chunk read (the idle timer). Ends when the body does; a body
 * that breaks mid-stream throws what the read threw.
 */
export async function* readSse(body: ReadableStream<Uint8Array>, onChunk?: () => void): AsyncGenerator<SseMessage> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  let event: string | undefined;
  const flush = (): SseMessage | null => {
    if (!data.length) {
      event = undefined;
      return null;
    }
    const message: SseMessage = event === undefined ? { data: data.join('\n') } : { event, data: data.join('\n') };
    data = [];
    event = undefined;
    return message;
  };
  let ended = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        ended = true;
        break;
      }
      onChunk?.();
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        if (line === '') {
          const message = flush();
          if (message) yield message;
          continue;
        }
        if (line.startsWith(':')) continue;
        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        let value = colon < 0 ? '' : line.slice(colon + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'data') data.push(value);
        else if (field === 'event') event = value;
      }
    }
    buffer += decoder.decode();
    // An event the body ended in the middle of is dropped, as EventSource does; a complete one waiting for its blank
    // line is kept (some servers end without it).
    if (!buffer.trim()) {
      const last = flush();
      if (last) yield last;
    }
  } finally {
    if (!ended) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
