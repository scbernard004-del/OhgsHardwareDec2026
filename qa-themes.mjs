import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const boot = fs.readFileSync('ohgs-boot.js', 'utf8');
const controller = fs.readFileSync('ohgs-theme-init.js', 'utf8');
function element() {
  const attributes = new Map(), classes = new Set(), values = new Map();
  return {
    style: { setProperty(name, value) { values.set(name, value); }, getPropertyValue(name) { return values.get(name); } },
    classList: { toggle(name, active) { active ? classes.add(name) : classes.delete(name); }, contains(name) { return classes.has(name); } },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    removeAttribute(name) { attributes.delete(name); },
    closest(selector) { return selector === '.theme-toggle' ? this : null; }
  };
}
function page(state, blocked = false) {
  const root = element(), body = element(), control = element(), color = element(), scheme = element();
  root.lang = 'en';
  const documentEvents = new Map(), windowEvents = new Map();
  const storage = (map) => ({ getItem(key) { if (blocked) throw Error('Storage blocked'); return map.get(key) ?? null; }, setItem(key, value) { if (blocked) throw Error('Storage blocked'); map.set(key, value); }, removeItem(key) { if (blocked) throw Error('Storage blocked'); map.delete(key); } });
  const document = {
    documentElement: root, body, readyState: 'loading',
    querySelector(selector) { return selector === 'meta[name="theme-color"]' ? color : selector === 'meta[name="color-scheme"]' ? scheme : null; },
    querySelectorAll(selector) { return selector === '.theme-toggle' ? [control] : []; },
    addEventListener(name, callback) { documentEvents.set(name, [...(documentEvents.get(name) || []), callback]); }
  };
  Object.defineProperty(document, 'cookie', {
    get() { return [...state.cookies].map(([key, value]) => key + '=' + value).join('; '); },
    set(value) { const [key, content] = value.split(';')[0].split('='); /Max-Age=0(?:;|$)/.test(value) ? state.cookies.delete(key) : state.cookies.set(key, content); }
  });
  const window = {
    addEventListener(name, callback) { windowEvents.set(name, [...(windowEvents.get(name) || []), callback]); },
    dispatchEvent(event) { for (const callback of windowEvents.get(event.type) || []) callback(event); }
  };
  const context = vm.createContext({ window, document, location: { protocol: 'https:' }, localStorage: storage(state.local), sessionStorage: storage(state.session), setTimeout() { return 1; }, clearTimeout() {}, CustomEvent: class { constructor(type, value) { this.type = type; this.detail = value?.detail; } } });
  vm.runInContext(boot, context);
  vm.runInContext(controller, context);
  const result = {
    root, body, control,
    click() { for (const callback of documentEvents.get('click') || []) callback({ target: control, preventDefault() {}, stopPropagation() {} }); },
    show() { window.dispatchEvent({ type: 'pageshow' }); },
    storage(mode) { state.local.set('ohgs-theme', mode); window.dispatchEvent({ type: 'storage', key: 'ohgs-theme', newValue: mode }); },
    assertMode(mode) {
      assert.equal(root.getAttribute('data-theme'), mode);
      assert.equal(body.getAttribute('data-theme'), mode);
      assert.equal(root.style.colorScheme, 'only ' + mode);
      assert.equal(body.style.colorScheme, 'only ' + mode);
      assert.equal(scheme.getAttribute('content'), 'only ' + mode);
      assert.equal(color.getAttribute('content'), mode === 'light' ? '#ffffff' : '#0c192b');
      assert.equal(control.getAttribute('data-mode'), mode);
      assert.equal(control.getAttribute('aria-pressed'), mode === 'light' ? 'true' : 'false');
      assert.match(control.innerHTML, new RegExp(mode === 'light' ? 'theme-icon-sun' : 'theme-icon-moon'));
    }
  };
  return result;
}
const state = () => ({ local: new Map(), session: new Map(), cookies: new Map() });
for (const blocked of [false, true]) {
  const shared = state();
  let current = page(shared, blocked);
  current.assertMode('light');
  current.click(); current.assertMode('dark');
  current = page(shared, blocked); current.assertMode('dark');
  current.show(); current.assertMode('dark');
  current.click(); current.assertMode('light');
  current = page(shared, blocked); current.assertMode('light');
  current.click(); current.click(); current.assertMode('light');
}
const shared = state(), current = page(shared);
current.storage('dark'); current.assertMode('dark');
current.storage('light'); current.assertMode('light');

let pages = 0;
for (const file of fs.readdirSync('.').filter(name => name.endsWith('.html'))) {
  const html = fs.readFileSync(file, 'utf8');
  const embedded = html.match(/<script id="ohgs-boot">([\s\S]*?)<\/script>/)?.[1].trim();
  assert.equal(embedded, boot.trim(), file + ': startup theme logic must match the shared source');
  assert.match(html, /<meta name="color-scheme" content="only light">/, file);
  assert.match(html, /class="menu-icon menu-icon-open"/, file);
  assert.match(html, /class="menu-icon menu-icon-close"/, file);
  assert.doesNotMatch(html, /<button[^>]*class="menu-toggle"[^>]*>\s*<span/, file);
  pages++;
}
console.log(`Theme QA passed: ${pages} pages; mode and icon/metadata agree; choices persist across pages and return visits, storage events and blocked-storage fallbacks.`);
