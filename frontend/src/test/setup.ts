/** Vitest setup (SCRUM-92 phase 2): runs before every test file. */
import { afterAll, afterEach, beforeAll } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from './msw/server';

// The API is mocked at the request layer (SCRUM-365): every test file starts with the handlers in
// `test/msw/handlers.ts` and calls `server.use(...)` to change the route it cares about.
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

afterEach(() => {
  server.resetHandlers();
  cleanup();
  localStorage.clear(); // saved preferences must not leak between tests (SCRUM-107)
});

afterAll(() => server.close());
