/**
 * The shared MSW server (SCRUM-365). `setup.ts` starts it for every test file, so a test gets the
 * default handlers from `handlers.ts` and overrides only the routes it is about.
 */
import { setupServer } from 'msw/node';
import { handlers } from './handlers';

export const server = setupServer(...handlers);

export { http, HttpResponse, delay } from 'msw';
