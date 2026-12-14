// Check for the stand-alone embed page (embed/build.py), first embed: Blow It With Bex.
//
// Builds embed/dist, serves it with the headers from its vercel.json, and opens it the way a
// host site shows it: inside an iframe on another origin. Also inside a sandboxed frame without
// same-origin rights (no localStorage), which is the strictest way a site builder can frame it.
//
//   node test.js
//
// Playwright comes from stx-tools/node_modules (or set STX_PLAYWRIGHT to another path).

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require(process.env.STX_PLAYWRIGHT || '../../../stx-tools/node_modules/playwright');

const REPO = path.resolve(__dirname, '../..');
const DIST = path.join(REPO, 'embed', 'dist');
const OUT = __dirname;
const PY = process.env.STX_PYTHON || 'C:/Users/RobinRutten/AppData/Local/Programs/Python/Python312/python.exe';

function assert(c, msg) { if (!c) { console.error('FAIL', msg); process.exitCode = 1; } else { console.log('ok  ', msg); } }

execFileSync(PY, [path.join(REPO, 'embed', 'build.py')], { stdio: 'inherit' });
const vercel = JSON.parse(fs.readFileSync(path.join(DIST, 'vercel.json'), 'utf8'));
function headersFor(p) {
  const out = {};
  vercel.headers.forEach(h => {
    const re = new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*') + '$');
    if (re.test(p)) { h.headers.forEach(x => { out[x.key] = x.value; }); }
  });
  return out;
}

const missing = [];
// Embed host (stands in for Vercel): 127.0.0.1
const embedSrv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = u.pathname.replace(/\/+$/, '');
  const file = p === '' ? path.join(DIST, 'index.html') : path.join(DIST, p, 'index.html');
  if (!file.startsWith(DIST) || !fs.existsSync(file)) { missing.push(u.pathname); res.statusCode = 404; return res.end('not found'); }
  const h = headersFor(p || '/');
  Object.keys(h).forEach(k => {
    // The test host is http://localhost, which the real policy does not name: add it for the test only.
    res.setHeader(k, k === 'Content-Security-Policy' ? h[k] + ' http://localhost:*' : h[k]);
  });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(fs.readFileSync(file));
});
// Host site (stands in for the Wix site): localhost, so another origin than the embed.
let embedBase = '';
const hostSrv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const sandbox = u.searchParams.get('sandbox');
  const w = u.searchParams.get('w') || '100%';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Host</title></head>'
    + '<body style="margin:0;background:#f4f0ea;font-family:Arial"><h1 style="margin:0;padding:16px">Academy page of the host</h1>'
    + '<iframe id="tools" src="' + embedBase + '/bex" title="Sempertex colour tools" style="display:block;border:0;width:' + w + ';height:900px"'
    + (sandbox ? ' sandbox="' + sandbox + '"' : '') + ' allow="clipboard-write"></iframe>'
    + '<script>window.stxHeights=[];window.addEventListener("message",function(e){if(e.data&&e.data.type==="stx-embed-height"){window.stxHeights.push(e.data.height);document.getElementById("tools").style.height=e.data.height+"px";}});</script>'
    + '</body></html>');
});

const DENY = /add to cart|in winkelmand|winkelmand|basket|cart|order now|bestel|register|registreer|log ?in|sign in|price list|€|£/i;

(async () => {
  await new Promise(r => embedSrv.listen(0, '127.0.0.1', r));
  await new Promise(r => hostSrv.listen(0, 'localhost', r));
  embedBase = 'http://127.0.0.1:' + embedSrv.address().port;
  const hostBase = 'http://localhost:' + hostSrv.address().port;
  const browser = await chromium.launch();

  // --- headers ---
  const hb = headersFor('/bex');
  assert(/frame-ancestors 'self' https:\/\/www\.blowitwithbex\.co\.uk /.test(hb['Content-Security-Policy'] || ''), 'policy names her site first: ' + (hb['Content-Security-Policy'] || '').slice(0, 70) + '...');
  assert(/filesusr\.com/.test(hb['Content-Security-Policy']) && /wix\.com/.test(hb['Content-Security-Policy']), 'policy lets the Wix editor and the Wix code frame show it');
  assert(!/sempertexeurope\.com|\*\s|https:\/\/\*\s|\s\*$/.test(hb['Content-Security-Policy'].replace(/https:\/\/\*\.[a-z.]+/g, '')), 'no open wildcard in the policy');
  assert(/noindex/.test(hb['X-Robots-Tag'] || ''), 'search engines are told not to index it');

  async function run(label, opts) {
    const ctx = await browser.newContext({ viewport: { width: opts.width, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [], sameOrigin404 = [], requests = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('request', r => requests.push(r.url()));
    page.on('response', r => { if (r.url().indexOf(embedBase) === 0 && r.status() >= 400) sameOrigin404.push(r.url()); });
    await page.goto(hostBase + '/?' + (opts.sandbox ? 'sandbox=' + encodeURIComponent(opts.sandbox) : ''));
    const fr = page.frameLocator('#tools');
    await fr.locator('#stx-insp-root').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(1200);

    // menu: exactly the three tools she asked for
    const tabs = await fr.locator('.side a').evaluateAll(els => els.filter(e => e.offsetParent !== null).map(e => e.textContent.trim()));
    assert(tabs.length === 3 && /Double Stuffing/i.test(tabs[0]) && /Colour Match/i.test(tabs[1]) && /Colour Wheel/i.test(tabs[2]), label + ': three tabs: ' + tabs.join(' | '));
    assert(await fr.locator('.side a.side-soon').count() === 0, label + ': no Design Sheet link');
    assert(await fr.locator('.stx-emb-head').count() === 0, label + ': no header bar of our own (the host page has one)');
    await fr.locator('.stx-emb-foot img').scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
    assert(await fr.locator('.stx-emb-foot img').evaluate(i => i.complete && i.naturalWidth > 0), label + ': Sempertex logo in the footer loaded');
    assert(await fr.locator('html').getAttribute('lang') === 'en', label + ': page is English');

    const views = [['calculator', 0], ['colour', 1], ['wheel', 2]];
    for (const [name, idx] of views) {
      await fr.locator('.side a').nth(idx).click();
      await page.waitForTimeout(900);
      // Use the tool first, so the check below also sees what appears after a choice.
      if (name === 'wheel') {
        assert(/built around it\.$/.test((await fr.locator('.wh-empty p').textContent()).trim()), label + ': wheel start text does not promise shopping');
        await fr.locator('.wh-cell[data-code="012"]').click({ force: true });
        await fr.locator('.wh-chip').first().click();
        await page.waitForTimeout(1500);
        assert(await fr.locator('.wh-b').count() >= 3, label + ': wheel shows palettes after a tap (' + await fr.locator('.wh-b').count() + ' balloons)');
      }
      if (name === 'colour') {
        assert(!/shop/i.test(await fr.locator('#view-colour .ct-hint[data-i18n="ct_pal_hint"]').textContent()), label + ': palette hint does not say tap to shop');
        await fr.locator('#view-colour .ct-pb').first().click();
        await page.waitForTimeout(2500);
      }
      const state = await fr.locator('#stx-insp-root').evaluate((root, name) => {
        const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
        const active = Array.prototype.slice.call(root.querySelectorAll('.view.active')).map(v => v.id);
        const view = root.querySelector('#view-' + name);
        const clickables = Array.prototype.slice.call(view.querySelectorAll('a, button')).filter(vis);
        return {
          active,
          h2: (view.querySelector('h2') || {}).textContent || '',
          texts: clickables.map(e => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
          links: clickables.filter(e => e.tagName === 'A').map(e => e.getAttribute('href') || ''),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          text: view.innerText,
        };
      }, name);
      assert(state.active.length === 1 && state.active[0] === 'view-' + name, label + ': ' + name + ' opens (' + state.h2.trim().slice(0, 50) + ')');
      const bad = state.texts.filter(t => DENY.test(t));
      assert(bad.length === 0, label + ': ' + name + ' has no order, cart, login or price buttons' + (bad.length ? ': ' + bad.join(' | ') : ''));
      const badLinks = state.links.filter(h => h && h.charAt(0) !== '#' && !/^https:\/\/(cdn\.jsdelivr\.net|www\.sempertexeurope\.com|github\.com\/RobinRuttenBE)\//.test(h) && !/^(blob|data):/.test(h));
      assert(badLinks.length === 0, label + ': ' + name + ' links only to anchors or our own files' + (badLinks.length ? ': ' + badLinks.join(' | ') : ''));
      assert(!/€\s?\d|\d\s?€/.test(state.text), label + ': ' + name + ' shows no euro amounts');
      assert(state.overflow <= 1, label + ': ' + name + ' does not scroll sideways (' + state.overflow + ' px)');
      await page.screenshot({ path: path.join(OUT, 'bex-' + label + '-' + name + '.png'), fullPage: true });
    }

    // the tools do something: the calculator shows a result balloon, the colour tool takes an RGB value
    await fr.locator('.side a').nth(0).click(); await page.waitForTimeout(600);
    const calcSwatches = await fr.locator('#view-calculator button, #view-calculator [role="button"]').count();
    assert(calcSwatches > 20, label + ': calculator has its colour swatches (' + calcSwatches + ' buttons)');

    const heights = await page.evaluate(() => window.stxHeights);
    assert(heights.length > 0 && heights[heights.length - 1] > 400, label + ': host receives the content height (' + heights.slice(-1)[0] + ' px, ' + heights.length + ' messages)');
    assert(sameOrigin404.length === 0 && missing.length === 0, label + ': nothing asked from the embed host that is not there' + (missing.length ? ': ' + missing.join(', ') : ''));
    const odoo = requests.filter(u => /sempertexeurope\.com/.test(u));
    assert(odoo.length === 0, label + ': no call to our shop (no prices, no cart)' + (odoo.length ? ': ' + odoo.slice(0, 3).join(', ') : ''));
    const tracking = requests.filter(u => /posthog|google-analytics|googletagmanager|facebook|doubleclick/.test(u));
    assert(tracking.length === 0, label + ': no tracking scripts');
    const realErrors = errors.filter(e => !/favicon/.test(e));
    assert(realErrors.length === 0, label + ': no errors in the console' + (realErrors.length ? ': ' + realErrors.slice(0, 4).join(' || ') : ''));
    missing.length = 0;
    await ctx.close();
  }

  await run('desktop', { width: 1280 });
  await run('mobile', { width: 390 });
  await run('sandboxed', { width: 1024, sandbox: 'allow-scripts allow-popups allow-forms' });

  // A site that is not on the list may not frame it (real policy, without the test addition).
  const strictSrv = http.createServer((req, res) => {
    const h = headersFor('/bex');
    Object.keys(h).forEach(k => res.setHeader(k, h[k]));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fs.readFileSync(path.join(DIST, 'bex', 'index.html')));
  });
  await new Promise(r => strictSrv.listen(0, '127.0.0.1', r));
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.setContent('<iframe id="t" src="http://127.0.0.1:' + strictSrv.address().port + '/bex" style="width:800px;height:600px"></iframe>');
  await p2.waitForTimeout(2500);
  const blockedFrame = p2.frames().find(f => f !== p2.mainFrame());
  let blocked = true;
  try { blocked = !(await blockedFrame.locator('#stx-insp-root').count()); } catch (e) { blocked = true; }
  assert(blocked, 'a site that is not on the list cannot frame the page');
  await ctx2.close();
  strictSrv.close();

  await browser.close(); embedSrv.close(); hostSrv.close();
  console.log(process.exitCode ? 'SOME TESTS FAILED' : 'ALL TESTS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
