import 'reflect-metadata'

import { validateEnv } from './env'

describe('validateEnv', () => {
  const validBaseEnv = {
    DATABASE_URL: 'postgresql://app:app@localhost:5432/agentic_workflow',
    SECRET_KEY: 'super-secret',
    CREDENTIALS_ENCRYPTION_KEY: 'a'.repeat(64),
  }

  it('applies defaults and validates optional Redis, Node, and Resend variables', () => {
    const env = validateEnv({
      ...validBaseEnv,
      NODE_ENV: 'production',
      RESEND_API_KEY: 're_test',
      RESEND_FROM_EMAIL: 'noreply@example.com',
    })

    expect(env.PORT).toBe(8001)
    expect(env.REDIS_HOST).toBe('localhost')
    expect(env.REDIS_PORT).toBe(6379)
    expect(env.WORKER_ENABLED).toBe(true)
    expect(env.NODE_ENV).toBe('production')
    expect(env.RESEND_API_KEY).toBe('re_test')
    expect(env.RESEND_FROM_EMAIL).toBe('noreply@example.com')
  })

  it('throws when required variables are missing or malformed', () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgres://...', SECRET_KEY: 'x' })).toThrow()
  })
})
