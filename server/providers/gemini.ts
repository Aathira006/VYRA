import { GoogleGenAI } from '@google/genai';

function apiKey(): string {
  return process.env.GEMINI_API_KEY || '';
}

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

// Default shared client for text/story planning & multimodal understanding
export const ai = new GoogleGenAI({
  apiKey: apiKey(),
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS & transcription
export const audioAi = new GoogleGenAI({
  apiKey: apiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client with 5-minute timeout for Omni Flash video generation
export const mediaBetaAi = new GoogleGenAI({
  apiKey: apiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

export interface ClassifiedApiError {
  code: 'missing_key' | 'billing_required' | 'quota_exceeded' | 'model_not_found' | 'api_error';
  status: number;
  message: string;
}

export function classifyGeminiError(err: unknown, contextLabel: string): ClassifiedApiError {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (!hasGeminiKey()) {
    return {
      code: 'missing_key',
      status: 503,
      message: `No Gemini API key is configured. Add GEMINI_API_KEY in Settings > Secrets to use ${contextLabel}.`,
    };
  }

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      code: 'billing_required',
      status: 403,
      message: `${contextLabel} was denied by the API (403). Check that your API key in Settings > Secrets is valid and enabled for this model.`,
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota') || lower.includes('billing')) {
    return {
      code: 'billing_required',
      status: 429,
      message: `${contextLabel} hit a quota or billing requirement (429). A paid billing-enabled API key in Settings > Secrets is required for high-tier media generation.`,
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      code: 'model_not_found',
      status: 404,
      message: `${contextLabel} model endpoint returned 404: ${raw}`,
    };
  }

  return {
    code: 'api_error',
    status: 502,
    message: `${contextLabel} failed: ${raw}`,
  };
}
