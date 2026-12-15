import { dailyLimitFrom, handleAsk, handleStatus, memoryRateLimiter, type TutorEnv } from '../src/platform/tutor/server';

/**
 * Vercel serverless function: the in-site tutor ("המורה").
 *
 *   GET  /api/tutor  -> 200 {enabled:true} when ANTHROPIC_API_KEY is set, else 503. The UI hides the tutor on 503.
 *   POST /api/tutor  -> streams text deltas as server-sent events. Needs a Supabase session token.
 *
 * Off by default: nothing is called until ANTHROPIC_API_KEY is added in the Vercel project settings.
 * The logic is in src/platform/tutor/server.ts, where it has unit tests.
 */

const env = process.env as TutorEnv;
const limiter = memoryRateLimiter(dailyLimitFrom(env));

export function GET(): Response {
  return handleStatus(env);
}

export async function POST(request: Request): Promise<Response> {
  return handleAsk(request, { env, limiter });
}
