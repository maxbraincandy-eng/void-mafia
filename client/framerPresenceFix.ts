import fs from 'fs';
import type { Plugin } from 'vite';

/**
 * framer-motion 11 bug: `usePresence` registers a component with its AnimatePresence and never takes it off again. A
 * `layout` element (live game tile, live stream ring, player card) that had left the page therefore stayed «not finished
 * leaving» for ever: the page's exit never completed, and under mode="wait" every next screen was black until a reload.
 * `register()` already returns its own removal; the fix is to hand that to React as the effect's cleanup.
 */
const FILE = /framer-motion[\\/]dist[\\/]es[\\/]components[\\/]AnimatePresence[\\/]use-presence\.mjs/;
const BUG = /if \(subscribe\)\s*register\(id\);/;
const fix = (code: string): string => {
  // an upgraded framer-motion has to be looked at again, not silently built without the fix
  if (!BUG.test(code)) throw new Error('[framerPresenceFix] use-presence.mjs changed: check the fix is still needed');
  return code.replace(BUG, 'if (subscribe) return register(id);');
};

export const framerPresenceFix = (): Plugin => ({
  name: 'framer-presence-fix',
  enforce: 'pre',
  // the dev server pre-bundles dependencies with esbuild, which does not run `transform`
  config: () => ({ optimizeDeps: { esbuildOptions: { plugins: [{
    name: 'framer-presence-fix',
    setup(b) { b.onLoad({ filter: FILE }, async a => ({ contents: fix(await fs.promises.readFile(a.path, 'utf8')), loader: 'js' })); },
  }] } } }),
  transform: (code, id) => (FILE.test(id) ? { code: fix(code), map: null } : null),
});
