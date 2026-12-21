import { createStyleStore, PLUGIN_VERSION } from '../../lib/store.mjs';
import { createCdpHost } from '../../lib/cdp-host.mjs';
import { startWebUi } from '../../lib/web-ui.mjs';

const store = createStyleStore();
const cdpHost = createCdpHost({
  store,
  onLog: msg => console.log(`[project-style] ${msg}`),
});

const web = await startWebUi({ store, cdpHost });
cdpHost.start();

store.writeRuntime({
  version: PLUGIN_VERSION,
  port: web.port,
  dataDir: store.dataDir,
});

console.log(`[project-style] Sidecar đang chạy tại http://127.0.0.1:${web.port}`);

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  cdpHost.stop();
  await web.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
