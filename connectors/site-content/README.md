# Site-connector: banner en footermelding voor het team

Het team past via Claude de slides op de homepage en de melding met sluitingsdagen in de footer aan, zonder GitHub-account en zonder nieuwe commit in Odoo.

- `worker.js`: de connector, een Cloudflare Worker.
- `SKILL.md`: de skill voor het Claude-teamaccount.
- `../../tests/site-content/worker.test.mjs`: test tegen een nagebootste GitHub (`node tests/site-content/worker.test.mjs`).

## Hoe het werkt

- De inhoud staat als JSON op de branch `site-content`: `content/site-content.json` (live) en `content/previews/<id>.json` (voorvertoningen). De connector maakt die branch zelf aan bij de eerste voorvertoning.
- `sections/home-band-v1.html` en `sections/footer-v1.html` halen de live inhoud op bij de connector (`/content`). Lukt dat niet, dan tonen ze wat in de code staat.
- Voorvertoning: `#stxpreview-<id>` achter de URL van de homepage. Sluiten met het gele knopje of `#stxpreview-uit`.
- Elke wijziging is een commit op `site-content`, met de naam van wie ze deed.
- Afbeeldingen: `site_upload_ticket` geeft een uploadadres dat 20 minuten werkt. Claude stuurt het bestand er zelf heen, of de gebruiker sleept het in de pagina op dat adres. De afbeelding komt in `content/images/` en wordt geladen via jsDelivr, vastgepind op de commit van de upload. Wil je dat Claude zelf uploadt vanuit een chat, zet dan het Worker-adres bij de toegestane domeinen in de netwerkinstellingen van het Claude-teamaccount.

## Installeren

1. Zet de commit van deze wijziging in Odoo voor `home-band-v1.html` en `footer-v1.html`.
2. Maak een fine-grained GitHub token: alleen deze repo, Contents: Read and write.
3. Maak in Cloudflare een Worker met de naam `stx-site` en plak `worker.js` erin.
4. Voeg de secrets `GH_TOKEN` en `CONNECTOR_TOKEN` toe.
5. Controleer `https://stx-site.<subdomein>.workers.dev/content`: je ziet `{"version":1,"slides":[],"hide":[],"footer":{}}`.
6. Voeg in Claude de custom connector toe: `https://stx-site.<subdomein>.workers.dev/mcp/<CONNECTOR_TOKEN>`.

Het adres van de Worker staat in beide sectiebestanden als `https://stx-site.hello2-fae.workers.dev/content`. Krijgt de Worker een ander adres, pas het daar aan (of zet `window.STX_SITE_CONTENT_URL` voor de secties laden).

## Grenzen

- De connector schrijft alleen `content/site-content.json`, `content/previews/*.json` en `content/images/*` (png, jpg, webp, hoogstens 2 MB) op de branch `site-content`.
- De code van de site staat op `main` en is in Odoo vastgepind op een commit. Wat op `site-content` staat, kan die code niet veranderen.
- Tekst uit de inhoud wordt op de site als tekst getoond, nooit als HTML.
- Een nieuw soort slide vraagt een wijziging in `home-band-v1.html` en `validate()` in `worker.js`.
