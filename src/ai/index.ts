/* The AI provider used by the app. To add another provider, implement AiProvider and
   choose it here. Keys always come from the user's settings, never from code. */

import { state } from '../state';
import { createGeminiProvider } from './gemini';
import type { AiProvider } from './provider';

export const ai: AiProvider = createGeminiProvider(state);
