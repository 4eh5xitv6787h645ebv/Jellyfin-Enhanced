// je12 browse '#/home' --script <this file>   (as the lab administrator)
// Parity check for the 2026-12-21 sync (upstream 6234fbec to d28591a9, 12.19.0.0), run on upstream's 12.19.0.0 build,
// on the rewrite's branch and on the main line before it:
//  1. the served configuration's new fields and the user's settings for them;
//  2. the settings panel: the toggles this release adds (bitrate tag and chip, PiP and Jump buttons, episode thumbnails);
//  3. the admin page: the settings marked "New in v12.19.0.0", the auto-skip unlock text (TheIntroDB) and the
//     Media Tags user-guide links (latest/);
//  4. a movie's details page with the bitrate chip switched on for the user (put back at the end).
export default async ({ page, go, until, sleep }) => {
  const out = {};
  const attempt = async (name, work) => { try { out[name] = await work(); } catch (e) { out[name] = 'failed: ' + String(e.message || e).split('\n')[0].slice(0, 200); } };
  const api = (method, path, body) => page.evaluate(async ([method, path, body]) => {
    const r = await fetch(ApiClient.getUrl(path), { method, headers: { 'Content-Type': 'application/json', Authorization: 'MediaBrowser Token="' + ApiClient.accessToken() + '"' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    try { return { status: r.status, body: text ? JSON.parse(text) : null }; } catch { return { status: r.status, body: text }; }
  }, [method, path, body]);
  const domClick = selector => page.evaluate(sel => { const el = document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); }, selector);
  const NEW = /bitrate|pip|jumpback|jump-back|episodethumb|keepEpisodeThumbnails|ratingscale|scaleonposters/i;

  await go('#/home');
  await until(() => page.evaluate(() => !!(window.ApiClient && ApiClient.accessToken && ApiClient.accessToken() && window.JellyfinEnhanced?.pluginConfig && window.JellyfinEnhanced?.currentSettings)), 30000);

  await attempt('1 served configuration and user settings', () => page.evaluate(() => {
    const c = window.JellyfinEnhanced.pluginConfig, s = window.JellyfinEnhanced.currentSettings;
    const keys = ['ShowBitrateTag', 'BitrateTagOrder', 'ShowItemBitrate', 'ItemBitrateMode', 'PipButtonEnabled', 'JumpBackButtonEnabled', 'SpoilerKeepEpisodeThumbnails', 'MdblistRatingsScaleOnPosters'];
    const camel = k => k[0].toLowerCase() + k.slice(1);
    return keys.map(k => `${k}: config=${JSON.stringify(c[k])} user=${JSON.stringify(s[camel(k)])}`);
  }));

  let bitrateWasOn = null;
  await attempt('2 settings panel toggles of this release', async () => {
    await sleep(1500);
    await page.keyboard.press('?');
    await until(() => page.locator('#jellyfin-enhanced-panel').count(), 20000);
    await sleep(1500);
    const all = await page.evaluate(() => [...document.querySelectorAll('#jellyfin-enhanced-panel input[type="checkbox"]')].map(i => ({ id: i.id, on: i.checked, label: (i.closest('label')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60) })));
    bitrateWasOn = all.find(t => t.id === 'showItemBitrateToggle')?.on ?? null;
    return { checkboxes: all.length, matching: all.filter(t => NEW.test(t.id)).map(t => `${t.id}${t.on ? ' (on)' : ''}: ${t.label}`) };
  });

  // The "New in" badges depend on what the lab ran before (GET whats-new compares with the last schema seen), so the
  // admin check lists the controls of this release's settings instead.
  await attempt('3a admin page, controls of this release', async () => {
    await go('#/configurationpage?name=Jellyfin%20Enhanced');
    await until(() => page.locator('#autoSkipIntro').count(), 30000);
    await sleep(2000);
    return page.evaluate(() => [...document.querySelectorAll('input[id], select[id]')]
      .filter(el => /bitrate|pipbutton|jumpback|episodethumb|ratingsscale|sourcescale/i.test(el.id) && !el.id.endsWith('--mirror'))
      .map(el => `${el.id} (${el.type})`).sort());
  });
  await attempt('3b admin page, auto-skip unlock text', () => page.evaluate(() => {
    const row = document.getElementById('autoSkipIntro')?.closest('.je-field, .je-toggle-row, .checkboxContainer, label, div');
    let el = document.getElementById('autoSkipIntro'), text = '';
    for (let i = 0; i < 6 && el; i++, el = el.parentElement) { if (/Intro Skipper/.test(el.textContent)) { text = el.textContent; break; } }
    return (text || row?.textContent || '').trim().replace(/\s+/g, ' ').match(/[^.]*Intro Skipper[^.]*/)?.[0]?.trim() ?? '(no Intro Skipper text)';
  }));
  await attempt('3c admin page, Media Tags user-guide links', async () => {
    await until(() => page.locator('.jellyfin-tab-button[data-tab="media-tags"]').count(), 30000);
    await page.locator('.jellyfin-tab-button[data-tab="media-tags"]').first().click();
    await until(() => page.locator('.je-tag-admin .je-ta-docs').count(), 20000);
    await sleep(500);
    return page.evaluate(() => [...new Set([...document.querySelectorAll('.je-tag-admin .je-ta-docs')].map(a => a.getAttribute('href').replace(/#.*/, '#…')))]);
  });

  await attempt('4 movie details page, bitrate chip', async () => {
    const user = (await api('GET', 'Users/Me')).body;
    const items = (await api('GET', `Users/${user.Id}/Items?IncludeItemTypes=Movie&Recursive=true&Limit=20&Fields=MediaSources&SortBy=SortName`)).body.Items || [];
    const movie = items.find(i => (i.MediaSources || []).some(s => s.Bitrate)) || items[0];
    if (!movie) return 'no movie in the lab library';
    const bitrate = (movie.MediaSources || []).find(s => s.Bitrate)?.Bitrate ?? null;
    await go('#/home');
    await sleep(1500);
    await page.keyboard.press('?');
    await until(() => page.locator('#jellyfin-enhanced-panel').count(), 20000);
    await sleep(1000);
    const has = await page.locator('#jellyfin-enhanced-panel #showItemBitrateToggle').count();
    if (has && !(await page.locator('#jellyfin-enhanced-panel #showItemBitrateToggle').isChecked())) { await domClick('#jellyfin-enhanced-panel #showItemBitrateToggle'); await sleep(1500); }
    await page.keyboard.press('Escape');
    await go(`#/details?id=${movie.Id}`);
    await until(() => page.locator('#itemDetailPage:not(.hide) .itemMiscInfo-primary, .itemMiscInfo-primary').count(), 30000);
    await sleep(4000);
    const chip = await page.evaluate(() => [...document.querySelectorAll('.mediaInfoItem-bitrate')].map(el => el.textContent.trim()));
    return { movie: movie.Name, sourceBitrate: bitrate, toggleInPanel: !!has, chips: chip };
  });

  // Put the user's bitrate chip setting back.
  if (bitrateWasOn === false) {
    try {
      await go('#/home'); await sleep(1500); await page.keyboard.press('?');
      await until(() => page.locator('#jellyfin-enhanced-panel #showItemBitrateToggle').count(), 20000);
      if (await page.locator('#jellyfin-enhanced-panel #showItemBitrateToggle').isChecked()) { await domClick('#jellyfin-enhanced-panel #showItemBitrateToggle'); await sleep(1500); }
    } catch { out.restore = 'could not switch the bitrate chip back off'; }
  }
  return out;
};
