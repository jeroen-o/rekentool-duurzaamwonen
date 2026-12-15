/* API rekentool duurzaam wonen.
   Standaard fetch-handler: draait op Cloudflare Workers, Deno Deploy, Bun en Node (zie dev-server.mjs). */
import { CFG, STANDAARD, bereken } from "./rekenmodel.js";
import { woningGegevens, energieTarieven, ApiFout } from "./woning.js";

const VERSIE = "1.4.0";
const DISCLAIMER = "Indicatie, geen offerte, advies of taxatie. Prijzen, subsidies (ISDE), besparingen, energielabel en woningwaarde zijn schattingen op basis van gemiddelden en open data. Aan deze uitkomsten kunnen geen rechten worden ontleend.";
const BRONNEN = [
  "Kadaster – BAG, via PDOK (CC0)",
  "PDOK Locatieserver (CC0)",
  "© 3DBAG by tudelft3d and 3DGI (CC BY 4.0)",
  "CBS – Kerncijfers wijken en buurten, Prijsindex bestaande koopwoningen en Gemiddelde energietarieven voor consumenten (CC BY 4.0)"
];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function json(data, status = 200, extra = {}){
  return new Response(JSON.stringify(data, null, 2), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": status===200 ? "public, max-age=3600" : "no-store", ...CORS, ...extra }
  });
}
/** Vult ontbrekende energietarieven aan met de actuele CBS-tarieven; valt terug op de standaardwaarden. */
async function metTarieven(invoer){
  let tarieven = null;
  try { tarieven = await energieTarieven(); } catch (e) { /* standaardwaarden */ }
  const v = { ...(invoer.verbruik || {}) };
  const eigenS = v.prijs_stroom !== undefined && v.prijs_stroom !== null, eigenG = v.prijs_gas !== undefined && v.prijs_gas !== null;
  if (tarieven) { if (!eigenS) v.prijs_stroom = tarieven.stroom_per_kwh; if (!eigenG) v.prijs_gas = tarieven.gas_per_m3; }
  const bron = eigenS && eigenG ? "eigen invoer" : tarieven ? `CBS ${tarieven.maand}` : "standaardwaarden (CBS niet bereikbaar)";
  return { invoer: { ...invoer, verbruik: v }, energietarieven: { ...(tarieven || {}), gebruikt: bron } };
}
async function antwoordBerekening(w, invoer){
  const t = await metTarieven(invoer);
  const b = bereken(t.invoer);
  b.energie = { ...b.energie, tarieven: t.energietarieven };
  return json({ woning: w, berekening: b, disclaimer: DISCLAIMER, bronnen: BRONNEN });
}
function fout(e){
  if (e instanceof ApiFout) return json({ fout: { code: e.code, melding: e.message, ...(e.extra || {}) } }, e.status);
  if (e && e.status === 400 && e.code) return json({ fout: { code: e.code, melding: e.message } }, 400);
  return json({ fout: { code: "interne_fout", melding: "Er ging iets mis bij het ophalen of berekenen." } }, 500);
}
const getal = v => (v === null || v === undefined || v === "") ? undefined : Number(String(v).replace(",", "."));
const bool = v => v === undefined || v === null || v === "" ? undefined : /^(1|true|ja|aan)$/i.test(String(v));

/** Querystring → invoer voor bereken(); onbekende of lege velden worden genegeerd. */
function invoerUitQuery(q){
  const mt = {};
  for (const k of ["glasLeef","glasSlaap","dak","spouw","kruip","wp","zon"]) {
    const a = bool(q.get(k)), m = getal(q.get(k + "_m2"));
    if (a !== undefined || m !== undefined) mt[k] = { ...(a!==undefined?{aan:a}:{}), ...(m!==undefined?{m2:m}:{}) };
  }
  if (q.get("kruip_uitvoering")) mt.kruip = { ...(mt.kruip||{}), uitvoering: q.get("kruip_uitvoering") };
  if (q.get("wp_type")) mt.wp = { ...(mt.wp||{}), type: q.get("wp_type") };
  if (q.get("wp_vermogen")) mt.wp = { ...(mt.wp||{}), vermogen: q.get("wp_vermogen")==="auto" ? "auto" : getal(q.get("wp_vermogen")) };
  if (q.get("zon_aantal")) mt.zon = { ...(mt.zon||{}), aantal: getal(q.get("zon_aantal")) };
  if (q.get("zon_omvormer")) mt.zon = { ...(mt.zon||{}), omvormer: q.get("zon_omvormer") };
  return {
    woning: { type: q.get("type") || undefined, bouwjaar: getal(q.get("bouwjaar")), label: q.get("label") || undefined, waarde: getal(q.get("waarde")) },
    verbruik: { bewoners: getal(q.get("bewoners")), stroom_kwh: getal(q.get("stroom")), gas_m3: getal(q.get("gas")), prijs_stroom: getal(q.get("prijs_stroom")), prijs_gas: getal(q.get("prijs_gas")) },
    maatregelen: mt,
    financiering: {
      rente_pct: getal(q.get("rente")), looptijd_mnd: getal(q.get("looptijd")), aflosvorm: q.get("aflosvorm") || undefined, subsidie_aftrekken: bool(q.get("subsidie_aftrekken")),
      warmtefonds: { aan: bool(q.get("warmtefonds")), inkomen_onder_60000: q.get("warmtefonds_inkomen") ? q.get("warmtefonds_inkomen") === "laag" : undefined, max: getal(q.get("warmtefonds_max")), rente_pct: getal(q.get("warmtefonds_rente")), looptijd_mnd: getal(q.get("warmtefonds_looptijd")) }
    },
    instellingen: { saldering: bool(q.get("saldering")), eigen_verbruik_pct: getal(q.get("eigen_verbruik")), terugleververgoeding: getal(q.get("terugleververgoeding")) }
  };
}

/** Woninggegevens → invoer voor de berekening (gebruiker kan alles overschrijven). */
function invoerUitWoning(w, eigen){
  const m2 = w.oppervlakten_maatregelen;
  const basis = {
    woning: { type: w.woning.rekentype, bouwjaar: w.woning.bouwjaar || undefined, label: w.energielabel.indicatie || undefined, waarde: w.woningwaarde ? w.woningwaarde.schatting : undefined },
    maatregelen: {}
  };
  for (const k of ["glasLeef","glasSlaap","dak","spouw","kruip"]) {
    basis.maatregelen[k] = { m2: m2[k] };
    if (w.woning.bouwjaar) basis.maatregelen[k].aan = w.aanwezigheid[k] !== "waarschijnlijk aanwezig";
  }
  return diepSamenvoegen(basis, eigen);
}
function diepSamenvoegen(a, b){
  const o = { ...a };
  for (const k in (b || {})) {
    if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k])) o[k] = diepSamenvoegen(a[k] || {}, b[k]);
    else if (b[k] !== undefined) o[k] = b[k];
  }
  return o;
}

async function leesBody(request){
  try { return await request.json(); }
  catch (e) { throw new ApiFout(400, "ongeldige_json", "De body is geen geldige JSON."); }
}

export default {
  async fetch(request){
    const url = new URL(request.url);
    const pad = url.pathname.replace(/\/+$/, "") || "/";
    const q = url.searchParams;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    try {
      if (pad === "/" || pad === "/v1") {
        return json({
          naam: "API rekentool duurzaam wonen", versie: VERSIE,
          endpoints: {
            "GET /v1/woning?postcode=&huisnummer=&toevoeging=": "Alle woninggegevens bij een adres",
            "GET /v1/berekening?postcode=&huisnummer=&…": "Woninggegevens + volledige berekening in één aanroep",
            "POST /v1/berekening": "Berekening met eigen invoer (JSON), optioneel met adres",
            "GET /v1/uitgangspunten": "Prijzen, subsidies, besparingspercentages en standaardwaarden"
          },
          disclaimer: DISCLAIMER, bronnen: BRONNEN
        });
      }

      if (pad === "/v1/uitgangspunten" && request.method === "GET") {
        let tarieven = null; try { tarieven = await energieTarieven(); } catch (e) { /* niet bereikbaar */ }
        return json({ versie: VERSIE, energietarieven: tarieven, prijzen_incl_btw: { isolatie: CFG.prijs, warmtepomp: CFG.wpPrijs, zonnepanelen_string: CFG.zonString, zonnepanelen_micro: CFG.zonMicro },
          subsidie_isde: { isolatie_per_m2_bij_2_of_meer_maatregelen: CFG.isde, warmtepomp_per_kw: CFG.wpSubsidie, regel: "ISDE 2026 (rvo.nl). Bedragen per m² gelden bij 2 of meer maatregelen (isolatie + isolatie of isolatie + warmtepomp, binnen 24 maanden); bij 1 maatregel 50%. Warmtepomp: € 1.025 + € 225 per kW, zonder A+++-bonus." },
          warmtefonds: CFG.warmtefonds,
          besparing_gas: CFG.besparing, standaard_m2_per_woningtype: CFG.m2, gemiddeld_verbruik_per_bewoners: CFG.gemiddeld,
          standaardinvoer: STANDAARD, disclaimer: DISCLAIMER });
      }

      if (pad === "/v1/woning" && request.method === "GET") {
        const w = await woningGegevens(q.get("postcode"), q.get("huisnummer"), q.get("toevoeging"), { waarde: bool(q.get("waarde")) !== false });
        return json({ ...w, disclaimer: DISCLAIMER, bronnen: BRONNEN });
      }

      if (pad === "/v1/berekening" && request.method === "GET") {
        const eigen = invoerUitQuery(q);
        let w = null, invoer = eigen;
        if (q.get("postcode")) { w = await woningGegevens(q.get("postcode"), q.get("huisnummer"), q.get("toevoeging")); invoer = invoerUitWoning(w, eigen); }
        return await antwoordBerekening(w, invoer);
      }

      if (pad === "/v1/berekening" && request.method === "POST") {
        const body = await leesBody(request);
        let w = null, invoer = body;
        if (body.adres && body.adres.postcode) {
          w = await woningGegevens(body.adres.postcode, body.adres.huisnummer, body.adres.toevoeging);
          invoer = invoerUitWoning(w, body);
        }
        return await antwoordBerekening(w, invoer);
      }

      return json({ fout: { code: "niet_gevonden", melding: "Onbekend endpoint. Zie / voor de beschikbare endpoints." } }, 404);
    } catch (e) {
      return fout(e);
    }
  }
};
