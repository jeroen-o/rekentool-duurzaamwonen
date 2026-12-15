/* Woninggegevens uit open data: PDOK Locatieserver, BAG (OGC API + WFS), 3D BAG en CBS.
   Zelfde logica als de adreszoeker in index.html. */
import { CFG, aanwezigheid, labelUitBouwjaar } from "./rekenmodel.js";

export const BRON = {
  loc: "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free",
  vbo: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items",
  wfs: "https://service.pdok.nl/lv/bag/wfs/v2_0",
  bag3d: "https://api.3dbag.nl/collections/pand/items/NL.IMBAG.Pand.",
  wijkenbuurten: "https://service.pdok.nl/cbs/wijkenbuurten/",
  cbsIndex: "https://opendata.cbs.nl/ODataApi/odata/85773NED/TypedDataSet",
  cbsIndexV4: "https://datasets.cbs.nl/odata/v1/CBS/85773NED/Observations",
  cbsTarievenV4: "https://datasets.cbs.nl/odata/v1/CBS/85592NED/Observations",
  cbsTarievenPagina: "https://www.cbs.nl/nl-nl/cijfers/detail/85592NED"
};
export const GLAS_AANDEEL = 0.18;
const WAARDE = { elasticiteit:0.7, minFactor:0.6, maxFactor:1.6, marge:0.15, jaren:[2025,2024,2023,2022] };

export class ApiFout extends Error {
  constructor(status, code, tekst, extra){ super(tekst); this.status=status; this.code=code; this.extra=extra; }
}

async function haalJSON(url, ms = 10000, cacheTtl = 0){
  const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), ms);
  try {
    const init = { signal: ctrl.signal, headers: { Accept: "application/json", "User-Agent": "rekentool-duurzaamwonen-api" } };
    if (cacheTtl) init.cf = { cacheTtl, cacheEverything: true }; // alleen actief op Cloudflare
    const r = await fetch(url, init);
    if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
    return await r.json();
  } finally { clearTimeout(tm); }
}

export const normPostcode = s => String(s || "").toUpperCase().replace(/\s+/g, "");
const huisLabel = d => String(d.huis_nlt || d.huisnummer || "");

/* ---------- geometrie ---------- */
function ringen(g){ if(!g) return []; if(g.type==="Polygon") return g.coordinates; if(g.type==="MultiPolygon") return [].concat(...g.coordinates); return []; }
function inPolygoon(lon, lat, g){
  const r = ringen(g)[0]; if(!r) return false; let b=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){ const [xi,yi]=r[i],[xj,yj]=r[j]; if(((yi>lat)!==(yj>lat)) && (lon<(xj-xi)*(lat-yi)/(yj-yi)+xi)) b=!b; }
  return b;
}
function opp(g, lat){
  const kx=111320*Math.cos(lat*Math.PI/180), ky=110540, r=ringen(g)[0]; if(!r) return 0; let s=0;
  for(let i=0,j=r.length-1;i<r.length;j=i++) s+=(r[j][0]*kx)*(r[i][1]*ky)-(r[i][0]*kx)*(r[j][1]*ky);
  return Math.abs(s/2);
}
function afstand(px,py,ax,ay,bx,by){ const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy; let u=l?((px-ax)*dx+(py-ay)*dy)/l:0; u=Math.max(0,Math.min(1,u)); return Math.hypot(ax+u*dx-px, ay+u*dy-py); }
function delenMuur(g1, g2, lat){
  const kx=111320*Math.cos(lat*Math.PI/180), ky=110540;
  const pts = g => ringen(g).flatMap(r => r.map(c => [c[0]*kx, c[1]*ky]));
  const randen = g => ringen(g).flatMap(r => r.slice(1).map((c,i) => [r[i][0]*kx, r[i][1]*ky, c[0]*kx, c[1]*ky]));
  const telt = (a, R) => a.filter(p => R.some(s => afstand(p[0],p[1],s[0],s[1],s[2],s[3]) < 0.5)).length;
  return telt(pts(g1), randen(g2)) >= 2 || telt(pts(g2), randen(g1)) >= 2;
}
function woningtype(eigen, panden, lat){
  const vbo = Number(eigen.properties.aantal_verblijfsobjecten) || 0;
  const buren = panden.filter(f => f !== eigen && f.geometry && delenMuur(eigen.geometry, f.geometry, lat)).length;
  if (vbo >= 3) return { code:"appartement", naam:"Appartement / meergezinspand", aangrenzende_panden:buren, adressen_in_pand:vbo };
  if (buren === 0) return { code:"vrijstaand", naam:"Vrijstaande woning", aangrenzende_panden:buren, adressen_in_pand:vbo };
  if (buren === 1) return { code:"hoek", naam:"Hoekwoning of 2-onder-1-kap", aangrenzende_panden:buren, adressen_in_pand:vbo };
  return { code:"tussen", naam:"Tussenwoning", aangrenzende_panden:buren, adressen_in_pand:vbo };
}

/* ---------- bronnen ---------- */
export async function zoekAdressen(postcode, huisnummer){
  const q = `postcode:${postcode} and huisnummer:${huisnummer}`;
  const fl = "weergavenaam,straatnaam,huisnummer,huisletter,huisnummertoevoeging,huis_nlt,postcode,woonplaatsnaam,gemeentecode,gemeentenaam,buurtcode,buurtnaam,wijkcode,wijknaam,centroide_ll,adresseerbaarobject_id,nummeraanduiding_id";
  const j = await haalJSON(`${BRON.loc}?q=${encodeURIComponent(q)}&fq=type:adres&rows=50&fl=${fl}`);
  return (j.response && j.response.docs) || [];
}
async function haal3D(pandId){
  const j = await haalJSON(BRON.bag3d + pandId, 9000, 86400);
  const lijst = [];
  (function zoek(o, d){ if(!o || typeof o!=="object" || d>7) return; if(o.attributes && typeof o.attributes==="object") lijst.push(o.attributes); for(const k in o) zoek(o[k], d+1); })(j, 0);
  return Object.assign({}, ...lijst.reverse());
}
async function gemWoz(niveau, veld, code){
  for (const jaar of WAARDE.jaren) {
    const filter = encodeURIComponent(`<Filter><PropertyIsEqualTo><PropertyName>${veld}</PropertyName><Literal>${code}</Literal></PropertyIsEqualTo></Filter>`);
    try {
      const r = await haalJSON(`${BRON.wijkenbuurten}${jaar}/wfs/v1_0?service=WFS&version=2.0.0&request=GetFeature&typeName=${niveau}&outputFormat=application/json&count=1&filter=${filter}`, 9000, 86400);
      const p = r.features && r.features[0] && r.features[0].properties;
      if (p && p.gemiddeldeWoningwaarde > 0) return { waarde:p.gemiddeldeWoningwaarde*1000, jaar, naam:p.buurtnaam||p.wijknaam||p.gemeentenaam||code };
    } catch (e) { /* volgende jaargang */ }
  }
  return null;
}
async function prijsIndex(){
  const reeks = {}; let laatste = null;
  try {
    // CBS OData v4 (werkt ook vanaf servers); maatcode M001505_2 = prijsindex verkoopprijzen
    const j = await haalJSON(`${BRON.cbsIndexV4}?$select=Perioden,Value&$filter=${encodeURIComponent("Measure eq 'M001505_2' and contains(Perioden,'MM')")}&$orderby=Perioden`, 12000, 86400);
    for (const r of j.value || []) if (r.Value > 0) { reeks[r.Perioden] = r.Value; laatste = r.Perioden; }
  } catch (e) { /* val terug op OData v3 */ }
  if (!laatste) {
    const j = await haalJSON(`${BRON.cbsIndex}?$format=json&$select=Perioden,PrijsindexVerkoopprijzen_1&$filter=${encodeURIComponent("substringof('MM',Perioden)")}`, 12000, 86400);
    for (const r of j.value || []) if (r.PrijsindexVerkoopprijzen_1 > 0) { reeks[r.Perioden] = r.PrijsindexVerkoopprijzen_1; laatste = r.Perioden; }
  }
  return { reeks, laatste };
}
async function omgevingM2(lat, lon){
  const d = 0.0015;
  const j = await haalJSON(`${BRON.wfs}?service=WFS&version=2.0.0&request=GetFeature&typeName=bag:verblijfsobject&outputFormat=application/json&srsName=EPSG:4326&count=1000&propertyName=oppervlakte,gebruiksdoel&bbox=${lat-d},${lon-d},${lat+d},${lon+d},EPSG:4326`, 12000);
  const w = (j.features||[]).filter(f => /woonfunctie/.test(String(f.properties.gebruiksdoel)) && f.properties.oppervlakte>15 && f.properties.oppervlakte<1000).map(f => f.properties.oppervlakte).sort((a,b)=>a-b);
  return w.length < 10 ? null : { mediaan:w[Math.floor(w.length/2)], aantal:w.length };
}
async function schatWaarde(adr, eigenM2, lat, lon){
  let w = await gemWoz("buurten", "buurtcode", adr.buurtcode); let niveau = "buurt";
  if (!w) { w = await gemWoz("wijken", "wijkcode", adr.wijkcode); niveau = "wijk"; }
  if (!w) { w = await gemWoz("gemeenten", "gemeentecode", "GM" + String(adr.gemeentecode||"").padStart(4,"0")); niveau = "gemeente"; }
  if (!w) return null;
  const [idx, om] = await Promise.all([prijsIndex().catch(() => null), (lat!=null ? omgevingM2(lat, lon) : Promise.resolve(null)).catch(() => null)]);
  const peil = (w.jaar-1) + "MM01";
  let fIdx = 1, idxPeriode = null;
  if (idx && idx.reeks[peil] && idx.laatste) { fIdx = idx.reeks[idx.laatste]/idx.reeks[peil]; idxPeriode = idx.laatste; }
  let fOpp = 1, begrensd = false;
  if (om && eigenM2 > 0) {
    const ruw = Math.pow(eigenM2/om.mediaan, WAARDE.elasticiteit);
    fOpp = Math.max(WAARDE.minFactor, Math.min(WAARDE.maxFactor, ruw)); begrensd = fOpp !== ruw;
  }
  const s = Math.round(w.waarde*fIdx*fOpp/1000)*1000;
  return {
    schatting: s, laag: Math.round(s*(1-WAARDE.marge)/1000)*1000, hoog: Math.round(s*(1+WAARDE.marge)/1000)*1000,
    opbouw: {
      gemiddelde_woz: w.waarde, niveau, gebied: w.naam, cbs_jaargang: w.jaar, woz_peildatum: `${w.jaar-1}-01-01`,
      prijsindex_factor: Math.round(fIdx*1000)/1000, prijsindex_tot: idxPeriode,
      oppervlakte_factor: Math.round(fOpp*100)/100, oppervlakte_factor_begrensd: begrensd,
      woonoppervlakte_m2: eigenM2 || null, mediaan_woonoppervlakte_omgeving_m2: om ? om.mediaan : null, woningen_in_omgeving: om ? om.aantal : null
    },
    toelichting: "Rekenkundige schatting, geen taxatie en niet bruikbaar als onderpandwaarde."
  };
}

/* ---------- hoofdfunctie ---------- */
export async function woningGegevens(postcodeIn, huisnummerIn, toevoegingIn, opties = {}){
  const postcode = normPostcode(postcodeIn);
  const huisnummer = String(huisnummerIn || "").replace(/\D/g, "");
  const toevoeging = String(toevoegingIn || "").toUpperCase().replace(/[\s-]/g, "");
  if (!/^\d{4}[A-Z]{2}$/.test(postcode)) throw new ApiFout(400, "ongeldige_postcode", "Geef een geldige postcode, bijvoorbeeld 1234AB.");
  if (!huisnummer) throw new ApiFout(400, "ongeldig_huisnummer", "Geef een huisnummer.");

  let docs;
  try { docs = await zoekAdressen(postcode, huisnummer); }
  catch (e) { throw new ApiFout(502, "bron_niet_bereikbaar", "Het adresregister (PDOK) is niet bereikbaar. Probeer het later opnieuw."); }
  if (!docs.length) throw new ApiFout(404, "adres_niet_gevonden", `Geen adres gevonden voor ${postcode} ${huisnummer}.`);
  let match = docs.filter(d => huisLabel(d).toUpperCase().replace(/[\s-]/g, "") === huisnummer + toevoeging);
  if (!match.length && !toevoeging && docs.length === 1) match = docs;
  if (match.length !== 1) {
    throw new ApiFout(toevoeging ? 404 : 409, toevoeging ? "adres_niet_gevonden" : "toevoeging_nodig",
      toevoeging ? `Geen adres gevonden voor ${postcode} ${huisnummer}${toevoeging}.` : "Op dit huisnummer zijn meerdere adressen. Geef een toevoeging mee.",
      { keuzes: docs.map(d => ({ adres:d.weergavenaam, toevoeging:huisLabel(d).slice(String(d.huisnummer).length) })).sort((a,b)=>a.toevoeging.localeCompare(b.toevoeging,"nl",{numeric:true})) });
  }
  const d = match[0];
  const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(d.centroide_ll || ""); const lon = m ? +m[1] : null, lat = m ? +m[2] : null;
  const meldingen = [];

  // verblijfsobject
  let v = null;
  try { const j = await haalJSON(`${BRON.vbo}?f=json&identificatie=${encodeURIComponent(d.adresseerbaarobject_id)}`); v = j.features && j.features[0] ? j.features[0].properties : null; }
  catch (e) { meldingen.push({ type:"waarschuwing", tekst:"Verblijfsobject (BAG) kon niet worden opgehaald." }); }

  // pand(en)
  let pand = null, type = null, d3 = null, nPanden = 0;
  try {
    const hrefs = (v && v["pand.href"]) || [];
    const [ids, panden] = await Promise.all([
      Promise.all(hrefs.slice(0,5).map(h => haalJSON(h + (h.includes("?")?"&":"?") + "f=json").then(j => j.properties && String(j.properties.identificatie)).catch(() => null))),
      haalJSON(`${BRON.wfs}?service=WFS&version=2.0.0&request=GetFeature&typeName=bag:pand&outputFormat=application/json&srsName=EPSG:4326&count=300&bbox=${lat-0.0006},${lon-0.0006},${lat+0.0006},${lon+0.0006},EPSG:4326`, 12000).then(j => j.features || [])
    ]);
    const geldig = ids.filter(Boolean); nPanden = geldig.length;
    let eigen = panden.filter(f => geldig.includes(String(f.properties.identificatie))).sort((a,b) => opp(b.geometry,lat)-opp(a.geometry,lat))[0];
    if (!eigen) eigen = panden.find(f => f.geometry && inPolygoon(lon, lat, f.geometry));
    if (!eigen) throw new Error("pand niet gevonden");
    pand = eigen.properties; type = woningtype(eigen, panden, lat);
    try { d3 = await haal3D(pand.identificatie); } catch (e) { meldingen.push({ type:"waarschuwing", tekst:"3D BAG is niet bereikbaar; oppervlakten zijn standaardwaarden voor het woningtype." }); }
  } catch (e) { meldingen.push({ type:"waarschuwing", tekst:"Pand (bouwjaar, woningtype) kon niet worden opgehaald." }); }

  const bouwjaar = pand ? parseInt(pand.bouwjaar, 10) || null : null;
  const woonfunctie = !v || !v.gebruiksdoel || /woonfunctie/.test(v.gebruiksdoel);
  if (!woonfunctie) meldingen.push({ type:"waarschuwing", tekst:"Dit adres heeft volgens de BAG geen woonfunctie." });
  if (nPanden > 1) meldingen.push({ type:"info", tekst:`Dit adres ligt in ${nPanden} panden; de gegevens gaan uit van het grootste pand.` });
  if (bouwjaar && bouwjaar < 1920) meldingen.push({ type:"waarschuwing", tekst:"Bouwjaar vóór 1920: waarschijnlijk massieve muren zonder spouw." });

  // oppervlakten per maatregel
  const rekentype = type && type.code !== "appartement" ? type.code : "hoek";
  let m2 = { glasLeef:CFG.m2.glasLeef[rekentype], glasSlaap:CFG.m2.glasSlaap[rekentype], dak:CFG.m2.dak[rekentype], spouw:CFG.m2.spouw[rekentype], kruip:CFG.m2.kruip[rekentype] };
  let m2bron = "standaard_woningtype";
  if (type && type.code === "appartement") meldingen.push({ type:"waarschuwing", tekst:"Appartement: dak, gevel en vloer horen bij het hele gebouw (VvE). Oppervlakten zijn niet uit 3D BAG overgenomen." });
  else if (woonfunctie && d3 && d3.b3_opp_buitenmuur != null) {
    if (d3.b3_opp_grond > 400) meldingen.push({ type:"waarschuwing", tekst:"Het pand is erg groot; oppervlakten zijn niet uit 3D BAG overgenomen." });
    else {
      const gevel = d3.b3_opp_buitenmuur || 0, glas = gevel*GLAS_AANDEEL, schuin = d3.b3_opp_dak_schuin || 0, plat = d3.b3_opp_dak_plat || 0;
      m2 = { glasLeef:Math.round(glas/2), glasSlaap:Math.round(glas/2), dak:Math.round(schuin>=10?schuin:plat), spouw:Math.round(gevel-glas), kruip:Math.round(d3.b3_opp_grond||0) };
      m2bron = "3d_bag";
      if (schuin < 10 && plat > 0) meldingen.push({ type:"waarschuwing", tekst:"Het dak is (grotendeels) plat; de prijs voor dakisolatie geldt voor een schuin dak. Plat dak: op aanvraag." });
    }
  }
  if (v && v.oppervlakte && d3 && d3.b3_opp_grond && !(type && type.code==="appartement") && v.oppervlakte > 4*d3.b3_opp_grond)
    meldingen.push({ type:"waarschuwing", tekst:`De woonoppervlakte (${v.oppervlakte} m²) is veel groter dan het pand (${Math.round(d3.b3_opp_grond)} m² grondvlak). Controleer de oppervlakten.` });

  let waarde = null;
  if (woonfunctie && opties.waarde !== false) {
    try { waarde = await schatWaarde(d, v && v.oppervlakte, lat, lon); } catch (e) { /* bron niet bereikbaar */ }
    if (!waarde) meldingen.push({ type:"waarschuwing", tekst:"Woningwaarde kon niet worden geschat." });
  }

  const pc = normPostcode(d.postcode), hl = huisLabel(d);
  return {
    adres: {
      weergavenaam: d.weergavenaam, straat: d.straatnaam, huisnummer: d.huisnummer, toevoeging: hl.slice(String(d.huisnummer).length) || null,
      postcode: d.postcode, woonplaats: d.woonplaatsnaam, gemeente: { code: d.gemeentecode, naam: d.gemeentenaam },
      wijk: { code: d.wijkcode, naam: d.wijknaam }, buurt: { code: d.buurtcode, naam: d.buurtnaam },
      coordinaten: lat != null ? { lat, lon } : null,
      bag_ids: { verblijfsobject: d.adresseerbaarobject_id, nummeraanduiding: d.nummeraanduiding_id, pand: pand ? String(pand.identificatie) : null }
    },
    woning: {
      bouwjaar, woonoppervlakte_m2: v ? v.oppervlakte : null, gebruiksdoel: v ? v.gebruiksdoel : null,
      woningtype: type, rekentype, aantal_panden: nPanden || null
    },
    geometrie_3d: d3 && d3.b3_opp_grond != null ? {
      grondvlak_m2: Math.round(d3.b3_opp_grond), dak_schuin_m2: Math.round(d3.b3_opp_dak_schuin||0), dak_plat_m2: Math.round(d3.b3_opp_dak_plat||0),
      buitengevel_m2: Math.round(d3.b3_opp_buitenmuur||0), dak_type: d3.b3_dak_type || null
    } : null,
    oppervlakten_maatregelen: { ...m2, bron: m2bron, toelichting: m2bron==="3d_bag" ? `glas ≈ ${GLAS_AANDEEL*100}% van de gevel (helft leef, helft slaap), spouwmuur = gevel − glas, kruipruimte = grondvlak, dak = schuin dakvlak` : "standaardwaarden per woningtype" },
    aanwezigheid: bouwjaar ? aanwezigheid(bouwjaar) : null,
    energielabel: { indicatie: labelUitBouwjaar(bouwjaar), bron: "bouwjaar", toelichting: "Geen geregistreerd label; controleer op ep-online.nl." },
    woningwaarde: waarde,
    links: {
      woz_waardeloket: `https://www.wozwaardeloket.nl/?locatie=${encodeURIComponent(pc + " " + hl)}`,
      ep_online: "https://www.ep-online.nl/Energylabel/Search",
      bag_viewer: `https://bagviewer.kadaster.nl/lvbag/bag-viewer/?searchQuery=${encodeURIComponent(pc + " " + hl)}`
    },
    meldingen
  };
}

/* Gemiddelde energietarieven voor consumenten (CBS 85592NED), incl. btw:
   variabel leveringstarief (contractprijs) + energiebelasting. Laatste maand met alle vier de waarden. */
const MAANDEN = ["januari","februari","maart","april","mei","juni","juli","augustus","september","oktober","november","december"];
let tariefCache = null;
export async function energieTarieven(){
  if (tariefCache && Date.now() - tariefCache.t < 6 * 3600e3) return tariefCache.v;
  const maten = { M007924_1:"gas_levering", A045057_1:"gas_eb", M007924_2:"stroom_levering", A045057_2:"stroom_eb" };
  const f = `Btw eq 'A048944' and contains(Perioden,'MM') and (${Object.keys(maten).map(m => `Measure eq '${m}'`).join(" or ")})`;
  const j = await haalJSON(`${BRON.cbsTarievenV4}?$select=Measure,Perioden,Value&$filter=${encodeURIComponent(f)}`, 12000, 86400);
  const per = {};
  for (const r of j.value || []) if (r.Value != null) (per[r.Perioden] ||= {})[maten[r.Measure]] = r.Value;
  const periode = Object.keys(per).sort().reverse().find(k => ["gas_levering","gas_eb","stroom_levering","stroom_eb"].every(x => per[k][x] != null));
  if (!periode) throw new Error("geen tarieven");
  const x = per[periode], r4 = n => Math.round(n * 1e4) / 1e4;
  const v = {
    periode, maand: `${MAANDEN[+periode.slice(6) - 1]} ${periode.slice(0, 4)}`,
    stroom_per_kwh: r4(x.stroom_levering + x.stroom_eb), gas_per_m3: r4(x.gas_levering + x.gas_eb),
    opbouw: { stroom: { leveringstarief: x.stroom_levering, energiebelasting: x.stroom_eb }, gas: { leveringstarief: x.gas_levering, energiebelasting: x.gas_eb } },
    toelichting: "Gemiddelde variabele tarieven voor consumenten incl. btw (leveringstarief + energiebelasting), excl. vaste kosten en vermindering energiebelasting.",
    bron: BRON.cbsTarievenPagina
  };
  tariefCache = { t: Date.now(), v };
  return v;
}
