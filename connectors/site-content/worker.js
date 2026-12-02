// STX site-connector: het team beheert de homepage-banner en de footermelding via Claude.
// Draait als Cloudflare Worker. Twee kanten:
//   1. Publiek:  GET /content            -> de live inhoud (leest de website)
//                GET /content?preview=ID -> een voorvertoning
//   2. Claude:   POST /mcp/<CONNECTOR_TOKEN> -> MCP-server met de tools hieronder
//
// De inhoud staat als JSON in deze repo, op de branch `site-content`:
//   content/site-content.json           live
//   content/previews/<id>.json          voorvertoningen
//   content/images/<bestand>            afbeeldingen voor banners
//
// Afbeeldingen: de tool site_upload_ticket geeft een uploadadres dat 20 minuten werkt.
//   POST /upload/<ticket>  met de afbeelding als body (png, jpg of webp, hoogstens 2 MB)
//   GET  /upload/<ticket>  toont een pagina waar je het bestand in sleept
// Elke wijziging is een commit met de naam van wie ze deed. De connector schrijft
// ALLEEN die bestanden. De code van de site staat op main en is in Odoo vastgepind
// op een commit; daar kan deze connector niet aan.
//
// Secrets (Cloudflare > Worker > Settings > Variables and Secrets):
//   GH_TOKEN          fine-grained GitHub token, alleen deze repo, Contents: read and write
//   CONNECTOR_TOKEN   zelfgekozen lang wachtwoord, komt in de connector-URL
// Optioneel (gewone variabelen):
//   GH_REPO           standaard RobinRuttenBE/stx-website-custom-code
//   SITE_URL          standaard https://www.sempertexeurope.com

const BRANCH = "site-content";
const LIVE = "content/site-content.json";
const LANGS = ["nl", "en", "fr", "de"];
const BUILTIN = ["black-friday", "nozzle-up-tickets", "nozzle-up", "tools", "inspiration", "workshops", "air-master-pump"];
const TYPES = ["standard", "promo", "promo-code", "image"];
const EMPTY = { version: 1, slides: [], hide: [], footer: {} };

// ------------------------------------------------------------------ validatie
function isDate(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z")); }

function textField(v, max, where, errs, required) {
  if (v == null || v === "") { if (required) errs.push(`${where}: ontbreekt`); return undefined; }
  if (typeof v !== "object" || Array.isArray(v)) { errs.push(`${where}: moet per taal ingevuld zijn (nl, en, fr, de)`); return undefined; }
  const out = {};
  const filled = LANGS.filter((l) => typeof v[l] === "string" && v[l].trim());
  if (!filled.length) { if (required) errs.push(`${where}: ontbreekt`); return undefined; }
  for (const l of LANGS) {
    const s = typeof v[l] === "string" ? v[l].trim() : "";
    if (!s) { errs.push(`${where}: taal ${l} ontbreekt`); continue; }
    if (/[<>]/.test(s)) errs.push(`${where} (${l}): geen < of > in tekst`);
    if (s.length > max) errs.push(`${where} (${l}): maximaal ${max} tekens, nu ${s.length}`);
    out[l] = s;
  }
  return out;
}

function hrefOk(u) { return typeof u === "string" && (/^\/(?!\/)[^\s<>"]*$/.test(u) || /^https:\/\/[^\s<>"]+$/i.test(u)); }
function imgOk(u) { return typeof u === "string" && /^https:\/\/[^\s<>"]+$/i.test(u) && u.length <= 500; }

function period(src, where, errs, out) {
  for (const k of ["from", "until"]) {
    if (src[k] == null || src[k] === "") continue;
    if (!isDate(src[k])) errs.push(`${where}.${k}: datum als JJJJ-MM-DD`); else out[k] = src[k];
  }
  if (out.from && out.until && out.from > out.until) errs.push(`${where}: einddatum ligt voor de begindatum`);
}

function validate(input) {
  const errs = [];
  const c = input && typeof input === "object" && !Array.isArray(input) ? input : null;
  if (!c) return { ok: false, errors: ["inhoud moet een object zijn"], clean: null };
  const clean = { version: 1, slides: [], hide: [], footer: {} };

  const slides = c.slides == null ? [] : c.slides;
  if (!Array.isArray(slides)) errs.push("slides: moet een lijst zijn");
  else {
    if (slides.length > 8) errs.push("slides: maximaal 8 teamslides");
    const seen = new Set();
    slides.slice(0, 8).forEach((s, i) => {
      const w = `slide ${i + 1}`;
      if (!s || typeof s !== "object") { errs.push(`${w}: ongeldig`); return; }
      const o = {};
      if (typeof s.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(s.id)) errs.push(`${w}.id: kleine letters, cijfers en koppeltekens, 2 tot 40 tekens`);
      else if (seen.has(s.id)) errs.push(`${w}.id: '${s.id}' komt twee keer voor`);
      else { seen.add(s.id); o.id = s.id; }
      if (!TYPES.includes(s.type)) { errs.push(`${w}.type: kies uit ${TYPES.join(", ")}`); return; }
      o.type = s.type;
      period(s, w, errs, o);
      const cta = s.cta && typeof s.cta === "object" ? s.cta : null;
      if (s.type === "image") {
        if (!s.image || !imgOk(s.image.url)) errs.push(`${w}.image.url: een https-adres van een afbeelding die online staat`);
        const alt = textField(s.image && s.image.alt, 140, `${w}.image.alt`, errs, true);
        if (s.image && imgOk(s.image.url)) o.image = { url: s.image.url, alt };
        if (cta && cta.href) { if (!hrefOk(cta.href)) errs.push(`${w}.cta.href: begin met / of https://`); else o.cta = { href: cta.href }; }
      } else {
        o.kicker = textField(s.kicker, 60, `${w}.kicker`, errs, true);
        o.title = textField(s.title, 90, `${w}.title`, errs, true);
        const t = textField(s.text, 180, `${w}.text`, errs, false);
        if (t) o.text = t;
        if (!cta || !hrefOk(cta.href)) errs.push(`${w}.cta.href: begin met / of https://`);
        const label = textField(cta && cta.label, 40, `${w}.cta.label`, errs, true);
        if (cta && hrefOk(cta.href)) o.cta = { href: cta.href, label };
        if (s.type === "standard") {
          if (s.image && s.image.url) {
            if (!imgOk(s.image.url)) errs.push(`${w}.image.url: een https-adres van een afbeelding die online staat`);
            else o.image = { url: s.image.url, alt: textField(s.image.alt, 140, `${w}.image.alt`, errs, true) };
          }
        } else {
          const b = s.badge && typeof s.badge === "object" ? s.badge : null;
          if (!b || typeof b.big !== "string" || !b.big.trim() || b.big.length > 6 || /[<>]/.test(b.big)) errs.push(`${w}.badge.big: 1 tot 6 tekens, bijvoorbeeld 20%`);
          else o.badge = { big: b.big.trim(), small: textField(b.small, 14, `${w}.badge.small`, errs, true) };
          if (s.type === "promo-code") {
            if (typeof s.code !== "string" || !/^[A-Z0-9-]{3,24}$/.test(s.code)) errs.push(`${w}.code: 3 tot 24 hoofdletters, cijfers of koppeltekens`);
            else o.code = s.code;
          }
        }
      }
      clean.slides.push(o);
    });
  }

  const hide = c.hide == null ? [] : c.hide;
  if (!Array.isArray(hide)) errs.push("hide: moet een lijst zijn");
  else for (const h of hide) {
    if (!BUILTIN.includes(h)) errs.push(`hide: '${h}' is geen ingebouwde slide. Kies uit ${BUILTIN.join(", ")}`);
    else if (!clean.hide.includes(h)) clean.hide.push(h);
  }

  const footer = c.footer == null ? {} : c.footer;
  if (typeof footer !== "object" || Array.isArray(footer)) errs.push("footer: moet een object zijn");
  else if (footer.closed != null) {
    const cl = footer.closed;
    if (typeof cl !== "object" || Array.isArray(cl)) errs.push("footer.closed: moet een object zijn");
    else {
      const o = {};
      const any = LANGS.some((l) => typeof cl[l] === "string" && cl[l].trim());
      // Alle talen leeg = de melding bewust weghalen.
      if (any) Object.assign(o, textField(cl, 90, "footer.closed", errs, true) || {});
      else for (const l of LANGS) o[l] = "";
      period(cl, "footer.closed", errs, o);
      clean.footer.closed = o;
    }
  }
  return { ok: errs.length === 0, errors: errs, clean };
}

// ------------------------------------------------------------------ GitHub
const enc = (s) => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); };
const dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s/g, "")), (ch) => ch.charCodeAt(0)));
const repoOf = (env) => env.GH_REPO || "RobinRuttenBE/stx-website-custom-code";
const siteOf = (env) => (env.SITE_URL || "https://www.sempertexeurope.com").replace(/\/+$/, "");

async function gh(env, method, path, body) {
  if (!env.GH_TOKEN) throw new Error("GH_TOKEN ontbreekt in de Worker-instellingen");
  const r = await fetch(`https://api.github.com/repos/${repoOf(env)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "stx-site-connector", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: r.status, ok: r.ok, json, text };
}

async function readFile(env, path, ref) {
  const r = await gh(env, "GET", `/contents/${path}?ref=${encodeURIComponent(ref || BRANCH)}`);
  if (r.status === 404) return null;
  if (!r.ok || !r.json || typeof r.json.content !== "string") throw new Error(`GitHub gaf fout ${r.status} bij het lezen`);
  return { sha: r.json.sha, data: JSON.parse(dec(r.json.content)) };
}

async function ensureBranch(env) {
  const b = await gh(env, "GET", `/git/ref/heads/${BRANCH}`);
  if (b.ok) return;
  if (b.status !== 404) throw new Error(`GitHub gaf fout ${b.status}`);
  const repo = await gh(env, "GET", "");
  if (!repo.ok) throw new Error(`GitHub gaf fout ${repo.status}. Klopt GH_TOKEN en heeft het toegang tot de repo?`);
  const base = await gh(env, "GET", `/git/ref/heads/${repo.json.default_branch}`);
  if (!base.ok) throw new Error(`GitHub gaf fout ${base.status}`);
  const mk = await gh(env, "POST", "/git/refs", { ref: `refs/heads/${BRANCH}`, sha: base.json.object.sha });
  if (!mk.ok && mk.status !== 422) throw new Error(`Kon de branch ${BRANCH} niet aanmaken (fout ${mk.status})`);
}

async function writeFile(env, path, data, message) {
  const image = /^content\/images\/[a-z0-9-]{3,80}\.(png|jpg|webp)$/.test(path);
  if (path !== LIVE && !image && !/^content\/previews\/[a-z0-9]{10}\.json$/.test(path)) throw new Error("Dit pad mag de connector niet schrijven");
  await ensureBranch(env);
  const cur = image ? null : await gh(env, "GET", `/contents/${path}?ref=${BRANCH}`);
  const content = image ? b64bytes(data) : enc(JSON.stringify(data, null, 2) + "\n");
  const r = await gh(env, "PUT", `/contents/${path}`, { message, branch: BRANCH, content, sha: cur && cur.ok && cur.json ? cur.json.sha : undefined });
  if (!r.ok) throw new Error(`GitHub gaf fout ${r.status} bij het opslaan`);
  return r.json && r.json.commit ? r.json.commit.sha : "";
}

// ------------------------------------------------------------------ afbeeldingen
const MAX_IMG = 2 * 1024 * 1024;
function b64bytes(b) { let o = ""; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); }
function imgType(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return "";
}
const b64u = (s) => enc(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => dec(s.replace(/-/g, "+").replace(/_/g, "/"));
async function sign(env, payload) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("upload:" + env.CONNECTOR_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return Array.from(sig.slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function makeTicket(env, naam, slug) {
  const payload = b64u(JSON.stringify({ n: naam, s: slug, e: Date.now() + 20 * 60 * 1000 }));
  return payload + "." + (await sign(env, payload));
}
async function readTicket(env, ticket) {
  const m = /^([A-Za-z0-9_-]{10,400})\.([0-9a-f]{32})$/.exec(ticket || "");
  if (!m || !env.CONNECTOR_TOKEN || !same(m[2], await sign(env, m[1]))) return null;
  let t; try { t = JSON.parse(unb64u(m[1])); } catch { return null; }
  return t && t.e > Date.now() ? t : null;
}
const imgUrl = (env, sha, file) => `https://cdn.jsdelivr.net/gh/${repoOf(env)}@${sha}/content/images/${file}`;
async function storeImage(env, t, bytes) {
  if (!bytes.length) throw new Error("Er kwam geen bestand binnen");
  if (bytes.length > MAX_IMG) throw new Error("De afbeelding is groter dan 2 MB. Bewaar ze kleiner (jpg of webp) en probeer opnieuw.");
  const type = imgType(bytes);
  if (!type) throw new Error("Alleen png, jpg of webp");
  const file = `${new Date().toISOString().slice(0, 10)}-${t.s}-${newId().slice(0, 5)}.${type}`;
  const sha = await writeFile(env, `content/images/${file}`, bytes, `Afbeelding ${file} (door ${t.n})`);
  return { ok: true, url: imgUrl(env, sha, file), bestand: file, kb: Math.round(bytes.length / 1024) };
}
const UPLOAD_PAGE = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Afbeelding uploaden</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1b073d;color:#fff;font:16px/1.5 Arial,sans-serif}main{width:min(92vw,520px);text-align:center}
h1{font-size:24px;margin:0 0 8px}p{color:#d9c7f7;margin:0 0 18px}label{display:block;border:2px dashed #ffdb5a;border-radius:16px;padding:44px 20px;cursor:pointer;background:rgba(255,255,255,.05)}
label.over{background:rgba(255,219,90,.18)}input{display:none}#out{margin-top:18px;word-break:break-all}#out b{color:#ffdb5a}button{margin-top:10px;font:inherit;font-weight:700;border:0;border-radius:8px;padding:10px 16px;background:#ffdb5a;color:#1b073d;cursor:pointer}</style></head>
<body><main><h1>Afbeelding voor de banner</h1><p>Sleep je afbeelding hierin of klik om te kiezen. Png, jpg of webp, hoogstens 2 MB.</p>
<label id="drop" for="f">Sleep hier of klik<input id="f" type="file" accept="image/png,image/jpeg,image/webp"></label><div id="out"></div></main>
<script>(function(){var d=document.getElementById('drop'),f=document.getElementById('f'),o=document.getElementById('out');
function show(t){o.textContent=t}
function send(file){if(!file){return}show('Bezig met uploaden...');fetch(location.href,{method:'POST',body:file}).then(function(r){return r.json()}).then(function(j){
 if(!j||!j.ok){show((j&&j.fout)||'Uploaden mislukt.');return}
 o.textContent='';var p=document.createElement('p');p.textContent='Gelukt. Geef dit adres aan Claude:';var b=document.createElement('b');b.textContent=j.url;var k=document.createElement('button');k.textContent='Kopieer het adres';
 k.onclick=function(){try{navigator.clipboard.writeText(j.url);k.textContent='Gekopieerd'}catch(e){}};o.appendChild(p);o.appendChild(b);o.appendChild(document.createElement('br'));o.appendChild(k)}).catch(function(){show('Uploaden mislukt. Probeer opnieuw.')})}
f.addEventListener('change',function(){send(f.files[0])});
['dragenter','dragover'].forEach(function(e){d.addEventListener(e,function(x){x.preventDefault();d.classList.add('over')})});
['dragleave','drop'].forEach(function(e){d.addEventListener(e,function(x){x.preventDefault();d.classList.remove('over')})});
d.addEventListener('drop',function(x){send(x.dataTransfer.files[0])})})();</script></body></html>`;

// ------------------------------------------------------------------ tools
function nameOf(v) {
  const n = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (!/^[\p{L}][\p{L} .'-]{1,39}$/u.test(n)) throw new Error("naam: geef de voornaam van wie deze wijziging doet");
  return n;
}
function newId() { const a = new Uint8Array(10); crypto.getRandomValues(a); return Array.from(a, (x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36]).join(""); }
function links(env, id) { const s = siteOf(env); return { nl: `${s}/#stxpreview-${id}`, en: `${s}/en_GB#stxpreview-${id}`, fr: `${s}/fr#stxpreview-${id}`, de: `${s}/de#stxpreview-${id}` }; }

const GUIDE =
  "Inhoud = { slides: [...], hide: [...], footer: { closed: {...} } }. Stuur altijd de VOLLEDIGE inhoud: wat je weglaat, verdwijnt. " +
  "Elke tekst per taal: { nl, en, fr, de }. In title markeer je een stuk geel met rechte strepen: 'Nieuwe |lentekleuren|'. " +
  "Slide: { id, type, from?, until?, ... }. from en until zijn JJJJ-MM-DD, de slide toont alleen in die periode. " +
  "type standard: kicker, title, text?, cta { label, href }, image? { url, alt }. " +
  "type promo: kicker, title, text?, cta, badge { big: '20%', small: { nl: 'korting', ... } }. " +
  "type promo-code: zoals promo, plus code: 'LENTE20'. " +
  "type image: image { url, alt }, cta? { href }. Banner over de volle breedte, 1600 x 560 px. " +
  "href begint met / (pagina op de site, taalprefix komt er vanzelf bij) of https://. image.url is een https-adres: van een afbeelding die al online staat, of het adres dat je kreeg na uploaden via site_upload_ticket. " +
  "hide: ingebouwde slides die je verbergt. Teamslides komen vooraan, in de volgorde van de lijst. " +
  "footer.closed: { nl, en, fr, de, from?, until? } is de melding met sluitingsdagen. Alle vier leeg = geen melding. Laat footer weg om de standaardmelding te houden.";

const TOOLS = [
  {
    name: "site_inhoud",
    description: "Toont de huidige live inhoud van de homepage-banner en de footermelding, de ingebouwde slides en hoe de inhoud is opgebouwd. Roep dit altijd eerst aan.",
    inputSchema: { type: "object", properties: {} },
    run: async (a, env) => { const f = await readFile(env, LIVE); return { live: f ? f.data : EMPTY, ingebouwde_slides: BUILTIN, uitleg: GUIDE }; },
  },
  {
    name: "site_voorvertoning",
    description: "Controleert nieuwe inhoud en maakt een voorvertoning. Verandert niets aan de live site. Geeft links naar de echte homepage waar alleen wie de link opent de nieuwe versie ziet.",
    inputSchema: { type: "object", properties: { naam: { type: "string", description: "Voornaam van wie de wijziging doet" }, inhoud: { type: "object", description: "De volledige inhoud, zie site_inhoud voor de opbouw" } }, required: ["naam", "inhoud"] },
    run: async (a, env) => {
      const naam = nameOf(a.naam);
      const v = validate(a.inhoud);
      if (!v.ok) return { ok: false, fouten: v.errors };
      const id = newId();
      await writeFile(env, `content/previews/${id}.json`, v.clean, `Voorvertoning ${id} (door ${naam})`);
      return { ok: true, voorvertoning_id: id, links: links(env, id), let_op: "De live site is niet veranderd. Sluit de voorvertoning met het gele knopje linksonder." };
    },
  },
  {
    name: "site_live_zetten",
    description: "Zet een voorvertoning live voor alle bezoekers. Alleen aanroepen nadat de gebruiker de voorvertoning heeft bekeken en uitdrukkelijk zegt dat het live mag.",
    inputSchema: { type: "object", properties: { naam: { type: "string", description: "Voornaam van wie de wijziging doet" }, voorvertoning_id: { type: "string" }, omschrijving: { type: "string", description: "Wat er verandert, in een korte zin" } }, required: ["naam", "voorvertoning_id", "omschrijving"] },
    run: async (a, env) => {
      const naam = nameOf(a.naam);
      const id = String(a.voorvertoning_id || "");
      if (!/^[a-z0-9]{10}$/.test(id)) throw new Error("voorvertoning_id is ongeldig");
      const what = String(a.omschrijving || "").trim().replace(/\s+/g, " ").slice(0, 120);
      if (what.length < 5) throw new Error("omschrijving: zeg in een korte zin wat er verandert");
      const p = await readFile(env, `content/previews/${id}.json`);
      if (!p) throw new Error("Deze voorvertoning bestaat niet. Maak een nieuwe.");
      const v = validate(p.data);
      if (!v.ok) return { ok: false, fouten: v.errors };
      const sha = await writeFile(env, LIVE, v.clean, `${what} (door ${naam})`);
      return { ok: true, commit: sha, let_op: "Live. Het kan tot een minuut duren voor bezoekers het zien." };
    },
  },
  {
    name: "site_upload_ticket",
    description: "Geeft een uploadadres om een afbeelding voor een banner online te zetten. Het adres werkt 20 minuten. Stuur het bestand er zelf heen met een POST (de afbeelding als body), of geef de gebruiker het adres: in de browser is het een pagina waar hij het bestand in sleept. Het antwoord van de upload bevat het adres van de afbeelding voor image.url.",
    inputSchema: { type: "object", properties: { naam: { type: "string", description: "Voornaam van wie de wijziging doet" }, onderwerp: { type: "string", description: "Waar de afbeelding over gaat, twee of drie woorden, bijvoorbeeld 'lentekleuren banner'" } }, required: ["naam", "onderwerp"] },
    run: async (a, env, origin) => {
      const naam = nameOf(a.naam);
      const slug = String(a.onderwerp || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
      if (slug.length < 3) throw new Error("onderwerp: zeg in twee of drie woorden waar de afbeelding over gaat");
      const url = `${origin}/upload/${await makeTicket(env, naam, slug)}`;
      return { upload_url: url, zelf_uploaden: `curl -sS -X POST --data-binary @BESTAND "${url}"`, formaat: "png, jpg of webp, hoogstens 2 MB. Volle banner: 1600 x 560 px. Foto in een standaardslide: 600 x 600 px.", geldig: "20 minuten" };
    },
  },
  {
    name: "site_afbeeldingen",
    description: "Toont de laatst geuploade afbeeldingen met hun adres, wanneer en door wie. Gebruik dit als de gebruiker zelf uploadde via de pagina en je het adres nog niet hebt.",
    inputSchema: { type: "object", properties: {} },
    run: async (a, env) => {
      const r = await gh(env, "GET", `/commits?sha=${BRANCH}&path=content/images&per_page=10`);
      if (r.status === 404 || r.status === 409) return [];
      if (!r.ok) throw new Error(`GitHub gaf fout ${r.status}`);
      return (r.json || []).map((c) => { const m = /^Afbeelding (\S+) \(door (.+)\)$/.exec(c.commit.message || ""); return m ? { url: imgUrl(env, c.sha, m[1]), wanneer: c.commit.author.date, door: m[2] } : null; }).filter(Boolean);
    },
  },
  {
    name: "site_wijzigingen",
    description: "Toont de laatste wijzigingen aan de live inhoud: wanneer, wat en door wie.",
    inputSchema: { type: "object", properties: { aantal: { type: "integer", description: "Hoeveel, standaard 10" } } },
    run: async (a, env) => {
      const n = Math.min(Math.max(Math.round(Number(a.aantal)) || 10, 1), 30);
      const r = await gh(env, "GET", `/commits?sha=${BRANCH}&path=${LIVE}&per_page=${n}`);
      if (r.status === 404 || r.status === 409) return [];
      if (!r.ok) throw new Error(`GitHub gaf fout ${r.status}`);
      return (r.json || []).map((c) => ({ commit: c.sha.slice(0, 10), wanneer: c.commit.author.date, wat: c.commit.message }));
    },
  },
  {
    name: "site_terugzetten",
    description: "Zet de live inhoud terug naar hoe ze was bij een eerdere wijziging. Gebruik de commit uit site_wijzigingen. Alleen op uitdrukkelijke vraag van de gebruiker.",
    inputSchema: { type: "object", properties: { naam: { type: "string" }, commit: { type: "string", description: "De commit uit site_wijzigingen" } }, required: ["naam", "commit"] },
    run: async (a, env) => {
      const naam = nameOf(a.naam);
      const sha = String(a.commit || "");
      if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error("commit is ongeldig");
      const old = await readFile(env, LIVE, sha);
      if (!old) throw new Error("Bij die commit bestond er nog geen inhoud");
      const v = validate(old.data);
      if (!v.ok) return { ok: false, fouten: v.errors };
      const done = await writeFile(env, LIVE, v.clean, `Teruggezet naar ${sha.slice(0, 10)} (door ${naam})`);
      return { ok: true, commit: done };
    },
  },
];

// ------------------------------------------------------------------ HTTP
function same(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; }
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };

async function handle(msg, env, origin) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  if (id === undefined || id === null) return null;
  if (method === "initialize")
    return ok({ protocolVersion: (params && params.protocolVersion) || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "stx-site", version: "1.0.0" },
      instructions: "Homepage-banner en footermelding van sempertexeurope.com. Altijd eerst een voorvertoning, pas live zetten na akkoord van de gebruiker." });
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === (params && params.name));
    if (!tool) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Onbekende tool" } };
    try { return ok({ content: [{ type: "text", text: JSON.stringify(await tool.run((params && params.arguments) || {}, env, origin)) }] }); }
    catch (e) { return ok({ content: [{ type: "text", text: String((e && e.message) || e) }], isError: true }); }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "Methode niet ondersteund" } };
}

export default {
  validate,
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/content") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: CORS });
      const pid = url.searchParams.get("preview");
      try {
        if (pid) {
          if (!/^[a-z0-9]{10}$/.test(pid)) return Response.json(null, { status: 404, headers: CORS });
          const p = await readFile(env, `content/previews/${pid}.json`);
          return Response.json(p ? p.data : null, { status: p ? 200 : 404, headers: { ...CORS, "Cache-Control": "no-store" } });
        }
        const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
        const key = new Request(url.origin + "/content");
        const hit = cache ? await cache.match(key) : null;
        if (hit) return hit;
        const f = await readFile(env, LIVE);
        const res = Response.json(f ? f.data : EMPTY, { headers: { ...CORS, "Cache-Control": "public, max-age=60" } });
        if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch (e) {
        return Response.json(null, { status: 502, headers: { ...CORS, "Cache-Control": "no-store" } });
      }
    }

    const up = url.pathname.match(/^\/upload\/([^/]+)$/);
    if (up) {
      const t = await readTicket(env, up[1]);
      if (request.method === "GET") return new Response(t ? UPLOAD_PAGE : "Dit uploadadres is verlopen. Vraag Claude om een nieuw.", { status: t ? 200 : 410, headers: { "Content-Type": t ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      if (!t) return Response.json({ ok: false, fout: "Dit uploadadres is verlopen. Vraag een nieuw met site_upload_ticket." }, { status: 410 });
      try {
        if (Number(request.headers.get("content-length") || 0) > MAX_IMG) throw new Error("De afbeelding is groter dan 2 MB. Bewaar ze kleiner (jpg of webp) en probeer opnieuw.");
        return Response.json(await storeImage(env, t, new Uint8Array(await request.arrayBuffer())));
      } catch (e) { return Response.json({ ok: false, fout: String((e && e.message) || e) }, { status: 400 }); }
    }

    const m = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
    if (!m || !env.CONNECTOR_TOKEN || !same(m[1], env.CONNECTOR_TOKEN)) return new Response("Not found", { status: 404 });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
    let body;
    try { body = await request.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Ongeldige JSON" } }, { status: 400 }); }
    const many = Array.isArray(body);
    const out = (await Promise.all((many ? body : [body]).map((x) => handle(x, env, url.origin)))).filter(Boolean);
    if (!out.length) return new Response(null, { status: 202 });
    return Response.json(many ? out : out[0]);
  },
};
