import {
  installGeminiKeyRotation,
  type GeminiKeyEnv,
} from './_shared/geminiKeyRotation.ts';

/**
 * Runs before every /api/* Pages Function. Installs backend-only Gemini
 * API key rotation (slots GEMINI_API_KEY / _1.._4 from secret env vars)
 * so chat, image, video, TTS, transcription and website-builder calls
 * automatically switch to the next key on a quota limit and return to
 * slot 1 first after the daily reset. Keys are never sent to the frontend.
 */
export const onRequest = async (context: {
  env: GeminiKeyEnv;
  next: () => Promise<Response>;
}): Promise<Response> => {
  installGeminiKeyRotation(context.env);
  return context.next();
};
