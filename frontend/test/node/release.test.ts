// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { BUNDLE, CARD, loadBundle, releaseBuild } from '../../scripts/release-checks.mjs';

const NOTICE = `/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */
`;
const LICENCE = '/*!\nRedistributions in binary form must reproduce the above copyright notice\n*/\n';
const BUILD = LICENCE + NOTICE;

let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'card-release-'));
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'build'));
  writeFileSync(join(root, 'src', 'index.ts'), '');
  utimesSync(join(root, 'src', 'index.ts'), 0, 0);
  modules(join(root, 'src', 'index.ts'), '/x/node_modules/lit-html/lit-html.js');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function modules(...ids: readonly string[]): void {
  writeFileSync(join(root, 'build', '.modules.json'), JSON.stringify(ids));
}

type Load = (bundle: string) => Promise<{ get(tag: string): unknown }>;

function releaseWith(content: string, load: Load): Promise<string> {
  writeFileSync(join(root, 'build', BUNDLE), content);
  return releaseBuild({
    buildDir: join(root, 'build'),
    targetDir: join(root, 'target'),
    srcDir: join(root, 'src'),
    load,
  });
}

function release(content: string, registered: readonly string[]): Promise<string> {
  return releaseWith(content, () =>
    Promise.resolve({ get: (tag: string) => (registered.includes(tag) ? Object : undefined) }),
  );
}

const copied = (): boolean => existsSync(join(root, 'target', BUNDLE));

describe('releaseBuild', () => {
  test('copies a build that registers the card', async () => {
    expect(await release(BUILD, [CARD])).toBe('');
    expect(copied()).toBe(true);
  });

  test('refuses a build that does not register the card', async () => {
    expect(await release(BUILD, [])).toContain('does not register');
    expect(copied()).toBe(false);
  });

  test("refuses a build without Lit's licence notice", async () => {
    expect(await release(LICENCE, [CARD])).toContain('licence notice');
    expect(copied()).toBe(false);
  });

  test("refuses a build without the full text of Lit's licence", async () => {
    expect(await release(NOTICE, [CARD])).toContain('full text');
    expect(copied()).toBe(false);
  });

  test('refuses a build with a module of another package', async () => {
    modules(join(root, 'src', 'index.ts'), '\0@oxc-project+runtime@0.1.0/helpers/decorate.js');
    expect(await release(BUILD, [CARD])).toContain('decorate.js');
    expect(copied()).toBe(false);
  });

  test('leaves no temporary file when the copy fails', async () => {
    mkdirSync(join(root, 'target', BUNDLE), { recursive: true });
    expect(await release(BUILD, [CARD])).toContain('could not be copied');
    expect(readdirSync(join(root, 'target'))).toEqual([BUNDLE]);
  });

  test('loads a real module and finds the element it registers', async () => {
    const module = `${BUILD}customElements.define('${CARD}', class extends HTMLElement {});\n`;
    try {
      expect(await releaseWith(module, loadBundle)).toBe('');
      expect(copied()).toBe(true);
    } finally {
      await GlobalRegistrator.unregister();
    }
  });

  test('refuses a build folder with a second file', async () => {
    writeFileSync(join(root, 'build', 'chunk.js'), '');
    expect(await release(BUILD, [CARD])).toContain('must hold only');
    expect(copied()).toBe(false);
  });

  test('refuses a build older than the sources', async () => {
    const later = Date.now() / 1000 + 60;
    utimesSync(join(root, 'src', 'index.ts'), later, later);
    expect(await release(BUILD, [CARD])).toContain('older than src/');
    expect(copied()).toBe(false);
  });
});
