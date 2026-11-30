---
trigger: always_on
description: Require Jest tests for the NestJS server and Vitest tests for the React frontend when writing or changing code.
---

# Unit tests (required)

When you **add or change** application logic in `server/` or `frontend/`, include **tests** in the same change. Do not ship behavior-only diffs without tests unless the user explicitly asks to skip tests.

## Server — Jest

- **Runner**: `cd server && npm test`
- **Layout**: Colocate `*.spec.ts` files next to the module or place E2E coverage under `server/test/`.
- **Dependencies**: Jest and `@nestjs/testing` are already the preferred unit-test tooling; use `supertest` for HTTP integration/E2E tests.
- **Focus**: Pure functions, DTO validation, guard behavior, Prisma service mocks, controller/service boundaries, and dependency edge cases.
- **Testing**: Construct modules with `Test.createTestingModule()` and mock injectable providers. Do not hit the production database or environment.
- **Naming**: Use `describe` and behavior-focused `it`/`test` names.
- **Finish**: Run `npm test`, `npm run test:e2e` for E2E coverage, and fix failures you introduce.

```typescript
// Example: NestJS service
describe('WorkflowsService', () => {
  it('rejects access to a workflow owned by another user', async () => {
    // Create the testing module and assert the existing exception behavior.
  })
})
```

## Frontend — Vitest

- **Runner**: `cd frontend && npm run test` (add script if missing).
- **Layout**: Colocate `*.test.ts` / `*.test.tsx` next to the module, or `src/**/__tests__/`.
- **Dependencies**: `vitest`, `@testing-library/react`, `jsdom` (and `@testing-library/user-event` when needed) as dev deps.
- **Config**: `vitest.config.ts` extending Vite resolve/alias (`@/`).
- **Focus**: Zod schemas, API helpers, hooks (with `@testing-library/react` + QueryClientProvider), components (user-visible behavior). Mock `fetch` / API modules; do not require a live backend for unit tests.
- **Naming**: `describe` the unit; `it`/`test` reads like a spec.
- **Finish**: Run `npm run test` and fix failures you introduce.

```typescript
// Example: schema
import { describe, expect, it } from 'vitest'
import { loginSchema } from './schemas'

it('rejects empty password', () => {
  expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false)
})
```

## Scope

- **Unit tests** exercise one module or layer with mocks/fakes. Integration/E2E tests are optional unless requested.
- Skip trivial tests (e.g. re-export-only files). Test meaningful behavior and regressions.
- Updating existing behavior **updates or removes** obsolete tests; do not leave broken tests.
