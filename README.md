# Rekentool duurzaam wonen

Standalone rekentool (één HTML-bestand, geen build-step, geen externe API's) die per verduurzamingsmaatregel een indicatie geeft van investering, ISDE-subsidie, energiebesparing, maandlasten (hypotheek/krediet + Nationaal Warmtefonds), indicatief energielabel en woningwaarde. Huisstijl: Positief Wonen.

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
