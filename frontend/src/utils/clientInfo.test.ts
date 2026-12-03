import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../version';
import {
  MAX_USER_AGENT_LENGTH,
  buildVersionReport,
  clientInfo,
  copyText,
  noteDialogClosed,
  notePageError,
  notePageRestore,
  recordViewportEvent,
  resetDialogClosed,
  viewportReport,
} from './clientInfo';

const INFO = {
  app_version: APP_VERSION,
  map_zoom: 11,
  timezone: 'America/Los_Angeles',
  user_agent: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36',
  viewport: 'visual=0,700,1,0',
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('client info (SCRUM-319)', () => {
  it('reads the app version, the resolved timezone and the user agent', () => {
    const info = clientInfo();
    expect(info.app_version).toBe(APP_VERSION);
    // The zoom only comes from the map (SCRUM-320).
    expect(info.map_zoom).toBeNull();
    expect(info.timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '');
    expect(info.user_agent).toBe(navigator.userAgent.slice(0, MAX_USER_AGENT_LENGTH));
    // jsdom has no visual viewport, so the line still names the window and the shell (SCRUM-399).
    expect(info.viewport).toContain('visual=none');
    expect(info.viewport).toContain('win=');
  });

  it('writes the version, zoom, timezone and browser as one pastable block', () => {
    expect(buildVersionReport(INFO).split('\n')).toEqual([
      `Wind Map v${APP_VERSION}`,
      'Map zoom: 11',
      'Timezone: America/Los_Angeles',
      'Browser: Mozilla/5.0 (Macintosh) AppleWebKit/537.36',
    ]);
  });

  it('says unknown for a missing zoom, timezone or agent instead of leaving a blank line', () => {
    const report = buildVersionReport({
      ...INFO,
      map_zoom: null,
      timezone: '',
      user_agent: '',
    });
    expect(report).toContain('Map zoom: unknown');
    expect(report).toContain('Timezone: unknown');
    expect(report).toContain('Browser: unknown');
  });
});

describe('viewport report (SCRUM-399)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('style');
  });

  it('names the numbers a misplaced shell leaves behind in one bounded line', () => {
    vi.stubGlobal('visualViewport', { offsetTop: -56, height: 941, scale: 1, pageTop: 0 });
    const shell = document.createElement('div');
    shell.className = 'app-shell';
    const header = document.createElement('header');
    const main = document.createElement('main');
    const selector = document.createElement('div');
    selector.dataset.testid = 'forecast-time-selector';
    document.body.append(shell, header, main, selector);
    document.documentElement.style.setProperty('--vv-top', '-56px');
    document.documentElement.style.setProperty('--vv-height', '941px');

    const report = viewportReport();
    expect(report).toContain('visual=-56,941,1,0');
    expect(report).toContain(`win=${window.innerWidth}x${window.innerHeight}`);
    expect(report).toContain('vars=-56px,941px');
    expect(report).toMatch(/shell=-?\d/);
    expect(report).toContain('dpr=');
    // The four numbers SCRUM-540 needed and the line did not name: the window's inner height, the
    // page zoom, and the shell's and the selector's boxes with their bottom edges.
    expect(report).toContain(`inner=${window.innerHeight}`);
    expect(report).toMatch(/scale=\d/);
    expect(report).toMatch(/shell=-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,/);
    // The chrome's own boxes, so a displaced navbar is not confused with a displaced shell.
    expect(report).toMatch(/boxes=h:[^ ]+ m:[^ ]+ s:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/);
    // What the browser makes of 100dvh, measured rather than assumed.
    expect(report).toMatch(/dvh=\d/);
    expect(report).toMatch(/screen=\d+x\d+\/\d+,/);
    expect(report).toContain('css=');
    expect(report).toContain('restored=');
  });

  it('keeps the last viewport event with its numbers and the focused element', () => {
    vi.stubGlobal('visualViewport', { offsetTop: 56, height: 700, scale: 1, pageTop: 56 });
    recordViewportEvent('scroll');
    expect(viewportReport()).toContain('last=scroll:56,700:body');
  });

  it('carries the last uncaught error and whether the page was restored', () => {
    notePageError('TypeError: boom at app.js:12');
    notePageRestore(true);
    const report = viewportReport();
    expect(report).toContain('err=TypeError: boom');
    expect(report).toContain('restored=true');
  });

  it('says the browser has no visual viewport instead of guessing one', () => {
    expect(viewportReport()).toContain('visual=none');
  });

  describe('the layout the dialog left behind (SCRUM-404)', () => {
    afterEach(() => resetDialogClosed());

    it('says nothing has closed yet', () => {
      expect(viewportReport()).toContain('closed=-');
    });

    it('carries the window, scroll, variables, shell and boxes the close settled to', () => {
      // The report is written with the form open, so the state after Done had no numbers; five of
      // them are enough to say whether the close put the window back.
      noteDialogClosed();
      const report = viewportReport();
      const closed = report.slice(report.indexOf('closed=') + 'closed='.length);
      expect(closed.startsWith('visual=')).toBe(true);
      expect(closed).toContain('scroll=0,0');
      expect(closed).toContain('vars=');
      expect(closed).toContain('shell=');
      expect(closed).toContain('boxes=h:');
      // The inner height travels with the close (SCRUM-540), so a shell taller than the window reads
      // as one comparison instead of two numbers a reader has to decode.
      expect(closed).toContain('inner=');
      // It reads as one line: the five keys, in the order the ticket reader expects them.
      expect(closed.indexOf('visual=')).toBeLessThan(closed.indexOf('shell='));
      expect(closed.indexOf('shell=')).toBeLessThan(closed.indexOf('boxes='));
    });

    it('survives a reload, because a lost navbar takes the feedback button with it (SCRUM-407)', () => {
      // SCRUM-406 carried closed=- for exactly this reason: the bar was gone, so there was no way
      // to open the dialog again and record the state that broke it.
      noteDialogClosed();
      expect(window.sessionStorage.getItem('windmap:closed-layout')).toContain('visual=');

      // A fresh page view has no memory of the close, only what the browser kept.
      resetDialogClosed();
      window.sessionStorage.setItem('windmap:closed-layout', 'visual=60.5,651,1,60.5 scroll=61');
      expect(viewportReport()).toContain('closed=visual=60.5,651,1,60.5 scroll=61');
    });

    it('stays inside the 900 characters the backend keeps, closed record included (SCRUM-540)', () => {
      noteDialogClosed();
      expect(viewportReport().length).toBeLessThanOrEqual(900);
    });

    it('keeps the last close until another one replaces it', () => {
      noteDialogClosed();
      const first = viewportReport().slice(viewportReport().indexOf('closed='));
      noteDialogClosed();
      expect(viewportReport().slice(viewportReport().indexOf('closed='))).toBe(first);
    });
  });
});

describe('copyText (SCRUM-319)', () => {
  it('reports success when the clipboard accepts the text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('reports a refusal instead of throwing', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyText('hello')).resolves.toBe(false);
  });

  it('reports a refusal when the browser has no clipboard', async () => {
    await expect(copyText('hello')).resolves.toBe(false);
  });
});
