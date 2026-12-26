import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Design Tokens (REQ-8, REQ-19)', () => {
  const tokensDir = path.resolve(process.cwd(), 'src/ui/tokens');

  it('provides all core token stylesheet files', () => {
    const expectedFiles = [
      'colors.css',
      'typography.css',
      'spacing.css',
      'animations.css',
      'index.css',
    ];
    for (const file of expectedFiles) {
      expect(fs.existsSync(path.join(tokensDir, file))).toBe(true);
    }
  });

  it('defines dark and light mode color schemes and semantic surface tokens', () => {
    const colorsCss = fs.readFileSync(path.join(tokensDir, 'colors.css'), 'utf-8');

    const light = colorsCss.slice(colorsCss.indexOf("[data-theme='light']"));
    const dark = colorsCss.slice(0, colorsCss.length - light.length);
    for (const token of ['bg', 'surface', 'border', 'text', 'text-muted', 'error', 'accent-text']) {
      expect(dark).toContain(`--tita-${token}: `);
      expect(light).toContain(`--tita-${token}: `);
    }
    expect(dark).toContain('--tita-primary: #f2b233');
    expect(dark).toContain('--tita-primary-contrast: #1b1408');
    // O verde da identidade antiga não volta.
    expect(colorsCss).not.toContain('#10b981');
  });

  it('defines typography scale and accessible font stacks', () => {
    const typographyCss = fs.readFileSync(path.join(tokensDir, 'typography.css'), 'utf-8');

    expect(typographyCss).toContain('--tita-font-sans');
    expect(typographyCss).toContain('--tita-font-mono');
    expect(typographyCss).toContain('--tita-text-xs');
    expect(typographyCss).toContain('--tita-text-sm');
    expect(typographyCss).toContain('--tita-text-base');
    expect(typographyCss).toContain('--tita-text-lg');
    expect(typographyCss).toContain('--tita-text-xl');
    expect(typographyCss).toContain('--tita-text-2xl');
    expect(typographyCss).toContain('--tita-weight-regular');
    expect(typographyCss).toContain('--tita-weight-semibold');
    expect(typographyCss).toContain('--tita-weight-bold');
  });

  it('enforces min 44x44px touch targets and layout spacing (REQ-8)', () => {
    const spacingCss = fs.readFileSync(path.join(tokensDir, 'spacing.css'), 'utf-8');

    expect(spacingCss).toContain('--tita-touch-min: 44px');
    expect(spacingCss).toContain('--tita-space-1');
    expect(spacingCss).toContain('--tita-space-4');
    expect(spacingCss).toContain('--tita-space-8');
    expect(spacingCss).toContain('--tita-radius-sm');
    expect(spacingCss).toContain('--tita-radius-md');
    expect(spacingCss).toContain('--tita-radius-full');
  });

  it('suppresses non-essential animations when prefers-reduced-motion is active (REQ-8, REQ-19)', () => {
    const animationsCss = fs.readFileSync(path.join(tokensDir, 'animations.css'), 'utf-8');

    expect(animationsCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(animationsCss).toContain('animation-duration: 0.001s !important');
    expect(animationsCss).toContain('transition-duration: 0.001s !important');
  });
});
