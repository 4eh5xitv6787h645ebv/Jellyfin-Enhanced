// je12 browse '#/home' --script <this file>   (as the lab administrator, with SpoilerBlurEnabled on)
// Parity check for the 2026-11-30 sync (upstream b6bc98e0 to 533279e9), run on upstream's 12.18.0.0 build and on the
// rewrite's branch:
//  1. the served configuration's new fields (AutoSkipRecap/Preview/Commercial, SpoilerKeepSeasonPosters);
//  2. the settings panel: the Auto-Skip pane's toggles and the Spoiler Guard pane's override rows;
//  3. the admin page: the Auto-skip toggles and Keep season posters visible;
//  4. Media Tags > Groups > Custom: a stored rule with the icon "star", its icon control, the grid it opens and a pick
//     of "4k" (the stored rules are put back at the end).
export default async ({ page, go, until, sleep }) => {
  const out = {};
  const attempt = async (name, work) => { try { out[name] = await work(); } catch (e) { out[name] = 'failed: ' + String(e.message || e).split('\n')[0].slice(0, 200); } };
  const api = (method, path, body) => page.evaluate(async ([method, path, body]) => {
    const r = await fetch(ApiClient.getUrl(path), { method, headers: { 'Content-Type': 'application/json', Authorization: 'MediaBrowser Token="' + ApiClient.accessToken() + '"' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    try { return { status: r.status, body: text ? JSON.parse(text) : null }; } catch { return { status: r.status, body: text }; }
  }, [method, path, body]);
  const pluginId = async () => (await api('GET', 'Plugins')).body.find(p => /Jellyfin Enhanced/i.test(p.Name)).Id;
  const setRules = async rules => { const id = await pluginId(); const cfg = (await api('GET', `Plugins/${id}/Configuration`)).body; const before = cfg.CustomTagRules; cfg.CustomTagRules = rules; await api('POST', `Plugins/${id}/Configuration`, cfg); return before; };
  const domClick = selector => page.evaluate(sel => { const el = document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); }, selector);

  await go('#/home');
  await until(() => page.evaluate(() => !!(window.ApiClient && ApiClient.accessToken && ApiClient.accessToken() && window.JellyfinEnhanced?.pluginConfig)), 30000);

  await attempt('1 served configuration', () => page.evaluate(() => {
    const c = window.JellyfinEnhanced.pluginConfig;
    return ['AutoSkipIntro', 'AutoSkipOutro', 'AutoSkipRecap', 'AutoSkipPreview', 'AutoSkipCommercial', 'SpoilerBlurEnabled', 'SpoilerKeepSeasonPosters'].map(k => `${k}=${c[k]}`).join(' ');
  }));

  await attempt('2a settings panel, Auto-Skip pane', async () => {
    await sleep(1500);
    await page.keyboard.press('?');
    await until(() => page.locator('#jellyfin-enhanced-panel [data-pane="auto-skip"]').count(), 20000);
    await sleep(1000);
    return page.evaluate(() => [...document.querySelectorAll('#jellyfin-enhanced-panel [data-pane="auto-skip"] input[type="checkbox"]')]
      .map(i => `${i.id}${i.checked ? ' (on)' : ''}: ${i.closest('label')?.textContent.trim()}`));
  });
  await attempt('2b settings panel, Spoiler Guard override rows', async () => {
    await until(() => page.locator('#jellyfin-enhanced-panel #sbPrefHideTags').count(), 15000);
    return page.evaluate(() => [...document.querySelectorAll('#jellyfin-enhanced-panel input[id^="sbPref"]')]
      .map(i => `${i.id}${i.checked ? ' (checked)' : ''}: ${i.closest('label')?.querySelector('div div')?.textContent.trim()}`));
  });

  await attempt('3 admin page toggles', async () => {
    await go('#/configurationpage?name=Jellyfin%20Enhanced');
    await until(() => page.locator('#autoSkipIntro').count(), 30000);
    await sleep(1500);
    return page.evaluate(() => ['autoSkipIntro', 'autoSkipOutro', 'autoSkipRecap', 'autoSkipPreview', 'autoSkipCommercial', 'spoilerKeepMoviePosters', 'spoilerKeepSeasonPosters']
      .map(id => {
        const el = document.getElementById(id);
        if (!el) return `${id}: missing`;
        const row = el.closest('.je-field, .je-toggle-row, .checkboxContainer, label, div');
        return `${id}${el.checked ? ' (on)' : ''}: ${(row?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70)}`;
      }));
  });

  const original = await setRules([{ Match: 'tag', Value: 'Kids', Label: 'Kids', Icon: 'star' }]);
  try {
    await attempt('4 Custom tag rule icon control', async () => {
      await go('#/configurationpage?name=Jellyfin%20Enhanced');
      await until(() => page.locator('.jellyfin-tab-button[data-tab="media-tags"]').count(), 30000);
      await page.locator('.jellyfin-tab-button[data-tab="media-tags"]').first().click();
      await until(() => page.locator('.je-tag-admin #jeTaTab-groups').count(), 20000);
      await domClick('.je-tag-admin #jeTaTab-groups');
      await until(() => page.locator('.je-tag-admin .je-ta-grow[data-group="custom"] .je-ta-expand').count(), 20000);
      if (await page.locator('.je-tag-admin .je-ta-grow[data-group="custom"]').getAttribute('data-open') !== 'true') await domClick('.je-tag-admin .je-ta-grow[data-group="custom"] .je-ta-expand');
      await until(() => page.locator('#customTagRuleRows .je-ct-row').count(), 20000);
      const control = () => page.evaluate(() => {
        const cell = document.querySelector('#customTagRuleRows .je-ct-row .je-ct-icon');
        const button = cell?.querySelector('button');
        const select = cell?.querySelector('select');
        if (select) return { kind: 'select', value: select.value, options: select.options.length };
        if (!button) return { kind: 'none' };
        const panel = document.getElementById(button.getAttribute('aria-controls') || '');
        return { kind: 'button', glyph: button.querySelector('.je-ct-glyph')?.textContent ?? null, label: button.getAttribute('aria-label'), expanded: button.getAttribute('aria-expanded'),
          grid: panel ? { hidden: panel.hidden, choices: panel.querySelectorAll('button').length, pressed: panel.querySelector('[aria-pressed="true"]')?.dataset.icon ?? null } : null };
      });
      const shown = await control();
      if (shown.kind !== 'button') return { shown };
      await domClick('#customTagRuleRows .je-ct-row .je-ct-icon button');
      await sleep(300);
      const opened = await control();
      await domClick('#customTagRuleRows .je-ct-icon-panel [data-icon="4k"]');
      await sleep(300);
      const picked = await control();
      const descriptions = await page.evaluate(() => [...document.querySelectorAll('.je-tag-admin .je-ta-grow[data-group="custom"] *')]
        .filter(el => el.children.length === 0 && /Match existing tags or collections/.test(el.textContent))
        .map(el => `${el.className || el.tagName}${el.offsetParent === null ? ' (not shown)' : ''}`));
      return { shown, opened, picked, descriptions };
    });
  } finally {
    await setRules(original || []);
  }
  return out;
};
