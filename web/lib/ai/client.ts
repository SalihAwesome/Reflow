import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { boxReadingConfig } from '../reading/box-reading-config';

// The only place that reads the AI key. Returns null when the server has no key.
export function createModelClient(env: Readonly<Record<string, string | undefined>> = process.env): Anthropic | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  const { requestTimeoutMs, maxRetries } = boxReadingConfig.call.value;
  return new Anthropic({ apiKey, timeout: requestTimeoutMs, maxRetries });
}
