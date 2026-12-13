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

- ISDE-bedragen, energietarieven (nov 2023) en Warmtefonds-voorwaarden (0%, max € 27.000, 240 mnd) komen uit de Excel en moeten periodiek worden geactualiseerd.
- Energielabel en woningwaarde (waardestijging = 107% van de investering) zijn indicatief; disclaimers staan in de tool en in het rapport.
