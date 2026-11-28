/**
 * Model choices, routed through Vercel AI Gateway (ADR 0003).
 *
 * The detector and the triage agent use models from different providers, as
 * level 3 of the challenge requires. Every ID was checked against the team's
 * free tier on 2026-11-28; override with env vars without touching code.
 */
export const MODELS = {
  /** Writes the human-readable description of a detected event. */
  detector: process.env.AI_MODEL_DETECTOR ?? "openai/gpt-oss-120b",
  /** Assesses each event and recommends whether to warn passengers. */
  triagem: process.env.AI_MODEL_TRIAGEM ?? "google/gemini-2.5-flash",
  /** Passenger trip agent: plans with tools and checks the route before answering. */
  trajeto: process.env.AI_MODEL_TRAJETO ?? "google/gemini-2.5-flash",
  /** Tried by the Gateway when the primary model fails or is rate limited. */
  reserva: process.env.AI_MODEL_RESERVA ?? "meta/llama-4-scout",
} as const;

/** Gateway provider options: fall back to the reserve model on failure. */
export function gatewayFallback(...models: string[]) {
  return { gateway: { models: models.length ? models : [MODELS.reserva] } };
}
