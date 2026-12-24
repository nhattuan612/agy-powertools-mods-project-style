(() => {
  'use strict';

  const PREV = globalThis.__ptmodProjectStyle;
  if (PREV && typeof PREV.dispose === 'function') {
    try { PREV.dispose(); } catch {}
  }

  const STYLE_ID = 'ptmod-ps-style';
  const ICON_CLASS = 'ptmod-ps-icon';
  const EDIT_BTN_CLASS = 'ptmod-ps-edit-btn';
  const MANAGE_BTN_CLASS = 'ptmod-ps-manage-btn';
  const POPOVER_ID = 'ptmod-ps-popover';
  const MODAL_ID = 'ptmod-ps-modal';
  const UNREAD_BADGE_CLASS = 'ptmod-ps-unread-badge';
  const UNREAD_HIDDEN_ATTR = 'data-ptmod-ps-unread-hidden';
  const BRIDGE_NAME = '__ptmodProjectStyleBridge';

  const UNREAD_COLORS = [
    { id: '#22c55e', nameKey: 'uColorGreen' },
    { id: '#34d399', nameKey: 'uColorEmerald' },
    { id: '#3b82f6', nameKey: 'uColorBlue' },
    { id: '#38bdf8', nameKey: 'uColorSky' },
    { id: '#a855f7', nameKey: 'uColorPurple' },
    { id: '#ec4899', nameKey: 'uColorPink' },
    { id: '#f59e0b', nameKey: 'uColorAmber' },
    { id: '#fb923c', nameKey: 'uColorOrange' },
    { id: '#ef4444', nameKey: 'uColorRed' },
  ];
  const UNREAD_ICONS = ['✓', '🔔', '✨', '⚡', '🟢', '🔥', '★', '👀'];

  let config = {
    version: '1.0.0',
    language: 'en',
    i18n: {},
    enabled: true,
    localOnly: false,
    defaultColorMode: 'both',
    unreadBadge: {
      enabled: true,
      shape: 'dot',
      color: '#22c55e',
      size: 10,
      effect: 'ripple',
      label: 'Xong',
      icon: '✓',
    },
    activeStyle: {
      enabled: true,
      leftBar: true,
      textEffect: 'bold',
      bgEffect: 'aurora',
      colorMode: 'auto',
      color: '#3b82f6',
    },
    palette: [],
    emojis: [],
    projects: {},
    conversations: {},
  };

  let disposed = false;
  let observer = null;
  let menuObserver = null;
  let storeUnsub = null;
  let syncTimer = null;
  let fallbackInterval = null;
  let lastProjectsHash = '';
  let lastContextProject = null;
  let contextInjectTimers = [];
  let activePopover = null;
  let activeModal = null;
  let cachedReactFiberKey = '';
  const domProjectLabels = new Map();
  const sidebarProjectLabels = new Map();
  const IGNORED_PROJECT_IDS = new Set(['standalone', 'pinned', 'outside-of-project', 'main-section-header']);
  function t(key, fallback = '', vars = null) {
    let str = (config.i18n && typeof config.i18n[key] === 'string' && config.i18n[key]) ? config.i18n[key] : fallback;
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v));
      }
    }
    return str;
  }

  const COLOR_NAME_KEYS = {
    purple: 'colorPurple',
    indigo: 'colorIndigo',
    blue: 'colorBlue',
    sky: 'colorSky',
    teal: 'colorTeal',
    emerald: 'colorEmerald',
    lime: 'colorLime',
    amber: 'colorAmber',
    orange: 'colorOrange',
    rose: 'colorRose',
    pink: 'colorPink',
    slate: 'colorSlate',
  };

  let modalQuery = '';
  let modalExpandedId = '';
  let pendingReqId = 0;
  const pendingCallbacks = new Map();

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = String(v);
        else if (k === 'text') node.textContent = String(v);
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, String(v));
      }
    }
    for (const child of children) {
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function hexToRgba(hex, alpha) {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(hex || ''))) return '';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function mixHex(hexA, hexB, ratioA) {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(hexA || '')) || !/^#[0-9a-fA-F]{6}$/.test(String(hexB || ''))) {
      return hexA || hexB || '';
    }
    const t = Math.max(0, Math.min(1, Number(ratioA)));
    const inv = 1 - t;
    const r = Math.round(parseInt(hexA.slice(1, 3), 16) * t + parseInt(hexB.slice(1, 3), 16) * inv);
    const g = Math.round(parseInt(hexA.slice(3, 5), 16) * t + parseInt(hexB.slice(3, 5), 16) * inv);
    const b = Math.round(parseInt(hexA.slice(5, 7), 16) * t + parseInt(hexB.slice(5, 7), 16) * inv);
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  }

  function isDarkTheme() {
    const root = document.documentElement;
    const body = document.body;
    if (root?.classList?.contains('dark')) return true;
    const dataTheme = body?.getAttribute?.('data-agy-theme') || root?.getAttribute?.('data-theme') || '';
    if (/dark/i.test(dataTheme)) return true;
    if (/light/i.test(dataTheme)) return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  }

  function normalizeIntensity(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 10;
    return Math.max(0, Math.min(30, Math.round(num)));
  }

  function intensityLabel(val) {
    const v = normalizeIntensity(val);
    if (v === 0) return `0% ${t('intensityOff', 'Transparent')}`;
    if (v <= 8) return `${v}% ${t('intensityVeryLight', 'Very light')}`;
    if (v <= 14) return `${v}% ${t('intensityLight', 'Light')}`;
    if (v <= 22) return `${v}% ${t('intensityMedium', 'Medium')}`;
    return `${v}% ${t('intensityStrong', 'Clear')}`;
  }

  function resolveColorVars(entry) {
    if (!entry || !entry.color) return null;
    const dark = isDarkTheme();
    let rawFg = '';
    let accent = '';
    if (entry.color === 'custom' && /^#[0-9a-fA-F]{6}$/.test(entry.customHex || '')) {
      rawFg = entry.customHex;
      accent = entry.customHex;
    } else {
      const found = (config.palette || []).find(p => p.id === entry.color);
      if (!found) return null;
      rawFg = dark ? found.darkFg : found.lightFg;
      accent = found.accent;
    }
    const intensity = normalizeIntensity(entry.bgIntensity);
    const startAlpha = (intensity / 100) * 0.55;
    const midAlpha = startAlpha * 0.30;
    const hoverStartAlpha = intensity === 0 ? 0.03 : Math.min(0.24, startAlpha + 0.035);
    const hoverMidAlpha = hoverStartAlpha * 0.32;
    const accentAlpha = intensity === 0 ? 0.25 : Math.min(0.65, Math.max(0.20, startAlpha * 4.2));
    const fg = mixHex(rawFg, dark ? '#e5e7eb' : '#334155', dark ? 0.38 : 0.50);
    return {
      fg,
      bg: hexToRgba(accent, startAlpha),
      bgStart: hexToRgba(accent, startAlpha),
      bgMid: hexToRgba(accent, midAlpha),
      bgHoverStart: hexToRgba(accent, hoverStartAlpha),
      bgHoverMid: hexToRgba(accent, hoverMidAlpha),
      accent,
      accentSoft: hexToRgba(accent, accentAlpha),
    };
  }

  function resolveMode(entry) {
    if (!entry) return config.defaultColorMode || 'both';
    if (entry.colorMode === 'text' || entry.colorMode === 'bg' || entry.colorMode === 'both') {
      return entry.colorMode;
    }
    return config.defaultColorMode || 'both';
  }

  function injectStyles() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head?.appendChild(style);
    }
    style.textContent = `
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="bg"],
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="both"] {
        background-color: transparent !important;
        background-image: linear-gradient(90deg, var(--ptmod-ps-bg-start) 0%, var(--ptmod-ps-bg-mid) 40%, transparent 80%, transparent 100%) !important;
        --row-bg: transparent !important;
      }
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="bg"]:hover,
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="both"]:hover {
        background-image: linear-gradient(90deg, var(--ptmod-ps-bg-hover-start) 0%, var(--ptmod-ps-bg-hover-mid) 42%, transparent 80%, transparent 100%) !important;
      }
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="text"] .ptmod-ps-title,
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="both"] .ptmod-ps-title {
        color: var(--ptmod-ps-fg) !important;
      }
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="text"] .pt-run-title,
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="both"] .pt-run-title {
        color: var(--ptmod-ps-fg) !important;
      }
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="text"] > div,
      [data-ptmod-ps-styled="true"][data-ptmod-ps-mode="both"] > div {
        color: var(--ptmod-ps-fg);
      }
      .ptmod-ps-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        flex: 0 0 16px;
        margin-right: 4px;
        font-size: 13px;
        line-height: 1;
        vertical-align: middle;
        border-radius: 4px;
        overflow: hidden;
        user-select: none;
      }
      .ptmod-ps-icon img {
        width: 16px;
        height: 16px;
        object-fit: cover;
        border-radius: 4px;
        display: block;
      }
      [data-ptmod-ps-has-icon="true"] [data-testid="project-header-icon"] {
        display: none !important;
      }
      .ptmod-ps-edit-btn,
      .ptmod-ps-manage-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        border-radius: 5px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--muted-foreground, #94a3b8);
        cursor: pointer;
        opacity: 0.35;
        transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease;
        flex-shrink: 0;
        padding: 0;
        font-size: 11px;
        pointer-events: auto;
        z-index: 20;
        margin-left: 2px;
      }
      h3:hover > .ptmod-ps-edit-btn,
      *:hover > .ptmod-ps-edit-btn,
      *:hover > div > .ptmod-ps-edit-btn,
      [data-testid="section-header"]:hover .ptmod-ps-manage-btn,
      [data-ptmod-ps-project-row]:hover .ptmod-ps-edit-btn,
      .ptmod-ps-edit-btn:focus-visible,
      .ptmod-ps-manage-btn:focus-visible,
      .ptmod-ps-edit-btn[data-open="true"],
      .ptmod-ps-manage-btn[data-open="true"] {
        opacity: 0.95;
      }
      .ptmod-ps-edit-btn:hover,
      .ptmod-ps-manage-btn:hover {
        background: var(--secondary, rgba(148,163,184,0.22));
        color: var(--foreground, #f8fafc);
        opacity: 1;
      }
      #${MODAL_ID}-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2147482900;
        background: rgba(0, 0, 0, 0.58);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      #${MODAL_ID} {
        width: min(560px, 96vw);
        max-height: min(780px, 88vh);
        display: flex;
        flex-direction: column;
        border-radius: 16px;
        border: 1px solid var(--border, rgba(255,255,255,0.12));
        background: var(--card, #0b0d11);
        color: var(--foreground, #f1f5f9);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
        overflow: hidden;
        font-family: inherit;
        font-size: 13px;
      }
      #${MODAL_ID} .ptmod-ps-modal-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px 18px;
        border-bottom: 1px solid var(--border, rgba(255,255,255,0.08));
      }
      #${MODAL_ID} .ptmod-ps-modal-body {
        padding: 14px 18px 18px;
        overflow-y: auto;
        flex: 1;
      }
      #${MODAL_ID} .ptmod-ps-modal-card {
        border: 1px solid var(--border, rgba(255,255,255,0.10));
        border-radius: 12px;
        padding: 10px 12px;
        margin-bottom: 8px;
        background: var(--background, rgba(255,255,255,0.015));
      }
      #${MODAL_ID} .ptmod-ps-modal-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
      }
      #${MODAL_ID} .ptmod-ps-modal-preview {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1;
        padding: 5px 9px;
        border-radius: 8px;
      }
      #${MODAL_ID} .ptmod-ps-modal-editor {
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--border, rgba(255,255,255,0.08));
      }
      .ptmod-ps-ctx-sep {
        height: 1px;
        margin: 4px 6px;
        background: var(--border, rgba(148,163,184,0.2));
      }
      .ptmod-ps-ctx-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px 10px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--foreground, #f1f5f9);
        font-family: inherit;
        font-size: 13px;
        line-height: 1.3;
        text-align: left;
        cursor: pointer;
        user-select: none;
      }
      .ptmod-ps-ctx-item:hover,
      .ptmod-ps-ctx-item:focus-visible {
        background: var(--secondary, rgba(148,163,184,0.18));
        outline: none;
      }
      #${POPOVER_ID} {
        position: fixed;
        z-index: 2147483000;
        width: 348px;
        max-height: calc(100vh - 24px);
        overflow-y: auto;
        border-radius: 14px;
        border: 1px solid var(--border, rgba(255,255,255,0.12));
        background: var(--card, #0b0d11);
        color: var(--foreground, #f1f5f9);
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.65);
        padding: 14px 16px;
        font-family: inherit;
        font-size: 12px;
      }
      .ptmod-ps-pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 12px;
      }
      .ptmod-ps-pop-title {
        font-weight: 600;
        font-size: 13.5px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ptmod-ps-close {
        width: 26px;
        height: 26px;
        border-radius: 9999px;
        border: none;
        background: transparent;
        color: var(--muted-foreground, #94a3b8);
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ptmod-ps-close:hover {
        background: var(--secondary, rgba(255,255,255,0.10));
        color: var(--foreground, #fff);
      }
      .ptmod-ps-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--foreground, #e5e7eb);
        margin: 12px 0 7px;
      }
      .ptmod-ps-sub {
        font-size: 11px;
        color: var(--muted-foreground, #94a3b8);
        margin-top: 2px;
      }
      /* Powertools-style color row */
      .ptmod-ps-color-bar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 7px;
      }
      .ptmod-ps-divider {
        width: 1px;
        height: 18px;
        background: var(--border, rgba(255,255,255,0.16));
        flex-shrink: 0;
      }
      .ptmod-ps-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 11px;
        border-radius: 9999px;
        border: 1px solid var(--border, rgba(255,255,255,0.16));
        background: rgba(255,255,255,0.04);
        color: var(--foreground, #e5e7eb);
        font-size: 11.5px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        transition: border-color 0.14s ease, background-color 0.14s ease;
      }
      .ptmod-ps-pill:hover {
        background: rgba(255,255,255,0.09);
      }
      .ptmod-ps-pill[data-active="true"] {
        border-color: #3b82f6;
        box-shadow: 0 0 0 1px rgba(59,130,246,0.45);
        background: rgba(59,130,246,0.14);
      }
      .ptmod-ps-dot-accent {
        width: 9px;
        height: 9px;
        border-radius: 9999px;
        background: #3b82f6;
        flex-shrink: 0;
      }
      .ptmod-ps-dot-rainbow {
        width: 11px;
        height: 11px;
        border-radius: 9999px;
        background: conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ec4899, #ef4444);
        flex-shrink: 0;
      }
      .ptmod-ps-circles {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ptmod-ps-circle {
        width: 24px;
        height: 24px;
        border-radius: 9999px;
        border: none;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        color: #ffffff;
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
        transition: transform 0.12s ease, box-shadow 0.12s ease;
      }
      .ptmod-ps-circle:hover { transform: scale(1.1); }
      .ptmod-ps-circle[data-active="true"] {
        box-shadow: 0 0 0 2px var(--card, #0b0d11), 0 0 0 3.5px #3b82f6;
      }
      /* Powertools-style slider */
      .ptmod-ps-slider-row {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 10px;
      }
      .ptmod-ps-slider-title {
        font-size: 12px;
        font-weight: 600;
        color: var(--foreground, #e5e7eb);
        white-space: nowrap;
      }
      .ptmod-ps-slider {
        -webkit-appearance: none;
        appearance: none;
        flex: 1;
        height: 6px;
        border-radius: 9999px;
        background: rgba(255,255,255,0.14);
        outline: none;
        cursor: pointer;
      }
      .ptmod-ps-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        background: #0b0d11;
        border: 2px solid #3b82f6;
        box-shadow: 0 0 0 2px rgba(59,130,246,0.22);
        cursor: pointer;
      }
      .ptmod-ps-slider-val {
        font-size: 11.5px;
        color: var(--muted-foreground, #cbd5e1);
        min-width: 72px;
        text-align: right;
        white-space: nowrap;
      }
      /* Powertools-style live preview box */
      .ptmod-ps-preview-box {
        margin-top: 12px;
        padding: 9px 10px;
        border-radius: 12px;
        border: 1px solid var(--border, rgba(255,255,255,0.09));
        background: rgba(255,255,255,0.015);
      }
      .ptmod-ps-preview-item {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 10px;
        border-radius: 8px;
        font-size: 12.5px;
        font-weight: 500;
      }
      .ptmod-ps-row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 8px;
        flex-wrap: wrap;
      }
      .ptmod-ps-seg {
        display: flex;
        gap: 4px;
      }
      .ptmod-ps-btn {
        border: 1px solid var(--border, rgba(255,255,255,0.16));
        background: rgba(255,255,255,0.03);
        color: var(--foreground, #e5e7eb);
        border-radius: 9999px;
        padding: 5px 11px;
        font-size: 11.5px;
        cursor: pointer;
        transition: background-color 0.12s ease, border-color 0.12s ease;
        white-space: nowrap;
      }
      .ptmod-ps-btn:hover {
        background: rgba(255,255,255,0.09);
      }
      .ptmod-ps-btn[data-active="true"] {
        background: #2563eb;
        border-color: transparent;
        color: #ffffff;
      }
      .ptmod-ps-emojis {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 4px;
      }
      .ptmod-ps-emoji {
        height: 30px;
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        padding: 0;
      }
      .ptmod-ps-emoji:hover {
        background: rgba(255,255,255,0.08);
      }
      .ptmod-ps-emoji[data-active="true"] {
        border-color: #3b82f6;
        background: rgba(59,130,246,0.18);
      }
      .ptmod-ps-input {
        flex: 1;
        min-width: 0;
        height: 30px;
        border-radius: 9999px;
        border: 1px solid var(--border, rgba(255,255,255,0.16));
        background: var(--background, rgba(0,0,0,0.28));
        color: var(--foreground, #f8fafc);
        padding: 0 11px;
        font-size: 12px;
        outline: none;
      }
      .ptmod-ps-input:focus {
        border-color: #3b82f6;
      }
      .ptmod-ps-err {
        color: #f87171;
        font-size: 11px;
        margin-top: 6px;
      }
      /* Nút hoàn tất / chưa đọc tùy chỉnh */
      [${UNREAD_HIDDEN_ATTR}="true"] {
        display: none !important;
      }
      @keyframes ptmod-ps-pulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.22); opacity: 0.78; }
      }
      @keyframes ptmod-ps-ripple {
        0% { transform: scale(1); opacity: 0.75; }
        100% { transform: scale(2.6); opacity: 0; }
      }
      @keyframes ptmod-ps-glow {
        0%, 100% { box-shadow: 0 0 4px var(--ptmod-ps-u-glow), 0 0 8px var(--ptmod-ps-u-glow); }
        50% { box-shadow: 0 0 10px var(--ptmod-ps-u-color), 0 0 18px var(--ptmod-ps-u-glow); }
      }
      @keyframes ptmod-ps-blink {
        0%, 49% { opacity: 1; }
        50%, 100% { opacity: 0.25; }
      }
      .${UNREAD_BADGE_CLASS} {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        pointer-events: none;
        user-select: none;
        vertical-align: middle;
        z-index: 2;
      }
      .${UNREAD_BADGE_CLASS}[data-shape="dot"] {
        width: var(--ptmod-ps-u-size, 10px);
        height: var(--ptmod-ps-u-size, 10px);
        border-radius: 9999px;
        background: var(--ptmod-ps-u-color, #22c55e);
        box-shadow: 0 0 6px var(--ptmod-ps-u-glow, rgba(34,197,94,0.55));
      }
      .${UNREAD_BADGE_CLASS}[data-shape="pill"] {
        height: calc(var(--ptmod-ps-u-size, 10px) + 8px);
        padding: 0 7px;
        border-radius: 9999px;
        background: var(--ptmod-ps-u-bg, rgba(34,197,94,0.18));
        color: var(--ptmod-ps-u-color, #22c55e);
        border: 1px solid var(--ptmod-ps-u-glow, rgba(34,197,94,0.55));
        font-size: calc(var(--ptmod-ps-u-size, 10px) + 0.5px);
        font-weight: 600;
        line-height: 1;
        white-space: nowrap;
      }
      .${UNREAD_BADGE_CLASS}[data-shape="icon"] {
        font-size: calc(var(--ptmod-ps-u-size, 10px) + 4px);
        line-height: 1;
        color: var(--ptmod-ps-u-color, #22c55e);
        text-shadow: 0 0 8px var(--ptmod-ps-u-glow, rgba(34,197,94,0.6));
      }
      .${UNREAD_BADGE_CLASS}[data-effect="pulse"] {
        animation: ptmod-ps-pulse 1.6s ease-in-out infinite;
      }
      .${UNREAD_BADGE_CLASS}[data-effect="glow"] {
        animation: ptmod-ps-glow 1.8s ease-in-out infinite;
      }
      .${UNREAD_BADGE_CLASS}[data-effect="glow"][data-shape="icon"] {
        animation: ptmod-ps-pulse 1.8s ease-in-out infinite;
        filter: drop-shadow(0 0 6px var(--ptmod-ps-u-color));
      }
      .${UNREAD_BADGE_CLASS}[data-effect="blink"] {
        animation: ptmod-ps-blink 1.15s steps(1, end) infinite;
      }
      .${UNREAD_BADGE_CLASS}[data-effect="ripple"]::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 9999px;
        background: var(--ptmod-ps-u-color, #22c55e);
        opacity: 0.65;
        animation: ptmod-ps-ripple 1.7s cubic-bezier(0.22, 1, 0.36, 1) infinite;
        pointer-events: none;
      }
      .${UNREAD_BADGE_CLASS}[data-effect="ripple"][data-shape="icon"]::after {
        background: transparent;
        border: 1.5px solid var(--ptmod-ps-u-color, #22c55e);
      }
      .ptmod-ps-unread-preview {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        width: 100%;
        max-width: 300px;
        margin: 0 auto;
        padding: 9px 12px;
        border-radius: 9px;
        border: 1px solid var(--border, rgba(255,255,255,0.12));
        background: var(--sidebar, #111318);
      }
      /* Khung cài đặt Nút Hoàn tất gắn thẳng trong Cài đặt Powertools */
      .ptmod-ps-ptsettings {
        padding: 0;
        border-top: 1px solid var(--border, rgba(255,255,255,0.08));
        border-bottom: none;
        color: var(--foreground, #f1f5f9);
        font-family: inherit;
      }
      .ptmod-ps-pthead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 16px;
      }
      .ptmod-ps-pttitle {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--foreground, #f1f5f9);
        line-height: 1.35;
      }
      .ptmod-ps-ptdesc {
        font-size: 12px;
        color: var(--muted-foreground, #94a3b8);
        margin-top: 3px;
        line-height: 1.45;
      }
      .ptmod-ps-switch {
        position: relative;
        width: 38px;
        height: 22px;
        border-radius: 9999px;
        border: 1px solid var(--border, rgba(255,255,255,0.18));
        background: rgba(255,255,255,0.12);
        cursor: pointer;
        flex-shrink: 0;
        padding: 0;
        transition: background-color 0.16s ease, border-color 0.16s ease;
      }
      .ptmod-ps-switch[aria-checked="true"] {
        background: #2563eb;
        border-color: #2563eb;
      }
      .ptmod-ps-switch::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        background: #ffffff;
        transition: transform 0.16s ease;
      }
      .ptmod-ps-switch[aria-checked="true"]::after {
        transform: translateX(16px);
      }
      .ptmod-ps-ptdrawer {
        margin-top: 0;
        padding: 6px 16px 14px;
        border: none;
        border-top: 1px solid var(--border, rgba(255,255,255,0.06));
        border-radius: 0;
        background: color-mix(in srgb, var(--secondary, #1e293b) 22%, transparent);
      }
      .ptmod-ps-ptrow {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;
        padding: 10px 0;
      }
      .ptmod-ps-ptrow + .ptmod-ps-ptrow {
        border-top: 1px solid var(--border, rgba(255,255,255,0.06));
      }
      .ptmod-ps-ptrow-label {
        font-size: 12.5px;
        font-weight: 500;
        color: var(--foreground, #e5e7eb);
        white-space: nowrap;
      }
      .ptmod-ps-ptrow-ctrl {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        flex-wrap: wrap;
        flex: 1;
        min-width: 0;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-seg {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-emojis {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 4px;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-emoji {
        width: 32px;
        height: 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-input {
        flex: 0 0 110px;
        width: 110px;
        height: 28px;
        padding: 0 10px;
        font-size: 12px;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-input.ptmod-ps-input-sm {
        flex: 0 0 76px;
        width: 76px;
        text-align: center;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-btn {
        border: 1px solid var(--border, rgba(255,255,255,0.16));
        background: rgba(255,255,255,0.03);
        color: var(--foreground, #e5e7eb);
        border-radius: 9999px;
        padding: 5px 13px;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-btn:hover {
        background: rgba(255,255,255,0.09);
      }
      .ptmod-ps-ptdrawer .ptmod-ps-btn[data-active="true"] {
        background: #2563eb;
        border-color: transparent;
        color: #ffffff;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-slider-wrap {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 1;
        min-width: 180px;
      }
      .ptmod-ps-ptdrawer .ptmod-ps-slider-val {
        min-width: 36px;
        text-align: right;
        font-size: 12px;
        color: var(--muted-foreground, #cbd5e1);
      }
      .ptmod-ps-ptdrawer .ptmod-ps-preview-box {
        margin-top: 8px;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid var(--border, rgba(255,255,255,0.08));
        background: rgba(0,0,0,0.22);
      }
      /* Hiệu ứng cuộc trò chuyện đang xem */
      @keyframes ptmod-ps-aurora {
        0% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }
      @keyframes ptmod-ps-text-shimmer {
        0% { background-position: 0% 50%; }
        100% { background-position: 200% 50%; }
      }
      [data-ptmod-ps-active="true"] {
        position: relative !important;
        outline: none !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bar="true"]::before {
        content: '';
        position: absolute;
        left: 2px;
        top: 7px;
        bottom: 7px;
        width: 1.5px;
        border-radius: 9999px;
        background: var(--ptmod-ps-act-color, #3b82f6);
        box-shadow: 0 0 3px var(--ptmod-ps-act-glow-soft, rgba(59,130,246,0.28));
        z-index: 4;
        pointer-events: none;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="static"] {
        background-color: transparent !important;
        background-image: linear-gradient(90deg, var(--ptmod-ps-act-bg-strong, rgba(59,130,246,0.15)) 0%, var(--ptmod-ps-act-bg-soft, rgba(59,130,246,0.05)) 65%, transparent 100%) !important;
        box-shadow: none !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="aurora"] {
        background-color: transparent !important;
        background-image: linear-gradient(100deg, var(--ptmod-ps-act-bg-strong, rgba(59,130,246,0.15)) 0%, var(--ptmod-ps-act-bg-soft, rgba(59,130,246,0.045)) 38%, var(--ptmod-ps-act-bg-strong, rgba(59,130,246,0.13)) 65%, transparent 100%) !important;
        background-size: 220% 100% !important;
        animation: ptmod-ps-aurora 5.2s ease-in-out infinite !important;
        box-shadow: none !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="borderGlow"] {
        box-shadow: 0 0 6px var(--ptmod-ps-act-glow-soft, rgba(59,130,246,0.16)) !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="static"]::after,
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="aurora"]::after,
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-bg="borderGlow"]::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
        padding: 1px;
        background: linear-gradient(90deg, var(--ptmod-ps-act-border-left, rgba(59,130,246,0.55)) 0%, var(--ptmod-ps-act-border-mid, rgba(59,130,246,0.16)) 45%, transparent 88%);
        -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        mask-composite: exclude;
        pointer-events: none;
        z-index: 3;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="bold"] .ptmod-ps-title,
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="bold"] .pt-run-title {
        font-weight: 700 !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="glow"] .ptmod-ps-title,
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="glow"] .pt-run-title {
        font-weight: 700 !important;
        text-shadow: 0 0 10px var(--ptmod-ps-act-glow, rgba(59,130,246,0.65)) !important;
      }
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="shimmer"] .ptmod-ps-title,
      [data-ptmod-ps-active="true"][data-ptmod-ps-act-text="shimmer"] .pt-run-title {
        font-weight: 700 !important;
        background-image: linear-gradient(90deg, var(--ptmod-ps-act-color, #93c5fd) 0%, #ffffff 48%, var(--ptmod-ps-act-color, #93c5fd) 100%) !important;
        background-size: 200% auto !important;
        -webkit-background-clip: text !important;
        background-clip: text !important;
        color: transparent !important;
        animation: ptmod-ps-text-shimmer 3.2s linear infinite !important;
      }
      .ptmod-ps-active-preview-stack {
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 100%;
        max-width: 300px;
        margin: 0 auto;
      }
      .ptmod-ps-active-preview-row {
        position: relative;
        display: flex;
        align-items: center;
        padding: 8px 12px 8px 14px;
        border-radius: 8px;
        font-size: 12.5px;
        color: var(--muted-foreground, #94a3b8);
      }
      /* Ẩn cuộc trò chuyện Remote Control trong nhóm Đang chạy / Chưa đọc */
      html[data-ptmod-ps-local-only="true"] .pt-run-item[data-conversation-id^="rc~"] {
        display: none !important;
      }
    `;
  }

  function callBridge(action, payload) {
    return new Promise((resolve, reject) => {
      const bridge = globalThis[BRIDGE_NAME];
      if (typeof bridge !== 'function') {
        reject(new Error(t('errBridgeDisconnected', 'Not connected to Project Style sidecar.')));
        return;
      }
      const reqId = `ps-${++pendingReqId}-${Date.now()}`;
      const timer = setTimeout(() => {
        pendingCallbacks.delete(reqId);
        reject(new Error(t('errBridgeTimeout', 'Timed out waiting for Project Style response.')));
      }, 8000);
      pendingCallbacks.set(reqId, { resolve, reject, timer });
      try {
        bridge(JSON.stringify({ reqId, action, payload }));
      } catch (err) {
        clearTimeout(timer);
        pendingCallbacks.delete(reqId);
        reject(err);
      }
    });
  }

  function handleBridgeResponse(reqId, ok, result, error) {
    const entry = pendingCallbacks.get(reqId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingCallbacks.delete(reqId);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error || 'Lỗi không xác định.'));
  }

  function buildIconSignature(entry) {
    if (!entry || entry.iconType === 'none') return '';
    if (entry.iconType === 'emoji') return `emoji:${entry.iconValue}`;
    if (entry.iconType === 'image') return `image:${entry.iconFile || entry.iconDataUrl.slice(0, 48)}`;
    return '';
  }

  function syncIconBefore(container, titleNode, entry, projectId) {
    if (!container) return;
    const sig = config.enabled ? buildIconSignature(entry) : '';
    const existing = container.querySelector(`:scope > .${ICON_CLASS}`);
    if (!sig) {
      if (existing) existing.remove();
      return;
    }
    if (existing && existing.getAttribute('data-ptmod-ps-sig') === sig && existing.getAttribute('data-ptmod-ps-pid') === projectId) {
      return;
    }
    if (existing) existing.remove();
    const iconSpan = el('span', {
      className: ICON_CLASS,
      'data-ptmod-ps-sig': sig,
      'data-ptmod-ps-pid': projectId,
      'aria-hidden': 'true',
    });
    if (entry.iconType === 'emoji') {
      iconSpan.textContent = entry.iconValue;
    } else if (entry.iconType === 'image' && entry.iconDataUrl) {
      const img = el('img', { src: entry.iconDataUrl, alt: '' });
      iconSpan.appendChild(img);
    }
    if (titleNode && titleNode.parentElement === container) {
      container.insertBefore(iconSpan, titleNode);
    } else {
      container.insertBefore(iconSpan, container.firstChild);
    }
  }

  function clearRowStyle(row) {
    row.removeAttribute('data-ptmod-ps-styled');
    row.removeAttribute('data-ptmod-ps-mode');
    row.removeAttribute('data-ptmod-ps-pid');
    row.removeAttribute('data-ptmod-ps-has-icon');
    row.style.removeProperty('--ptmod-ps-fg');
    row.style.removeProperty('--ptmod-ps-bg');
    row.style.removeProperty('--ptmod-ps-bg-start');
    row.style.removeProperty('--ptmod-ps-bg-mid');
    row.style.removeProperty('--ptmod-ps-bg-hover-start');
    row.style.removeProperty('--ptmod-ps-bg-hover-mid');
    row.style.removeProperty('--ptmod-ps-accent');
    row.style.removeProperty('--ptmod-ps-accent-soft');
    const icons = row.querySelectorAll(`.${ICON_CLASS}`);
    for (const ic of icons) ic.remove();
    const titles = row.querySelectorAll('.ptmod-ps-title');
    for (const t of titles) t.classList.remove('ptmod-ps-title');
  }

  function applyRowStyle(row, titleNode, projectId, entry) {
    if (!config.enabled || !entry) {
      if (row.hasAttribute('data-ptmod-ps-styled') || row.hasAttribute('data-ptmod-ps-has-icon') || row.querySelector(`.${ICON_CLASS}`)) {
        clearRowStyle(row);
      }
      return;
    }
    const colors = resolveColorVars(entry);
    const mode = resolveMode(entry);
    if (colors) {
      row.setAttribute('data-ptmod-ps-styled', 'true');
      row.setAttribute('data-ptmod-ps-mode', mode);
      row.setAttribute('data-ptmod-ps-pid', projectId);
      row.style.setProperty('--ptmod-ps-fg', colors.fg);
      row.style.setProperty('--ptmod-ps-bg', colors.bg);
      row.style.setProperty('--ptmod-ps-bg-start', colors.bgStart);
      row.style.setProperty('--ptmod-ps-bg-mid', colors.bgMid);
      row.style.setProperty('--ptmod-ps-bg-hover-start', colors.bgHoverStart);
      row.style.setProperty('--ptmod-ps-bg-hover-mid', colors.bgHoverMid);
      row.style.setProperty('--ptmod-ps-accent', colors.accent);
      row.style.setProperty('--ptmod-ps-accent-soft', colors.accentSoft);
      if (titleNode) titleNode.classList.add('ptmod-ps-title');
    } else {
      row.removeAttribute('data-ptmod-ps-styled');
      row.removeAttribute('data-ptmod-ps-mode');
      row.style.removeProperty('--ptmod-ps-fg');
      row.style.removeProperty('--ptmod-ps-bg');
      row.style.removeProperty('--ptmod-ps-bg-start');
      row.style.removeProperty('--ptmod-ps-bg-mid');
      row.style.removeProperty('--ptmod-ps-bg-hover-start');
      row.style.removeProperty('--ptmod-ps-bg-hover-mid');
      row.style.removeProperty('--ptmod-ps-accent');
      row.style.removeProperty('--ptmod-ps-accent-soft');
      if (titleNode) titleNode.classList.remove('ptmod-ps-title');
    }

    const hasIcon = Boolean(config.enabled && buildIconSignature(entry));
    if (hasIcon) {
      row.setAttribute('data-ptmod-ps-has-icon', 'true');
    } else {
      row.removeAttribute('data-ptmod-ps-has-icon');
    }

    const iconParent = titleNode?.parentElement || row;
    syncIconBefore(iconParent, titleNode, entry, projectId);
  }

  function findConversationTitleSpan(row) {
    return row.querySelector('.pt-run-title')
      || row.querySelector('span.truncate')
      || row.querySelector('span[class*="truncate"]');
  }

  function closePopover() {
    if (activePopover) {
      activePopover.cleanup?.();
      activePopover.node?.remove();
      activePopover = null;
    }
  }

  function buildPowertoolsStyleEditor({ target, currentEntry, onSave, onReset, resetText }) {
    const isConv = target.kind === 'conversation';
    const cur = currentEntry || {
      label: target.label,
      color: '',
      customHex: '',
      colorMode: 'inherit',
      bgIntensity: 10,
      iconType: 'none',
      iconValue: '',
      iconDataUrl: '',
    };

    const errBox = el('div', { className: 'ptmod-ps-err', style: { display: 'none' } });
    function showError(msg) {
      if (!msg) {
        errBox.style.display = 'none';
        errBox.textContent = '';
      } else {
        errBox.style.display = 'block';
        errBox.textContent = msg;
      }
    }

    async function savePatch(patch) {
      showError('');
      try {
        await onSave(patch);
      } catch (err) {
        showError(err?.message || String(err));
      }
    }

    // Live preview box (giống khung preview bóng chat của Powertools)
    const previewItem = el('div', { className: 'ptmod-ps-preview-item' });
    function refreshPreview(tempIntensity) {
      previewItem.replaceChildren();
      previewItem.style.cssText = '';
      const sampleEntry = { ...cur, bgIntensity: tempIntensity !== undefined ? tempIntensity : cur.bgIntensity };
      const colors = resolveColorVars(sampleEntry);
      const mode = resolveMode(sampleEntry);
      if (colors && (mode === 'bg' || mode === 'both')) {
        previewItem.style.backgroundColor = 'transparent';
        previewItem.style.backgroundImage = `linear-gradient(90deg, ${colors.bgStart} 0%, ${colors.bgMid} 40%, transparent 80%, transparent 100%)`;
      }
      if (colors && (mode === 'text' || mode === 'both')) {
        previewItem.style.color = colors.fg;
      }
      if (cur.iconType === 'emoji' && cur.iconValue) {
        previewItem.appendChild(el('span', { className: ICON_CLASS, text: cur.iconValue }));
      } else if (cur.iconType === 'image' && cur.iconDataUrl) {
        previewItem.appendChild(el('span', { className: ICON_CLASS }, el('img', { src: cur.iconDataUrl, alt: '' })));
      }
      previewItem.appendChild(el('span', {
        text: isConv ? target.label : `${t('sampleChatPrefix', 'Sample chat')} · ${target.label}`,
        style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }));
    }
    refreshPreview();

    // Color picker ẩn để nút "Tùy chỉnh" mở thẳng bảng màu gốc
    const colorPicker = el('input', {
      type: 'color',
      value: cur.customHex || '#3b82f6',
      style: { position: 'absolute', opacity: '0', width: '0', height: '0', pointerEvents: 'none' },
    });
    colorPicker.addEventListener('change', () => {
      savePatch({ color: 'custom', customHex: colorPicker.value });
    });

    // Hàng chọn màu kiểu Powertools: Mặc định | 12 chấm tròn có ✓ + ring xanh | Tùy chỉnh (chấm cầu vồng)
    const defaultPill = el('button', {
      type: 'button',
      className: 'ptmod-ps-pill',
      'data-active': !cur.color ? 'true' : 'false',
      title: t('defaultBtn', 'Default'),
      onClick: () => savePatch({ color: '', customHex: '' }),
    },
      el('span', { className: 'ptmod-ps-dot-accent' }),
      t('defaultBtn', 'Default'),
    );

    const circles = el('div', { className: 'ptmod-ps-circles' });
    for (const p of config.palette || []) {
      const active = cur.color === p.id;
      circles.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-circle',
        title: t(COLOR_NAME_KEYS[p.id] || '', p.name),
        'data-active': active ? 'true' : 'false',
        style: { backgroundColor: p.accent },
        text: active ? '✓' : '',
        onClick: () => savePatch({ color: p.id, customHex: '' }),
      }));
    }

    const customPill = el('button', {
      type: 'button',
      className: 'ptmod-ps-pill',
      'data-active': cur.color === 'custom' ? 'true' : 'false',
      title: t('customBtn', 'Custom'),
      onClick: () => colorPicker.click(),
    },
      el('span', {
        className: 'ptmod-ps-dot-rainbow',
        style: cur.color === 'custom' && cur.customHex ? { background: cur.customHex } : null,
      }),
      t('customBtn', 'Custom'),
    );

    const colorBar = el('div', { className: 'ptmod-ps-color-bar' },
      defaultPill,
      el('span', { className: 'ptmod-ps-divider' }),
      circles,
      el('span', { className: 'ptmod-ps-divider' }),
      colorPicker,
      customPill,
    );

    // Thanh trượt Độ đậm nền gradient kiểu Powertools
    const curIntensity = normalizeIntensity(cur.bgIntensity);
    const sliderVal = el('span', { className: 'ptmod-ps-slider-val', text: intensityLabel(curIntensity) });
    const slider = el('input', {
      type: 'range',
      min: '0',
      max: '30',
      step: '1',
      value: String(curIntensity),
      className: 'ptmod-ps-slider',
    });
    function paintSliderTrack(v) {
      const pct = Math.round((v / 30) * 100);
      slider.style.background = `linear-gradient(90deg, #2563eb 0%, #2563eb ${pct}%, rgba(255,255,255,0.14) ${pct}%, rgba(255,255,255,0.14) 100%)`;
    }
    paintSliderTrack(curIntensity);
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      paintSliderTrack(v);
      sliderVal.textContent = intensityLabel(v);
      refreshPreview(v);
    });
    slider.addEventListener('change', () => {
      savePatch({ bgIntensity: Number(slider.value) });
    });

    const sliderRow = el('div', { className: 'ptmod-ps-slider-row' },
      el('span', { className: 'ptmod-ps-slider-title', text: t('labelGradientStrength', 'Gradient strength') }),
      slider,
      sliderVal,
    );

    // Kiểu hiển thị
    const modeGroup = el('div', { className: 'ptmod-ps-seg' });
    for (const m of [
      { id: 'inherit', label: t('modeInherit', 'Default') },
      { id: 'text', label: t('modeText', 'Text') },
      { id: 'bg', label: t('modeBg', 'Soft BG') },
      { id: 'both', label: t('modeBoth', 'Both') },
    ]) {
      modeGroup.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        style: { flex: '1' },
        'data-active': (cur.colorMode || 'inherit') === m.id ? 'true' : 'false',
        text: m.label,
        onClick: () => savePatch({ colorMode: m.id }),
      }));
    }

    // Icon / Ảnh PNG ngoài
    const emojiGrid = el('div', { className: 'ptmod-ps-emojis' });
    for (const em of config.emojis || []) {
      emojiGrid.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-emoji',
        'data-active': cur.iconType === 'emoji' && cur.iconValue === em ? 'true' : 'false',
        text: em,
        onClick: () => savePatch({ iconType: 'emoji', iconValue: em }),
      }));
    }

    const customEmojiInput = el('input', {
      type: 'text',
      className: 'ptmod-ps-input',
      placeholder: t('emojiPlaceholder', 'Custom emoji...'),
      value: cur.iconType === 'emoji' ? cur.iconValue : '',
    });
    const fileInput = el('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
      style: { display: 'none' },
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 512 * 1024) {
        showError(t('errImageTooLarge', 'Image is too large (max 512 KB).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          savePatch({ iconType: 'image', iconDataUrl: reader.result });
        }
      };
      reader.onerror = () => showError(t('errImageRead', 'Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    return el('div', null,
      el('div', { className: 'ptmod-ps-label', text: isConv ? t('labelConvColor', 'Conversation color') : t('labelProjectColor', 'Project color'), style: { marginTop: '0' } }),
      colorBar,
      sliderRow,
      el('div', { className: 'ptmod-ps-preview-box' }, previewItem),
      el('div', { className: 'ptmod-ps-label', text: t('labelDisplayMode', 'Display mode') }),
      modeGroup,
      el('div', { className: 'ptmod-ps-label', text: t('labelIcon', 'Icon / Custom PNG') }),
      emojiGrid,
      el('div', { className: 'ptmod-ps-row' },
        customEmojiInput,
        el('button', {
          type: 'button',
          className: 'ptmod-ps-btn',
          text: t('attach', 'Set'),
          onClick: () => savePatch({ iconType: customEmojiInput.value.trim() ? 'emoji' : 'none', iconValue: customEmojiInput.value.trim() }),
        }),
      ),
      el('div', { className: 'ptmod-ps-row' },
        fileInput,
        el('button', { type: 'button', className: 'ptmod-ps-btn', text: t('chooseImage', 'Choose PNG/SVG...'), onClick: () => fileInput.click() }),
        el('button', { type: 'button', className: 'ptmod-ps-btn', text: t('removeIcon', 'Clear icon'), onClick: () => savePatch({ iconType: 'none' }) }),
        el('button', {
          type: 'button',
          className: 'ptmod-ps-btn',
          text: resetText || (isConv ? t('resetConv', 'Use project style') : t('resetProject', 'Reset project')),
          style: { color: '#f87171', marginLeft: 'auto' },
          onClick: () => onReset().catch(err => showError(err?.message || String(err))),
        }),
      ),
      errBox,
    );
  }

  function openStylePopover(anchorOrPoint, rawTarget) {
    const target = rawTarget?.kind
      ? rawTarget
      : { kind: 'project', id: rawTarget?.id || '', label: rawTarget?.label || '' };
    const isConv = target.kind === 'conversation';
    const key = `${target.kind}:${target.id}`;
    if (activePopover && activePopover.key === key) {
      closePopover();
      return;
    }
    closePopover();

    const isPoint = anchorOrPoint && typeof anchorOrPoint === 'object' && typeof anchorOrPoint.x === 'number' && typeof anchorOrPoint.y === 'number' && typeof anchorOrPoint.getBoundingClientRect !== 'function';
    const anchorEl = !isPoint && anchorOrPoint && typeof anchorOrPoint.getBoundingClientRect === 'function' ? anchorOrPoint : null;

    const bucket = isConv ? config.conversations : config.projects;
    const currentEntry = bucket?.[target.id] || null;

    const editor = buildPowertoolsStyleEditor({
      target,
      currentEntry,
      onSave: patch => isConv
        ? callBridge('saveConversationStyle', { conversationId: target.id, patch: { label: target.label, ...patch } })
        : callBridge('saveProjectStyle', { projectId: target.id, patch: { label: target.label, ...patch } }),
      onReset: async () => {
        if (isConv) {
          await callBridge('deleteConversationStyle', { conversationId: target.id });
        } else {
          await callBridge('deleteProjectStyle', { projectId: target.id });
        }
        closePopover();
      },
    });

    const pop = el('div', { id: POPOVER_ID, role: 'dialog', 'aria-label': target.label },
      el('div', { className: 'ptmod-ps-pop-head' },
        el('div', { style: { minWidth: '0' } },
          el('div', { className: 'ptmod-ps-pop-title', text: target.label }),
          el('div', { className: 'ptmod-ps-sub', text: isConv ? t('convOverrideHint', 'Custom override (independent of project color)') : t('projectSyncHint', 'Syncs color & icon to all chats in this project') }),
        ),
        el('button', { type: 'button', className: 'ptmod-ps-close', text: '×', title: t('close', 'Close'), onClick: closePopover }),
      ),
      editor,
    );

    pop.addEventListener('click', ev => ev.stopPropagation());
    document.body.appendChild(pop);

    // Định vị popover cạnh nút bấm hoặc tọa độ chuột phải, tránh tràn mép màn hình
    const popRect = pop.getBoundingClientRect();
    let left = 24;
    let top = 24;
    if (isPoint) {
      left = anchorOrPoint.x + 6;
      top = anchorOrPoint.y - 8;
    } else if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      left = rect.right + 8;
      top = rect.top - 8;
    }
    if (left + popRect.width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popRect.width - 12);
    }
    if (top + popRect.height > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - popRect.height - 12);
    }
    left = Math.max(12, left);
    top = Math.max(12, top);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;

    if (anchorEl) anchorEl.setAttribute('data-open', 'true');
    const onOutside = ev => {
      if (!pop.contains(ev.target) && (!anchorEl || !anchorEl.contains(ev.target))) {
        closePopover();
      }
    };
    const onEsc = ev => {
      if (ev.key === 'Escape') closePopover();
    };
    setTimeout(() => {
      document.addEventListener('mousedown', onOutside, true);
      document.addEventListener('keydown', onEsc, true);
    }, 0);

    activePopover = {
      key,
      target,
      anchor: isPoint ? { x: anchorOrPoint.x, y: anchorOrPoint.y } : anchorEl,
      node: pop,
      cleanup: () => {
        if (anchorEl) anchorEl.removeAttribute('data-open');
        document.removeEventListener('mousedown', onOutside, true);
        document.removeEventListener('keydown', onEsc, true);
      },
    };
  }

  function closeModal() {
    if (activeModal) {
      activeModal.cleanup?.();
      activeModal.backdrop?.remove();
      activeModal = null;
    }
  }

  function isRemoteId(val) {
    return typeof val === 'string' && val.startsWith('rc~');
  }

  function isRemoteItem(item) {
    if (!item || typeof item !== 'object') return false;
    if (item.isRemote === true) return true;
    return isRemoteId(item.id)
      || isRemoteId(item.groupId)
      || isRemoteId(item.cascadeId)
      || isRemoteId(item.projectId)
      || isRemoteId(item.locationId)
      || isRemoteId(item.conversation?.id)
      || isRemoteId(item.data?.cascadeId)
      || isRemoteId(item.project?.id);
  }

  function getReactFiber(el) {
    if (!el || typeof el !== 'object') return null;
    const adapterFiber = globalThis.__agyNativeAdapter?.fiber;
    if (typeof adapterFiber === 'function') {
      try {
        const f = adapterFiber(el);
        if (f) return f;
      } catch {}
    }
    if (cachedReactFiberKey && Object.prototype.hasOwnProperty.call(el, cachedReactFiberKey)) {
      return el[cachedReactFiberKey] || null;
    }
    try {
      const keys = Object.keys(el);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].startsWith('__reactFiber$')) {
          cachedReactFiberKey = keys[i];
          return el[cachedReactFiberKey] || null;
        }
      }
    } catch {}
    return null;
  }

  function normalizeCandidateProjectId(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || IGNORED_PROJECT_IDS.has(trimmed)) return '';
    return trimmed;
  }

  function resolveFiberProjectId(el, knownIds = null) {
    const startNodes = [];
    if (el) startNodes.push(el);
    const container = el?.closest?.('[data-testid="project-header-container"]');
    if (container && container !== el) startNodes.push(container);

    let fallbackHighConfidence = '';
    const seenFibers = new Set();

    for (const targetEl of startNodes) {
      let node = getReactFiber(targetEl);
      for (let hop = 0; node && hop < 14; hop++, node = node.return) {
        if (seenFibers.has(node)) break;
        seenFibers.add(node);
        const props = node.memoizedProps;
        if (!props || typeof props !== 'object') continue;

        const highConfidence = [
          props.projectId,
          props.brandedProjectId,
          props.project?.id,
          props.project?.projectId,
          props.group?.projectId,
          props.item?.projectId,
          props.data?.projectId,
        ];
        for (const raw of highConfidence) {
          const cid = normalizeCandidateProjectId(raw);
          if (!cid) continue;
          if (knownIds?.has(cid)) return cid;
          if (!fallbackHighConfidence) fallbackHighConfidence = cid;
        }

        const secondary = [
          props.groupId,
          props.group?.id,
          props.item?.groupId,
          props.item?.id,
          props.data?.groupId,
          props.data?.id,
          props.sectionId,
        ];
        for (const raw of secondary) {
          const cid = normalizeCandidateProjectId(raw);
          if (!cid) continue;
          if (knownIds?.has(cid)) return cid;
        }
      }
    }
    return fallbackHighConfidence;
  }

  function extractSidebarItemLabel(item) {
    if (!item || typeof item !== 'object') return '';
    for (const raw of [item.displayName, item.customName, item.label, item.name, item.title, item.project?.name, item.project?.title]) {
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
    }
    return '';
  }

  function recordSidebarGroupLabels(args, out) {
    if (args && typeof args === 'object' && Array.isArray(args.groups)) {
      for (const g of args.groups) {
        if (!g || typeof g !== 'object') continue;
        const gid = normalizeCandidateProjectId(g.projectId || g.id);
        const label = extractSidebarItemLabel(g);
        if (gid && label) sidebarProjectLabels.set(gid, label);
      }
    }
    if (Array.isArray(out)) {
      for (const it of out) {
        if (!it || typeof it !== 'object' || it.isIndented) continue;
        if (it.type && it.type !== 'header' && it.type !== 'project-header' && it.type !== 'group-header') continue;
        const gid = normalizeCandidateProjectId(it.projectId || it.groupId || it.id);
        const label = extractSidebarItemLabel(it);
        if (gid && label) sidebarProjectLabels.set(gid, label);
      }
    }
  }

  function getProjectDisplayLabel(projectId, rawLabel = '') {
    const domLabel = projectId ? domProjectLabels.get(projectId) : '';
    if (domLabel) return domLabel;
    const sidebarLabel = projectId ? sidebarProjectLabels.get(projectId) : '';
    if (sidebarLabel) return sidebarLabel;
    return String(rawLabel || projectId || '').trim();
  }

  function getProjectSummaryList() {
    const adapter = globalThis.__agyNativeAdapter;
    const dir = adapter?.conversationDirectory?.();
    const projects = Array.isArray(dir?.projects) ? dir.projects : [];
    const hideRemote = Boolean(config.enabled && config.localOnly);
    return projects.map(p => {
      const id = p.id || p.projectId || '';
      const rawLabel = String(p.label || p.name || id || '').trim();
      return {
        id,
        label: getProjectDisplayLabel(id, rawLabel),
        rawLabel,
        count: Array.isArray(p.conversationIds) ? p.conversationIds.length : 0,
      };
    }).filter(p => p.id && (!hideRemote || !isRemoteId(p.id)));
  }

  // Hook danh sách ảo sidebarItems để ẩn sạch dự án & hội thoại Remote (rc~) không tạo khoảng trống
  let localOnlyPrevHook = null;
  let localOnlyHookName = '';
  let lastLocalOnlyApplied = null;

  function readNativeHook(name) {
    if (!name) return undefined;
    if (globalThis.__agyScopeHooks && Object.prototype.hasOwnProperty.call(globalThis.__agyScopeHooks, name)) {
      return globalThis.__agyScopeHooks[name];
    }
    return globalThis[name];
  }

  function writeNativeHook(name, fn) {
    if (!name) return;
    if (globalThis.__agyScopeHooks && Object.prototype.hasOwnProperty.call(globalThis.__agyScopeHooks, name)) {
      globalThis.__agyScopeHooks[name] = fn;
    } else {
      globalThis[name] = fn;
    }
  }

  function refreshSidebarVirtualList() {
    try {
      const nav = document.querySelector('[role="navigation"][aria-label="Sidebar"]')
        || document.querySelector('[role="navigation"][data-agy-original-aria-label="Sidebar"]')
        || document.querySelector('[data-testid="sidebar"]')
        || document.querySelector('[data-testid="sidebar-navigation-items"]')?.closest('aside');
      const fiberFn = globalThis.__agyNativeAdapter?.fiber;
      if (!nav || typeof fiberFn !== 'function') return;
      const root = fiberFn(nav);
      if (!root) return;
      const seen = new Set();
      const stack = [root];
      while (stack.length) {
        const node = stack.pop();
        if (!node || seen.has(node)) continue;
        seen.add(node);
        for (let h = node.memoizedState; h && typeof h === 'object'; h = h.next) {
          if (h.memoizedState && typeof h.memoizedState === 'object' && 'onlyShowFirstFewConvos' in h.memoizedState && typeof h.queue?.dispatch === 'function') {
            h.queue.dispatch(prev => (prev ? { ...prev } : { onlyShowFirstFewConvos: {} }));
            return;
          }
        }
        if (node.child) stack.push(node.child);
        if (node !== root && node.sibling) stack.push(node.sibling);
      }
    } catch {}
  }

  function installLocalOnlyHook() {
    const name = globalThis.__agyNativeBindings?.names?.sidebarItems;
    if (!name) return false;
    const current = readNativeHook(name);
    if (typeof current !== 'function') return false;
    if (current.__ptmodPsLocalOnlyWrapper) return true;

    localOnlyHookName = name;
    localOnlyPrevHook = current;

    const wrapped = function (args) {
      if (!config.enabled || !config.localOnly) {
        const out = localOnlyPrevHook.call(this, args);
        recordSidebarGroupLabels(args, out);
        return out;
      }
      recordSidebarGroupLabels(args, null);
      let nextArgs = args;
      if (args && typeof args === 'object') {
        nextArgs = { ...args };
        if (Array.isArray(args.groups)) {
          nextArgs.groups = args.groups
            .filter(g => !isRemoteId(g?.id) && !isRemoteId(g?.locationId) && g?.isRemote !== true)
            .map(g => (Array.isArray(g?.items) ? { ...g, items: g.items.filter(it => !isRemoteItem(it)) } : g));
        }
        if (Array.isArray(args.pinned)) nextArgs.pinned = args.pinned.filter(it => !isRemoteItem(it));
        if (Array.isArray(args.pinnedItems)) nextArgs.pinnedItems = args.pinnedItems.filter(it => !isRemoteItem(it));
        if (Array.isArray(args.items)) nextArgs.items = args.items.filter(it => !isRemoteItem(it));
      }
      const out = localOnlyPrevHook.call(this, nextArgs);
      recordSidebarGroupLabels(null, out);
      if (!Array.isArray(out)) return out;
      return out.filter(it => !isRemoteItem(it));
    };
    wrapped.__ptmodPsLocalOnlyWrapper = true;
    writeNativeHook(name, wrapped);
    return true;
  }

  function restoreLocalOnlyHook() {
    if (localOnlyHookName && localOnlyPrevHook) {
      const current = readNativeHook(localOnlyHookName);
      if (current && current.__ptmodPsLocalOnlyWrapper) {
        writeNativeHook(localOnlyHookName, localOnlyPrevHook);
      }
    }
    localOnlyPrevHook = null;
    localOnlyHookName = '';
  }

  function syncLocalOnlyState() {
    const active = Boolean(config.enabled && config.localOnly);
    const root = document.documentElement;
    if (active) {
      root.setAttribute('data-ptmod-ps-local-only', 'true');
    } else {
      root.removeAttribute('data-ptmod-ps-local-only');
    }
    const hookReady = installLocalOnlyHook();
    if (hookReady && lastLocalOnlyApplied !== active) {
      lastLocalOnlyApplied = active;
      refreshSidebarVirtualList();
    }
  }

  function renderUnreadControls(hostNode, { showToggle = false } = {}) {
    const ub = {
      enabled: true,
      shape: 'dot',
      color: '#22c55e',
      size: 10,
      effect: 'ripple',
      label: 'Xong',
      icon: '✓',
      ...(config.unreadBadge || {}),
    };

    const errBox = el('div', { className: 'ptmod-ps-err', style: { display: 'none' } });
    const saveBadge = async patch => {
      errBox.style.display = 'none';
      try {
        await callBridge('setGlobalOptions', { unreadBadge: patch });
      } catch (err) {
        errBox.style.display = 'block';
        errBox.textContent = err?.message || String(err);
      }
    };

    // Preview trực tiếp mô phỏng dòng hội thoại mẫu dùng chung
    const previewBadgeHost = el('span', { style: { display: 'inline-flex', alignItems: 'center', flexShrink: '0' } });
    function paintPreviewBadge(override = {}) {
      previewBadgeHost.replaceChildren();
      const s = { ...ub, ...override };
      const b = createUnreadBadgeNode({ ...s, enabled: true });
      previewBadgeHost.appendChild(b);
    }
    paintPreviewBadge();

    const previewBox = el('div', { className: 'ptmod-ps-preview-box', style: { marginTop: '0' } },
      el('div', { className: 'ptmod-ps-unread-preview' },
        el('div', { style: { minWidth: '0' } },
          el('div', { text: t('sampleDoneTitle', 'Completed sample conversation'), style: { fontWeight: '600', fontSize: '12.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
          el('div', { text: t('sampleDoneMeta', '12 steps · Just now'), style: { fontSize: '11px', color: 'var(--muted-foreground, #94a3b8)', marginTop: '2px' } }),
        ),
        previewBadgeHost,
      ),
    );

    let toggleWrap = null;
    if (showToggle) {
      toggleWrap = el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px', fontWeight: '500', marginBottom: '12px' } });
      const toggleInput = el('input', { type: 'checkbox' });
      toggleInput.checked = ub.enabled !== false;
      toggleInput.addEventListener('change', () => saveBadge({ enabled: Boolean(toggleInput.checked) }));
      toggleWrap.appendChild(toggleInput);
      toggleWrap.appendChild(document.createTextNode('Thay thế chấm xanh chưa đọc sau khi xong nhiệm vụ'));
    }

    const shapeSeg = el('div', { className: 'ptmod-ps-seg' });
    for (const sh of [
      { id: 'dot', label: t('shapeDot', 'Dot') },
      { id: 'pill', label: t('shapePill', 'Label') },
      { id: 'icon', label: t('shapeIcon', 'Icon') },
    ]) {
      shapeSeg.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        'data-active': ub.shape === sh.id ? 'true' : 'false',
        text: sh.label,
        onClick: () => saveBadge({ shape: sh.id }),
      }));
    }

    let extraRow = null;
    if (ub.shape === 'pill') {
      const defaultPreset = t('presetDone', 'Done');
      const labelPresets = [t('presetDone', 'Done'), t('presetNew', 'New'), t('presetView', 'Check'), t('presetOk', 'OK')];
      const labelInput = el('input', { type: 'text', className: 'ptmod-ps-input', placeholder: t('customTextPlaceholder', 'Custom text'), value: ub.label || defaultPreset });
      const presetCtrl = el('div', { className: 'ptmod-ps-ptrow-ctrl' });
      for (const preset of labelPresets) {
        presetCtrl.appendChild(el('button', {
          type: 'button',
          className: 'ptmod-ps-pill',
          'data-active': ub.label === preset ? 'true' : 'false',
          text: preset,
          onClick: () => saveBadge({ label: preset }),
        }));
      }
      presetCtrl.appendChild(el('span', { className: 'ptmod-ps-divider' }));
      presetCtrl.appendChild(labelInput);
      presetCtrl.appendChild(el('button', { type: 'button', className: 'ptmod-ps-btn', text: t('save', 'Save'), onClick: () => saveBadge({ label: labelInput.value.trim() || defaultPreset }) }));
      extraRow = el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelPillText', 'Label text') }),
        presetCtrl,
      );
    } else if (ub.shape === 'icon') {
      const iconGrid = el('div', { className: 'ptmod-ps-emojis' });
      for (const ic of UNREAD_ICONS) {
        iconGrid.appendChild(el('button', {
          type: 'button',
          className: 'ptmod-ps-emoji',
          'data-active': ub.icon === ic ? 'true' : 'false',
          text: ic,
          onClick: () => saveBadge({ icon: ic }),
        }));
      }
      const iconInput = el('input', { type: 'text', className: 'ptmod-ps-input ptmod-ps-input-sm', placeholder: 'Emoji', value: ub.icon || '✓' });
      extraRow = el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelChooseIcon', 'Choose icon') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' },
          iconGrid,
          el('span', { className: 'ptmod-ps-divider' }),
          iconInput,
          el('button', { type: 'button', className: 'ptmod-ps-btn', text: t('attach', 'Set'), onClick: () => saveBadge({ icon: iconInput.value.trim() || '✓' }) }),
        ),
      );
    }

    const colorPicker = el('input', {
      type: 'color',
      value: ub.color || '#22c55e',
      style: { position: 'absolute', opacity: '0', width: '0', height: '0', pointerEvents: 'none' },
    });
    colorPicker.addEventListener('change', () => saveBadge({ color: colorPicker.value }));
    const circles = el('div', { className: 'ptmod-ps-circles' });
    for (const c of UNREAD_COLORS) {
      const active = (ub.color || '').toLowerCase() === c.id;
      circles.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-circle',
        title: t(c.nameKey, c.id),
        'data-active': active ? 'true' : 'false',
        style: { backgroundColor: c.id },
        text: active ? '✓' : '',
        onClick: () => saveBadge({ color: c.id }),
      }));
    }
    const isCustom = !UNREAD_COLORS.some(c => c.id === (ub.color || '').toLowerCase());
    const colorBar = el('div', { className: 'ptmod-ps-color-bar' },
      circles,
      el('span', { className: 'ptmod-ps-divider' }),
      colorPicker,
      el('button', {
        type: 'button',
        className: 'ptmod-ps-pill',
        'data-active': isCustom ? 'true' : 'false',
        onClick: () => colorPicker.click(),
      },
        el('span', { className: 'ptmod-ps-dot-rainbow', style: isCustom ? { background: ub.color } : null }),
        t('customBtn', 'Custom'),
      ),
    );

    const effectSeg = el('div', { className: 'ptmod-ps-seg' });
    for (const ef of [
      { id: 'none', label: t('effectNone', 'Static') },
      { id: 'pulse', label: t('effectPulse', 'Pulse') },
      { id: 'ripple', label: t('effectRipple', 'Ripple') },
      { id: 'glow', label: t('effectGlow', 'Glow') },
      { id: 'blink', label: t('effectBlink', 'Blink') },
    ]) {
      effectSeg.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        'data-active': ub.effect === ef.id ? 'true' : 'false',
        text: ef.label,
        onClick: () => saveBadge({ effect: ef.id }),
      }));
    }

    const sizeVal = el('span', { className: 'ptmod-ps-slider-val', text: `${ub.size}px` });
    const sizeSlider = el('input', {
      type: 'range',
      min: '6',
      max: '16',
      step: '1',
      value: String(ub.size),
      className: 'ptmod-ps-slider',
    });
    function paintSizeTrack(v) {
      const pct = Math.round(((v - 6) / 10) * 100);
      sizeSlider.style.background = `linear-gradient(90deg, #2563eb 0%, #2563eb ${pct}%, rgba(255,255,255,0.14) ${pct}%, rgba(255,255,255,0.14) 100%)`;
    }
    paintSizeTrack(ub.size);
    sizeSlider.addEventListener('input', () => {
      const v = Number(sizeSlider.value);
      paintSizeTrack(v);
      sizeVal.textContent = `${v}px`;
      paintPreviewBadge({ size: v });
    });
    sizeSlider.addEventListener('change', () => saveBadge({ size: Number(sizeSlider.value) }));

    hostNode.appendChild(el('div', null,
      toggleWrap,
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelBadgeShape', 'Badge style') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, shapeSeg),
      ),
      extraRow,
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelColor', 'Color') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, colorBar),
      ),
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelEffect', 'Effect') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, effectSeg),
      ),
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelSize', 'Size') }),
        el('div', { className: 'ptmod-ps-slider-wrap' }, sizeSlider, sizeVal),
      ),
      previewBox,
      errBox,
    ));
  }

  function renderModalContent(bodyNode) {
    bodyNode.replaceChildren();
    const controls = el('div', { className: 'ptmod-ps-row', style: { justifyContent: 'space-between', marginTop: '0', marginBottom: '10px' } });
    const toggleWrap = el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '12px' } });
    const toggleInput = el('input', { type: 'checkbox' });
    toggleInput.checked = config.enabled !== false;
    toggleInput.addEventListener('change', () => {
      callBridge('setGlobalOptions', { enabled: Boolean(toggleInput.checked) }).catch(() => {});
    });
    toggleWrap.appendChild(toggleInput);
    toggleWrap.appendChild(document.createTextNode(t('enableSidebarToggle', 'Enable sidebar colors & icons')));

    const seg = el('div', { className: 'ptmod-ps-seg' });
    for (const m of [
      { id: 'text', label: t('modeText', 'Text') },
      { id: 'bg', label: t('modeBg', 'Soft BG') },
      { id: 'both', label: t('modeBoth', 'Both') },
    ]) {
      seg.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        'data-active': (config.defaultColorMode || 'both') === m.id ? 'true' : 'false',
        text: m.label,
        onClick: () => callBridge('setGlobalOptions', { defaultColorMode: m.id }).catch(() => {}),
      }));
    }
    controls.appendChild(toggleWrap);
    controls.appendChild(seg);
    bodyNode.appendChild(controls);

    const search = el('input', {
      type: 'search',
      className: 'ptmod-ps-input',
      placeholder: t('searchPlaceholder', 'Search projects...'),
      value: modalQuery,
      style: { width: '100%', marginBottom: '10px' },
    });
    const listWrap = el('div');
    const renderList = () => {
      listWrap.replaceChildren();
      const q = modalQuery.trim().toLowerCase();
      const projects = getProjectSummaryList().filter(p => !q || `${p.label} ${p.rawLabel || ''} ${p.id}`.toLowerCase().includes(q));
      if (projects.length === 0) {
        listWrap.appendChild(el('div', { text: t('noProjectsFound', 'No matching projects found.'), style: { textAlign: 'center', padding: '20px', color: 'var(--muted-foreground, #94a3b8)', fontSize: '12px' } }));
        return;
      }
      for (const proj of projects) {
        const entry = config.projects?.[proj.id] || null;
        const isOpen = modalExpandedId === proj.id;
        const preview = el('div', { className: 'ptmod-ps-modal-preview' });
        const colors = resolveColorVars(entry);
        const mode = resolveMode(entry);
        if (colors && (mode === 'bg' || mode === 'both')) {
          preview.style.backgroundColor = 'transparent';
          preview.style.backgroundImage = `linear-gradient(90deg, ${colors.bgStart} 0%, ${colors.bgMid} 40%, transparent 80%, transparent 100%)`;
        }
        if (colors && (mode === 'text' || mode === 'both')) {
          preview.style.color = colors.fg;
        }
        if (entry?.iconType === 'emoji' && entry.iconValue) {
          preview.appendChild(el('span', { className: ICON_CLASS, text: entry.iconValue }));
        } else if (entry?.iconType === 'image' && entry.iconDataUrl) {
          preview.appendChild(el('span', { className: ICON_CLASS }, el('img', { src: entry.iconDataUrl, alt: '' })));
        }
        const nameAttrs = { text: proj.label, style: { fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } };
        if (proj.rawLabel && proj.rawLabel !== proj.label) {
          nameAttrs.title = `${proj.label} (${proj.rawLabel})`;
        }
        preview.appendChild(el('span', nameAttrs));

        const card = el('div', { className: 'ptmod-ps-modal-card' },
          el('div', {
            className: 'ptmod-ps-modal-row',
            onClick: () => { modalExpandedId = isOpen ? '' : proj.id; renderList(); },
          },
            preview,
            el('span', { text: `${t('chatsCount', '{n} chats', { n: proj.count || 0 })} ${isOpen ? '▾' : '▸'}`, style: { fontSize: '11px', color: 'var(--muted-foreground, #94a3b8)', whiteSpace: 'nowrap' } }),
          ),
        );

        if (isOpen) {
          card.appendChild(el('div', { className: 'ptmod-ps-modal-editor' },
            buildPowertoolsStyleEditor({
              target: { kind: 'project', id: proj.id, label: proj.label },
              currentEntry: entry,
              onSave: patch => callBridge('saveProjectStyle', { projectId: proj.id, patch: { label: proj.label, ...patch } }),
              onReset: () => callBridge('deleteProjectStyle', { projectId: proj.id }),
              resetText: t('resetProject', 'Reset project'),
            }),
          ));
        }
        listWrap.appendChild(card);
      }
    };

    search.addEventListener('input', () => {
      modalQuery = search.value;
      renderList();
    });
    bodyNode.appendChild(search);
    bodyNode.appendChild(listWrap);
    renderList();
  }

  function openManagerModal(anchorBtn) {
    closePopover();
    if (activeModal) {
      closeModal();
      return;
    }
    const bodyNode = el('div', { className: 'ptmod-ps-modal-body' });
    const modal = el('div', { id: MODAL_ID, role: 'dialog', 'aria-label': t('manageProjectsAria', 'Manage colors & icons for all projects') },
      el('div', { className: 'ptmod-ps-modal-head' },
        el('div', null,
          el('div', { text: t('appName', 'Project Style'), style: { fontWeight: '600', fontSize: '14px' } }),
          el('div', { text: t('modalSubtitle', 'Auto-syncs to project headers and all conversations in the sidebar'), style: { fontSize: '11px', color: 'var(--muted-foreground, #94a3b8)', marginTop: '2px' } }),
        ),
        el('button', { type: 'button', className: 'ptmod-ps-close', text: '×', title: t('close', 'Close'), onClick: closeModal }),
      ),
      bodyNode,
    );
    const backdrop = el('div', { id: `${MODAL_ID}-backdrop` }, modal);
    backdrop.addEventListener('mousedown', ev => { if (ev.target === backdrop) closeModal(); });
    const onEsc = ev => { if (ev.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc, true);
    document.body.appendChild(backdrop);
    if (anchorBtn) anchorBtn.setAttribute('data-open', 'true');

    activeModal = {
      backdrop,
      bodyNode,
      cleanup: () => {
        if (anchorBtn) anchorBtn.removeAttribute('data-open');
        document.removeEventListener('keydown', onEsc, true);
      },
    };
    renderModalContent(bodyNode);
  }

  function matchProjectForHeader(btn, projects, byId, knownIds) {
    const label = String(btn.getAttribute('data-project-label') || btn.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
    const locationId = String(btn.getAttribute('data-location-id') || '').trim();
    const isRemoteBtn = Boolean(locationId && locationId !== 'local');

    // 1. Prefer resolving the immutable projectId from React Fiber (handles renamed projects & duplicate folder names)
    const fiberPid = resolveFiberProjectId(btn, knownIds);
    if (fiberPid) {
      if (label) domProjectLabels.set(fiberPid, label);
      const matched = byId?.get(fiberPid);
      if (matched) return label ? { ...matched, label } : matched;
      const saved = config.projects?.[fiberPid];
      return { id: fiberPid, label: label || saved?.label || fiberPid, rawLabel: saved?.label || fiberPid, count: 0 };
    }

    // 2. Fallback: explicit ID attribute on the header button or container
    const container = btn.closest?.('[data-testid="project-header-container"]');
    const attrPid = normalizeCandidateProjectId(
      btn.getAttribute('data-project-id')
      || container?.getAttribute('data-project-id')
      || container?.getAttribute('data-section-id')
      || ''
    );
    if (attrPid && byId?.has(attrPid)) {
      if (label) domProjectLabels.set(attrPid, label);
      const matched = byId.get(attrPid);
      return label ? { ...matched, label } : matched;
    }

    if (!label) return null;

    // 3. Fallback: match against display label captured from sidebarItems hook or original directory label
    const matchesLabel = p => {
      const displayLabel = getProjectDisplayLabel(p.id, p.label);
      return displayLabel === label || p.label === label || p.rawLabel === label;
    };
    if (isRemoteBtn) {
      const exactRemote = projects.find(p => matchesLabel(p) && p.id.startsWith(`${locationId}~`));
      if (exactRemote) return exactRemote;
    } else {
      const exactLocal = projects.find(p => matchesLabel(p) && !String(p.id).startsWith('rc~'));
      if (exactLocal) return exactLocal;
    }
    return projects.find(matchesLabel) || null;
  }

  function findProjectHeaders(sidebar, projects) {
    if (!sidebar) return [];
    const list = Array.isArray(projects) ? projects : [];
    const byId = new Map(list.map(p => [p.id, p]));
    const knownIds = new Set(byId.keys());
    for (const pid of Object.keys(config.projects || {})) knownIds.add(pid);
    const byLabel = new Map();
    for (const p of list) {
      for (const rawKey of [getProjectDisplayLabel(p.id, p.label), p.label, p.rawLabel]) {
        const key = String(rawKey || '').trim();
        if (key && !byLabel.has(key)) byLabel.set(key, p);
      }
    }
    const found = [];
    const usedNodes = new Set();

    // 1. Selector chính của Antigravity 2.42.0: button[data-testid="project-header"]
    const headerButtons = sidebar.querySelectorAll('button[data-testid="project-header"]');
    for (const btn of headerButtons) {
      const project = matchProjectForHeader(btn, list, byId, knownIds);
      if (!project || usedNodes.has(btn)) continue;
      usedNodes.add(btn);
      found.push({ node: btn, project, isHeaderButton: true });
    }

    // 2. Fallback: selector theo ID nếu bản Antigravity khác gắn attribute
    const idCandidates = sidebar.querySelectorAll('[data-section-id], [data-project-id], [data-sidebar-row-id]');
    for (const node of idCandidates) {
      if (node.querySelector?.('[data-testid="conversation-row-sidebar"]')) continue;
      if (node.getAttribute('data-testid') === 'conversation-row-sidebar') continue;
      const rawId = node.getAttribute('data-project-id')
        || node.getAttribute('data-section-id')
        || node.getAttribute('data-sidebar-row-id');
      if (!rawId || !byId.has(rawId)) continue;
      const row = node.querySelector('[data-testid="section-header"]') || node;
      if (usedNodes.has(row)) continue;
      usedNodes.add(row);
      found.push({ node: row, project: byId.get(rawId), isHeaderButton: false });
    }

    // 3. Fallback: khớp theo nhãn trong section-header
    const headers = sidebar.querySelectorAll('[data-testid="section-header"]');
    for (const node of headers) {
      if (usedNodes.has(node)) continue;
      const sid = node.getAttribute('data-section-id') || '';
      if (sid === 'main-section-header' || sid === 'standalone' || sid === 'pinned') continue;
      const labelNode = node.querySelector('h2 button, h2 span, span.truncate, button');
      const text = String(labelNode?.textContent || '').trim();
      if (!text || !byLabel.has(text)) continue;
      usedNodes.add(node);
      found.push({ node, project: byLabel.get(text), isHeaderButton: false });
    }

    return found;
  }

  function syncManagerButton(sidebar) {
    const mainHeader = sidebar.querySelector('[data-testid="section-header"][data-section-id="main-section-header"]');
    if (!mainHeader) return;
    if (mainHeader.querySelector(`.${MANAGE_BTN_CLASS}`)) return;
    const host = mainHeader.querySelector('.group\\/section-header > div') || mainHeader.querySelector('.group\\/section-header') || mainHeader;
    const manageBtn = el('button', {
      type: 'button',
      className: MANAGE_BTN_CLASS,
      title: t('manageProjectsAria', 'Manage colors & icons for all projects'),
      'aria-label': t('manageProjectsAria', 'Manage colors & icons for all projects'),
      text: '🎨',
      onClick: ev => {
        ev.preventDefault();
        ev.stopPropagation();
        openManagerModal(manageBtn);
      },
    });
    host.appendChild(manageBtn);
  }

  function clearContextInjectTimers() {
    for (const id of contextInjectTimers) clearTimeout(id);
    contextInjectTimers = [];
  }

  function tryInjectContextMenuItem() {
    if (disposed || !lastContextProject) return false;
    if (Date.now() - lastContextProject.at > 2500) {
      lastContextProject = null;
      return false;
    }
    const targetInfo = lastContextProject;
    const isConv = targetInfo.kind === 'conversation';
    const menus = [...document.querySelectorAll('[role="menu"]')];
    if (!menus.length) return false;
    const menu = isConv
      ? (menus.find(m => m.querySelector('[data-testid="conversation-rename-menu-item"], [data-testid="conversation-delete-menu-item"]'))
        || menus.reverse().find(m => m.querySelector('[role="menuitem"]')))
      : (menus.find(m => m.querySelector('[data-testid="group-header-pin-item"]'))
        || menus.reverse().find(m => m.querySelector('[role="menuitem"]')));
    if (!menu) return false;
    if (menu.querySelector('.ptmod-ps-ctx-item')) return true;

    const { x, y } = targetInfo;
    const sep = el('div', { className: 'ptmod-ps-ctx-sep', role: 'separator' });
    const item = el('button', {
      type: 'button',
      className: 'ptmod-ps-ctx-item',
      role: 'menuitem',
      tabindex: '0',
      text: isConv ? t('ctxEditConversation', '🎨 Edit conversation color & icon') : t('ctxEditProject', '🎨 Edit project color & icon'),
    });

    const handlePick = ev => {
      ev.preventDefault();
      ev.stopPropagation();
      lastContextProject = null;
      clearContextInjectTimers();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      setTimeout(() => {
        if (!disposed) {
          openStylePopover({ x, y }, { kind: targetInfo.kind, id: targetInfo.id, label: targetInfo.label });
        }
      }, 20);
    };
    item.addEventListener('mousedown', handlePick);
    item.addEventListener('click', handlePick);

    menu.appendChild(sep);
    menu.appendChild(item);
    return true;
  }

  function scheduleContextMenuInject() {
    clearContextInjectTimers();
    for (const delay of [16, 45, 100, 180, 320]) {
      contextInjectTimers.push(setTimeout(() => {
        if (tryInjectContextMenuItem()) clearContextInjectTimers();
      }, delay));
    }
  }

  function findProjectFromTarget(target) {
    if (!target || typeof target.closest !== 'function') return null;
    let row = target.closest('[data-ptmod-ps-project-row]');
    const container = target.closest('[data-testid="project-header-container"]');
    if (!row && container) {
      row = container.querySelector('[data-ptmod-ps-project-row]') || container.querySelector('button[data-testid="project-header"]');
    }
    if (!row) row = target.closest('button[data-testid="project-header"]');
    if (!row) return null;
    const projects = getProjectSummaryList();
    const knownIds = new Set(projects.map(p => p.id));
    for (const id of Object.keys(config.projects || {})) knownIds.add(id);
    const pid = row.getAttribute('data-ptmod-ps-project-row') || resolveFiberProjectId(row, knownIds) || '';
    if (!pid) return null;
    const liveLabel = String(row.getAttribute('data-project-label') || row.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
    const matched = projects.find(p => p.id === pid);
    if (matched) return { kind: 'project', id: matched.id, label: liveLabel || matched.label };
    return { kind: 'project', id: pid, label: liveLabel || pid };
  }

  function findConversationFromTarget(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const row = target.closest('[data-testid="conversation-row-sidebar"][data-cascade-id], .pt-run-item[data-conversation-id]');
    if (!row) return null;
    const cid = row.getAttribute('data-cascade-id') || row.getAttribute('data-conversation-id') || '';
    if (!cid) return null;
    const dir = globalThis.__agyNativeAdapter?.conversationDirectory?.();
    const label = String(dir?.byId?.[cid]?.title || findConversationTitleSpan(row)?.textContent || cid).trim();
    return { kind: 'conversation', id: cid, label };
  }

  function recordMenuTrigger(ev, targetInfo) {
    if (!targetInfo) return;
    lastContextProject = {
      kind: targetInfo.kind,
      id: targetInfo.id,
      label: targetInfo.label,
      x: ev.clientX,
      y: ev.clientY,
      at: Date.now(),
    };
    scheduleContextMenuInject();
  }

  function onDocumentContextMenu(ev) {
    if (disposed) return;
    const targetInfo = findConversationFromTarget(ev.target) || findProjectFromTarget(ev.target);
    if (!targetInfo) {
      lastContextProject = null;
      return;
    }
    // Không gọi preventDefault để giữ nguyên menu chuột phải gốc của Antigravity
    recordMenuTrigger(ev, targetInfo);
  }

  function onDocumentPointerDown(ev) {
    if (disposed) return;
    const isRightClick = ev.button === 2;
    const isProjectOptionsBtn = Boolean(ev.target?.closest?.('[data-testid="project-header-container"] button[aria-label="Project options"]'));
    const isConvKebabBtn = Boolean(ev.target?.closest?.('[data-testid="conversation-kebab"]'));
    if (!isRightClick && !isProjectOptionsBtn && !isConvKebabBtn) return;
    const targetInfo = isConvKebabBtn
      ? findConversationFromTarget(ev.target)
      : isProjectOptionsBtn
        ? findProjectFromTarget(ev.target)
        : (findConversationFromTarget(ev.target) || findProjectFromTarget(ev.target));
    if (targetInfo) recordMenuTrigger(ev, targetInfo);
  }

  function syncProjectHeaders(sidebar, projects) {
    syncManagerButton(sidebar);
    const headers = findProjectHeaders(sidebar, projects);
    const matchedNodes = new Set();
    for (const { node, project, isHeaderButton } of headers) {
      matchedNodes.add(node);
      node.setAttribute('data-ptmod-ps-project-row', project.id);
      const titleNode = isHeaderButton
        ? (node.querySelector('[data-testid="project-header-name"]') || node.querySelector('span.truncate'))
        : node.querySelector('h2 button span, h2 span, span.truncate, h2 button');
      const entry = config.projects?.[project.id] || null;
      applyRowStyle(node, titleNode, project.id, entry);
    }
    // Clear stale styles if a virtualized header node no longer matches a project
    const prevRows = sidebar.querySelectorAll('[data-ptmod-ps-project-row]');
    for (const prev of prevRows) {
      if (!matchedNodes.has(prev)) {
        prev.removeAttribute('data-ptmod-ps-project-row');
        clearRowStyle(prev);
      }
    }
    // Dọn nút 🎨 sau từng tên dự án nếu còn sót
    const staleBtns = sidebar.querySelectorAll(`.${EDIT_BTN_CLASS}`);
    for (const b of staleBtns) b.remove();
  }

  function unreadBadgeSignature(ub) {
    return `${ub.enabled ? 1 : 0}|${ub.shape}|${ub.color}|${ub.size}|${ub.effect}|${ub.label}|${ub.icon}`;
  }

  function createUnreadBadgeNode(ub) {
    const node = el('span', {
      className: UNREAD_BADGE_CLASS,
      'data-shape': ub.shape,
      'data-effect': ub.effect,
      'data-ptmod-ps-usig': unreadBadgeSignature(ub),
      role: 'img',
      'aria-label': 'Chưa đọc / Hoàn tất',
    });
    node.style.setProperty('--ptmod-ps-u-color', ub.color);
    node.style.setProperty('--ptmod-ps-u-glow', hexToRgba(ub.color, 0.52));
    node.style.setProperty('--ptmod-ps-u-bg', hexToRgba(ub.color, 0.16));
    node.style.setProperty('--ptmod-ps-u-size', `${ub.size}px`);
    if (ub.shape === 'pill') node.textContent = ub.label || 'Xong';
    else if (ub.shape === 'icon') node.textContent = ub.icon || '✓';
    return node;
  }

  function clearUnreadBadges() {
    const badges = document.querySelectorAll(`.${UNREAD_BADGE_CLASS}`);
    for (const b of badges) b.remove();
    const hidden = document.querySelectorAll(`[${UNREAD_HIDDEN_ATTR}]`);
    for (const h of hidden) h.removeAttribute(UNREAD_HIDDEN_ATTR);
  }

  function syncUnreadBadges() {
    const ub = {
      enabled: true,
      shape: 'dot',
      color: '#22c55e',
      size: 10,
      effect: 'ripple',
      label: 'Xong',
      icon: '✓',
      ...(config.unreadBadge || {}),
    };
    if (!config.enabled || !ub.enabled) {
      clearUnreadBadges();
      return;
    }
    const sig = unreadBadgeSignature(ub);
    const activeHosts = new Set();

    // 1. Nhóm Đang chạy / Chưa đọc của Agy Powertools
    const runDots = document.querySelectorAll('.pt-run-item[data-status="unread"] [data-testid="agy-run-badge-unread"], .pt-run-item[data-status="unread"] .pt-run-unread-dot');
    for (const dot of runDots) {
      const parent = dot.parentElement;
      if (!parent) continue;
      dot.setAttribute(UNREAD_HIDDEN_ATTR, 'true');
      activeHosts.add(parent);
      const existing = parent.querySelector(`:scope > .${UNREAD_BADGE_CLASS}`);
      if (existing && existing.getAttribute('data-ptmod-ps-usig') === sig) continue;
      if (existing) existing.remove();
      parent.insertBefore(createUnreadBadgeNode(ub), dot.nextSibling);
    }

    // 2. Danh sách hội thoại chính / Đã ghim (chấm .bg-primary.rounded-full gốc)
    const convRows = document.querySelectorAll('[data-testid="conversation-row-sidebar"]');
    for (const row of convRows) {
      const primaryDots = [...row.querySelectorAll('.bg-primary.rounded-full')].filter(n => !n.hasAttribute('data-agent-state-dot'));
      if (!primaryDots.length) continue;
      const host = primaryDots[0].parentElement;
      if (!host) continue;
      for (const d of primaryDots) d.setAttribute(UNREAD_HIDDEN_ATTR, 'true');
      activeHosts.add(host);
      const existing = host.querySelector(`:scope > .${UNREAD_BADGE_CLASS}`);
      if (existing && existing.getAttribute('data-ptmod-ps-usig') === sig) continue;
      if (existing) existing.remove();
      host.appendChild(createUnreadBadgeNode(ub));
    }

    // Dọn badge cũ nếu hội thoại đã chuyển sang đã đọc (không xóa badge trong modal hoặc khung xem trước Cài đặt Powertools)
    const allBadges = document.querySelectorAll(`.${UNREAD_BADGE_CLASS}`);
    for (const b of allBadges) {
      if (b.closest(`#${MODAL_ID}`) || b.closest('[data-ptmod-ps-settings-host="true"]') || b.closest('.ptmod-ps-unread-preview')) continue;
      if (!activeHosts.has(b.parentElement)) b.remove();
    }
    const allHidden = document.querySelectorAll(`[${UNREAD_HIDDEN_ATTR}]`);
    for (const h of allHidden) {
      if (!activeHosts.has(h.parentElement)) h.removeAttribute(UNREAD_HIDDEN_ATTR);
    }
  }

  function activeStyleSignature(as) {
    return `${as.enabled ? 1 : 0}|${as.leftBar ? 1 : 0}|${as.textEffect}|${as.bgEffect}|${as.colorMode}|${as.color}`;
  }

  function applyActiveVars(elNode, as, accentHex) {
    const color = accentHex || '#3b82f6';
    elNode.setAttribute('data-ptmod-ps-active', 'true');
    elNode.setAttribute('data-ptmod-ps-act-bar', as.leftBar ? 'true' : 'false');
    elNode.setAttribute('data-ptmod-ps-act-text', as.textEffect || 'bold');
    elNode.setAttribute('data-ptmod-ps-act-bg', as.bgEffect || 'aurora');
    elNode.style.setProperty('--ptmod-ps-act-color', color);
    elNode.style.setProperty('--ptmod-ps-act-glow', hexToRgba(color, 0.45));
    elNode.style.setProperty('--ptmod-ps-act-glow-soft', hexToRgba(color, 0.16));
    elNode.style.setProperty('--ptmod-ps-act-bg-strong', hexToRgba(color, 0.15));
    elNode.style.setProperty('--ptmod-ps-act-bg-soft', hexToRgba(color, 0.05));
    elNode.style.setProperty('--ptmod-ps-act-border', hexToRgba(color, 0.18));
    elNode.style.setProperty('--ptmod-ps-act-border-left', hexToRgba(color, 0.55));
    elNode.style.setProperty('--ptmod-ps-act-border-mid', hexToRgba(color, 0.16));
  }

  function clearActiveVars(elNode) {
    elNode.removeAttribute('data-ptmod-ps-active');
    elNode.removeAttribute('data-ptmod-ps-act-bar');
    elNode.removeAttribute('data-ptmod-ps-act-text');
    elNode.removeAttribute('data-ptmod-ps-act-bg');
    elNode.style.removeProperty('--ptmod-ps-act-color');
    elNode.style.removeProperty('--ptmod-ps-act-glow');
    elNode.style.removeProperty('--ptmod-ps-act-glow-soft');
    elNode.style.removeProperty('--ptmod-ps-act-bg-strong');
    elNode.style.removeProperty('--ptmod-ps-act-bg-soft');
    elNode.style.removeProperty('--ptmod-ps-act-border');
    elNode.style.removeProperty('--ptmod-ps-act-border-left');
    elNode.style.removeProperty('--ptmod-ps-act-border-mid');
  }

  function resolveAccentForRow(row, byId) {
    const cid = row.getAttribute('data-cascade-id') || row.getAttribute('data-conversation-id') || '';
    const convEntry = cid ? (config.conversations?.[cid] || null) : null;
    const pid = byId[cid]?.projectId || '';
    const projEntry = pid && pid !== 'outside-of-project' ? (config.projects?.[pid] || null) : null;
    const entry = convEntry || projEntry;
    const colors = resolveColorVars(entry);
    return colors?.accent || '#3b82f6';
  }

  function syncActiveConversation(byId = {}) {
    const as = {
      enabled: true,
      leftBar: true,
      textEffect: 'bold',
      bgEffect: 'aurora',
      colorMode: 'auto',
      color: '#3b82f6',
      ...(config.activeStyle || {}),
    };
    const rows = document.querySelectorAll('[data-testid="conversation-row-sidebar"], .pt-run-item');
    for (const row of rows) {
      const isActive = row.getAttribute('data-selected') === 'true' || row.getAttribute('aria-current') === 'page';
      if (config.enabled && as.enabled && isActive) {
        const titleNode = findConversationTitleSpan(row);
        if (titleNode) titleNode.classList.add('ptmod-ps-title');
        const accent = as.colorMode === 'custom' ? as.color : resolveAccentForRow(row, byId);
        applyActiveVars(row, as, accent);
      } else if (row.hasAttribute('data-ptmod-ps-active')) {
        clearActiveVars(row);
      }
    }
  }

  function renderActiveStyleControls(hostNode) {
    const as = {
      enabled: true,
      leftBar: true,
      textEffect: 'bold',
      bgEffect: 'aurora',
      colorMode: 'auto',
      color: '#3b82f6',
      ...(config.activeStyle || {}),
    };

    const errBox = el('div', { className: 'ptmod-ps-err', style: { display: 'none' } });
    const saveActive = async patch => {
      errBox.style.display = 'none';
      try {
        await callBridge('setGlobalOptions', { activeStyle: patch });
      } catch (err) {
        errBox.style.display = 'block';
        errBox.textContent = err?.message || String(err);
      }
    };

    const leftBarSeg = el('div', { className: 'ptmod-ps-seg' },
      el('button', { type: 'button', className: 'ptmod-ps-btn', 'data-active': as.leftBar ? 'true' : 'false', text: t('on', 'On'), onClick: () => saveActive({ leftBar: true }) }),
      el('button', { type: 'button', className: 'ptmod-ps-btn', 'data-active': !as.leftBar ? 'true' : 'false', text: t('off', 'Off'), onClick: () => saveActive({ leftBar: false }) }),
    );

    const textSeg = el('div', { className: 'ptmod-ps-seg' });
    for (const item of [
      { id: 'none', label: t('activeTextNone', 'Off') },
      { id: 'bold', label: t('activeTextBold', 'Bold') },
      { id: 'glow', label: t('activeTextGlow', 'Bold + Glow') },
      { id: 'shimmer', label: t('activeTextShimmer', 'Shimmer') },
    ]) {
      textSeg.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        'data-active': as.textEffect === item.id ? 'true' : 'false',
        text: item.label,
        onClick: () => saveActive({ textEffect: item.id }),
      }));
    }

    const bgSeg = el('div', { className: 'ptmod-ps-seg' });
    for (const b of [
      { id: 'none', label: t('activeBgNone', 'Off') },
      { id: 'static', label: t('activeBgStatic', 'Static tint') },
      { id: 'aurora', label: t('activeBgAurora', 'Animated gradient') },
      { id: 'borderGlow', label: t('activeBgBorderGlow', 'Border glow') },
    ]) {
      bgSeg.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-btn',
        'data-active': as.bgEffect === b.id ? 'true' : 'false',
        text: b.label,
        onClick: () => saveActive({ bgEffect: b.id }),
      }));
    }

    const colorPicker = el('input', {
      type: 'color',
      value: as.color || '#3b82f6',
      style: { position: 'absolute', opacity: '0', width: '0', height: '0', pointerEvents: 'none' },
    });
    colorPicker.addEventListener('change', () => saveActive({ colorMode: 'custom', color: colorPicker.value }));

    const circles = el('div', { className: 'ptmod-ps-circles' });
    for (const c of UNREAD_COLORS.slice(0, 8)) {
      const active = as.colorMode === 'custom' && (as.color || '').toLowerCase() === c.id;
      circles.appendChild(el('button', {
        type: 'button',
        className: 'ptmod-ps-circle',
        title: t(c.nameKey, c.id),
        'data-active': active ? 'true' : 'false',
        style: { backgroundColor: c.id },
        text: active ? '✓' : '',
        onClick: () => saveActive({ colorMode: 'custom', color: c.id }),
      }));
    }
    const isCustomHex = as.colorMode === 'custom' && !UNREAD_COLORS.slice(0, 8).some(c => c.id === (as.color || '').toLowerCase());
    const colorBar = el('div', { className: 'ptmod-ps-color-bar' },
      el('button', {
        type: 'button',
        className: 'ptmod-ps-pill',
        'data-active': as.colorMode === 'auto' ? 'true' : 'false',
        text: t('autoProjectColor', 'Project color'),
        onClick: () => saveActive({ colorMode: 'auto' }),
      }),
      el('span', { className: 'ptmod-ps-divider' }),
      circles,
      el('span', { className: 'ptmod-ps-divider' }),
      colorPicker,
      el('button', {
        type: 'button',
        className: 'ptmod-ps-pill',
        'data-active': isCustomHex ? 'true' : 'false',
        onClick: () => colorPicker.click(),
      },
        el('span', { className: 'ptmod-ps-dot-rainbow', style: isCustomHex ? { background: as.color } : null }),
        t('customBtn', 'Custom'),
      ),
    );

    // Khung xem trước 2 dòng (đang xem vs bình thường)
    const activeRow = el('div', { className: 'ptmod-ps-active-preview-row' },
      el('span', { className: 'ptmod-ps-title', text: t('sampleActiveTitle', 'Active conversation') }),
    );
    applyActiveVars(activeRow, as, as.colorMode === 'custom' ? as.color : '#a78bfa');

    const idleRow = el('div', { className: 'ptmod-ps-active-preview-row' },
      el('span', { text: t('sampleIdleTitle', 'Other conversation') }),
    );

    const previewBox = el('div', { className: 'ptmod-ps-preview-box' },
      el('div', { className: 'ptmod-ps-active-preview-stack' }, activeRow, idleRow),
    );

    hostNode.appendChild(el('div', null,
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelLeftBar', 'Left bar') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, leftBarSeg),
      ),
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelTextEffect', 'Text effect') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, textSeg),
      ),
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelBgEffect', 'Background effect') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, bgSeg),
      ),
      el('div', { className: 'ptmod-ps-ptrow' },
        el('span', { className: 'ptmod-ps-ptrow-label', text: t('labelAccentColor', 'Accent color') }),
        el('div', { className: 'ptmod-ps-ptrow-ctrl' }, colorBar),
      ),
      previewBox,
      errBox,
    ));
  }

  function syncPowertoolsSettingsPanel() {
    if (disposed) return;
    const settingsPage = document.querySelector('[data-agy-management-page][data-page-tab="settings"]');
    if (!settingsPage) return;

    const projectLimitRow = settingsPage.querySelector('[data-testid="agy-setting-row-sidebarProjectLimit"]');
    const runningRow = settingsPage.querySelector('[data-testid="agy-setting-row-sidebarRunningGroup"]');
    const titleContextRow = settingsPage.querySelector('[data-testid="agy-setting-row-sidebarTitleContext"]');
    const anchor = projectLimitRow || runningRow || titleContextRow;
    if (!anchor || !anchor.parentElement) return;

    const ub = {
      enabled: true,
      shape: 'dot',
      color: '#22c55e',
      size: 10,
      effect: 'ripple',
      label: 'Xong',
      icon: '✓',
      ...(config.unreadBadge || {}),
    };
    const as = {
      enabled: true,
      leftBar: true,
      textEffect: 'bold',
      bgEffect: 'aurora',
      colorMode: 'auto',
      color: '#3b82f6',
      ...(config.activeStyle || {}),
    };
    const sig = `${config.language || 'en'}##${unreadBadgeSignature(ub)}##${activeStyleSignature(as)}##${config.localOnly ? 1 : 0}`;
    let host = settingsPage.querySelector('[data-ptmod-ps-settings-host="true"]');
    if (host && host.getAttribute('data-ptmod-ps-usig') === sig) return;

    if (!host) {
      host = el('div', {
        className: 'ptmod-ps-ptsettings',
        'data-ptmod-ps-settings-host': 'true',
      });
      if (projectLimitRow) {
        anchor.parentElement.insertBefore(host, anchor);
      } else {
        anchor.parentElement.insertBefore(host, anchor.nextSibling);
      }
    }
    host.setAttribute('data-ptmod-ps-usig', sig);
    host.replaceChildren();

    // 1. Nút Hoàn tất (Chưa đọc)
    const toggleBtn = el('button', {
      type: 'button',
      role: 'switch',
      className: 'ptmod-ps-switch',
      'aria-checked': ub.enabled ? 'true' : 'false',
      'aria-label': 'Bật thay thế chấm xanh chưa đọc',
      onClick: () => {
        callBridge('setGlobalOptions', { unreadBadge: { enabled: !ub.enabled } }).catch(() => {});
      },
    });

    host.appendChild(el('div', { className: 'ptmod-ps-pthead' },
      el('div', null,
        el('div', { className: 'ptmod-ps-pttitle', text: t('unreadSectionTitle', 'Completion Badge (Unread)') }),
        el('div', { className: 'ptmod-ps-ptdesc', text: t('unreadSectionDesc', 'Replace the small blue unread dot after conversations with a customizable dot, pill label, or icon with attention effects.') }),
      ),
      toggleBtn,
    ));

    if (ub.enabled) {
      const drawer = el('div', { className: 'ptmod-ps-ptdrawer' });
      renderUnreadControls(drawer, { showToggle: false });
      host.appendChild(drawer);
    }

    // 2. Hiệu ứng cuộc trò chuyện đang xem (mặc định bật)
    const activeWrap = el('div', { style: { borderTop: '1px solid var(--border, rgba(255,255,255,0.08))' } });
    const activeToggle = el('button', {
      type: 'button',
      role: 'switch',
      className: 'ptmod-ps-switch',
      'aria-checked': as.enabled ? 'true' : 'false',
      'aria-label': t('activeSectionTitle', 'Active Conversation Highlight'),
      onClick: () => {
        callBridge('setGlobalOptions', { activeStyle: { enabled: !as.enabled } }).catch(() => {});
      },
    });

    activeWrap.appendChild(el('div', { className: 'ptmod-ps-pthead' },
      el('div', null,
        el('div', { className: 'ptmod-ps-pttitle', text: t('activeSectionTitle', 'Active Conversation Highlight') }),
        el('div', { className: 'ptmod-ps-ptdesc', text: t('activeSectionDesc', 'Clearly highlight the conversation you are currently viewing (left vertical bar, bold/gradient text, animated background).') }),
      ),
      activeToggle,
    ));

    if (as.enabled) {
      const activeDrawer = el('div', { className: 'ptmod-ps-ptdrawer' });
      renderActiveStyleControls(activeDrawer);
      activeWrap.appendChild(activeDrawer);
    }
    host.appendChild(activeWrap);

    // 3. Chỉ hiển thị máy cục bộ (Ẩn Remote Control)
    const localWrap = el('div', { style: { borderTop: '1px solid var(--border, rgba(255,255,255,0.08))' } });
    const localOnlyOn = config.localOnly === true;
    const localToggle = el('button', {
      type: 'button',
      role: 'switch',
      className: 'ptmod-ps-switch',
      'aria-checked': localOnlyOn ? 'true' : 'false',
      'aria-label': t('localOnlySectionTitle', 'Local Machine Only (Hide Remote)'),
      onClick: () => {
        callBridge('setGlobalOptions', { localOnly: !localOnlyOn }).catch(() => {});
      },
    });
    localWrap.appendChild(el('div', { className: 'ptmod-ps-pthead' },
      el('div', null,
        el('div', { className: 'ptmod-ps-pttitle', text: t('localOnlySectionTitle', 'Local Machine Only (Hide Remote)') }),
        el('div', { className: 'ptmod-ps-ptdesc', text: t('localOnlySectionDesc', 'Hide projects and conversations synced from other machines (Remote Control) in the sidebar. Background sync keeps running normally.') }),
      ),
      localToggle,
    ));
    host.appendChild(localWrap);
  }

  function syncSidebar() {
    if (disposed) return;
    const adapter = globalThis.__agyNativeAdapter;
    const dir = adapter?.conversationDirectory?.();
    const byId = dir?.byId || {};
    const projects = Array.isArray(dir?.projects) ? dir.projects : [];

    // Base project list from conversationDirectory
    const baseProjects = projects.map(p => {
      const id = p.id || p.projectId || '';
      const rawLabel = String(p.label || p.name || id || '').trim();
      return {
        id,
        label: getProjectDisplayLabel(id, rawLabel),
        rawLabel,
        count: Array.isArray(p.conversationIds) ? p.conversationIds.length : 0,
      };
    }).filter(p => p.id);

    // 1. Dòng cuộc trò chuyện chính (Sidebar / Pinned / Standalone / Projects)
    // Ưu tiên style riêng của cuộc trò chuyện (không theo màu dự án), sau đó mới fallback về dự án
    const convRows = document.querySelectorAll('[data-testid="conversation-row-sidebar"][data-cascade-id]');
    for (const row of convRows) {
      const cid = row.getAttribute('data-cascade-id') || '';
      const convEntry = cid ? (config.conversations?.[cid] || null) : null;
      const pid = byId[cid]?.projectId || '';
      const projEntry = pid && pid !== 'outside-of-project' ? (config.projects?.[pid] || null) : null;
      const entry = convEntry || projEntry;
      const ownerId = convEntry ? `conv:${cid}` : pid;
      const titleNode = findConversationTitleSpan(row);
      applyRowStyle(row, titleNode, ownerId, entry);
    }

    // 2. Dòng trong nhóm Đang chạy / Chưa đọc của Agy Powertools
    const runItems = document.querySelectorAll('.pt-run-item[data-conversation-id]');
    for (const item of runItems) {
      const cid = item.getAttribute('data-conversation-id') || '';
      const convEntry = cid ? (config.conversations?.[cid] || null) : null;
      const pid = byId[cid]?.projectId || '';
      const projEntry = pid && pid !== 'outside-of-project' ? (config.projects?.[pid] || null) : null;
      const entry = convEntry || projEntry;
      const ownerId = convEntry ? `conv:${cid}` : pid;
      const titleNode = findConversationTitleSpan(item);
      applyRowStyle(item, titleNode, ownerId, entry);
    }

    // 3. Dòng tiêu đề Dự án (Project headers) — run before syncProjects so renamed display labels are collected first
    const sidebar = document.querySelector('[data-testid="conversation-list-sidebar"]')
      || document.querySelector('[data-testid="sidebar-split"]');
    if (sidebar) {
      syncProjectHeaders(sidebar, baseProjects);
    }

    // Sync project summary (including live renamed display labels) to sidecar if changed
    const projectSummary = baseProjects.map(p => ({
      id: p.id,
      label: getProjectDisplayLabel(p.id, p.rawLabel),
      count: p.count,
    }));
    const hash = projectSummary.map(p => `${p.id}:${p.label}:${p.count}`).join('|');
    if (hash && hash !== lastProjectsHash) {
      lastProjectsHash = hash;
      callBridge('syncProjects', { projects: projectSummary }).catch(() => {});
    }

    // 4. Thay thế chấm xanh chưa đọc / hoàn tất nhiệm vụ
    syncUnreadBadges();

    // 5. Làm nổi bật cuộc trò chuyện đang mở xem
    syncActiveConversation(byId);

    // 6. Đồng bộ chế độ ẩn Remote Control (chỉ hiện máy cục bộ)
    syncLocalOnlyState();

    // 7. Gắn mục cài đặt Nút Hoàn tất, Hiệu ứng đang xem & Ẩn Remote thẳng vào Cài đặt Powertools
    syncPowertoolsSettingsPanel();
  }

  function scheduleSync() {
    if (disposed || syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncSidebar();
    }, 80);
  }

  function startObservers() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(() => scheduleSync());
    const root = document.querySelector('[data-testid="sidebar-split"]') || document.body;
    if (root) {
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-selected', 'aria-current', 'data-status', 'data-project-label'] });
    }
    if (menuObserver) menuObserver.disconnect();
    menuObserver = new MutationObserver(() => {
      if (lastContextProject && Date.now() - lastContextProject.at < 2500) {
        tryInjectContextMenuItem();
      }
      if (document.querySelector('[data-agy-management-page][data-page-tab="settings"]')) {
        scheduleSync();
      }
    });
    if (document.body) {
      menuObserver.observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener('contextmenu', onDocumentContextMenu, true);
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    const adapter = globalThis.__agyNativeAdapter;
    if (typeof adapter?.subscribeStore === 'function') {
      try {
        storeUnsub = adapter.subscribeStore(() => scheduleSync());
      } catch {}
    }
    fallbackInterval = setInterval(() => {
      if (!disposed) syncSidebar();
    }, 2500);
  }

  function applyConfig(nextConfig) {
    if (nextConfig && typeof nextConfig === 'object') {
      config = { ...config, ...nextConfig };
    }
    injectStyles();
    syncSidebar();
    // Nếu đang mở popover thì cập nhật trạng thái nút active nếu cần
    if (activePopover) {
      const target = activePopover.target;
      const anchor = activePopover.anchor;
      if (anchor && target) {
        activePopover.key = '__refresh__';
        openStylePopover(anchor, target);
      }
    }
    if (activeModal) {
      renderModalContent(activeModal.bodyNode);
    }
  }

  function dispose() {
    disposed = true;
    closePopover();
    closeModal();
    clearContextInjectTimers();
    lastContextProject = null;
    domProjectLabels.clear();
    sidebarProjectLabels.clear();
    document.removeEventListener('contextmenu', onDocumentContextMenu, true);
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    if (fallbackInterval) { clearInterval(fallbackInterval); fallbackInterval = null; }
    if (observer) { observer.disconnect(); observer = null; }
    if (menuObserver) { menuObserver.disconnect(); menuObserver = null; }
    if (typeof storeUnsub === 'function') { try { storeUnsub(); } catch {} storeUnsub = null; }
    for (const [, entry] of pendingCallbacks) clearTimeout(entry.timer);
    pendingCallbacks.clear();
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
    const styled = document.querySelectorAll('[data-ptmod-ps-styled], [data-ptmod-ps-project-row], [data-ptmod-ps-has-icon]');
    for (const node of styled) {
      clearRowStyle(node);
      node.removeAttribute('data-ptmod-ps-project-row');
    }
    const actives = document.querySelectorAll('[data-ptmod-ps-active]');
    for (const node of actives) clearActiveVars(node);
    document.documentElement.removeAttribute('data-ptmod-ps-local-only');
    restoreLocalOnlyHook();
    refreshSidebarVirtualList();
    const buttons = document.querySelectorAll(`.${EDIT_BTN_CLASS}, .${MANAGE_BTN_CLASS}, .ptmod-ps-ctx-item, .ptmod-ps-ctx-sep, [data-ptmod-ps-settings-host="true"]`);
    for (const b of buttons) b.remove();
    clearUnreadBadges();
  }

  injectStyles();
  startObservers();
  syncSidebar();

  globalThis.__ptmodProjectStyle = {
    version: config.version,
    applyConfig,
    handleBridgeResponse,
    syncSidebar,
    dispose,
  };
})();
