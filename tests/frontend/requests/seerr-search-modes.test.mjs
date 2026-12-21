// The Seerr icon's three search modes (upstream 8abc9132 and eeb0ae82, features-seerr-search-modes.test.mjs),
// on this tree's search page: the real controller, icon and styles; the Seerr calls are stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../helpers/harness.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));

async function searchPage(t) {
  const toasts = [];
  const h = createHarness({
    html: `<div id="searchPage"><div class="searchFields"><div class="inputContainer"><input id="searchTextInput"></div></div><div class="searchResults">
      <div class="verticalSection" id="movies"></div>
      <div class="noItemsMessage" id="empty"></div>
    </div></div>`,
    JE: {
      pluginConfig: { JellyseerrEnabled: true, JellyseerrShowGenreDiscovery: false }, t: k => k, toast: text => toasts.push(text), escapeHtml: value => String(value),
      session: { getEpoch: () => 0, isCurrent: e => e === 0, onUserChange() {} },
      helpers: { onBodyMutation() {}, onNavigate() {}, trackUsage() {} },
      cdn: { selfhst: path => `/${path}` }, core: { ui: { addTouchTapListener() {} }, api: { fetch: async () => ({ active: true, userFound: true }), plugin: async () => ({}) } },
      jellyseerrAPI: { checkUserStatus: async () => ({ active: true, userFound: true }), search: async () => ({ results: [], totalPages: 1 }), fetchCollectionsForSearchResults: async () => [] },
    },
  });
  t.after(() => h.close());
  for (const file of ['seerr-status.js', 'ui/ui-icons.js', 'ui/ui-styles.js', 'ui/ui-results.js', 'jellyseerr.js']) h.load(`jellyseerr/${file}`);
  h.JE.initializeJellyseerrScript();
  await flush();
  const input = h.document.getElementById('searchTextInput');
  input.value = 'film';
  // The Seerr row as the search renders it, after startup has cleared the page.
  h.document.querySelector('.searchResults').insertAdjacentHTML('beforeend', '<div class="verticalSection jellyseerr-section"><h2 class="sectionTitle">Discover<button id="refresh"></button></h2></div>');
  const icon = h.document.getElementById('jellyseerr-search-icon');
  const cycle = () => icon.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const shown = selector => {
    const el = h.document.querySelector(selector);
    return !!el && h.window.getComputedStyle(el).display !== 'none';
  };
  const visible = () => ['#movies', '#empty', '.jellyseerr-section'].filter(shown);
  return { h, input, icon, cycle, visible, toasts };
}

test('the icon cycles mixed, Seerr-only and library-only results, including rows that arrive later', async t => {
  const { h, icon, cycle, visible, toasts } = await searchPage(t);
  const lateRow = () => {
    h.document.querySelector('.searchResults').insertAdjacentHTML('beforeend', '<div class="verticalSection" id="late"></div>');
    return h.document.getElementById('late');
  };
  const title = () => h.document.querySelector('.sectionTitle').firstChild.textContent;
  // Seerr's own empty-results message stands in for Jellyfin's.
  h.document.getElementById('empty').classList.add('jellyseerr-native-message-hidden');
  assert.deepEqual(visible(), ['#movies', '.jellyseerr-section']);

  cycle();
  assert.deepEqual(visible(), ['.jellyseerr-section']);
  assert.equal(title(), 'jellyseerr_results_title');
  assert.equal(icon.title, 'jellyseerr_icon_seerr_only_tooltip');
  assert.equal(toasts.at(-1), 'jellyseerr_toast_filter_on');
  assert.ok(icon.classList.contains('is-filter-active'));
  // A library row that loads or redraws after the switch stays hidden too.
  const late = lateRow();
  assert.equal(h.window.getComputedStyle(late).display, 'none');
  // The Seerr row stays where the results put it.
  assert.equal(h.document.querySelector('.searchResults').lastElementChild, late);
  assert.equal(late.previousElementSibling, h.document.querySelector('.jellyseerr-section'));

  cycle();
  assert.deepEqual(visible(), ['#movies', '#empty'], 'the library rows and Jellyfin\'s own message, without the Seerr row');
  assert.notEqual(h.window.getComputedStyle(late).display, 'none');
  assert.equal(title(), 'jellyseerr_discover_title');
  assert.ok(h.document.getElementById('refresh'), 'the refresh button stays in the heading');
  assert.equal(icon.getAttribute('src'), '/svg/jellyfin.svg');
  assert.equal(icon.alt, 'Jellyfin');
  assert.equal(icon.title, 'jellyseerr_icon_library_only_tooltip');
  assert.equal(toasts.at(-1), 'jellyseerr_toast_filter_library');
  assert.ok(icon.classList.contains('is-filter-active'));

  cycle();
  assert.deepEqual(visible(), ['#movies', '.jellyseerr-section']);
  assert.equal(icon.getAttribute('src'), '/svg/seerr.svg');
  assert.equal(icon.alt, 'Seerr');
  assert.equal(icon.title, 'jellyseerr_icon_active_tooltip');
  assert.equal(toasts.at(-1), 'jellyseerr_toast_filter_off');
  assert.equal(icon.classList.contains('is-filter-active'), false);
});

test('clearing the search box returns to mixed results', async t => {
  const { h, input, icon, cycle, visible } = await searchPage(t);
  cycle();
  cycle();
  assert.equal(icon.alt, 'Jellyfin');

  input.value = '';
  input.dispatchEvent(new h.window.Event('input', { bubbles: true }));

  assert.equal(icon.alt, 'Seerr');
  assert.equal(icon.classList.contains('is-filter-active'), false);
  assert.equal(h.document.getElementById('searchPage').classList.contains('je-search-library'), false);
  assert.deepEqual(visible(), ['#movies', '#empty']);
});

test('a row rendered in Seerr-only mode still finds Jellyfin\'s empty message and stands in for it', async t => {
  const { h, cycle } = await searchPage(t);
  cycle();
  h.JE.jellyseerrUI.renderJellyseerrResults([], 'film', true, true, true);
  const empty = h.document.getElementById('empty');
  assert.ok(empty.classList.contains('jellyseerr-native-message-hidden'), 'the page\'s own message counts although the mode hides it');
  const message = h.document.querySelector('.jellyseerr-no-results-message');
  assert.ok(message, 'Seerr\'s message replaces it');
  assert.equal(h.document.getElementById('searchPage').classList.contains('je-search-seerr'), true, 'the mode is still on afterwards');
});
