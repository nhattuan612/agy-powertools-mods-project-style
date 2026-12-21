import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT_BUNDLE_PATH = fileURLToPath(new URL('./client-bundle.js', import.meta.url));
const BRIDGE_NAME = '__ptmodProjectStyleBridge';

export function resolveDevToolsPortFile() {
  if (process.env.ANTIGRAVITY_USER_DATA_DIR) {
    return join(process.env.ANTIGRAVITY_USER_DATA_DIR, 'DevToolsActivePort');
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
    return join(appData, 'Antigravity', 'DevToolsActivePort');
  }
  const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(xdg, 'Antigravity', 'DevToolsActivePort');
}

function readDebugPort() {
  const portFile = resolveDevToolsPortFile();
  if (!existsSync(portFile)) return 0;
  try {
    const [raw] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
    const port = Number(raw);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : 0;
  } catch {
    return 0;
  }
}

function isMainAntigravityTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '');
  if (url.startsWith('devtools://') || url.startsWith('data:')) return false;
  // Antigravity main UI chạy trên localhost port động (http://127.0.0.1:<port>/c/... hoặc /?project=...)
  if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
    if (url.includes('/c/') || url.includes('project=') || /Antigravity/i.test(String(target.title || ''))) {
      return true;
    }
  }
  return /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url);
}

export function createCdpHost({ store, onLog = () => {} }) {
  const sessions = new Map(); // targetId -> { ws, nextId, pending, url }
  let scanTimer = null;
  let stopped = false;
  let lastLang = '';

  function loadBundle() {
    return readFileSync(CLIENT_BUNDLE_PATH, 'utf8');
  }

  function sendCommand(session, method, params = {}) {
    return new Promise((resolve, reject) => {
      if (session.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket đã đóng'));
        return;
      }
      const id = ++session.nextId;
      const timer = setTimeout(() => {
        session.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 6000);
      session.pending.set(id, { resolve, reject, timer });
      session.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function pushConfigToSession(session) {
    const cfg = JSON.stringify(store.getClientConfig());
    try {
      await sendCommand(session, 'Runtime.evaluate', {
        expression: `globalThis.__ptmodProjectStyle?.applyConfig(${cfg});`,
        returnByValue: false,
      });
    } catch {
      // Cửa sổ có thể đang reload
    }
  }

  function broadcastConfig() {
    for (const session of sessions.values()) {
      void pushConfigToSession(session);
    }
  }

  async function handleBridgeCall(session, rawPayload) {
    let msg;
    try {
      msg = JSON.parse(rawPayload);
    } catch {
      return;
    }
    const { reqId, action, payload } = msg || {};
    let ok = true;
    let result = null;
    let error = '';
    try {
      switch (action) {
        case 'syncProjects':
          result = store.syncProjects(payload?.projects || []);
          break;
        case 'saveProjectStyle':
          result = store.saveProjectStyle(payload?.projectId, payload?.patch || {});
          broadcastConfig();
          break;
        case 'deleteProjectStyle':
          result = store.deleteProjectStyle(payload?.projectId);
          broadcastConfig();
          break;
        case 'saveConversationStyle':
          result = store.saveConversationStyle(payload?.conversationId, payload?.patch || {});
          broadcastConfig();
          break;
        case 'deleteConversationStyle':
          result = store.deleteConversationStyle(payload?.conversationId);
          broadcastConfig();
          break;
        case 'setGlobalOptions':
          result = store.setGlobalOptions(payload || {});
          broadcastConfig();
          break;
        default:
          ok = false;
          error = `Hành động không hỗ trợ: ${action}`;
      }
    } catch (err) {
      ok = false;
      error = err?.message || String(err);
    }

    if (reqId) {
      const expression = `globalThis.__ptmodProjectStyle?.handleBridgeResponse(${JSON.stringify(reqId)}, ${JSON.stringify(ok)}, ${JSON.stringify(result)}, ${JSON.stringify(error)});`;
      sendCommand(session, 'Runtime.evaluate', { expression }).catch(() => {});
    }
  }

  async function attachTarget(target) {
    if (sessions.has(target.id)) return;
    let ws;
    try {
      ws = new WebSocket(target.webSocketDebuggerUrl);
    } catch {
      return;
    }
    const session = { id: target.id, url: target.url, ws, nextId: 0, pending: new Map() };
    sessions.set(target.id, session);

    ws.onmessage = event => {
      let data;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (data.id && session.pending.has(data.id)) {
        const entry = session.pending.get(data.id);
        clearTimeout(entry.timer);
        session.pending.delete(data.id);
        if (data.error) entry.reject(new Error(data.error.message || 'CDP error'));
        else entry.resolve(data.result);
        return;
      }
      if (data.method === 'Runtime.bindingCalled' && data.params?.name === BRIDGE_NAME) {
        void handleBridgeCall(session, data.params.payload);
      }
    };

    const cleanup = () => {
      for (const entry of session.pending.values()) clearTimeout(entry.timer);
      session.pending.clear();
      sessions.delete(target.id);
    };
    ws.onclose = cleanup;
    ws.onerror = cleanup;

    try {
      await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        setTimeout(() => reject(new Error('WS open timeout')), 4000);
      });

      // Xác nhận đúng cửa sổ Antigravity có sidebar hoặc adapter
      const probe = await sendCommand(session, 'Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(globalThis.__agyNativeAdapter || document.querySelector('[data-testid="conversation-list-sidebar"]'))`,
      });
      if (!probe?.result?.value) {
        ws.close();
        return;
      }

      await sendCommand(session, 'Runtime.enable');
      await sendCommand(session, 'Runtime.addBinding', { name: BRIDGE_NAME });

      const bundle = loadBundle();
      await sendCommand(session, 'Runtime.evaluate', { expression: bundle });
      await pushConfigToSession(session);
      onLog(`Đã gắn vào cửa sổ: ${target.title || target.id}`);
    } catch {
      try { ws.close(); } catch {}
      cleanup();
    }
  }

  async function scan() {
    if (stopped) return;
    try {
      const cfg = store.getClientConfig();
      if (lastLang && cfg.language !== lastLang) {
        broadcastConfig();
      }
      lastLang = cfg.language;
    } catch {}
    const port = readDebugPort();
    if (!port) return;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return;
      const targets = await res.json();
      if (!Array.isArray(targets)) return;
      const liveIds = new Set(targets.map(t => t.id));
      for (const [id, session] of sessions) {
        if (!liveIds.has(id)) {
          try { session.ws.close(); } catch {}
          sessions.delete(id);
        }
      }
      for (const target of targets) {
        if (isMainAntigravityTarget(target)) {
          void attachTarget(target);
        }
      }
    } catch {
      // Antigravity có thể đang khởi động lại
    }
  }

  function start() {
    stopped = false;
    void scan();
    scanTimer = setInterval(() => void scan(), 3000);
    scanTimer.unref?.();
  }

  function stop() {
    stopped = true;
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    for (const session of sessions.values()) {
      try {
        session.ws.send(JSON.stringify({
          id: ++session.nextId,
          method: 'Runtime.evaluate',
          params: { expression: 'globalThis.__ptmodProjectStyle?.dispose?.();' },
        }));
        session.ws.close();
      } catch {}
    }
    sessions.clear();
  }

  function connectedCount() {
    return sessions.size;
  }

  return {
    start,
    stop,
    scan,
    broadcastConfig,
    connectedCount,
  };
}
