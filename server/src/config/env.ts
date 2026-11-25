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
