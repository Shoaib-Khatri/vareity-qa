import { GoogleGenAI, type Interactions } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let hydrogenRateLimitedUntil = 0;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  const msg = typeof record.message === 'string' ? record.message : '';
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit')) {
    return 429;
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('overloaded')) {
    return 503;
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('400') || msg.includes('API_KEY_INVALID')) return 400;
  return undefined;
}

function isRetryableModelFallbackError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 429 || status === 503 || status === 504 || status === 408) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('unavailable')
  );
}

export interface StructuredInteractionOptions {
  input: Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming['input'];
  systemInstruction: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'low' | 'medium' | 'high';
  timeoutMs?: number;
}

/**
 * Runs a fast, resilient Gemini Interactions API call returning JSON.
 * Uses fail-fast retries on gemini-4-hydrogen so daily 429/503 responses never
 * stall for 100-300s, automatically falling back to gemini-3.5-flash-lite.
 */
export async function createStructuredInteraction(
  options: StructuredInteractionOptions
) {
  const ai = getGeminiClient();
  const timeoutMs = options.timeoutMs ?? 28_000;
  const now = Date.now();
  const skipHydrogen = now < hydrogenRateLimitedUntil;

  const responseFormat = {
    type: 'text' as const,
    mime_type: 'application/json',
    schema: options.schema,
  };

  if (!skipHydrogen) {
    try {
      return await ai.interactions.create(
        {
          model: 'gemini-4-hydrogen',
          store: false,
          system_instruction: options.systemInstruction,
          input: options.input,
          ...(options.thinkingLevel
            ? { generation_config: { thinking_level: options.thinkingLevel } }
            : {}),
          response_format: responseFormat,
        },
        {
          timeout_ms: timeoutMs,
          retries: { strategy: 'none' },
        }
      );
    } catch (err) {
      const status = getErrorStatus(err);
      if (status === 429) {
        // Avoid stalling subsequent requests for 5 minutes when daily quota is exhausted
        hydrogenRateLimitedUntil = Date.now() + 5 * 60 * 1000;
      }
      if (!isRetryableModelFallbackError(err)) {
        throw err;
      }
    }
  }

  return await ai.interactions.create(
    {
      model: 'gemini-3.5-flash-lite',
      store: false,
      system_instruction: options.systemInstruction,
      input: options.input,
      response_format: responseFormat,
    },
    {
      timeout_ms: timeoutMs,
      retries: {
        strategy: 'attempt-count-backoff',
        maxRetries: 1,
        backoff: { initialInterval: 500, maxInterval: 2000, exponent: 2, maxElapsedTime: 4000 },
      },
    }
  );
}

export function formatGeminiError(
  err: unknown,
  fallbackMessage: string
): { message: string; status: number } {
  const status = getErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : fallbackMessage;

  if (status === 429) {
    return {
      status: 429,
      message:
        'Gemini API rate limit reached on the current key. Please retry shortly or select a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (status === 403 || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: status || 403,
      message:
        'Gemini API key was rejected. Please verify your API key in Settings > Secrets.',
    };
  }
  if (status === 503 || rawMessage.toLowerCase().includes('timeout')) {
    return {
      status: 503,
      message: 'AI service timed out or is temporarily busy. Please try again in a moment.',
    };
  }

  return { status: 500, message: rawMessage || fallbackMessage };
}
