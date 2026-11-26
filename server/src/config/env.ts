import { z } from 'zod';
import dotenv from 'dotenv';

// Load .env file into process.env if present
dotenv.config();

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  BODY_LIMIT: z.string().default('100kb'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-jwt-secret-with-minimum-length-for-raktsetu'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
  PASSWORD_RESET_EXPIRES_IN_HOURS: z.coerce.number().int().positive().default(1),
  BREVO_API_KEY: z.string().optional(),
  ORS_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('noreply@raktsetu.org'),
  APP_URL: z.string().default('http://localhost:5173'),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@raktsetu.org'),
  ML_SERVICE_URL: z.string().url().default('http://localhost:7860'),
  ML_SERVICE_API_KEY: z.string().default('raktsetu-dev-internal-key-secure'),
  MATCHING_STRATEGY: z
    .enum(['hybrid', 'geo_only', 'ml_only', 'proximity_baseline'])
    .default('hybrid'),
  SENTRY_DSN: z.string().optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

export interface ValidateEnvOptions {
  exitOnError?: boolean;
}

export function validateEnv(
  rawEnv: Record<string, string | undefined> = process.env,
  options: ValidateEnvOptions = { exitOnError: true },
): EnvConfig {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formattedErrors = result.error.errors
      .map((issue) => `  - [${issue.path.join('.')}]: ${issue.message}`)
      .join('\n');

    const errorMessage = `[Environment Validation Error] Invalid configuration:\n${formattedErrors}`;

    if (options.exitOnError) {
      console.error(errorMessage);
      process.exit(1);
    }

    throw new Error(errorMessage);
  }

  return result.data;
}
