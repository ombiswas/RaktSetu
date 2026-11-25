import { describe, it, expect } from 'vitest';
import { validateEnv } from '../src/config/env.js';

describe('Environment Configuration & Validation', () => {
  it('parses valid environment with default fallback values', () => {
    const rawEnv = {
      MONGO_URI: 'mongodb://localhost:27017/raktsetu',
    };

    const config = validateEnv(rawEnv, { exitOnError: false });

    expect(config.MONGO_URI).toBe('mongodb://localhost:27017/raktsetu');
    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(5000);
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.RATE_LIMIT_MAX).toBe(100);
    expect(config.RATE_LIMIT_WINDOW_MS).toBe(60000);
    expect(config.BODY_LIMIT).toBe('100kb');
  });

  it('throws descriptive error when required MONGO_URI is missing', () => {
    const rawEnv = {
      NODE_ENV: 'test',
    };

    expect(() => {
      validateEnv(rawEnv, { exitOnError: false });
    }).toThrowError(/\[Environment Validation Error\] Invalid configuration:/);

    expect(() => {
      validateEnv(rawEnv, { exitOnError: false });
    }).toThrowError(/MONGO_URI/);
  });

  it('coerces and validates numeric PORT and invalid enum values', () => {
    const rawEnvWithInvalidPort = {
      MONGO_URI: 'mongodb://localhost:27017/raktsetu',
      PORT: 'invalid-number',
    };

    expect(() => {
      validateEnv(rawEnvWithInvalidPort, { exitOnError: false });
    }).toThrowError(/PORT/);

    const rawEnvWithInvalidEnv = {
      MONGO_URI: 'mongodb://localhost:27017/raktsetu',
      NODE_ENV: 'invalid_environment',
    };

    expect(() => {
      validateEnv(rawEnvWithInvalidEnv, { exitOnError: false });
    }).toThrowError(/NODE_ENV/);
  });
});
