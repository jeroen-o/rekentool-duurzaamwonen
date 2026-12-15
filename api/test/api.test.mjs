// Tests: rekenmodel (Excel-case) en endpoints. Draai met: npm test  (endpoints met adres vragen internet)
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { bereken } from "../src/rekenmodel.js";

const call = async (pad, init) => { const r = await worker.fetch(new Request("http://test" + pad, init)); return { status: r.status, body: await r.json() }; };
let ok = 0; const t = async (naam, fn) => { await fn(); ok++; console.log("✓", naam); };

const TV = { terugleververgoeding: 0.05 };
await t("terugleververgoeding verplicht bij zonnepanelen", async () => {
  assert.throws(() => bereken({}), e => e.code === "terugleververgoeding_verplicht");
  assert.ok(bereken({ maatregelen:{ zon:{ aan:false } } }).totalen);
  assert.equal(bereken({ instellingen:{ terugleververgoeding:0 } }).invoer.instellingen.terugleververgoeding, 0);
  const r = await call("/v1/berekening"); assert.equal(r.status, 400); assert.equal(r.body.fout.code, "terugleververgoeding_verplicht");
});
await t("Excel-case: investering, subsidie, maandlast", () => {
  const r = bereken({ woning:{type:"hoek",bouwjaar:1965,label:"E"}, verbruik:{bewoners:4,stroom_kwh:4566,gas_m3:3444,prijs_stroom:0.3949,prijs_gas:1.3872}, maatregelen:{wp:{vermogen:6}}, instellingen:{saldering:true, terugleververgoeding:0.0696}, financiering:{rente_pct:4, warmtefonds:{max:27000, rente_pct:0, looptijd_mnd:240}} });  // voorwaarden uit de Excel
  assert.equal(Math.round(r.totalen.investering), 37787);
  assert.equal(r.totalen.subsidie, 6133); // Excel 6204 met ISDE 2023; 2026: glas € 50/m², warmtepomp 6 kW € 2.375
  assert.equal(r.totalen.maandlast_financiering, 164);
  assert.equal(r.totalen.besparing_per_maand, 431.87);
  assert.equal(r.energielabel.indicatie_na, "A");
});
if (process.env.OFFLINE !== "1") await t("energietarieven CBS (online)", async () => {
  const r = await call("/v1/berekening?terugleververgoeding=0.05");
  const tf = r.body.berekening.energie.tarieven;
  assert.ok(/^CBS /.test(tf.gebruikt)); assert.ok(tf.stroom_per_kwh > 0.1 && tf.gas_per_m3 > 0.5);
  assert.equal(r.body.berekening.invoer.verbruik.prijs_gas, tf.gas_per_m3);
  const e = await call("/v1/berekening?prijs_stroom=0.3&prijs_gas=1.2&terugleververgoeding=0.05");
  assert.equal(e.body.berekening.energie.tarieven.gebruikt, "eigen invoer"); assert.equal(e.body.berekening.invoer.verbruik.prijs_gas, 1.2);
});
await t("aflosvormen en ISDE-maximum glas", () => {
  const a = bereken({instellingen:TV}).financiering.hypotheek_of_krediet, l = bereken({instellingen:TV, financiering:{aflosvorm:"lineair"}}).financiering.hypotheek_of_krediet, v = bereken({instellingen:TV, financiering:{aflosvorm:"aflossingsvrij"}}).financiering.hypotheek_of_krediet;
  assert.equal(a.rente_pct, 5); assert.equal(a.aflosvorm, "annuitair"); assert.ok(l.maandlast > a.maandlast && a.maandlast > v.maandlast);
  assert.equal(v.maandlast, Math.round(a.bedrag*0.05/12*100)/100);
  const g = bereken({instellingen:TV, maatregelen:{glasLeef:{m2:30},glasSlaap:{m2:30}}}).maatregelen.filter(m => m.id.startsWith("glas"));
  assert.deepEqual(g.map(m => m.subsidie), [1125, 1125]);
});
await t("Warmtefonds 2026", () => {
  const w = f => bereken({ instellingen:TV, financiering:f }).financiering.warmtefonds;
  const s = w({}); assert.equal(s.bedrag, 29000); assert.equal(s.rente_pct, 4.77); assert.equal(s.maandlast, 186.12); // voorbeeld warmtefonds.nl: € 186,14
  assert.equal(w({ warmtefonds:{ inkomen_onder_60000:true } }).rente_pct, 0);
  assert.equal(w({ warmtefonds:{ looptijd_mnd:120 } }).rente_pct, 4.32);
  const k = bereken({ instellingen:TV, maatregelen:{ wp:{aan:false}, zon:{aan:false}, glasLeef:{aan:false}, glasSlaap:{aan:false} } }).financiering.warmtefonds;
  assert.equal(k.looptijd_mnd, 180); assert.ok(k.meldingen.length);
});
await t("index", async () => { const r = await call("/"); assert.equal(r.status, 200); assert.ok(r.body.endpoints); });
await t("uitgangspunten", async () => { const r = await call("/v1/uitgangspunten"); assert.equal(r.status, 200); assert.ok(r.body.prijzen_incl_btw.isolatie.glas); });
await t("ongeldige postcode → 400", async () => { const r = await call("/v1/woning?postcode=12&huisnummer=1"); assert.equal(r.status, 400); assert.equal(r.body.fout.code, "ongeldige_postcode"); });
await t("onbekend endpoint → 404", async () => { const r = await call("/v2/x"); assert.equal(r.status, 404); });
await t("POST berekening zonder adres", async () => {
  const r = await call("/v1/berekening", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ verbruik:{ bewoners:2 }, maatregelen:{ zon:{ aan:false } } }) });
  assert.equal(r.status, 200); assert.equal(r.body.woning, null); assert.ok(!r.body.berekening.maatregelen.some(m => m.id === "zon"));
});
await t("ongeldige JSON → 400", async () => { const r = await call("/v1/berekening", { method:"POST", body:"{x" }); assert.equal(r.status, 400); });
if (process.env.OFFLINE !== "1") {
  await t("woning Kadaster Apeldoorn (online)", async () => {
    const r = await call("/v1/woning?postcode=7311KZ&huisnummer=110");
    assert.equal(r.status, 200); assert.equal(r.body.woning.gebruiksdoel, "kantoorfunctie"); assert.ok(r.body.adres.bag_ids.pand);
  });
  await t("meerdere toevoegingen → 409 met keuzes (online)", async () => {
    const r = await call("/v1/woning?postcode=7316MA&huisnummer=21");
    assert.equal(r.status, 409); assert.ok(r.body.fout.keuzes.length > 1);
  });
  await t("GET berekening met adres (online)", async () => {
    const r = await call("/v1/berekening?postcode=7322HS&huisnummer=62&bewoners=3&gas=1800&zon=nee");
    assert.equal(r.status, 200); assert.equal(r.body.woning.woning.woningtype.code, "vrijstaand");
    assert.equal(r.body.berekening.invoer.verbruik.gas_m3, 1800);
    assert.ok(r.body.berekening.totalen.investering > 0); assert.ok(r.body.woning.woningwaarde.schatting > 0);
  });
}
console.log(`\n${ok} tests geslaagd`);
