import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const BUNDLE_PATH = fileURLToPath(new URL('../lib/client-bundle.js', import.meta.url));
const BUNDLE_SRC = readFileSync(BUNDLE_PATH, 'utf8');

class MockClassList {
  constructor() { this.set = new Set(); }
  add(...names) { for (const n of names) if (n) this.set.add(n); }
  remove(...names) { for (const n of names) this.set.delete(n); }
  contains(n) { return this.set.has(n); }
}

class MockStyle {
  constructor() { this.props = new Map(); }
  setProperty(k, v) { this.props.set(k, String(v)); }
  removeProperty(k) { this.props.delete(k); }
  getPropertyValue(k) { return this.props.get(k) || ''; }
}

class MockNode {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.children = [];
    this.parentElement = null;
    this.classList = new MockClassList();
    this.style = new MockStyle();
    this._text = '';
    this.listeners = new Map();
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') this.className = v;
      else if (k === 'text') this._text = v;
      else this.setAttribute(k, v);
    }
  }
  get className() { return [...this.classList.set].join(' '); }
  set className(val) {
    this.classList = new MockClassList();
    for (const part of String(val || '').split(/\s+/)) if (part) this.classList.add(part);
  }
  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map(c => c.textContent).join('');
  }
  set textContent(v) { this._text = String(v ?? ''); this.children = []; }
  get firstChild() { return this.children[0] || null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(c) {
    if (c.parentElement) c.parentElement.removeChild(c);
    c.parentElement = this;
    this.children.push(c);
    return c;
  }
  insertBefore(c, ref) {
    if (c.parentElement) c.parentElement.removeChild(c);
    c.parentElement = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0) this.children.splice(idx, 0, c);
    else this.children.push(c);
    return c;
  }
  removeChild(c) {
    const idx = this.children.indexOf(c);
    if (idx >= 0) { this.children.splice(idx, 1); c.parentElement = null; }
  }
  remove() { if (this.parentElement) this.parentElement.removeChild(this); }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    for (const n of nodes) this.appendChild(n);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener() {}
  matches(sel) {
    return sel.split(',').some(part => matchSingle(this, part.trim()));
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matches(sel)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = node => {
      for (const c of node.children) {
        if (sel.startsWith(':scope > ')) {
          if (c.matches(sel.slice(9))) out.push(c);
        } else {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function matchSingle(node, sel) {
  if (!sel) return false;
  let s = sel;
  const tagMatch = s.match(/^([a-zA-Z0-9-]+)/);
  if (tagMatch) {
    if (node.tagName !== tagMatch[1].toUpperCase()) return false;
    s = s.slice(tagMatch[1].length);
  }
  const attrRe = /\[([^\]=]+)(?:="([^"]*)")?\]/g;
  let m;
  while ((m = attrRe.exec(s))) {
    const [, k, v] = m;
    if (!node.hasAttribute(k)) return false;
    if (v !== undefined && node.getAttribute(k) !== v) return false;
  }
  const stripped = s.replace(attrRe, '');
  const clsRe = /\.([a-zA-Z0-9_-]+)/g;
  while ((m = clsRe.exec(stripped))) {
    if (!node.classList.contains(m[1])) return false;
  }
  return true;
}

const TEST_PALETTE = [
  { id: 'purple', darkFg: '#c4b5fd', lightFg: '#6d28d9', darkBg: 'rgba(167,139,250,0.13)', lightBg: 'rgba(124,58,237,0.10)', accent: '#a78bfa' },
  { id: 'amber', darkFg: '#fcd34d', lightFg: '#b45309', darkBg: 'rgba(251,191,36,0.12)', lightBg: 'rgba(217,119,6,0.10)', accent: '#fbbf24' },
  { id: 'pink', darkFg: '#f9a8d4', lightFg: '#be185d', darkBg: 'rgba(244,114,182,0.13)', lightBg: 'rgba(219,39,119,0.10)', accent: '#f472b6' },
  { id: 'teal', darkFg: '#5eead4', lightFg: '#0f766e', darkBg: 'rgba(45,212,191,0.12)', lightBg: 'rgba(13,148,136,0.10)', accent: '#2dd4bf' },
  { id: 'blue', darkFg: '#93c5fd', lightFg: '#1d4ed8', darkBg: 'rgba(96,165,250,0.13)', lightBg: 'rgba(37,99,235,0.10)', accent: '#60a5fa' },
];

function createHarness({ projects, styles, useAdapterFiber = true }) {
  const docEl = new MockNode('html');
  const head = new MockNode('head');
  const body = new MockNode('body');
  const sidebar = new MockNode('div', { 'data-testid': 'conversation-list-sidebar' });
  body.appendChild(sidebar);

  const bridgeCalls = [];
  const docListeners = new Map();
  const mockDoc = {
    documentElement: docEl,
    head,
    body,
    createElement: tag => new MockNode(tag),
    createTextNode: text => new MockNode('#text', { text }),
    getElementById: id => [head, body].flatMap(n => [n, ...n.querySelectorAll('*')]).find(n => n.id === id) || null,
    querySelector: sel => body.querySelector(sel) || head.querySelector(sel),
    querySelectorAll: sel => body.querySelectorAll(sel),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener() {},
  };

  const rawSidebarItems = args => (args?.groups || []).map(g => ({
    type: 'project-header',
    id: g.id,
    label: g.label,
    isIndented: false,
  }));

  const sandbox = {
    document: mockDoc,
    window: { innerWidth: 1200, innerHeight: 800, getComputedStyle: () => ({ color: 'rgb(220,220,220)' }) },
    MutationObserver: class { observe() {} disconnect() {} },
    KeyboardEvent: class {},
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {},
    console,
    __ptmodProjectStyleBridge: payload => bridgeCalls.push(JSON.parse(payload)),
    __agyNativeBindings: { names: { sidebarItems: 'mockSidebarItems' } },
    __agyScopeHooks: { mockSidebarItems: rawSidebarItems },
    __agyNativeAdapter: {
      ...(useAdapterFiber ? { fiber: el => el?.['__reactFiber$test'] || null } : {}),
      conversationDirectory: () => ({ byId: {}, projects }),
    },
  };
  sandbox.globalThis = sandbox;

  function addHeader({ id, fiberShape = 'projectId', domLabel, locationId = 'local' }) {
    const container = new MockNode('div', { 'data-testid': 'project-header-container' });
    const btn = new MockNode('button', {
      'data-testid': 'project-header',
      'data-project-label': domLabel,
      'data-location-id': locationId,
    });
    const icon = new MockNode('span', { 'data-testid': 'project-header-icon' });
    const nameSpan = new MockNode('span', { 'data-testid': 'project-header-name', text: domLabel });
    btn.appendChild(icon);
    btn.appendChild(nameSpan);
    container.appendChild(btn);
    sidebar.appendChild(container);

    if (fiberShape === 'projectId') {
      btn['__reactFiber$test'] = { memoizedProps: {}, return: { memoizedProps: { projectId: id }, return: null } };
    } else if (fiberShape === 'brandedProjectId') {
      container['__reactFiber$test'] = { memoizedProps: { brandedProjectId: id }, return: null };
    } else if (fiberShape === 'item.id') {
      btn['__reactFiber$test'] = { memoizedProps: {}, return: { memoizedProps: { item: { id, type: 'project-header' } }, return: null } };
    } else if (fiberShape === 'project.id') {
      btn['__reactFiber$test'] = { memoizedProps: { project: { id } }, return: null };
    }
    return { container, btn, nameSpan };
  }

  function boot() {
    vm.runInNewContext(BUNDLE_SRC, sandbox);
    sandbox.__ptmodProjectStyle.applyConfig({
      enabled: true,
      localOnly: true,
      defaultColorMode: 'both',
      palette: TEST_PALETTE,
      projects: styles,
      conversations: {},
    });
  }

  return { sandbox, sidebar, bridgeCalls, addHeader, boot };
}

test('matches renamed project headers via React Fiber across projectId, brandedProjectId, and item.id', () => {
  const harness = createHarness({
    projects: [
      { id: 'proj-alpha', label: 'workspace-alpha', conversationIds: ['c1'] },
      { id: 'proj-beta', label: 'workspace-beta', conversationIds: ['c2'] },
      { id: 'proj-gamma', label: 'workspace-gamma', conversationIds: ['c3'] },
    ],
    styles: {
      'proj-alpha': { color: 'purple', iconType: 'emoji', iconValue: '🚀', bgIntensity: 30 },
      'proj-beta': { color: 'amber', iconType: 'emoji', iconValue: '💻', bgIntensity: 30 },
      'proj-gamma': { color: 'pink', iconType: 'emoji', iconValue: '🧠', bgIntensity: 30 },
    },
  });

  const h1 = harness.addHeader({ id: 'proj-alpha', fiberShape: 'projectId', domLabel: 'Custom Alpha' });
  const h2 = harness.addHeader({ id: 'proj-beta', fiberShape: 'brandedProjectId', domLabel: '自定义项目' });
  const h3 = harness.addHeader({ id: 'proj-gamma', fiberShape: 'item.id', domLabel: 'Notes Hub' });
  harness.boot();

  try {
    assert.equal(h1.btn.getAttribute('data-ptmod-ps-project-row'), 'proj-alpha');
    assert.equal(h1.btn.getAttribute('data-ptmod-ps-styled'), 'true');
    assert.equal(h1.btn.querySelector('.ptmod-ps-icon')?.textContent, '🚀');

    assert.equal(h2.btn.getAttribute('data-ptmod-ps-project-row'), 'proj-beta');
    assert.equal(h2.btn.querySelector('.ptmod-ps-icon')?.textContent, '💻');

    assert.equal(h3.btn.getAttribute('data-ptmod-ps-project-row'), 'proj-gamma');
    assert.equal(h3.btn.querySelector('.ptmod-ps-icon')?.textContent, '🧠');
  } finally {
    harness.sandbox.__ptmodProjectStyle?.dispose();
  }
});

test('distinguishes duplicate folder names and resolves local vs remote when data-location-id="local"', () => {
  const harness = createHarness({
    projects: [
      // Place remote entry before local entry with identical label to verify local discrimination
      { id: 'rc~host~remote-wiki', label: 'Wiki', conversationIds: ['r1'] },
      { id: 'local-wiki', label: 'Wiki', conversationIds: ['c1'] },
      { id: 'dup-a', label: 'app', conversationIds: ['c2'] },
      { id: 'dup-b', label: 'app', conversationIds: ['c3'] },
    ],
    styles: {
      'rc~host~remote-wiki': { color: 'purple', iconType: 'emoji', iconValue: '🤖', bgIntensity: 10 },
      'local-wiki': { color: 'pink', iconType: 'emoji', iconValue: '🧠', bgIntensity: 30 },
      'dup-a': { color: 'teal', iconType: 'emoji', iconValue: '🚀', bgIntensity: 30 },
      'dup-b': { color: 'blue', iconType: 'emoji', iconValue: '💎', bgIntensity: 30 },
    },
    useAdapterFiber: false, // Also exercises direct __reactFiber$ key discovery fallback
  });

  const hLocalNoFiber = harness.addHeader({ id: 'ignored', fiberShape: 'none', domLabel: 'Wiki', locationId: 'local' });
  const hDupA = harness.addHeader({ id: 'dup-a', fiberShape: 'project.id', domLabel: 'app' });
  const hDupB = harness.addHeader({ id: 'dup-b', fiberShape: 'project.id', domLabel: 'app' });
  harness.boot();

  try {
    assert.equal(hLocalNoFiber.btn.getAttribute('data-ptmod-ps-project-row'), 'local-wiki');
    assert.equal(hLocalNoFiber.btn.querySelector('.ptmod-ps-icon')?.textContent, '🧠');

    assert.equal(hDupA.btn.getAttribute('data-ptmod-ps-project-row'), 'dup-a');
    assert.equal(hDupA.btn.querySelector('.ptmod-ps-icon')?.textContent, '🚀');

    assert.equal(hDupB.btn.getAttribute('data-ptmod-ps-project-row'), 'dup-b');
    assert.equal(hDupB.btn.querySelector('.ptmod-ps-icon')?.textContent, '💎');
  } finally {
    harness.sandbox.__ptmodProjectStyle?.dispose();
  }
});

test('syncs renamed labels from DOM and sidebarItems hook, and cleans up stale recycled header rows', () => {
  const harness = createHarness({
    projects: [
      { id: 'proj-mounted', label: 'raw_dir', conversationIds: ['c1'] },
      { id: 'proj-offscreen', label: 'offscreen_dir', conversationIds: ['c2'] },
      { id: 'proj-fallback', label: 'demo-app', conversationIds: ['c3'] },
    ],
    styles: {
      'proj-mounted': { color: 'amber', iconType: 'emoji', iconValue: '💻', bgIntensity: 30 },
      'proj-fallback': { color: 'teal', iconType: 'emoji', iconValue: '🌐', bgIntensity: 30 },
    },
  });

  const hMounted = harness.addHeader({ id: 'proj-mounted', fiberShape: 'projectId', domLabel: '自定义名称' });
  const hFallback = harness.addHeader({ id: 'ignored', fiberShape: 'none', domLabel: 'demo-app' });
  harness.boot();

  try {
    // Capture offscreen renamed project from sidebarItems hook
    harness.sandbox.__agyScopeHooks.mockSidebarItems({
      groups: [{ id: 'proj-offscreen', label: '屏幕外项目', items: [] }],
    });
    harness.sandbox.__ptmodProjectStyle.syncSidebar();

    const syncCall = [...harness.bridgeCalls].reverse().find(c => c.action === 'syncProjects');
    const labels = new Map(syncCall.payload.projects.map(p => [p.id, p.label]));
    assert.equal(labels.get('proj-mounted'), '自定义名称');
    assert.equal(labels.get('proj-offscreen'), '屏幕外项目');

    // Rename back to original directory name
    hMounted.btn.setAttribute('data-project-label', 'raw_dir');
    hMounted.nameSpan.textContent = 'raw_dir';
    harness.sandbox.__ptmodProjectStyle.syncSidebar();
    const afterRename = [...harness.bridgeCalls].reverse().find(c => c.action === 'syncProjects');
    assert.equal(afterRename.payload.projects.find(p => p.id === 'proj-mounted')?.label, 'raw_dir');
    assert.equal(hMounted.btn.getAttribute('data-ptmod-ps-styled'), 'true');

    // Recycled virtualized node that no longer matches any project must lose stale row attributes & styles
    hFallback.btn.setAttribute('data-project-label', 'unmatched-project');
    hFallback.nameSpan.textContent = 'unmatched-project';
    harness.sandbox.__ptmodProjectStyle.syncSidebar();
    assert.equal(hFallback.btn.hasAttribute('data-ptmod-ps-project-row'), false);
    assert.equal(hFallback.btn.hasAttribute('data-ptmod-ps-styled'), false);
    assert.equal(hFallback.btn.querySelector('.ptmod-ps-icon'), null);
  } finally {
    harness.sandbox.__ptmodProjectStyle?.dispose();
  }
});
