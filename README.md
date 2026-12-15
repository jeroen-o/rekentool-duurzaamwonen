# Rekentool duurzaam wonen

Standalone rekentool (één HTML-bestand, geen build-step) die per verduurzamingsmaatregel een indicatie geeft van investering, ISDE-subsidie, energiebesparing, maandlasten (hypotheek/krediet + Nationaal Warmtefonds), indicatief energielabel en woningwaarde. Huisstijl: in de stijl van PandWise (kleuren en lettertypen; geen naam of logo).

## Adres opzoeken

Na invoer van postcode + huisnummer (+ toevoeging) haalt de browser zelf open data op; er wordt niets opgeslagen en er is geen API-sleutel nodig:

| Gegeven | Bron |
|---|---|
| Adres, coördinaat | PDOK Locatieserver |
| Woonoppervlakte, gebruiksdoel, gekoppeld pand | BAG (OGC API, PDOK) |
| Bouwjaar, aantal adressen in pand, buurpanden → woningtype | BAG WFS (PDOK) |
| Oppervlakte dak (schuin/plat), buitengevel, grondvlak | 3D BAG (TU Delft) |
| Gemiddelde WOZ-waarde buurt | CBS via PDOK |
| Prijsindex bestaande koopwoningen | CBS OData (85773NED) |

Afgeleid: woningtype (0 aangrenzende panden = vrijstaand, 1 = hoek/2-onder-1-kap, 2+ = tussen, 3+ adressen = appartement), m² per maatregel (glas ≈ 18% van de gevel, spouw = gevel − glas, kruipruimte = grondvlak, dak = schuin dakvlak) en een indicatief label op basis van bouwjaar.

### Woningwaarde (schatting)

Gemiddelde WOZ-waarde van de buurt (CBS Kerncijfers wijken en buurten via PDOK; terugval op wijk of gemeente) × CBS-prijsindex bestaande koopwoningen van WOZ-peildatum tot de laatste maand × correctie voor woonoppervlakte t.o.v. de mediaan van de woningen in de omgeving (BAG; elasticiteit 0,7, begrensd tussen 0,6 en 1,6). Getoond met een bandbreedte van ±15%. Rekenkundige indicatie, geen taxatie. Wordt niet ingevuld als de gebruiker de waarde zelf heeft aangepast.

### Verbruik

Keuzelijst aantal bewoners (1 t/m 6+); zolang het verbruik niet handmatig is ingevuld, wordt het gemiddelde verbruik (Gaslicht.com, 2023) ingevuld.

Niet automatisch op te halen vanuit de browser (geen open API met CORS): **energielabel** (EP-Online vereist een API-sleutel) en **WOZ-waarde**. Hiervoor staan links in de tool.

Externe verzoeken: alleen de bovenstaande bronnen plus Google Fonts.

Openen: `index.html` in de browser, of embedden in Google Sites (printen gaat via `window.open()`, geen localStorage).

## API

In de map `api/` staat een eigen API met dezelfde woninggegevens en hetzelfde rekenmodel als de rekentool. Hij heeft geen afhankelijkheden en geen API-sleutels nodig.

| Endpoint | Wat |
|---|---|
| `GET /v1/woning?postcode=&huisnummer=&toevoeging=` | Adres, BAG, woningtype, m² per maatregel (3D BAG), label-indicatie, geschatte woningwaarde |
| `GET /v1/berekening?postcode=&huisnummer=&…` | Woninggegevens + volledige berekening; elke parameter overschrijft de opgehaalde waarde |
| `POST /v1/berekening` | Berekening met eigen JSON-invoer (adres optioneel) |
| `GET /v1/uitgangspunten` | Prijzen, subsidies, standaardwaarden |

- **Handleiding voor gebruikers:** `api-handleiding.html` (op GitHub Pages: `https://jeroen-o.github.io/rekentool-duurzaamwonen/api-handleiding.html`). Vul daar bovenaan het adres in waarop de API draait.
- **Hosten:** standaard `fetch`-handler (`api/src/worker.js`). Cloudflare Workers: `cd api && npx wrangler deploy`. Node 18+: `node api/dev-server.mjs` (poort via `PORT`). Werkt ook op Deno/Bun.
- **Testen:** `cd api && npm test` (`OFFLINE=1` slaat de tests met externe bronnen over).
- Het rekenmodel staat in `api/src/rekenmodel.js`. Pas je prijzen of subsidies aan in `index.html`, pas ze dan ook daar aan.

## Financiering

Rente hypotheek/krediet standaard 5%, aflosvorm annuïtair (keuze: annuïtair, lineair, aflossingsvrij), looptijd 5–30 jaar (standaard 30). Bij lineair toont de tool de maandlast van de eerste maand.

## Warmtefonds

Energiebespaarlening volgens warmtefonds.nl (rentetabel 27-11-2026): € 1.000 – € 29.000; looptijd 7, 10, 15 of 20 jaar (20 jaar alleen boven € 15.000); effectieve rente 4,32% (7/10 jaar), 4,68% (15 jaar), 4,77% (20 jaar); 0% bij een verzamelinkomen onder € 60.000 (keuze in de tool, standaard niet). Rente is aanpasbaar voor gemeentelijke rentekorting.

## Terugleververgoeding

Verplicht veld per klant zodra zonnepanelen aan staan (geen open bron voor een gemiddelde). Zonder waarde toont de rekentool geen uitkomst en is printen uitgeschakeld; de API geeft `400 terugleververgoeding_verplicht`. `0` is toegestaan.

## Energietarieven

Stroom- en gasprijs komen uit [CBS – Gemiddelde energietarieven voor consumenten (85592NED)](https://www.cbs.nl/nl-nl/cijfers/detail/85592NED): variabel leveringstarief + energiebelasting, incl. btw, laatst gepubliceerde maand. De rekentool haalt ze bij het openen op (handmatig ingevulde tarieven blijven staan); de API gebruikt ze als `prijs_stroom`/`prijs_gas` ontbreken. Valt CBS weg, dan gelden de standaardwaarden van november 2026 (€ 0,2809 per kWh, € 1,4729 per m³).

## Bron

Omgezet vanuit de Excel *Rekentool duurzaam maatregelen Particulieren (V extern)*. Uitkomsten zijn gecontroleerd tegen de Excel: investering, subsidie en financieringslast komen overeen (afrondingsverschil < € 1).

- Inkoopprijzen, marges en provisies uit de Excel staan **niet** in de code; alleen de daaruit afgeleide consumentenprijzen incl. btw (blok `CFG` bovenin het script).
- Er staan geen klantgegevens in de code.

## Bewuste afwijkingen t.o.v. de Excel

1. **Stroomverbruik warmtepomp** wordt van de besparing afgetrokken (gasbesparing × 9,6 kWh/m³ ÷ COP 4,5). De Excel noemde dit alleen als "let op".
2. **Volgorde besparing**: eerst isolatie, dan warmtepomp op de resterende warmtevraag. De totale gasbesparing is gelijk aan de Excel; alleen de toerekening per maatregel verschilt.
3. **Zonnepanelen**: standaard berekend zónder salderingsregeling (stopt 1-1-2027): instelbaar % direct eigen verbruik tegen stroomprijs, rest tegen terugleververgoeding. Saldering is aan te zetten.
4. **Huidige energiekosten** op basis van totaal gasverbruik (Excel: excl. warm water).
5. **Warmtepomp-vermogen** kiesbaar (6/9/12 kW, of automatisch advies); boven 12 kW: "op aanvraag".
6. **Subsidie** 50% bij één maatregel, volledig bij twee of meer (Excel: altijd volledig, met voetnoot).
7. Volledig elektrische warmtepomp en vloerisolatie (PIF) zijn als variant toegevoegd.

## Aandachtspunten (compliance)

- ISDE-bedragen zijn bijgewerkt naar 2026 (rvo.nl; warmtepomp € 1.025 + € 225/kW). Warmtefonds-voorwaarden zijn bijgewerkt naar de rentetabel van 27 november 2026 (warmtefonds.nl) en moeten periodiek worden gecontroleerd. Energietarieven worden automatisch bij CBS opgehaald.
- Energielabel en woningwaarde (waardestijging = 107% van de investering) zijn indicatief; disclaimers staan in de tool en in het rapport.
