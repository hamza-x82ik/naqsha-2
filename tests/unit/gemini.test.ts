// SIMULATED Gemini: fetch is replaced, so no request leaves the computer and no real key is used.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyHttpError, createGeminiProvider, flashModelsFrom, thinkingConfigFor } from '../../src/ai/gemini';
import { LAYOUT_SCHEMA } from '../../src/ai/prompts';
import { AiError } from '../../src/ai/provider';

const KEY = 'TEST-KEY-not-real-0000000000';
const request = { system: 'system', prompt: 'prompt', schema: LAYOUT_SCHEMA };
const answer = (value: unknown): Response => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
const failure = (status: number, message: string): Response => Response.json({ error: { message } }, { status });

let calls: { url: string; headers: Record<string, string>; body: any }[];
const simulate = (...replies: Response[]): void => {
  vi.stubGlobal('fetch', async (url: string, options: any) => {
    calls.push({ url, headers: options.headers, body: options.body ? JSON.parse(options.body) : null });
    return replies.shift() ?? failure(500, 'no more simulated replies');
  });
};
const provider = (preferredModel = '') => createGeminiProvider({ apiKey: KEY, preferredModel, workingModel: '' });
const failureOf = (promise: Promise<unknown>): Promise<AiError> => promise.then(() => { throw new Error('should fail'); }, (err) => err);

beforeEach(() => { calls = []; vi.useFakeTimers({ toFake: ['setTimeout'] }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Gemini adapter (simulated)', () => {
  it('sends the key only in the header, and no outdated settings (B2)', async () => {
    simulate(answer({ ok: 1 }));
    expect(await provider().requestJson(request)).toEqual({ data: { ok: 1 }, model: 'gemini-flash-latest' });
    const { url, headers, body } = calls[0];
    expect(headers['x-goog-api-key']).toBe(KEY);
    expect(url + JSON.stringify(body)).not.toContain(KEY);
    expect(body.generationConfig).not.toHaveProperty('temperature');
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' }); // the default is slower
    expect(body.generationConfig.responseSchema.type).toBe('OBJECT');
    expect(body.generationConfig.responseSchema.properties.rooms.items.properties.x_ft).toEqual({ type: 'NUMBER' });
  });

  it('falls back to gemini-3.5-flash-lite, then to a model listed for the key (B2)', async () => {
    const models = { models: ['gemini-9-flash', 'gemini-9-flash-image'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) };
    simulate(failure(404, 'not found'), failure(404, 'not found'), Response.json(models), answer({}));
    expect((await provider().requestJson(request)).model).toBe('gemini-9-flash');
    expect(calls[1].url).toContain('/gemini-3.5-flash-lite:');
    expect(calls[1].body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
  });

  it('never sends the old thinkingBudget setting', () => {
    expect(thinkingConfigFor('gemini-2.5-flash')).toBeNull();
    expect(thinkingConfigFor('gemini-3.8-flash')).toEqual({ thinkingLevel: 'low' });
    expect(thinkingConfigFor('gemini-flash-latest')).toEqual({ thinkingLevel: 'low' });
  });

  it('retries once without a setting the model refuses', async () => {
    simulate(failure(400, 'Thinking level is not supported'), failure(400, 'response schema is invalid'), answer({}));
    await provider('gemini-3.8-flash').requestJson(request);
    expect(calls[1].body.generationConfig).not.toHaveProperty('thinkingConfig');
    expect(calls[2].body.generationConfig).not.toHaveProperty('responseSchema');
  });

  const busy = (count: number): Response[] => Array.from({ length: count }, () => failure(503, 'The model is overloaded.'));
  const modelsCalled = (): string[] => calls.map((c) => c.url.match(/models\/([^:]+):/)![1]);

  it('keeps trying a busy server with growing waits, and says so', async () => {
    simulate(...busy(3), answer({ ok: 1 }));
    const progress: string[] = [];
    const reply = provider().requestJson({ ...request, onProgress: (text) => progress.push(text) });
    await vi.advanceTimersByTimeAsync(1_900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await reply).toEqual({ data: { ok: 1 }, model: 'gemini-flash-latest' });
    expect(calls).toHaveLength(4);
    expect(progress[0]).toContain('HTTP 503');
    expect(progress[2]).toContain('4 of 4');
  });

  it('uses the backup model when the main one stays busy, but returns to the main one next time', async () => {
    simulate(...busy(4), answer({ ok: 1 }), answer({ ok: 2 }));
    const gemini = provider();
    const first = gemini.requestJson(request);
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await first).model).toBe('gemini-3.5-flash-lite');
    expect((await gemini.requestJson(request)).model).toBe('gemini-flash-latest');
  });

  it('gives up after every model stayed busy, with all attempts in the details', async () => {
    simulate(...busy(20));
    const failed = failureOf(provider().requestJson(request));
    await vi.advanceTimersByTimeAsync(60_000);
    const err = await failed;
    expect(err.kind).toBe('server');
    expect(err.message).toContain('HTTP 503');
    expect(err.message).toContain('8 times');
    expect(modelsCalled()).toEqual([...Array(4).fill('gemini-flash-latest'), ...Array(4).fill('gemini-3.5-flash-lite')]);
    expect(err.diag.split('\n')).toHaveLength(8);
  });

  it('retries a reached limit only once, and never a refused key', async () => {
    simulate(failure(429, 'quota'), failure(429, 'quota'), answer({}));
    const limited = failureOf(provider().requestJson(request));
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await limited).kind).toBe('rate');
    expect(calls).toHaveLength(2);

    calls = [];
    simulate(failure(400, `API key not valid: ${KEY}`));
    const refused = await failureOf(provider().requestJson(request));
    expect(refused.kind).toBe('auth');
    expect(refused.message + refused.diag).not.toContain(KEY);
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['truncated', { candidates: [{ finishReason: 'MAX_TOKENS' }] }],
    ['blocked', { promptFeedback: { blockReason: 'SAFETY' } }],
    ['empty', { candidates: [] }],
    ['json', { candidates: [{ content: { parts: [{ text: 'Sorry, no plan' }] } }] }]
  ])('explains a %s reply', async (kind, reply) => {
    simulate(Response.json(reply));
    expect((await failureOf(provider().requestJson(request))).kind).toBe(kind);
  });

  it('reports network problems and quota limits clearly', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    expect((await failureOf(provider().requestJson(request))).kind).toBe('network');
    expect(classifyHttpError(429, 'quota', KEY).kind).toBe('rate');
  });

  it('waits 5 minutes for a slow answer, then explains the timeout', async () => {
    vi.stubGlobal('fetch', (_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    let failed: AiError | null = null;
    const request5 = failureOf(provider().requestJson(request)).then((err) => { failed = err; });
    await vi.advanceTimersByTimeAsync(299_000);
    expect(failed).toBeNull();
    await vi.advanceTimersByTimeAsync(1_000);
    await request5;
    expect(failed).toMatchObject({ kind: 'timeout', message: expect.stringContaining('over 5 minutes') });
  });

  it('lists only text Flash models', () => {
    const names = ['gemini-3.8-flash', 'gemini-3.8-flash-image', 'gemini-omni-flash', 'gemini-pro'];
    expect(flashModelsFrom({ models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) })).toEqual(['gemini-3.8-flash']);
  });
});
