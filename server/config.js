import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  dbPath: process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(ROOT_DIR, 'data', 'krikbuzz.sqlite'),
  jwtSecret: process.env.JWT_SECRET || 'krikbuzz-live-dev-secret-change-in-production-2026',
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@123',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 10000)),
  simulatorOneRunDelayMs: Math.max(500, Number(process.env.SIMULATOR_ONE_RUN_DELAY_MS || 10000)),
  simulatorTwoRunDelayMs: Math.max(500, Number(process.env.SIMULATOR_TWO_RUN_DELAY_MS || 15000)),
  simulatorThreeRunDelayMs: Math.max(500, Number(process.env.SIMULATOR_THREE_RUN_DELAY_MS || 20000)),
  simulatorBoundaryDelayMs: Math.max(1000, Number(process.env.SIMULATOR_BOUNDARY_DELAY_MS || 25000)),
  simulatorWicketDelayMs: Math.max(1000, Number(process.env.SIMULATOR_WICKET_DELAY_MS || 45000)),
  demoMaxOvers: Math.max(2, Number(process.env.DEMO_MAX_OVERS || 5)),
  redisUrl: process.env.REDIS_URL || '',
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  instanceId: process.env.INSTANCE_ID || `inst-${process.pid}`,
  chatRateLimitMax: 5,
  chatRateLimitWindowMs: 10_000,
  ai: {
    geminiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    groqKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    openrouterKey: process.env.OPENROUTER_API_KEY || '',
    openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
    openaiKey: process.env.OPENAI_API_KEY || '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  },
};

export function getActiveAiProvider() {
  if (config.ai.geminiKey) return 'gemini';
  if (config.ai.groqKey) return 'groq';
  if (config.ai.openrouterKey) return 'openrouter';
  if (config.ai.openaiKey) return 'openai';
  return 'grounded-local';
}
