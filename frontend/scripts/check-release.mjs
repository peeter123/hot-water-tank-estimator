// Last step of `bun run release` (after the checks and the build): loads the build from build/ in happy-dom and
// copies it into the integration's frontend/ folder only when it registers the card (see release-checks.mjs).
import { fileURLToPath } from 'node:url';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { loadBundle, releaseBuild } from './release-checks.mjs';

const path = (/** @type {string} */ relative) => fileURLToPath(new URL(relative, import.meta.url));

const failure = await releaseBuild({
  buildDir: path('../build/'),
  targetDir: path('../../custom_components/hot_water_tank_estimator/frontend/'),
  srcDir: path('../src/'),
  load: loadBundle,
});
if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();

// Exit explicitly (a timer started by the bundle would keep Node alive), after the message is flushed.
const stream = failure ? process.stderr : process.stdout;
const message = failure
  ? `release: ${failure}; the integration's bundle was not touched.\n`
  : "release: the card registers; copied build/ to the integration's frontend/ folder.\n";
stream.write(message, () => process.exit(failure ? 1 : 0));
