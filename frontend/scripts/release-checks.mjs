// The checks of `bun run release`, apart from loading the bundle: which files build/ may hold, whether the build is
// older than src/, whether it holds Lit's licence and no other package, and whether it registers the card. They are
// plain functions so that tests import them; scripts/check-release.mjs is the command-line entry.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

export const CARD = 'hot-water-tank-card';
export const BUNDLE = 'hot-water-tank-card.js';
const LIT_NOTICE = /@license\s*\*\s*Copyright \d{4} Google LLC\s*\*\s*SPDX-License-Identifier: BSD-3-Clause/;
// A phrase that only the full licence text has.
const LIT_LICENCE = 'Redistributions in binary form';
const LIT_MODULE = /\/node_modules\/(?:lit|lit-html|lit-element|@lit\/reactive-element)\/(?!.*\/node_modules\/)/;

/** @param {string} dir @returns {number} newest modification time of a file below dir */
function newest(dir) {
  return Math.max(
    0,
    ...readdirSync(dir, { withFileTypes: true }).map((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? newest(path) : statSync(path).mtimeMs;
    }),
  );
}

/**
 * @param {string} buildDir the directory of the build, with the list of bundled modules that vite.config.ts writes
 * @param {string} srcDir the sources
 * @returns {string} why the bundled modules may not be released, or '' when they may
 */
function moduleProblem(buildDir, srcDir) {
  let modules;
  try {
    modules = /** @type {string[]} */ (JSON.parse(readFileSync(join(buildDir, '.modules.json'), 'utf8')));
  } catch {
    return 'the build has no list of its modules; run bun run build first';
  }
  const src = `${srcDir.replaceAll('\\', '/').replace(/\/$/, '')}/`;
  const foreign = modules.filter((id) => {
    const path = id.replaceAll('\\', '/');
    return !path.startsWith(src) && !LIT_MODULE.test(path);
  });
  return foreign.length ? `the build holds modules of other packages than Lit: ${foreign.join(', ')}` : '';
}

/**
 * @param {string} buildDir the directory of the build
 * @param {string} srcDir the sources the build must not be older than
 * @returns {string} why the build directory may not be released, or '' when it may
 */
function buildProblem(buildDir, srcDir) {
  const files = readdirSync(buildDir).filter((name) => !name.startsWith('.'));
  if (files.length !== 1 || files[0] !== BUNDLE) return `build/ must hold only ${BUNDLE}, found ${files.join(', ')}`;
  const built = join(buildDir, BUNDLE);
  if (statSync(built).mtimeMs < newest(srcDir)) return 'the build is older than src/; run bun run build first';
  const content = readFileSync(built, 'utf8');
  if (!LIT_NOTICE.test(content)) return "the build lost Lit's licence notice";
  if (!content.includes(LIT_LICENCE)) return "the build lacks the full text of Lit's licence";
  return moduleProblem(buildDir, srcDir);
}

/**
 * Imports a bundle with happy-dom's globals, which the caller unregisters.
 * @param {string} bundle
 * @returns {Promise<{ get(tag: string): unknown }>} the custom element registry the bundle filled
 */
export async function loadBundle(bundle) {
  if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register({ url: 'http://localhost/' });
  await import(/* @vite-ignore */ pathToFileURL(bundle).href);
  // customElements is a happy-dom global now; this file is type-checked without the DOM library.
  return /** @type {{ get(tag: string): unknown }} */ (Reflect.get(globalThis, 'customElements'));
}

/**
 * Runs every check on a build and copies it to the target folder only when all pass.
 * @param {{
 *   buildDir: string, targetDir: string, srcDir: string,
 *   load: (bundle: string) => Promise<{ get(tag: string): unknown }>,
 * }} options `load` imports the bundle and returns the custom element registry it filled
 * @returns {Promise<string>} why the build was not copied, or '' when it was
 */
export async function releaseBuild({ buildDir, targetDir, srcDir, load }) {
  const problem = buildProblem(buildDir, srcDir);
  if (problem) return problem;
  const built = join(buildDir, BUNDLE);
  try {
    const registry = await load(built);
    if (!registry.get(CARD)) return `the build does not register ${CARD}`;
  } catch (error) {
    return `the build failed to load: ${String(error)}`;
  }
  // Copy under another name first, so that a failed copy cannot leave half a bundle.
  const temporary = join(targetDir, `.${BUNDLE}.${String(process.pid)}.tmp`);
  try {
    mkdirSync(targetDir, { recursive: true });
    copyFileSync(built, temporary);
    renameSync(temporary, join(targetDir, BUNDLE));
  } catch (error) {
    return `the build could not be copied: ${String(error)}`;
  } finally {
    rmSync(temporary, { force: true });
  }
  return '';
}
