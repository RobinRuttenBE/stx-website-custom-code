// Test voor connectors/site-content/worker.js tegen een nagebootste GitHub (in het geheugen).
//   node tests/site-content/worker.test.mjs
import assert from 'node:assert/strict';
import w from '../../connectors/site-content/worker.js';

const files = new Map(); // "ref:path" -> json string
const commits = [];
const images = [];
const imgCommits = [];
let branch = false;
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(u); const p = url.pathname.replace('/repos/RobinRuttenBE/stx-website-custom-code', '');
  const j = (d, status = 200) => new Response(JSON.stringify(d), { status });
  assert.equal(o.headers.Authorization, 'Bearer ghtok');
  if (p === '' && o.method === 'GET') return j({ default_branch: 'main' });
  if (p === '/git/ref/heads/site-content') return branch ? j({ object: { sha: 'b' } }) : j({}, 404);
  if (p === '/git/ref/heads/main') return j({ object: { sha: 'mainsha' } });
  if (p === '/git/refs' && o.method === 'POST') { branch = true; return j({}, 201); }
  if (p.startsWith('/contents/')) {
    const path = p.slice('/contents/'.length);
    if (o.method === 'GET') { const ref = url.searchParams.get('ref'); const k = (ref === 'site-content' ? 'site-content' : ref) + ':' + path; return files.has(k) ? j({ sha: 's' + k.length, content: b64(files.get(k)) }) : j({}, 404); }
    if (o.method === 'PUT') { const b = JSON.parse(o.body); assert.equal(b.branch, 'site-content'); assert.ok(path === 'content/site-content.json' || /^content\/previews\/[a-z0-9]{10}\.json$/.test(path) || /^content\/images\/[a-z0-9-]+\.(png|jpg|webp)$/.test(path), 'pad ' + path);
      if (path.startsWith('content/images/')) { images.push({ path, bytes: Buffer.from(b.content, 'base64'), message: b.message }); imgCommits.unshift({ sha: 'f'.repeat(40), commit: { message: b.message, author: { date: '2026-12-02T13:00:00Z' } } }); return j({ commit: { sha: 'f'.repeat(40) } }); }
      const txt = Buffer.from(b.content, 'base64').toString('utf8'); const sha = ('c' + commits.length).padEnd(40, '0').replace(/[^0-9a-f]/g, 'a');
      files.set('site-content:' + path, txt); files.set(sha + ':' + path, txt); if (path === 'content/site-content.json') commits.unshift({ sha, commit: { message: b.message, author: { date: '2026-12-02T13:00:00Z' } } });
      return j({ commit: { sha } }); }
  }
  if (p === '/commits') return j(url.searchParams.get('path') === 'content/images' ? imgCommits : commits);
  return j({}, 404);
};
const env = { GH_TOKEN: 'ghtok', CONNECTOR_TOKEN: 'tok' };
const call = async (name, args) => { const r = await w.fetch(new Request('https://x.dev/mcp/tok', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env, {}); const j = await r.json(); const t = j.result.content[0].text; return j.result.isError ? { error: t } : JSON.parse(t); };
const L = (nl, en, fr, de) => ({ nl, en, fr, de });

// validatie
assert.equal(w.validate({}).ok, true);
assert.equal(w.validate({ slides: [{ id: 'x1', type: 'standard', kicker: L('a', 'b', 'c', 'd'), title: L('a', 'b', 'c', 'd'), cta: { href: '/shop', label: L('a', 'b', 'c', 'd') } }] }).ok, true);
let v = w.validate({ slides: [{ id: 'x1', type: 'standard', kicker: L('a', 'b', 'c', ''), title: L('<b>', 'b', 'c', 'd'), cta: { href: 'javascript:alert(1)', label: L('a', 'b', 'c', 'd') } }], hide: ['cart'] });
assert.equal(v.ok, false); assert.ok(v.errors.some((e) => /taal de ontbreekt/.test(e))); assert.ok(v.errors.some((e) => /geen < of >/.test(e))); assert.ok(v.errors.some((e) => /cta\.href/.test(e))); assert.ok(v.errors.some((e) => /geen ingebouwde slide/.test(e)));
assert.equal(w.validate({ slides: [{ id: 'img1', type: 'image', image: { url: 'http://x/a.png', alt: L('a', 'b', 'c', 'd') } }] }).ok, false);
assert.equal(w.validate({ slides: [{ id: 'p1', type: 'promo-code', kicker: L('a', 'b', 'c', 'd'), title: L('a', 'b', 'c', 'd'), cta: { href: '/shop', label: L('a', 'b', 'c', 'd') }, badge: { big: '20%', small: L('k', 'o', 'r', 'r') }, code: 'LENTE20', from: '2026-12-01', until: '2026-12-31' }] }).ok, true);
assert.equal(w.validate({ slides: [{ id: 'p1', type: 'promo', kicker: L('a', 'b', 'c', 'd'), title: L('a', 'b', 'c', 'd'), cta: { href: '/shop', label: L('a', 'b', 'c', 'd') }, badge: { big: '20%', small: L('k', 'o', 'r', 'r') }, from: '2026-12-31', until: '2026-12-01' }] }).ok, false);
assert.deepEqual(w.validate({ footer: { closed: { nl: '', en: '', fr: '', de: '' } } }).clean.footer.closed, { nl: '', en: '', fr: '', de: '' });
assert.equal(w.validate({ footer: { closed: { nl: 'Gesloten', en: 'Closed', fr: 'Fermé', de: '' } } }).ok, false);
// onbekende velden vallen weg
assert.equal('evil' in w.validate({ evil: 1, slides: [] }).clean, false);

// publiek: leeg tot er iets live staat
let r = await w.fetch(new Request('https://x.dev/content'), env, {}); assert.deepEqual(await r.json(), { version: 1, slides: [], hide: [], footer: {} }); assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');

// tools
assert.ok((await call('site_inhoud', {})).ingebouwde_slides.includes('tools'));
const inhoud = { slides: [{ id: 'lente', type: 'standard', kicker: L('Nieuw', 'New', 'Nouveau', 'Neu'), title: L('Nieuwe |lentekleuren|', 'New |spring colours|', 'Nouvelles |couleurs|', 'Neue |Farben|'), cta: { href: '/shop', label: L('Bekijk', 'See', 'Voir', 'Ansehen') } }], hide: ['black-friday'], footer: { closed: L('Gesloten: 23 dec t.e.m. 1 jan', 'Closed: 23 Dec to 1 Jan', 'Fermé : du 23 déc. au 1er janv.', 'Geschlossen: 23. Dez. bis 1. Jan.') } };
assert.match((await call('site_voorvertoning', { naam: '', inhoud })).error, /naam/);
assert.equal((await call('site_voorvertoning', { naam: 'Tijl', inhoud: { slides: 'x' } })).ok, false);
const pv = await call('site_voorvertoning', { naam: 'Tijl', inhoud }); assert.equal(pv.ok, true); assert.match(pv.links.fr, /\/fr#stxpreview-[a-z0-9]{10}$/); assert.equal(branch, true);
r = await w.fetch(new Request('https://x.dev/content?preview=' + pv.voorvertoning_id), env, {}); assert.equal((await r.json()).slides[0].id, 'lente');
r = await w.fetch(new Request('https://x.dev/content?preview=aaaaaaaaaa'), env, {}); assert.equal(r.status, 404);
r = await w.fetch(new Request('https://x.dev/content'), env, {}); assert.equal((await r.json()).slides.length, 0, 'voorvertoning mag live niet raken');
assert.match((await call('site_live_zetten', { naam: 'Tijl', voorvertoning_id: 'aaaaaaaaaa', omschrijving: 'Banner lente' })).error, /bestaat niet/);
const live = await call('site_live_zetten', { naam: 'Tijl', voorvertoning_id: pv.voorvertoning_id, omschrijving: 'Banner lentekleuren toegevoegd' }); assert.equal(live.ok, true);
r = await w.fetch(new Request('https://x.dev/content'), env, {}); const now = await r.json(); assert.equal(now.slides[0].id, 'lente'); assert.equal(now.footer.closed.fr, 'Fermé : du 23 déc. au 1er janv.');
const log = await call('site_wijzigingen', {}); assert.equal(log[0].wat, 'Banner lentekleuren toegevoegd (door Tijl)');
// tweede wijziging en terugzetten
const pv2 = await call('site_voorvertoning', { naam: 'Ati', inhoud: { slides: [], hide: [] } }); await call('site_live_zetten', { naam: 'Ati', voorvertoning_id: pv2.voorvertoning_id, omschrijving: 'Banner lente weggehaald' });
r = await w.fetch(new Request('https://x.dev/content'), env, {}); assert.equal((await r.json()).slides.length, 0);
const back = await call('site_terugzetten', { naam: 'Robin', commit: live.commit }); assert.equal(back.ok, true);
r = await w.fetch(new Request('https://x.dev/content'), env, {}); assert.equal((await r.json()).slides[0].id, 'lente');
assert.match((await call('site_wijzigingen', {}))[0].wat, /^Teruggezet naar .* \(door Robin\)$/);
// afbeeldingen
assert.match((await call('site_upload_ticket', { naam: 'Tijl', onderwerp: '!' })).error, /onderwerp/);
const tk = await call('site_upload_ticket', { naam: 'Tijl', onderwerp: 'Lentekleuren banner' }); assert.match(tk.upload_url, /^https:\/\/x\.dev\/upload\//);
r = await w.fetch(new Request(tk.upload_url), env, {}); assert.equal(r.status, 200); assert.match(await r.text(), /Sleep je afbeelding/);
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c6360f8cfc000000301010018dd8db00000000049454e44ae426082', 'hex');
r = await w.fetch(new Request(tk.upload_url, { method: 'POST', body: Buffer.from('geen afbeelding') }), env, {}); assert.equal((await r.json()).ok, false);
r = await w.fetch(new Request(tk.upload_url, { method: 'POST', body: Buffer.alloc(2 * 1024 * 1024 + 10, 1) }), env, {}); assert.equal((await r.json()).ok, false);
r = await w.fetch(new Request(tk.upload_url, { method: 'POST', body: PNG }), env, {}); const up = await r.json(); assert.equal(up.ok, true);
assert.match(up.url, /^https:\/\/cdn\.jsdelivr\.net\/gh\/RobinRuttenBE\/stx-website-custom-code@f{40}\/content\/images\/\d{4}-\d\d-\d\d-lentekleuren-banner-[a-z0-9]{5}\.png$/);
assert.equal(images.length, 1); assert.ok(images[0].bytes.equals(PNG)); assert.match(images[0].message, /\(door Tijl\)$/);
assert.equal((await w.fetch(new Request(tk.upload_url.slice(0, -1) + (tk.upload_url.endsWith('0') ? '1' : '0'), { method: 'POST', body: PNG }), env, {})).status, 410, 'vervalst ticket');
assert.equal((await w.fetch(new Request('https://x.dev/upload/abc', { method: 'POST', body: PNG }), env, {})).status, 410);
const lst = await call('site_afbeeldingen', {}); assert.equal(lst[0].url, up.url); assert.equal(lst[0].door, 'Tijl');
assert.equal(w.validate({ slides: [{ id: 'vol', type: 'image', image: { url: up.url, alt: L('a', 'b', 'c', 'd') }, cta: { href: '/shop' } }] }).ok, true);
// MCP-toegang
assert.equal((await w.fetch(new Request('https://x.dev/mcp/fout', { method: 'POST', body: '{}' }), env, {})).status, 404);
console.log('site-connector: alle controles geslaagd');
