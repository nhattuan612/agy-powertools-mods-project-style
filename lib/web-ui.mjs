import { createServer } from 'node:http';
import { PALETTE, DEFAULT_EMOJIS, PLUGIN_VERSION, MAX_ICON_BYTES } from './store.mjs';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_ICON_BYTES * 2 + 65536) {
        reject(new Error('Dữ liệu gửi lên quá lớn.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Định dạng JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function renderAuxPaneHtml() {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Project Style — Màu &amp; Icon Dự Án</title>
  <style>
    :root {
      color-scheme: dark light;
      --bg: #0f1115;
      --card: #171a21;
      --card-2: #1f242e;
      --border: rgba(148, 163, 184, 0.18);
      --fg: #eef2f6;
      --muted: #94a3b8;
      --accent: #a78bfa;
      --danger: #f87171;
      --ok: #34d399;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f6f7f9;
        --card: #ffffff;
        --card-2: #f1f5f9;
        --border: rgba(15, 23, 42, 0.12);
        --fg: #0f172a;
        --muted: #64748b;
        --accent: #7c3aed;
        --danger: #dc2626;
        --ok: #059669;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 14px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      background: var(--bg);
      color: var(--fg);
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .title {
      font-size: 15px;
      font-weight: 600;
      margin: 0;
    }
    .sub {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--muted);
      white-space: nowrap;
    }
    .badge.ok { color: var(--ok); border-color: rgba(52, 211, 153, 0.35); }
    .panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 12px;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .seg {
      display: inline-flex;
      background: var(--card-2);
      border-radius: 8px;
      padding: 2px;
      gap: 2px;
      border: 1px solid var(--border);
    }
    .seg button {
      border: none;
      background: transparent;
      color: var(--muted);
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
    }
    .seg button.active {
      background: var(--accent);
      color: #fff;
      font-weight: 500;
    }
    .switch {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 12px;
    }
    .search {
      width: 100%;
      height: 34px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--fg);
      padding: 0 11px;
      font-size: 13px;
      margin-bottom: 12px;
      outline: none;
    }
    .search:focus { border-color: var(--accent); }
    .project-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 12px;
      margin-bottom: 10px;
    }
    .project-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: pointer;
    }
    .project-preview {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      padding: 4px 8px;
      border-radius: 7px;
      flex: 1;
    }
    .icon-box {
      width: 18px;
      height: 18px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 14px;
      border-radius: 4px;
      overflow: hidden;
    }
    .icon-box img { width: 18px; height: 18px; object-fit: cover; border-radius: 4px; }
    .project-name {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .count {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
    }
    .editor {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .label {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      margin: 8px 0 6px;
    }
    .color-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 7px;
    }
    .divider {
      width: 1px;
      height: 18px;
      background: var(--border);
      flex-shrink: 0;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 11px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: rgba(255,255,255,0.04);
      color: var(--fg);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }
    .pill.active {
      border-color: #3b82f6;
      box-shadow: 0 0 0 1px rgba(59,130,246,0.45);
      background: rgba(59,130,246,0.14);
    }
    .dot-accent {
      width: 9px;
      height: 9px;
      border-radius: 9999px;
      background: #3b82f6;
    }
    .dot-rainbow {
      width: 11px;
      height: 11px;
      border-radius: 9999px;
      background: conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ec4899, #ef4444);
    }
    .circles {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .circle {
      width: 24px;
      height: 24px;
      border-radius: 9999px;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
    }
    .circle.active {
      box-shadow: 0 0 0 2px var(--card), 0 0 0 3.5px #3b82f6;
    }
    .slider-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-top: 10px;
    }
    .slider-title {
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .slider {
      -webkit-appearance: none;
      appearance: none;
      flex: 1;
      height: 6px;
      border-radius: 9999px;
      background: rgba(148,163,184,0.22);
      outline: none;
      cursor: pointer;
    }
    .slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 16px;
      height: 16px;
      border-radius: 9999px;
      background: var(--card);
      border: 2px solid #3b82f6;
      box-shadow: 0 0 0 2px rgba(59,130,246,0.22);
      cursor: pointer;
    }
    .slider-val {
      font-size: 11.5px;
      color: var(--muted);
      min-width: 72px;
      text-align: right;
      white-space: nowrap;
    }
    .emojis {
      display: grid;
      grid-template-columns: repeat(8, 1fr);
      gap: 4px;
    }
    .emoji-btn {
      height: 30px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      cursor: pointer;
      font-size: 16px;
    }
    .emoji-btn:hover { background: var(--card-2); }
    .emoji-btn.active { border-color: #3b82f6; background: rgba(59,130,246,0.18); }
    .btn {
      border: 1px solid var(--border);
      background: var(--card-2);
      color: var(--fg);
      border-radius: 9999px;
      padding: 5px 11px;
      font-size: 11.5px;
      cursor: pointer;
    }
    .btn:hover { border-color: #3b82f6; }
    .btn.danger { color: var(--danger); }
    .input {
      flex: 1;
      min-width: 0;
      height: 30px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      padding: 0 11px;
      font-size: 12px;
    }
    .sample-box {
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      font-size: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--border);
    }
    .empty {
      text-align: center;
      color: var(--muted);
      padding: 24px 12px;
      font-size: 12px;
    }
    .msg {
      margin-top: 6px;
      font-size: 11px;
      color: var(--danger);
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">Project Style</h1>
      <div class="sub">Màu sắc &amp; Icon/PNG đồng bộ theo từng dự án</div>
    </div>
    <span id="statusBadge" class="badge">Đang kiểm tra...</span>
  </div>

  <div class="panel">
    <div class="row">
      <label class="switch">
        <input type="checkbox" id="toggleEnabled">
        <span>Bật tô màu &amp; icon thanh bên</span>
      </label>
      <div class="seg" id="defaultModeSeg"></div>
    </div>
  </div>

  <div class="panel" id="unreadPanel"></div>

  <input type="search" id="searchInput" class="search" placeholder="Tìm dự án...">
  <div id="projectsList"></div>

  <script>
    (() => {
      const qs = new URLSearchParams(location.search);
      const token = qs.get('token') || '';
      const headers = token ? { 'x-sidecar-token': token, 'content-type': 'application/json' } : { 'content-type': 'application/json' };
      let state = { language: 'en', i18n: {}, styles: { enabled: true, defaultColorMode: 'both', projects: {} }, projects: [], palette: [], emojis: [], connectedWindows: 0 };
      let expandedId = '';
      let query = '';
      function t(key, fallback, vars) {
        let str = (state.i18n && typeof state.i18n[key] === 'string' && state.i18n[key]) ? state.i18n[key] : (fallback || key);
        if (vars) for (const [k, v] of Object.entries(vars)) str = str.replaceAll('{' + k + '}', String(v));
        return str;
      }

      function el(tag, attrs, ...children) {
        const node = document.createElement(tag);
        if (attrs) {
          for (const [k, v] of Object.entries(attrs)) {
            if (v === undefined || v === null || v === false) continue;
            if (k === 'className') node.className = v;
            else if (k === 'text') node.textContent = v;
            else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
            else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
            else node.setAttribute(k, String(v));
          }
        }
        for (const c of children) {
          if (c === undefined || c === null || c === false) continue;
          node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
        }
        return node;
      }

      function hexToRgba(hex, alpha) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return '';
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
      }

      function mixHex(hexA, hexB, ratioA) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hexA || '') || !/^#[0-9a-fA-F]{6}$/.test(hexB || '')) {
          return hexA || hexB || '';
        }
        const t = Math.max(0, Math.min(1, Number(ratioA)));
        const inv = 1 - t;
        const r = Math.round(parseInt(hexA.slice(1, 3), 16) * t + parseInt(hexB.slice(1, 3), 16) * inv);
        const g = Math.round(parseInt(hexA.slice(3, 5), 16) * t + parseInt(hexB.slice(3, 5), 16) * inv);
        const b = Math.round(parseInt(hexA.slice(5, 7), 16) * t + parseInt(hexB.slice(5, 7), 16) * inv);
        return '#' + r.toString(16).padStart(2, '0') + g.toString(16).padStart(2, '0') + b.toString(16).padStart(2, '0');
      }

      function normalizeIntensity(val) {
        const n = Number(val);
        if (!Number.isFinite(n)) return 10;
        return Math.max(0, Math.min(30, Math.round(n)));
      }

      function intensityLabel(val) {
        const v = normalizeIntensity(val);
        if (v === 0) return '0% Trong suốt';
        if (v <= 8) return v + '% Rất nhẹ';
        if (v <= 14) return v + '% Nhẹ';
        if (v <= 22) return v + '% Vừa';
        return v + '% Rõ';
      }

      function resolveColors(entry) {
        if (!entry || !entry.color) return null;
        const dark = matchMedia('(prefers-color-scheme: dark)').matches;
        let rawFg = '';
        let accent = '';
        if (entry.color === 'custom' && /^#[0-9a-fA-F]{6}$/.test(entry.customHex || '')) {
          rawFg = entry.customHex;
          accent = entry.customHex;
        } else {
          const p = (state.palette || []).find(x => x.id === entry.color);
          if (!p) return null;
          rawFg = dark ? p.darkFg : p.lightFg;
          accent = p.accent;
        }
        const intensity = normalizeIntensity(entry.bgIntensity);
        const startAlpha = (intensity / 100) * 0.55;
        const midAlpha = startAlpha * 0.30;
        const accentAlpha = intensity === 0 ? 0.25 : Math.min(0.65, Math.max(0.20, startAlpha * 4.2));
        const fg = mixHex(rawFg, dark ? '#e5e7eb' : '#334155', dark ? 0.38 : 0.50);
        return {
          fg,
          bgStart: hexToRgba(accent, startAlpha),
          bgMid: hexToRgba(accent, midAlpha),
          accent,
          accentSoft: hexToRgba(accent, accentAlpha),
        };
      }

      function resolveMode(entry) {
        if (entry && (entry.colorMode === 'text' || entry.colorMode === 'bg' || entry.colorMode === 'both')) {
          return entry.colorMode;
        }
        return state.styles?.defaultColorMode || 'both';
      }

      async function fetchState() {
        const res = await fetch('/api/state' + (token ? '?token=' + encodeURIComponent(token) : ''), { cache: 'no-store' });
        if (!res.ok) return;
        state = await res.json();
        render();
      }

      async function saveSettings(patch) {
        const res = await fetch('/api/settings', { method: 'POST', headers, body: JSON.stringify(patch) });
        if (res.ok) await fetchState();
      }

      async function saveProject(projectId, patch, errNode) {
        if (errNode) errNode.textContent = '';
        const res = await fetch('/api/project', { method: 'POST', headers, body: JSON.stringify({ projectId, patch }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (errNode) errNode.textContent = data.error || 'Không lưu được cấu hình.';
          return;
        }
        await fetchState();
      }

      async function deleteProject(projectId) {
        await fetch('/api/project?id=' + encodeURIComponent(projectId), { method: 'DELETE', headers });
        await fetchState();
      }

      function buildIconEl(entry) {
        if (!entry || entry.iconType === 'none') return null;
        const box = el('span', { className: 'icon-box' });
        if (entry.iconType === 'emoji' && entry.iconValue) {
          box.textContent = entry.iconValue;
        } else if (entry.iconType === 'image' && entry.iconDataUrl) {
          box.appendChild(el('img', { src: entry.iconDataUrl, alt: '' }));
        } else {
          return null;
        }
        return box;
      }

      function applyPreviewStyle(node, entry) {
        const colors = resolveColors(entry);
        const mode = resolveMode(entry);
        if (!colors) return;
        if (mode === 'bg' || mode === 'both') {
          node.style.backgroundColor = 'transparent';
          node.style.backgroundImage = 'linear-gradient(90deg, ' + colors.bgStart + ' 0%, ' + colors.bgMid + ' 40%, transparent 80%, transparent 100%)';
        }
        if (mode === 'text' || mode === 'both') {
          node.style.color = colors.fg;
        }
      }

      function render() {
        const badge = document.getElementById('statusBadge');
        if (state.connectedWindows > 0) {
          badge.className = 'badge ok';
          badge.textContent = 'Đã gắn ' + state.connectedWindows + ' cửa sổ';
        } else {
          badge.className = 'badge';
          badge.textContent = 'Chờ kết nối CDP';
        }

        const toggle = document.getElementById('toggleEnabled');
        toggle.checked = state.styles?.enabled !== false;

        // Khu vực tùy chỉnh Nút Hoàn tất (Chưa đọc)
        const unreadPanel = document.getElementById('unreadPanel');
        unreadPanel.replaceChildren();
        const ub = { enabled: true, shape: 'dot', color: '#22c55e', size: 10, effect: 'ripple', label: 'Xong', icon: '✓', ...(state.styles?.unreadBadge || {}) };
        const ubToggle = el('input', { type: 'checkbox' });
        ubToggle.checked = ub.enabled !== false;
        ubToggle.addEventListener('change', () => saveSettings({ unreadBadge: { enabled: Boolean(ubToggle.checked) } }));
        unreadPanel.appendChild(el('div', { className: 'row', style: { marginBottom: '8px' } },
          el('label', { className: 'switch' }, ubToggle, el('span', { text: 'Nút Hoàn tất / Chưa đọc tùy chỉnh' })),
        ));
        const ubShapes = el('div', { className: 'seg' });
        for (const s of [{ id: 'dot', label: 'Chấm tròn' }, { id: 'pill', label: 'Nhãn chữ' }, { id: 'icon', label: 'Icon' }]) {
          ubShapes.appendChild(el('button', {
            type: 'button',
            className: ub.shape === s.id ? 'active' : '',
            text: s.label,
            onClick: () => saveSettings({ unreadBadge: { shape: s.id } }),
          }));
        }
        const ubEffects = el('div', { className: 'row', style: { marginTop: '8px' } });
        for (const ef of [{ id: 'none', label: 'Tĩnh' }, { id: 'pulse', label: 'Nhịp thở' }, { id: 'ripple', label: 'Tỏa sóng' }, { id: 'glow', label: 'Tỏa sáng' }, { id: 'blink', label: 'Nhấp nháy' }]) {
          ubEffects.appendChild(el('button', {
            type: 'button',
            className: 'pill' + (ub.effect === ef.id ? ' active' : ''),
            text: ef.label,
            onClick: () => saveSettings({ unreadBadge: { effect: ef.id } }),
          }));
        }
        const ubSizeVal = el('span', { className: 'slider-val', text: ub.size + 'px' });
        const ubSize = el('input', { type: 'range', min: '6', max: '16', step: '1', value: String(ub.size), className: 'slider' });
        ubSize.addEventListener('input', () => { ubSizeVal.textContent = ubSize.value + 'px'; });
        ubSize.addEventListener('change', () => saveSettings({ unreadBadge: { size: Number(ubSize.value) } }));
        unreadPanel.appendChild(ubShapes);
        unreadPanel.appendChild(ubEffects);
        unreadPanel.appendChild(el('div', { className: 'slider-row' },
          el('span', { className: 'slider-title', text: 'Kích thước' }),
          ubSize,
          ubSizeVal,
        ));

        const seg = document.getElementById('defaultModeSeg');
        seg.replaceChildren();
        for (const m of [{ id: 'text', label: 'Chữ' }, { id: 'bg', label: 'Nền nhẹ' }, { id: 'both', label: 'Cả hai' }]) {
          seg.appendChild(el('button', {
            type: 'button',
            className: state.styles?.defaultColorMode === m.id ? 'active' : '',
            text: m.label,
            onClick: () => saveSettings({ defaultColorMode: m.id }),
          }));
        }

        const list = document.getElementById('projectsList');
        list.replaceChildren();
        const filtered = (state.projects || []).filter(p => {
          if (!query) return true;
          return (p.label + ' ' + p.id).toLowerCase().includes(query);
        });

        if (filtered.length === 0) {
          list.appendChild(el('div', {
            className: 'empty',
            text: state.projects.length === 0
              ? 'Chưa thấy danh sách dự án. Mở một cửa sổ Antigravity có danh sách dự án rồi tải lại nha.'
              : 'Không tìm thấy dự án phù hợp.',
          }));
          return;
        }

        for (const proj of filtered) {
          const entry = state.styles?.projects?.[proj.id] || null;
          const isOpen = expandedId === proj.id;
          const preview = el('div', { className: 'project-preview' });
          const ic = buildIconEl(entry);
          if (ic) preview.appendChild(ic);
          preview.appendChild(el('span', { className: 'project-name', text: proj.label }));
          applyPreviewStyle(preview, entry);

          const card = el('div', { className: 'project-card' },
            el('div', {
              className: 'project-head',
              onClick: () => { expandedId = isOpen ? '' : proj.id; render(); },
            },
              preview,
              el('span', { className: 'count', text: (proj.count || 0) + ' chat ' + (isOpen ? '▾' : '▸') }),
            ),
          );

          if (isOpen) {
            const errNode = el('div', { className: 'msg' });
            const cur = entry || { label: proj.label, color: '', customHex: '', colorMode: 'inherit', bgIntensity: 10, iconType: 'none', iconValue: '', iconDataUrl: '' };

            const sample = el('div', { className: 'sample-box' });
            function paintSample(tempIntensity) {
              sample.replaceChildren();
              sample.style.cssText = '';
              const tmp = { ...cur, bgIntensity: tempIntensity !== undefined ? tempIntensity : cur.bgIntensity };
              const sic = buildIconEl(tmp);
              if (sic) sample.appendChild(sic);
              sample.appendChild(el('span', { text: 'Cuộc trò chuyện mẫu · ' + proj.label }));
              applyPreviewStyle(sample, tmp);
            }
            paintSample();

            const colorPicker = el('input', { type: 'color', value: cur.customHex || '#3b82f6', style: { position: 'absolute', opacity: '0', width: '0', height: '0', pointerEvents: 'none' } });
            colorPicker.addEventListener('change', () => saveProject(proj.id, { label: proj.label, color: 'custom', customHex: colorPicker.value }, errNode));

            const circles = el('div', { className: 'circles' });
            for (const p of state.palette || []) {
              const active = cur.color === p.id;
              circles.appendChild(el('button', {
                type: 'button',
                className: 'circle' + (active ? ' active' : ''),
                title: p.name,
                style: { backgroundColor: p.accent },
                text: active ? '✓' : '',
                onClick: () => saveProject(proj.id, { label: proj.label, color: p.id, customHex: '' }, errNode),
              }));
            }

            const colorBar = el('div', { className: 'color-bar' },
              el('button', {
                type: 'button',
                className: 'pill' + (!cur.color ? ' active' : ''),
                onClick: () => saveProject(proj.id, { label: proj.label, color: '', customHex: '' }, errNode),
              }, el('span', { className: 'dot-accent' }), 'Mặc định'),
              el('span', { className: 'divider' }),
              circles,
              el('span', { className: 'divider' }),
              colorPicker,
              el('button', {
                type: 'button',
                className: 'pill' + (cur.color === 'custom' ? ' active' : ''),
                onClick: () => colorPicker.click(),
              }, el('span', { className: 'dot-rainbow', style: cur.color === 'custom' && cur.customHex ? { background: cur.customHex } : null }), 'Tùy chỉnh'),
            );

            const curIntensity = normalizeIntensity(cur.bgIntensity);
            const sliderVal = el('span', { className: 'slider-val', text: intensityLabel(curIntensity) });
            const slider = el('input', { type: 'range', min: '0', max: '30', step: '1', value: String(curIntensity), className: 'slider' });
            function paintTrack(v) {
              const pct = Math.round((v / 30) * 100);
              slider.style.background = 'linear-gradient(90deg, #2563eb 0%, #2563eb ' + pct + '%, rgba(148,163,184,0.22) ' + pct + '%, rgba(148,163,184,0.22) 100%)';
            }
            paintTrack(curIntensity);
            slider.addEventListener('input', () => {
              const v = Number(slider.value);
              paintTrack(v);
              sliderVal.textContent = intensityLabel(v);
              paintSample(v);
            });
            slider.addEventListener('change', () => saveProject(proj.id, { label: proj.label, bgIntensity: Number(slider.value) }, errNode));

            const modeSeg = el('div', { className: 'seg', style: { width: '100%', justifyContent: 'space-between' } });
            for (const m of [{ id: 'inherit', label: 'Mặc định' }, { id: 'text', label: 'Chữ' }, { id: 'bg', label: 'Nền nhẹ' }, { id: 'both', label: 'Cả hai' }]) {
              modeSeg.appendChild(el('button', {
                type: 'button',
                style: { flex: '1' },
                className: (cur.colorMode || 'inherit') === m.id ? 'active' : '',
                text: m.label,
                onClick: () => saveProject(proj.id, { label: proj.label, colorMode: m.id }, errNode),
              }));
            }

            const emojiGrid = el('div', { className: 'emojis' });
            for (const em of state.emojis || []) {
              emojiGrid.appendChild(el('button', {
                type: 'button',
                className: 'emoji-btn' + (cur.iconType === 'emoji' && cur.iconValue === em ? ' active' : ''),
                text: em,
                onClick: () => saveProject(proj.id, { label: proj.label, iconType: 'emoji', iconValue: em }, errNode),
              }));
            }

            const customEmoji = el('input', { className: 'input', type: 'text', placeholder: 'Nhập emoji tùy ý...', value: cur.iconType === 'emoji' ? cur.iconValue : '' });
            const fileInput = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', style: { display: 'none' } });
            fileInput.addEventListener('change', () => {
              const file = fileInput.files?.[0];
              if (!file) return;
              if (file.size > ${MAX_ICON_BYTES}) {
                errNode.textContent = 'Ảnh quá lớn (tối đa 512 KB).';
                return;
              }
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  saveProject(proj.id, { label: proj.label, iconType: 'image', iconDataUrl: reader.result }, errNode);
                }
              };
              reader.readAsDataURL(file);
            });

            card.appendChild(el('div', { className: 'editor' },
              el('div', { className: 'label', text: 'Màu dự án', style: { marginTop: '0' } }),
              colorBar,
              el('div', { className: 'slider-row' },
                el('span', { className: 'slider-title', text: 'Độ đậm nền gradient' }),
                slider,
                sliderVal,
              ),
              sample,
              el('div', { className: 'label', text: 'Kiểu tô màu' }),
              modeSeg,
              el('div', { className: 'label', text: 'Icon / Ảnh PNG ngoài' }),
              emojiGrid,
              el('div', { className: 'row', style: { marginTop: '6px' } },
                customEmoji,
                el('button', { type: 'button', className: 'btn', text: 'Gắn', onClick: () => saveProject(proj.id, { label: proj.label, iconType: customEmoji.value.trim() ? 'emoji' : 'none', iconValue: customEmoji.value.trim() }, errNode) }),
              ),
              el('div', { className: 'row', style: { marginTop: '8px' } },
                fileInput,
                el('button', { type: 'button', className: 'btn', text: 'Chọn ảnh PNG/SVG...', onClick: () => fileInput.click() }),
                el('button', { type: 'button', className: 'btn', text: 'Xóa icon', onClick: () => saveProject(proj.id, { label: proj.label, iconType: 'none' }, errNode) }),
                el('button', { type: 'button', className: 'btn danger', text: 'Đặt lại', onClick: () => deleteProject(proj.id) }),
              ),
              errNode,
            ));
          }
          list.appendChild(card);
        }
      }

      document.getElementById('toggleEnabled').addEventListener('change', ev => {
        saveSettings({ enabled: Boolean(ev.target.checked) });
      });
      document.getElementById('searchInput').addEventListener('input', ev => {
        query = ev.target.value.trim().toLowerCase();
        render();
      });

      fetchState();
      setInterval(fetchState, 5000);
    })();
  </script>
</body>
</html>`;
}

export function startWebUi({
  port = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0),
  token = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '',
  store,
  cdpHost,
}) {
  function isAuthorized(req, url) {
    if (!token) return true;
    const header = req.headers['x-sidecar-token'];
    const queryToken = url.searchParams.get('token');
    return header === token || queryToken === token;
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname;

    if (req.method === 'GET' && path === '/health') {
      return sendJson(res, 200, {
        id: 'agy-powertools-mods-project-style',
        version: PLUGIN_VERSION,
        ok: true,
        connectedWindows: cdpHost.connectedCount(),
        projectsCount: store.getProjects().length,
      });
    }

    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(renderAuxPaneHtml());
      return;
    }

    if (!isAuthorized(req, url)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    try {
      if (req.method === 'GET' && path === '/api/state') {
        const cfg = store.getClientConfig();
        return sendJson(res, 200, {
          version: PLUGIN_VERSION,
          language: cfg.language,
          i18n: cfg.i18n,
          styles: store.getStyles(),
          projects: store.getProjects(),
          palette: PALETTE,
          emojis: DEFAULT_EMOJIS,
          connectedWindows: cdpHost.connectedCount(),
        });
      }
      if (req.method === 'POST' && path === '/api/settings') {
        const body = await readJsonBody(req);
        const styles = store.setGlobalOptions(body);
        cdpHost.broadcastConfig();
        return sendJson(res, 200, { ok: true, styles });
      }
      if (req.method === 'POST' && path === '/api/project') {
        const body = await readJsonBody(req);
        const result = store.saveProjectStyle(body.projectId, body.patch || {});
        cdpHost.broadcastConfig();
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (req.method === 'DELETE' && path === '/api/project') {
        const id = url.searchParams.get('id') || '';
        const result = store.deleteProjectStyle(id);
        cdpHost.broadcastConfig();
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (req.method === 'POST' && path === '/api/conversation') {
        const body = await readJsonBody(req);
        const result = store.saveConversationStyle(body.conversationId, body.patch || {});
        cdpHost.broadcastConfig();
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (req.method === 'DELETE' && path === '/api/conversation') {
        const id = url.searchParams.get('id') || '';
        const result = store.deleteConversationStyle(id);
        cdpHost.broadcastConfig();
        return sendJson(res, 200, { ok: true, ...result });
      }
      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || String(err) });
    }
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: typeof addr === 'object' && addr ? addr.port : port,
        close: () => new Promise(res => server.close(() => res())),
      });
    });
  });
}
