// je12 browse '#/home' --script <this file>   (as the lab administrator)
// Parity check for the second landing of the 2026-12-21 sync (upstream fd63ab32 to 7e9612ee), run on upstream's build
// at 7e9612ee, on the rewrite's branch and on the main line before it:
//  1. the served configuration's new QualityTagImages field and the anonymous cache-key route (841a50c3);
//  2. the Media Tags admin tab: every card per tab (the Quality tag images card, 46160f06; the card shape editors,
//     6ac55d27), the quality image card's groups, and the accent colour following the theme's (70a8e47d);
//  3. quality tag images end to end: the admin list, an upload for the first quality tag a library card shows, that
//     card's chip drawn as the image, and the removal (put back at the end);
//  4. the search page's Seerr toggle (8abc9132, eeb0ae82, 9481d918): its icon, tooltip and page classes in each mode.
export default async ({ page, go, until, sleep }) => {
  const out = {};
  const attempt = async (name, work) => { try { out[name] = await work(); } catch (e) { out[name] = 'failed: ' + String(e.message || e).split('\n')[0].slice(0, 200); } };
  const api = (method, path, body) => page.evaluate(async ([method, path, body]) => {
    const r = await fetch(ApiClient.getUrl(path), { method, headers: { 'Content-Type': 'application/json', Authorization: 'MediaBrowser Token="' + ApiClient.accessToken() + '"' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    try { return { status: r.status, body: text ? JSON.parse(text) : null }; } catch { return { status: r.status, body: text.slice(0, 80) }; }
  }, [method, path, body]);

  await go('#/home');
  await until(() => page.evaluate(() => !!(window.ApiClient && ApiClient.accessToken && ApiClient.accessToken() && window.JellyfinEnhanced?.pluginConfig)), 30000);

  await attempt('1a served configuration', () => page.evaluate(() => {
    const c = window.JellyfinEnhanced.pluginConfig;
    return `QualityTagImages: ${'QualityTagImages' in c ? JSON.stringify(c.QualityTagImages) : '(absent)'}`;
  }));
  await attempt('1b cache-key route', async () => {
    const r = await page.evaluate(async () => { const x = await fetch(ApiClient.getUrl('JellyfinEnhanced/cache-key')); const t = await x.text(); return { status: x.status, type: x.headers.get('content-type'), text: t }; });
    let shape = r.text.slice(0, 40);
    try { const j = JSON.parse(r.text); shape = Object.fromEntries(Object.entries(j).map(([k, v]) => [k, typeof v])); } catch { /* not JSON */ }
    return { status: r.status, shape };
  });

  // Every tab's panel is drawn up front: list its cards by their heading, no click needed.
  const adminTab = (tab) => page.evaluate((tab) => [...document.querySelectorAll(`#jeTaPanel-${tab} section[data-section], #jeTaPanel-${tab} details[data-section]`)]
    .map(s => `${s.dataset.section}: ${(document.getElementById(`jeTaSec-${s.dataset.section}`)?.textContent || '').trim().replace(/\s+/g, ' ').replace(/^expand_more/, '')}`), tab);
  await attempt('2a Media Tags admin, cards per tab', async () => {
    await go('#/configurationpage?name=Jellyfin%20Enhanced');
    await until(() => page.locator('.jellyfin-tab-button[data-tab="media-tags"]').count(), 30000);
    await page.locator('.jellyfin-tab-button[data-tab="media-tags"]').first().click();
    await until(() => page.locator('#jeTaPanel-colours').count(), 30000);
    await sleep(1500);
    return { layout: await adminTab('layout'), colours: await adminTab('colours') };
  });
  await attempt('2b quality tag images card', async () => {
    await until(() => page.evaluate(() => { const s = document.querySelector('[data-qti-status]'); return !!s && !/Loading/.test(s.textContent); }), 15000);
    return page.evaluate(() => ({
      status: document.querySelector('[data-qti-status]')?.textContent.trim(),
      groups: [...document.querySelectorAll('.je-qti-group')].map(g => `${g.querySelector('.je-qti-group-name')?.textContent}: ${g.querySelector('.je-qti-group-count')?.textContent} (${g.querySelectorAll('.je-qti-slot').length} slots)`),
      showAll: document.querySelector('[data-qti-all]')?.textContent.trim(),
    }));
  });
  await attempt('2c admin accent follows the theme accent', async () => {
    // A link the tab's own rules colour (.je-ta-link), added for the read; the accent is set on the tab itself.
    const read = () => page.evaluate(() => {
      const admin = document.querySelector('.je-tag-admin');
      if (!admin) return '(no admin tab)';
      const a = document.createElement('a');
      a.className = 'je-ta-link';
      a.textContent = 'probe';
      admin.appendChild(a);
      const colour = getComputedStyle(a).color;
      a.remove();
      return colour;
    });
    const before = await read();
    await page.evaluate(() => document.querySelector('.je-tag-admin')?.style.setProperty('--primary-accent-color', '#e91e63'));
    await sleep(300);
    const pink = await read();
    await page.evaluate(() => document.querySelector('.je-tag-admin')?.style.removeProperty('--primary-accent-color'));
    return { themeAccent: before, withPinkAccent: pink };
  });

  let uploaded = null;
  await attempt('3 quality tag image on a card', async () => {
    const list = await api('GET', 'JellyfinEnhanced/quality-tag-images');
    if (list.status !== 200) return { list: list.status };
    const labels = list.body.Labels || [];
    await go('#/home');
    await until(() => page.locator('.card .quality-overlay-label[data-quality]').count(), 40000).catch(() => {});
    const label = await page.evaluate(() => document.querySelector('.card .quality-overlay-label[data-quality]')?.dataset.quality || null);
    const entry = labels.find(l => l.Label === label);
    if (!entry) return { labels: labels.length, firstCardLabel: label, note: 'no slot for it' };
    const status = await page.evaluate(async (slug) => {
      const c = document.createElement('canvas'); c.width = 120; c.height = 40;
      const g = c.getContext('2d'); g.fillStyle = '#c0f'; g.fillRect(0, 0, 120, 40);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const form = new FormData(); form.append('file', blob, 'image');
      const r = await fetch(ApiClient.getUrl(`JellyfinEnhanced/quality-tag-images/${slug}`), { method: 'POST', body: form, headers: { Authorization: 'MediaBrowser Token="' + ApiClient.accessToken() + '"' } });
      const body = await r.json().catch(() => null);
      return { status: r.status, width: body?.Width, height: body?.Height, label: body?.Label };
    }, entry.Slug);
    uploaded = entry.Slug;
    // How often the page asks for the image while it draws the cards (served from the network, not the memory cache).
    let requests = 0;
    const count = (r) => { if (r.url().includes('/quality-tag-image/')) requests++; };
    page.on('request', count);
    await page.reload();
    await until(() => page.locator('.card .je-quality-image-box').count(), 40000).catch(() => {});
    await sleep(1500);
    page.off('request', count);
    const imageChips = await page.locator('.card .je-quality-image-box').count();
    const chip = await page.evaluate(() => {
      const el = document.querySelector('.card .je-quality-image-box');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const text = el.parentElement && [...el.parentElement.querySelectorAll('.quality-overlay-label:not(.je-quality-image-box)')][0];
      return { label: el.dataset.quality, background: getComputedStyle(el).backgroundImage.replace(/^url\("https?:\/\/[^/]+/, 'url("…').replace(/v=[^&"]+/, 'v=…'), ratio: +(r.width / r.height).toFixed(2), textChipHeight: text ? +text.getBoundingClientRect().height.toFixed(1) : null, height: +r.height.toFixed(1), readerText: el.textContent.trim() };
    });
    return { labels: labels.length, categories: [...new Set(labels.map(l => l.Category))].sort(), firstCardLabel: label, slug: entry.Slug, upload: status, chip, imageChips, imageRequests: requests };
  });
  if (uploaded) {
    await attempt('3b removal', async () => (await api('DELETE', `JellyfinEnhanced/quality-tag-images/${uploaded}`)).status);
  }

  await attempt('4 search page Seerr toggle', async () => {
    await go('#/search?query=the');
    await sleep(4000);
    const icon = '#jellyseerr-search-icon';
    const state = () => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const sp = document.querySelector('#searchPage');
      if (!el) return null;
      return { src: (el.getAttribute('src') || el.querySelector('img')?.getAttribute('src') || '').replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*/, ''), title: el.getAttribute('title') || el.closest('[title]')?.getAttribute('title'), classes: sp ? [...sp.classList].filter(c => /je-search|seerr/i.test(c)) : null };
    }, icon);
    const modes = [await state()];
    if (!modes[0]) return 'no Seerr icon on the search page';
    // A double-click (two taps within 300 ms) moves to the next mode.
    for (let i = 0; i < 3; i++) { await page.locator(icon).first().dblclick(); await sleep(1500); modes.push(await state()); }
    return modes;
  });
  return out;
};
