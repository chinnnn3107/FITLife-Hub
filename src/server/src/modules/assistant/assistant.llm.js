'use strict';
/**
 * LlmClient (SAD 4.15, API Contract v1.2 Section 6): the only place that talks to a language model.
 * The assistant service only calls isEnabled() and generate(); another model is compared by adding one entry to
 * PROVIDERS and setting AI_PROVIDER in .env. Tests replace generate() with a mocked provider.
 *
 * generate({ system, turns, tools, signal }) -> { parts, usage }
 *   turns: [{ role: 'user' | 'model', parts }]
 *   parts: { text } | { call: { name, args } } | { result: { name, response } }
 *   usage: { inputTokens, outputTokens }
 * A failure throws an LlmError whose kind is 'timeout', 'quota' or 'provider'.
 */
const env = require('../../config/env');

class LlmError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'LlmError';
    this.kind = kind;
  }
}

// ---------- Google Gemini (generateContent REST API, key in the x-goog-api-key header) ----------

function toGeminiPart(part) {
  if (part.raw) return part.raw; // a part returned by Gemini goes back unchanged (it may carry a thought signature)
  if (part.call) return { functionCall: part.call };
  if (part.result) return { functionResponse: part.result };
  return { text: part.text };
}

function fromGeminiPart(part) {
  if (part.functionCall) return { call: { name: part.functionCall.name, args: part.functionCall.args || {} }, raw: part };
  return { text: part.text || '', raw: part };
}

async function geminiGenerate({ system, turns, tools, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.ai.model)}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.ai.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role, parts: t.parts.map(toGeminiPart) })),
        tools: [{ functionDeclarations: tools }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
      }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') throw new LlmError('timeout', 'Gemini did not answer in time.');
    throw new LlmError('provider', 'Gemini cannot be reached.');
  }
  if (res.status === 429) throw new LlmError('quota', 'Gemini rate limit or quota reached.');
  if (!res.ok) throw new LlmError('provider', `Gemini answered HTTP ${res.status}.`);
  const body = await res.json();
  // An answer cut at maxOutputTokens looks complete to the member: use the FALLBACK answer instead.
  if (body.candidates?.[0]?.finishReason === 'MAX_TOKENS') throw new LlmError('provider', 'Gemini stopped at the token limit.');
  const parts = body.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) throw new LlmError('provider', 'Gemini returned no content.');
  return {
    parts: parts.filter((p) => !p.thought).map(fromGeminiPart),
    usage: { inputTokens: body.usageMetadata?.promptTokenCount ?? 0, outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0 },
  };
}

const PROVIDERS = { gemini: { generate: geminiGenerate, configured: () => Boolean(env.ai.apiKey) } };

/** true when a provider is chosen and configured (Gemini needs GEMINI_API_KEY); otherwise every answer is FALLBACK. */
function isEnabled() {
  const provider = PROVIDERS[env.ai.provider];
  return Boolean(provider && provider.configured());
}

function generate(request) {
  return PROVIDERS[env.ai.provider].generate(request);
}

module.exports = { isEnabled, generate, LlmError };
