import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { loadTls } from './tls.js';

/**
 * `npm start` serves `dist/`. It does not build it, so a pull that changes the
 * client leaves this process serving the last build — the page then behaves like
 * the code you are reading does not exist, which is a long way to chase.
 */
function staleBuild() {
  const at = (path) => statSync(fileURLToPath(new URL(path, import.meta.url))).mtimeMs;

  let built;
  try {
    built = at('../../dist/index.html');
  } catch {
    /** No build at all, which is the one thing this really has to say. */
    return true;
  }

  /**
   * A source that is not there is not a source that is newer. The container
   * image ships `dist/` and `src/server` and nothing else — see the Dockerfile
   * — so reading a missing `src/client` as "out of date" told every deployment
   * to run a build it had already run, and told it every time it started.
   */
  return ['../client', '../../index.html'].some((path) => {
    try {
      return at(path) > built;
    } catch {
      return false;
    }
  });
}

const config = loadConfig();
const tls = await loadTls({ https: process.argv.includes('--https') });

const app = createApp(config, { tls });

/**
 * This machine only, unless someone said otherwise. There are no accounts here
 * and the API spends your key, so reaching the wifi is a decision rather than a
 * default. TLS is that decision made: a phone is the reason to have it.
 *
 * Undefined rather than a wildcard address for the wide case — that is what
 * lets Node take both families where it can and fall back where it cannot.
 */
const local = !config.host && !tls;
const host = local ? '127.0.0.1' : config.host || undefined;

app.listen(config.port, host, () => {
  const scheme = tls ? 'https' : 'http';
  console.log(`debater → ${scheme}://localhost:${config.port}`);
  if (!local) {
    console.log(`        → ${scheme}://<this machine on the wifi>:${config.port}`);
  }
  if (staleBuild()) {
    console.warn('dist/ is missing or older than src/ — run `npm run build`'
      + ' (or `npm run preview`), or this serves the previous build.');
  }
  if (!config.apiKey && !config.xai.apiKey) {
    console.warn('neither OPENAI_API_KEY nor XAI_API_KEY is set — /api/* will fail until one is.');
  }
  console.log(`engine → ${config.engine}`
    + `${config.engine === 'xai' && !config.xai.apiKey ? ' (no XAI_API_KEY — it cannot dial)' : ''}`);
  const { turns, seconds } = config.caps;
  console.log(`caps → ${turns} turns, ${Math.round(seconds / 60)} minutes, then it hangs up`);
  const names = app.connectors.names;
  console.log(names.length ? `connectors → ${names.join(', ')}` : 'connectors → none registered');
});
