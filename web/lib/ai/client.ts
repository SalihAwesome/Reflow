import 'server-only';
import { boxReadingConfig } from '../reading/box-reading-config';

const CHAT_COMPLETIONS_URL = 'https://api.fireworks.ai/inference/v1/chat/completions';

export type ChatRequest = {
  model: string;
  max_tokens: number;
  messages: (
    | { role: 'system'; content: string }
    | { role: 'user'; content: ({ type: 'image_url'; image_url: { url: string } } | { type: 'text'; text: string })[] }
  )[];
  response_format: { type: 'json_schema'; json_schema: { name: string; schema: Record<string, unknown> } };
};

// The reply body is untrusted until box-reader parses it.
export type ModelClient = { complete(request: ChatRequest): Promise<unknown> };

// Carries the HTTP status only. The upstream body can echo the request, so it stays out of errors and logs.
export class ModelCallError extends Error {
  constructor(readonly status: number) {
    super(`Fireworks returned HTTP ${status}`);
    this.name = 'ModelCallError';
  }
}

// The only place that reads the AI key. Returns null when the server has no key.
export function createModelClient(
  env: Readonly<Record<string, string | undefined>> = process.env,
  send: typeof fetch = fetch,
): ModelClient | null {
  const apiKey = env.FIREWORKS_API_KEY?.trim();
  if (!apiKey) return null;
  const { requestTimeoutMs } = boxReadingConfig.call.value;
  return {
    async complete(request) {
      const response = await send(CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
      if (!response.ok) throw new ModelCallError(response.status);
      return response.json();
    },
  };
}
