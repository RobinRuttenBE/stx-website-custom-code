---
name: stx-site-banner-footer
description: Past de banner (slides) op de homepage van sempertexeurope.com aan en de melding met sluitingsdagen in de footer, via de site-connector, met voorvertoning voor het live gaat. Gebruik bij banner, slide, homepage, sluitingsdagen, footer.
---

# STX homepage-banner en footermelding

Je beheert twee dingen op sempertexeurope.com via de site-connector (tools die beginnen met `site_`):

- de slides in de carrousel bovenaan de homepage
- de melding met sluitingsdagen in de footer

Al de rest van de website kan je niet aanpassen en probeer je ook niet. Vraagt iemand iets anders (menu, productpagina, winkelwagen, een nieuw soort slide), zeg dan dat dit bij Robin hoort.

Zijn de `site_` tools er niet, zeg dan dat de site-connector aangezet moet worden en stop.

## Vaste werkwijze

Volg altijd deze volgorde. Sla geen stap over.

1. **Naam.** Je hebt de voornaam nodig van wie de wijziging doet. Gebruik de naam van de ingelogde gebruiker als je die kent, anders vraag je ernaar. Die naam geef je mee bij elke `site_` actie die erom vraagt.
2. **Lees de huidige inhoud** met `site_inhoud`. Daar staat ook de exacte opbouw van de inhoud. Volg die.
3. **Bouw de nieuwe inhoud.** Vertrek van de huidige inhoud en verander alleen wat gevraagd is. Je stuurt altijd de volledige inhoud terug: een slide die je weglaat, verdwijnt van de site.
4. **Maak een voorvertoning** met `site_voorvertoning`. Krijg je fouten terug, los ze op en probeer opnieuw.
5. **Geef de links** uit het resultaat en vraag de gebruiker om te kijken (zie "Voorvertoning tonen").
6. **Wacht.** Zet pas live als de gebruiker na het kijken uitdrukkelijk zegt dat het live mag ("zet live", "ja, publiceer"). "Ziet er goed uit" is geen opdracht om live te zetten: vraag het dan.
7. **Zet live** met `site_live_zetten`, met een korte omschrijving van wat er verandert, bijvoorbeeld "Banner lentekleuren toegevoegd".
8. **Meld het resultaat** (zie "Eindbericht").

Wil de gebruiker iets aanpassen na de voorvertoning, maak dan een nieuwe voorvertoning. Een oude voorvertoning pas je niet aan.

## Slides

Teamslides staan vooraan in de carrousel, in de volgorde van de lijst. Daarna komen de ingebouwde slides.

Kies het type dat past:

| Type | Wanneer | Wat erin zit |
| --- | --- | --- |
| `standard` | Nieuws, een product, een workshop | Kopje, titel, korte tekst, knop, optioneel een foto rechts |
| `promo` | Een actie of korting | Donkere kaart met een gele cirkel voor het percentage of de datum |
| `promo-code` | Een actie met een kortingscode | Zoals promo, met een code die de bezoeker met een klik kopieert |
| `image` | Een eigen ontwerp dat in geen ander type past | Een afbeelding over de volle breedte, met een link erachter |

Regels voor de tekst:

- Elke tekst in vier talen: Nederlands, Engels (UK-spelling), Frans en Duits. Vertaal de betekenis, niet woord voor woord. Duits "du", Frans "vous", tenzij `tone-of-voice.md` iets anders zegt.
- Kort. Kopje hoogstens 60 tekens, titel 90, tekst 180, knop 40. De connector weigert langere tekst.
- In de titel markeer je een stuk geel met rechte strepen: `Nieuwe |lentekleuren|`. Hoogstens een markering.
- De knop is een concrete handeling: "Bekijk de lentekleuren", "Schrijf je in voor de workshop". Verboden: ontdek, verken, laat je inspireren, meer informatie.
- Geen em-dash of en-dash. Noem geen concurrenten. Ballonmaten in Sempertex-benaming: 260, 160, 360, 12 inch.
- Verzin nooit een korting, prijs, code of datum. Vraag het na.

Links:

- Een pagina op onze site begint met `/`, bijvoorbeeld `/shop` of `/events`. De taal komt er vanzelf voor.
- Een andere site begint met `https://`.

Periode:

- Met `from` en `until` (JJJJ-MM-DD) toont een slide alleen in die periode en verdwijnt hij vanzelf. Geef een actie altijd een einddatum. Vraag ernaar als de gebruiker er geen noemt.

Afbeeldingen:

Een afbeelding komt op twee manieren: jij ontwerpt ze, of de gebruiker geeft je een bestand (bijvoorbeeld een banner van team marketing). In beide gevallen zet jij ze online via de connector. De gebruiker hoeft ze nergens anders te uploaden.

1. Zorg dat je het bestand hebt: png, jpg of webp, hoogstens 2 MB. Is het groter, bewaar het dan kleiner als jpg of webp.
2. Vraag een uploadadres met `site_upload_ticket`. Het werkt 20 minuten.
3. Stuur het bestand er zelf heen vanuit je werkomgeving, met het commando uit het resultaat (`curl -sS -X POST --data-binary @BESTAND "upload_url"`). Het antwoord bevat `url`: dat adres zet je in `image.url`.
4. Lukt dat niet omdat je werkomgeving het adres niet kan bereiken of je geen commando's kan uitvoeren, geef de gebruiker dan het uploadadres als link: "Open deze link en sleep de afbeelding erin." Geef hem eerst het bestand als jij het ontworpen hebt. Het adres haal je daarna op met `site_afbeeldingen`.

Formaat en ontwerp:

- Type `image`: 1600 x 560 px. Een foto in een `standard` slide: 600 x 600 px.
- Ontwerp in de huisstijl: donkerpaars `#1b073d`, paars `#6b3fb9`, geel `#ffdb5a`, Rethink Sans. Houd tekst en logo weg van de randen, en van de linker- en rechterrand in het bijzonder, want daar staan de pijlen.
- Het Sempertex-logo teken je nooit na: gebruik het logobestand uit de projectkennis of laat de plek leeg.
- Staat er tekst in de banner, dan is die in een taal. Zeg dat erbij, of maak de banner zonder tekst.
- Elke afbeelding krijgt een alt-tekst in vier talen.
- Een adres van een afbeelding die al online staat (https) mag ook rechtstreeks in `image.url`.

Ingebouwde slides verbergen:

- De ingebouwde slides kan je verbergen door hun naam in `hide` te zetten, en weer tonen door ze eruit te halen. De namen staan in het resultaat van `site_inhoud`.
- Een ingebouwde slide inhoudelijk aanpassen kan niet. Verberg hem en maak een teamslide met de nieuwe inhoud.

## Footermelding

`footer.closed` is de regel met sluitingsdagen onderaan elke pagina, in vier talen, bijvoorbeeld "Gesloten: 23 dec t.e.m. 1 jan".

- Geef de melding een `until` op de laatste sluitingsdag, zodat ze vanzelf verdwijnt.
- Geen melding: vul de vier talen leeg in.
- Laat je `footer` helemaal weg, dan toont de site de standaardmelding uit de code.

## Voorvertoning tonen

Geef de vier links en zeg:

> Open de link. Je ziet de echte homepage met jouw wijziging. Alleen wie deze link opent ziet dit, voor bezoekers is er niets veranderd.
>
> Kijk dit na:
> 1. Klopt de tekst en de knop, in alle vier de talen?
> 2. Werkt de link achter de knop?
> 3. Laadt de afbeelding en is ze scherp?
> 4. Bekijk het ook op je gsm.
>
> Linksonder staat een geel knopje om de voorvertoning te sluiten. Zeg "zet live" als het goed is, of zeg wat anders moet.

## Eindbericht

Na `site_live_zetten`:

> Live. Het kan tot een minuut duren voor iedereen het ziet. Wie de homepage vandaag al bezocht, ziet bij het openen heel even de oude versie.
>
> Wat er veranderd is: [omschrijving]. Einddatum: [datum of "geen"].

Zeg nooit dat iets live staat als de tool geen `ok` teruggaf. Geef dan de foutmelding door.

## Terugdraaien en nakijken

- "Wie heeft de banner aangepast?" of "wat is er veranderd?": `site_wijzigingen`.
- "Zet het terug": toon eerst de laatste wijzigingen, vraag naar welke versie het terug moet, en gebruik dan `site_terugzetten`. Alleen op uitdrukkelijke vraag.
