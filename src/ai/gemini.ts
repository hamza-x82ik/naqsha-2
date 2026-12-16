/* Google Gemini adapter (REST generateContent).
   Checked against Google's documentation on 16 December 2026:
   - gemini-2.5-flash is deprecated; gemini-3.5-flash-lite is its documented replacement.
   - temperature is ignored by current models and will be rejected by future ones: not sent.
   - thinkingBudget is replaced by thinkingLevel.
   - responseSchema is marked deprecated but still accepted. Moving to responseFormat needs
     a live test with a real key first. */

import { sleep } from '../util';
import { AiError, hideSecret } from './provider';
import type { AiProvider, JsonReply, JsonRequest, JsonSchema } from './provider';

const PRIMARY_MODEL = 'gemini-flash-latest';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// Detailed requests took more than 2 minutes in the owner's live test, so allow 5 minutes per request.
const API_TIMEOUT_MS = 300000;
const LIST_MODELS_TIMEOUT_MS = 20000;
// Google recommends several retries with growing waits for a busy server (HTTP 5xx). A reached
// limit (429) is retried once only, because more requests could use up the quota.
const RETRY_DELAYS_MS = { server: [2000, 4000, 8000], rate: [2500] };

/** Live settings object (the app passes its own state). */
export interface GeminiSettings {
  apiKey: string;
  /** Optional model chosen in Settings; tried first. */
  preferredModel: string;
  /** Last model that answered; updated by the adapter. */
  workingModel: string;
}

interface HttpResult { ok: boolean; status: number; data: any; errorMessage: string }

const CANCELLED = 'Generation cancelled. Your previous design has been preserved.';

/**
 * One HTTP request with a timeout and an optional cancel signal. The body is read
 * INSIDE the timeout window, so a slow body cannot hang forever.
 */
async function fetchJson(url: string, options: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<HttpResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const forwardAbort = (): void => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', forwardAbort);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (res.ok && data === null) throw new AiError('format', 'Gemini returned an unreadable response. Please try again.', { diag: `HTTP ${res.status}, body was not JSON` });
    const errorMessage = (!res.ok && data?.error?.message) || res.statusText || '';
    return { ok: res.ok, status: res.status, data, errorMessage };
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      if (timedOut) {
        throw new AiError('timeout', `The AI took too long to respond (over ${timeoutMs >= 60000 ? `${Math.round(timeoutMs / 60000)} minutes` : `${Math.round(timeoutMs / 1000)} seconds`}). Your previous design has been preserved. Try again or load the sample.`);
      }
      throw new AiError('cancelled', CANCELLED);
    }
    throw new AiError('network', 'Could not reach the Gemini API. Check your internet connection and try again. Your previous design has been preserved.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

/** Maps an HTTP error to a user-friendly error. */
export function classifyHttpError(status: number, message: string, key: string): AiError {
  const m = String(message || '').toLowerCase();
  const diag = `HTTP ${status}: ${hideSecret(message, key).slice(0, 300)}`;
  if (status === 400 && (m.includes('api key not valid') || m.includes('api_key_invalid') || m.includes('api key expired') || m.includes('api key not found'))) {
    return new AiError('auth', 'Gemini rejected the API key (invalid or expired). Open Settings and check or replace the key.', { diag });
  }
  if (status === 401 || status === 403) {
    return new AiError('permission', 'Gemini refused this key. It may be restricted, disabled or expired, or the Generative Language API is not enabled for it.', { diag });
  }
  if (status === 404) return new AiError('model', 'The selected Gemini model is not available for this API key.', { diag });
  if (status === 400 && m.includes('thinking')) return new AiError('thinking', 'This model does not accept the thinking setting.', { diag });
  if (status === 400 && m.includes('model') && (m.includes('not found') || m.includes('not supported') || m.includes('unsupported') || m.includes('not available'))) {
    return new AiError('model', 'The selected Gemini model is not supported for this request.', { diag });
  }
  if (status === 400 && (m.includes('schema') || m.includes('unknown name') || m.includes('invalid json payload'))) {
    return new AiError('schema', 'Gemini did not accept the structured-output schema.', { diag });
  }
  if (status === 429) return new AiError('rate', 'Gemini rate limit or quota reached. Wait a minute and try again, or load the sample.', { retryable: true, diag });
  if (status >= 500) return new AiError('server', `Google’s Gemini service had a temporary problem (HTTP ${status}). Please try again in a few minutes.`, { retryable: true, diag });
  return new AiError('api', 'Gemini returned an error. See technical details below.', { diag });
}

/** Low thinking keeps answers fast. Every current Flash model (Gemini 3 and newer) accepts it,
    so it is also sent for the "latest" aliases, whose default level is slower. If a model ever
    refuses it, the request is repeated without it. */
export function thinkingConfigFor(model: string): { thinkingLevel: 'low' } | null {
  return /^gemini-([3-9]\b.*flash|flash(-lite)?-latest$)/.test(model) ? { thinkingLevel: 'low' } : null;
}

/** Gemini's responseSchema uses upper-case type names. */
function toGeminiSchema(schema: JsonSchema): Record<string, unknown> {
  return {
    type: schema.type.toUpperCase(),
    ...(schema.enum && { enum: schema.enum }),
    ...(schema.properties && { properties: Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, toGeminiSchema(v)])) }),
    ...(schema.items && { items: toGeminiSchema(schema.items) }),
    ...(schema.required && { required: schema.required })
  };
}

function buildRequestBody(request: JsonRequest, useSchema: boolean, thinking: object | null): object {
  return {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
    generationConfig: {
      maxOutputTokens: 16384,
      responseMimeType: 'application/json',
      ...(useSchema && { responseSchema: toGeminiSchema(request.schema) }),
      ...(thinking && { thinkingConfig: thinking })
    }
  };
}

/** Pulls the JSON out of a generateContent response, handling all failure shapes. */
export function extractJson(data: any): unknown {
  if (!data || typeof data !== 'object') throw new AiError('format', 'Gemini returned an unexpected response format.');
  if (data.promptFeedback?.blockReason) {
    throw new AiError('blocked', 'Gemini blocked this request. Try rephrasing your requirements.', { diag: `blockReason: ${data.promptFeedback.blockReason}` });
  }
  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate) throw new AiError('empty', 'Gemini returned an empty response. Please try again.');
  if (['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'RECITATION'].includes(candidate.finishReason)) {
    throw new AiError('blocked', 'Gemini stopped the response. Try rephrasing your requirements.', { diag: `finishReason: ${candidate.finishReason}` });
  }
  if (candidate.finishReason === 'MAX_TOKENS') {
    throw new AiError('truncated', 'The AI’s answer was cut off (too long). Try fewer rooms or simpler requirements.', { diag: 'finishReason: MAX_TOKENS' });
  }
  const parts: any[] = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
  let text: string = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  if (!text) throw new AiError('empty', 'Gemini returned no layout. Please try again.');
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last <= first) throw new AiError('json', 'The AI’s answer was not valid JSON. Please try again.');
  try {
    return JSON.parse(text.slice(first, last + 1));
  } catch {
    throw new AiError('json', 'The AI’s answer was not valid JSON (it may be incomplete). Please try again.');
  }
}

/** Text Flash models that support generateContent. */
export function flashModelsFrom(data: any): string[] {
  const models: any[] = data?.models ?? [];
  return models
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((n) => n.includes('flash') && !/(image|tts|audio|live|embedding|vision|thinking|omni)/.test(n));
}

export function createGeminiProvider(settings: GeminiSettings): AiProvider {
  const listRaw = (pageSize: number, key: string, signal?: AbortSignal): Promise<HttpResult> =>
    fetchJson(`${API_BASE}/models?pageSize=${pageSize}`, { headers: { 'x-goog-api-key': key } }, LIST_MODELS_TIMEOUT_MS, signal);

  // One model, with limited retries for temporary errors only.
  async function requestModel(model: string, request: JsonRequest, attempts: string[]): Promise<unknown> {
    const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    let useSchema = true;
    let thinking = thinkingConfigFor(model);
    const started = performance.now();
    let retries = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (request.signal?.aborted) throw new AiError('cancelled', CANCELLED);
      const r = await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
        body: JSON.stringify(buildRequestBody(request, useSchema, thinking))
      }, API_TIMEOUT_MS, request.signal);
      if (r.ok) return extractJson(r.data);
      const err = classifyHttpError(r.status, r.errorMessage, settings.apiKey);
      err.diag = `${model} · ${err.diag}`;
      attempts.push(err.diag);
      if (err.kind === 'thinking' && thinking) { thinking = null; continue; }   // retry without thinking setting
      if (err.kind === 'schema' && useSchema) { useSchema = false; continue; }  // retry without schema
      const waits = err.kind === 'server' ? RETRY_DELAYS_MS.server : RETRY_DELAYS_MS.rate;
      if (err.retryable && retries < waits.length && performance.now() - started < API_TIMEOUT_MS) {
        request.onProgress?.(`${err.kind === 'server' ? 'Gemini had a temporary problem' : 'Gemini limit reached'} (HTTP ${r.status}). Trying again, ${retries + 2} of ${waits.length + 1}…`);
        await sleep(waits[retries++] + Math.random() * 500); // the random part spreads out retries, as Google advises
        continue;
      }
      throw err; // auth / permission / model errors are never retried here
    }
    throw new AiError('api', 'Gemini request failed after retries.');
  }

  // If the default models are unavailable, look for another Flash model on this key.
  async function discoverFlashModel(alreadyTried: string[], signal?: AbortSignal): Promise<string | null> {
    try {
      const r = await listRaw(200, settings.apiKey, signal);
      if (!r.ok) return null;
      const score = (n: string): number => (/(preview|exp)/.test(n) ? 2 : 0) + (n.includes('lite') ? 1 : 0);
      const names = flashModelsFrom(r.data).filter((n) => !alreadyTried.includes(n)).sort((a, b) => score(a) - score(b));
      return names[0] ?? null;
    } catch (err) {
      if (err instanceof AiError && err.kind === 'cancelled') throw err;
      return null;
    }
  }

  return {
    id: 'gemini',
    defaultModels: [PRIMARY_MODEL, FALLBACK_MODEL],

    async requestJson(request: JsonRequest): Promise<JsonReply> {
      const attempts: string[] = [];
      let busy = 0; // models that answered only with temporary server errors
      const answer = async (model: string): Promise<JsonReply> => {
        const data = await requestModel(model, request, attempts);
        if (!busy) settings.workingModel = model; // a busy main model is tried first again next time
        return { data, model };
      };
      const candidates = [...new Set([settings.preferredModel, settings.workingModel, PRIMARY_MODEL, FALLBACK_MODEL].filter(Boolean))];
      let lastError: unknown = null;
      let serverError: AiError | null = null;
      for (const model of candidates) {
        if (busy) request.onProgress?.(`The problem continues. Trying the backup model ${model}…`);
        try {
          return await answer(model);
        } catch (err) {
          lastError = err;
          if (!(err instanceof AiError) || (err.kind !== 'model' && err.kind !== 'server')) {
            if (err instanceof AiError && busy) err.diag = [...new Set([...attempts, err.diag])].filter(Boolean).join('\n');
            throw err;
          }
          if (err.kind === 'server') { busy++; serverError = err; }
        }
      }
      if (serverError) {
        throw new AiError('server', `${serverError.message} Naqsha tried ${attempts.length} times. Your design has not changed.`, { diag: attempts.join('\n') });
      }
      const discovered = await discoverFlashModel(candidates, request.signal);
      if (discovered) return answer(discovered);
      throw lastError;
    },

    async testKey(key: string): Promise<void> {
      const r = await listRaw(1, key);
      if (!r.ok) throw classifyHttpError(r.status, r.errorMessage, key);
    },

    async listModels(): Promise<string[]> {
      const r = await listRaw(200, settings.apiKey);
      if (!r.ok) throw classifyHttpError(r.status, r.errorMessage, settings.apiKey);
      return flashModelsFrom(r.data);
    }
  };
}
