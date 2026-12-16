/* What the app needs from any AI provider. Gemini is the first implementation; OpenAI,
   Anthropic, NVIDIA or others can be added by writing another AiProvider. Nothing outside
   this folder may depend on one provider's URLs, model names or response format. */

/** Standard JSON Schema (the small subset used by this app). */
export interface JsonSchema {
  type: 'object' | 'array' | 'string' | 'number';
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: readonly string[];
  required?: readonly string[];
}

export interface JsonRequest {
  system: string;
  prompt: string;
  schema: JsonSchema;
  signal?: AbortSignal;
  /** Called with a short text for the user, for example while a busy service is tried again. */
  onProgress?: (text: string) => void;
}

export interface JsonReply {
  /** Parsed but UNTRUSTED data: always pass it through validateLayout(). */
  data: unknown;
  /** The model that actually answered. */
  model: string;
}

export interface AiProvider {
  readonly id: string;
  /** Short description of the automatic model choice, shown in Settings. */
  readonly defaultModels: readonly string[];
  requestJson(request: JsonRequest): Promise<JsonReply>;
  /** Resolves if the key is accepted; otherwise throws an AiError. */
  testKey(key: string): Promise<void>;
  listModels(): Promise<string[]>;
}

export type AiErrorKind =
  | 'auth' | 'permission' | 'model' | 'thinking' | 'schema' | 'rate' | 'server' | 'api'
  | 'timeout' | 'cancelled' | 'network' | 'format' | 'empty' | 'blocked' | 'truncated' | 'json' | 'geometry';

export interface AiErrorDetails { diag?: string; retryable?: boolean }

/** An error whose message is safe and understandable for users. */
export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly retryable: boolean;
  diag: string;

  constructor(kind: AiErrorKind, message: string, details: AiErrorDetails = {}) {
    super(message);
    this.name = 'AiError';
    this.kind = kind;
    this.diag = details.diag ?? '';
    this.retryable = details.retryable ?? false;
  }
}

/** Removes the API key from any text before it can be displayed. */
export function hideSecret(text: unknown, key: string): string {
  const out = String(text || '');
  return key ? out.split(key).join('[hidden]') : out;
}
