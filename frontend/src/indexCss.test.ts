import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The shell's safe-area and touch rules (SCRUM-521). jsdom cannot lay out a notch or a finger,
 * so the stylesheet is read and its rules checked, the way indexHtml.test reads the shell.
 */
const css = readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8');

describe('index.css phone rules', () => {
  it('keeps the shell below the notch and the legend above the home indicator', () => {
    expect(css).toContain('padding-top: env(safe-area-inset-top, 0px)');
    expect(css).toContain('bottom: max(24px, env(safe-area-inset-bottom, 0px))');
  });

  it('drops the grey tap highlight', () => {
    expect(css).toContain('-webkit-tap-highlight-color: transparent');
  });

  it('gives the zoom control a 44 px target on a coarse pointer', () => {
    expect(css).toMatch(/@media \(pointer: coarse\) \{[\s\S]*\.zoom-control[\s\S]*height: 44px/);
  });
});
