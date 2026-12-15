/* Rekenmodel rekentool duurzaam wonen — gelijk aan de berekening in index.html.
   Wijzig je prijzen of subsidies, pas ze dan in BEIDE bestanden aan (test/pariteit.mjs controleert dit). */

export const CFG = {
  // standaard oppervlakte (m²) per woningtype: tussen, hoek, geschakeld, vrijstaand
  m2: {
    glasLeef:  {tussen:10, hoek:13, geschakeld:16, vrijstaand:18},
    glasSlaap: {tussen:10, hoek:13, geschakeld:16, vrijstaand:18},
    dak:       {tussen:36, hoek:51, geschakeld:65, vrijstaand:80},
    spouw:     {tussen:36, hoek:86, geschakeld:145, vrijstaand:182},
    kruip:     {tussen:32, hoek:40, geschakeld:54, vrijstaand:70}
  },
  // prijs = start + m² × perM2 (incl. btw)
  prijs: {
    glas:  {start:615.86, perM2:282.91},
    dak:   {start:615.86, perM2:63.19},
    spouw: {start:603.14, perM2:31.76},
    bodem: {start:615.86, perM2:47.39},   // EPS-parels kruipruimte
    vloer: {start:615.86, perM2:54.87}    // PIF onderzijde vloer
  },
  // warmtepomp incl. installatie en btw, per vermogen
  wpPrijs: {
    hybride:    {6:11945.64, 9:12619.65, 12:12923.01},
    elektrisch: {6:15157.98, 9:15832.01, 12:16135.36}
  },
  wpSubsidie: {6:2375, 9:3050, 12:3725},   // ISDE 2026 lucht-water/hybride: € 1.025 + € 225 per kW (zonder A+++-bonus)
  // zonnepanelen incl. installatie (0% btw), per aantal panelen
  zonString: {4:2952.10,5:3690.12,6:4422.93,7:4833.15,8:5243.36,9:5790.78,10:6336.81,11:7252.92,12:7569.39,13:7897.00,14:8168.96,15:8549.43,16:9114.94,17:9684.62,18:10254.31,19:10823.99,20:11393.68,21:11963.36,22:12533.04,23:13102.73,24:13672.41,25:14242.09,26:14811.78,27:15381.46,28:15951.15,29:16520.83,30:17090.51},
  zonMicro:  {4:4065.10,5:5081.38,6:5936.54,7:6389.64,8:6842.74,9:7295.83,10:8305.43,11:8758.53,12:9211.63,13:9664.72,14:10223.55,15:10676.65,16:11388.35,17:12100.13,18:12811.90,19:13523.67,20:14235.44,21:14947.21,22:15658.99,23:16370.76,24:17082.53,25:17794.30,26:18506.07,27:19217.85,28:19929.62,29:20641.39,30:21353.16},
  // ISDE-subsidie per m² bij 2 of meer maatregelen (bij 1 maatregel: 50%) en minimale oppervlakte
  // Nationaal Warmtefonds, Energiebespaarlening (warmtefonds.nl, rentetabel 27-11-2026): effectieve jaarrente per looptijd
  warmtefonds: { min:1000, max:29000, inkomensgrens:60000, twintigJaarVanaf:15000, rente:{84:4.32, 120:4.32, 180:4.68, 240:4.77}, peildatum:"2026-11-27" },
  isde: {
    glas:  {perM2:50, min:3,  max:45},   // HR++ glas; min/max voor alle glas samen
    dak:   {perM2:30, min:20, max:200},
    spouw: {perM2:8,  min:10, max:170},
    bodem: {perM2:6,  min:20, max:130},
    vloer: {perM2:11, min:20, max:130}
  },
  // richtlijn besparing op het gas voor verwarming (cumulatief toegepast)
  besparing: { glasLeef:0.25, glasSlaap:0.20, dak:0.35, spouw:0.25, kruip:0.15, hybride:0.70 },
  // minimale oppervlakte voor uitvoering
  minUitvoering: { glas:5, dak:40, spouw:40, kruip:40 },
  // punten voor indicatief energielabel
  labelPunten: { glas:1, dak:1, spouw:1, kruip:1, wp:2 },
  gemiddeld: {1:[1800,1100],2:[2700,1200],3:[3500,1500],4:[4500,1700],5:[5000,1900]}
};
export const LABELS = ["G","F","E","D","C","B","A"];

/** Standaard rekenuitgangspunten (zelfde als de rekentool). */
export const STANDAARD = {
  woning: { type:"hoek", bouwjaar:1965, label:"E", waarde:400000 },
  verbruik: { bewoners:3, stroom_kwh:null, gas_m3:null, prijs_stroom:0.2809, prijs_gas:1.4729 },
  financiering: { rente_pct:5, looptijd_mnd:360, aflosvorm:"annuitair", warmtefonds:{ aan:true, inkomen_onder_60000:false, max:29000, rente_pct:null, looptijd_mnd:240 }, subsidie_aftrekken:false },
  instellingen: { tapwater_m3_pp:80, cop:4.5, kwh_per_m3:9.6, wp_per_paneel:430, opbrengst_kwh_per_wp:0.8,
                  saldering:false, eigen_verbruik_pct:30, terugleververgoeding:null, waardestijging_pct:107 }
};

const GRENS = { glasLeef:2000, glasSlaap:2000, dak:1974, spouw:1974, kruip:1983 };

/** Welke maatregelen staan standaard aan (waarschijnlijk niet aanwezig o.b.v. bouwjaar). */
export function standaardMaatregelen(bouwjaar, type, m2){
  const t = CFG.m2.glasLeef[type] ? type : "hoek";
  const mt = {};
  for (const k of ["glasLeef","glasSlaap","dak","spouw","kruip"]) {
    mt[k] = { aan: !(bouwjaar > GRENS[k]), m2: (m2 && m2[k] != null) ? m2[k] : CFG.m2[k][t] };
  }
  mt.kruip.uitvoering = "bodem";
  mt.wp = { aan:true, type:"hybride", vermogen:"auto" };
  mt.zon = { aan:true, aantal:12, omvormer:"string" };
  return mt;
}

export function aanwezigheid(bouwjaar){
  const o = {};
  for (const k in GRENS) o[k] = bouwjaar > GRENS[k] ? "waarschijnlijk aanwezig" : "waarschijnlijk niet aanwezig";
  o.wp = "waarschijnlijk niet aanwezig"; o.zon = "waarschijnlijk niet aanwezig";
  return o;
}

export function labelUitBouwjaar(bj){
  if (!bj) return null;
  const p = bj<=1945?0 : bj<=1964?1 : bj<=1974?3 : bj<=1987?4 : bj<=1999?5 : 6;
  return LABELS[p];
}

export function pmt(rJaar, n, P){ if(P<=0||n<=0) return 0; const r=rJaar/12; return r===0 ? P/n : P*r/(1-Math.pow(1+r,-n)); }
/** Bruto maandlast per aflosvorm: annuïtair (gelijk), lineair (eerste maand, daarna dalend), aflossingsvrij (alleen rente). */
export function maandlast(rJaar, n, P, vorm){
  if (P<=0) return 0;
  if (vorm === "aflossingsvrij") return P*rJaar/12;
  if (vorm === "lineair") return n>0 ? P/n + P*rJaar/12 : 0;
  return pmt(rJaar, n, P);
}
export const AFLOSVORMEN = { annuitair:"annuïtair", lineair:"lineair (eerste maand)", aflossingsvrij:"aflossingsvrij" };
const r2 = x => (x==null || !isFinite(x)) ? null : Math.round(x*100)/100;
const r0 = x => (x==null || !isFinite(x)) ? null : Math.round(x);

function samenvoegen(a, b){
  const o = Array.isArray(a) ? a.slice() : { ...a };
  for (const k in (b||{})) {
    if (b[k] && typeof b[k]==="object" && !Array.isArray(b[k]) && a && typeof a[k]==="object") o[k] = samenvoegen(a[k], b[k]);
    else if (b[k] !== undefined && b[k] !== null) o[k] = b[k];
  }
  return o;
}

/**
 * Volledige berekening. invoer: { woning, verbruik, maatregelen, financiering, instellingen } (alles optioneel).
 * Geeft per maatregel investering, subsidie, besparing en maandlast, plus totalen, financiering, energie, label en waarde.
 */
export function bereken(invoer = {}){
  const W = samenvoegen(STANDAARD.woning, invoer.woning);
  const V = samenvoegen(STANDAARD.verbruik, invoer.verbruik);
  const F = samenvoegen(STANDAARD.financiering, invoer.financiering);
  const I = samenvoegen(STANDAARD.instellingen, invoer.instellingen);
  const meldingen = [];
  const type = CFG.m2.glasLeef[W.type] ? W.type : "hoek";
  const M = samenvoegen(standaardMaatregelen(W.bouwjaar, type), invoer.maatregelen);

  const bew = Math.max(0, Math.round(V.bewoners));
  const gem = CFG.gemiddeld[Math.min(5, Math.max(1, bew||1))];
  const stroom = V.stroom_kwh != null ? +V.stroom_kwh : gem[0];
  const gas = V.gas_m3 != null ? +V.gas_m3 : gem[1];
  if (V.stroom_kwh == null || V.gas_m3 == null) meldingen.push({ type:"info", tekst:"Gemiddeld verbruik bij "+bew+" bewoner(s) gebruikt voor "+[V.stroom_kwh==null?"stroom":null,V.gas_m3==null?"gas":null].filter(Boolean).join(" en ")+"." });
  const pS = +V.prijs_stroom, pG = +V.prijs_gas;
  const tap = Math.min(gas, bew*I.tapwater_m3_pp);
  const gasVerw = Math.max(0, gas-tap);
  const cop = Math.max(0.1, I.cop), kwhm3 = I.kwh_per_m3;
  const aan = k => !!(M[k] && M[k].aan);

  let cat = 0;
  if (aan("glasLeef")||aan("glasSlaap")) cat++;
  ["dak","spouw","kruip","wp"].forEach(k => { if (aan(k)) cat++; });
  const isdeFactor = cat>=2 ? 1 : 0.5;

  const rijen = [];
  const glasTotaal = ["glasLeef","glasSlaap"].reduce((a,k) => a + (aan(k) ? Math.max(0, +M[k].m2 || 0) : 0), 0);
  function isolatie(id, naam, prijsKey, minKey){
    const opp = Math.max(0, +M[id].m2 || 0);
    const p = CFG.prijs[prijsKey], bruto = opp>0 ? p.start+opp*p.perM2 : 0;
    const s = CFG.isde[prijsKey];
    const totaal = prijsKey==="glas" ? glasTotaal : opp;          // glas: min/max gelden voor alle ruiten samen
    const subM2 = totaal>=s.min ? opp*Math.min(1, s.max/totaal) : 0;
    const sub = subM2*s.perM2*isdeFactor;
    const w = [];
    if (opp>0 && totaal<s.min) w.push("Onder de minimale oppervlakte voor subsidie ("+s.min+" m²"+(prijsKey==="glas"?", alle glas samen":"")+").");
    if (totaal>s.max) w.push("Subsidie over maximaal "+s.max+" m²"+(prijsKey==="glas"?" (alle glas samen)":"")+".");
    if (opp>0 && opp<CFG.minUitvoering[minKey]) w.push("Onder de minimale oppervlakte voor uitvoering ("+CFG.minUitvoering[minKey]+" m²); prijs mogelijk afwijkend.");
    return { id, naam, m2:opp, bruto, sub:Math.min(sub,bruto), m3:0, kwh:0, eur:0, waarschuwingen:w };
  }
  let rest = gasVerw;
  const kruipV = M.kruip.uitvoering === "vloer" ? "vloer" : "bodem";
  const volgorde = [
    ["kruip", () => isolatie("kruip", kruipV==="bodem"?"Bodemisolatie kruipruimte":"Vloerisolatie", kruipV, "kruip")],
    ["spouw", () => isolatie("spouw","Spouwmuurisolatie","spouw","spouw")],
    ["dak", () => isolatie("dak","Dakisolatie","dak","dak")],
    ["glasSlaap", () => isolatie("glasSlaap","HR++ glas slaapruimtes","glas","glas")],
    ["glasLeef", () => isolatie("glasLeef","HR++ glas leefruimtes","glas","glas")]
  ];
  for (const [id, fn] of volgorde) {
    if (!aan(id)) continue;
    const r = fn(); const b = rest*CFG.besparing[id]; rest -= b;
    r.m3 = b; r.eur = b*pG; rijen.push(r);
  }

  let extraKwh = 0, wpAdvies = null;
  if (aan("wp")) {
    const wtype = M.wp.type === "elektrisch" ? "elektrisch" : "hybride";
    const aandeel = wtype==="hybride" ? CFG.besparing.hybride : 1;
    const kwBer = (gasVerw*aandeel*kwhm3)/1600;
    const advies = kwBer<7?6 : kwBer<10?9 : kwBer<14?12 : "maatwerk";
    const kw = (M.wp.vermogen==="auto" || M.wp.vermogen==null) ? advies : Number(M.wp.vermogen);
    wpAdvies = { berekende_warmtevraag_kw:r2(kwBer), advies_kw:advies };
    const r = { id:"wp", naam:(wtype==="hybride"?"Hybride warmtepomp":"Volledig elektrische warmtepomp")+(kw==="maatwerk"?" (maatwerk)":" "+kw+" kW"), m3:0, kwh:0, eur:0, waarschuwingen:[] };
    if (kw==="maatwerk" || !CFG.wpPrijs[wtype][kw]) { r.bruto=NaN; r.sub=NaN; r.waarschuwingen.push("Vermogen boven 12 kW: prijs op aanvraag."); }
    else { r.bruto = CFG.wpPrijs[wtype][kw]; r.sub = CFG.wpSubsidie[kw]; }
    const b = wtype==="hybride" ? rest*aandeel : rest+tap;
    const kwh = b*kwhm3/cop;
    r.m3 = b; r.kwh = -kwh; extraKwh = kwh; r.eur = b*pG - kwh*pS;
    r.vermogen_kw = kw; r.extra_stroom_kwh = kwh;
    rest -= wtype==="hybride" ? b : rest;
    rijen.push(r);
  }

  const wpP = Math.max(1, I.wp_per_paneel), opbr = I.opbrengst_kwh_per_wp;
  const advPanelen = Math.ceil((stroom+extraKwh)/(wpP*opbr));
  if (aan("zon")) {
    const tv = I.terugleververgoeding;
    if (tv === null || tv === undefined || tv === "" || !isFinite(+tv) || +tv < 0) {
      const f = new Error("Bij zonnepanelen is de terugleververgoeding van de klant verplicht (instellingen.terugleververgoeding in €/kWh, 0 als er geen vergoeding is).");
      f.status = 400; f.code = "terugleververgoeding_verplicht"; throw f;
    }
    I.terugleververgoeding = +tv;
    const n = Math.round(M.zon.aantal), omv = M.zon.omvormer === "micro" ? "micro" : "string";
    const tab = omv==="string" ? CFG.zonString : CFG.zonMicro;
    const r = { id:"zon", naam:n+" zonnepanelen ("+(omv==="string"?"stringomvormer":"micro-omvormers")+")", sub:0, m3:0, waarschuwingen:[] };
    if (!tab[n]) { r.bruto=NaN; r.waarschuwingen.push("Prijs voor "+n+" panelen: op aanvraag (4 t/m 30)."); } else r.bruto = tab[n];
    const opbrengst = n*wpP*opbr, verbruik = stroom+extraKwh;
    let e;
    if (I.saldering) { const g = Math.min(opbrengst, verbruik); e = g*pS + (opbrengst-g)*I.terugleververgoeding; }
    else { const eig = Math.min(opbrengst*I.eigen_verbruik_pct/100, verbruik); e = eig*pS + (opbrengst-eig)*I.terugleververgoeding; }
    r.kwh = opbrengst; r.eur = e; r.aantal = n;
    rijen.push(r);
  }

  const tot = { bruto:0, sub:0, eur:0, m3:0 }; let opAanvraag = false;
  for (const r of rijen) { if (isFinite(r.bruto)) { tot.bruto+=r.bruto; tot.sub+=r.sub; } else opAanvraag = true; tot.eur+=r.eur; tot.m3+=r.m3; }
  const netto = tot.bruto-tot.sub;
  if (opAanvraag) meldingen.push({ type:"waarschuwing", tekst:"Eén of meer maatregelen zijn op aanvraag en niet meegeteld in de totalen." });

  const teFin = F.subsidie_aftrekken ? netto : tot.bruto;
  const wf = F.warmtefonds || {};
  const WF = CFG.warmtefonds, wfMeld = [];
  let wfDeel = wf.aan ? Math.min(teFin, Math.min(+wf.max || WF.max, WF.max)) : 0;
  if (wf.aan && wfDeel > 0 && wfDeel < WF.min) { wfMeld.push(`Onder het minimum van € ${WF.min.toLocaleString("nl-NL")}: niet via het Warmtefonds.`); wfDeel = 0; }
  let wfLooptijd = [84,120,180,240].includes(Math.round(wf.looptijd_mnd)) ? Math.round(wf.looptijd_mnd) : 240;
  if (Math.round(wf.looptijd_mnd) !== wfLooptijd) wfMeld.push("Looptijd Warmtefonds is 84, 120, 180 of 240 maanden; gerekend met 240.");
  if (wf.aan && wfLooptijd === 240 && wfDeel > 0 && wfDeel <= WF.twintigJaarVanaf) { wfLooptijd = 180; wfMeld.push(`20 jaar kan alleen boven € ${WF.twintigJaarVanaf.toLocaleString("nl-NL")}; gerekend met 15 jaar.`); }
  const wfTabel = wf.inkomen_onder_60000 ? 0 : WF.rente[wfLooptijd];
  const wfEigen = wf.rente_pct !== null && wf.rente_pct !== undefined && isFinite(+wf.rente_pct);
  const wfRente = wfEigen ? +wf.rente_pct : wfTabel;
  const wfMnd = wfDeel > 0 ? pmt(12*(Math.pow(1+wfRente/100, 1/12)-1), wfLooptijd, wfDeel) : 0;   // effectieve jaarrente → maandrente
  const hypDeel = teFin-wfDeel;
  const vorm = AFLOSVORMEN[F.aflosvorm] ? F.aflosvorm : "annuitair";
  const hypMnd = maandlast(F.rente_pct/100, Math.round(F.looptijd_mnd), hypDeel, vorm);
  const lastMnd = wfMnd+hypMnd, bespMnd = tot.eur/12;

  const huidigJaar = stroom*pS + gas*pG;
  const startIdx = Math.max(0, LABELS.indexOf(String(W.label).toUpperCase()));
  let punten = 0;
  if (aan("glasLeef")||aan("glasSlaap")) punten += CFG.labelPunten.glas;
  ["dak","spouw","kruip"].forEach(k => { if (aan(k)) punten += CFG.labelPunten[k]; });
  if (aan("wp")) punten += CFG.labelPunten.wp;
  if (aan("zon")) { const nz = Math.round(M.zon.aantal); punten += nz>=12?2:(nz>=6?1:0); }

  const stijging = tot.bruto*I.waardestijging_pct/100;

  return {
    invoer: { woning:{...W, type}, verbruik:{ bewoners:bew, stroom_kwh:stroom, gas_m3:gas, gas_verwarming_m3:r0(gasVerw), gas_tapwater_m3:r0(tap), prijs_stroom:pS, prijs_gas:pG }, maatregelen:M, financiering:F, instellingen:I },
    maatregelen: rijen.map(r => ({
      id:r.id, naam:r.naam,
      ...(r.m2!=null?{ oppervlakte_m2:r.m2 }:{}),
      ...(r.vermogen_kw!=null?{ vermogen_kw:r.vermogen_kw }:{}),
      ...(r.aantal!=null?{ aantal_panelen:r.aantal }:{}),
      investering: isFinite(r.bruto) ? r2(r.bruto) : "op aanvraag",
      subsidie: isFinite(r.sub) ? r2(r.sub) : "op aanvraag",
      netto_investering: isFinite(r.bruto) ? r2(r.bruto-r.sub) : "op aanvraag",
      gasbesparing_m3_jaar: r0(r.m3),
      ...(r.id==="zon"?{ opbrengst_kwh_jaar:r0(r.kwh) }:{}),
      ...(r.id==="wp"?{ extra_stroom_kwh_jaar:r0(r.extra_stroom_kwh) }:{}),
      besparing_per_maand: r2(r.eur/12),
      maandlast_aandeel: (tot.bruto>0 && isFinite(r.bruto)) ? r2(lastMnd*r.bruto/tot.bruto) : null,
      waarschuwingen: r.waarschuwingen
    })),
    totalen: {
      investering:r2(tot.bruto), subsidie:r2(tot.sub), netto_investering:r2(netto),
      subsidie_regel: isdeFactor===1 ? "2 of meer maatregelen: volledige ISDE" : "1 maatregel: 50% ISDE",
      besparing_per_maand:r2(bespMnd), maandlast_financiering:r2(lastMnd), netto_voordeel_per_maand:r2(bespMnd-lastMnd),
      terugverdientijd_jaar: tot.eur>0 ? Math.round(netto/tot.eur*10)/10 : null
    },
    financiering: {
      te_financieren:r2(teFin),
      warmtefonds:{ bedrag:r2(wfDeel), rente_pct:wfRente, rente_type:"effectieve jaarrente", looptijd_mnd:wfLooptijd, maandlast:r2(wfMnd),
        rente_bron: wfEigen ? "eigen invoer" : wf.inkomen_onder_60000 ? "0% bij verzamelinkomen onder € 60.000" : `rentetabel Warmtefonds ${WF.peildatum}`, meldingen:wfMeld },
      hypotheek_of_krediet:{ bedrag:r2(hypDeel), rente_pct:F.rente_pct, looptijd_mnd:F.looptijd_mnd, aflosvorm:vorm, maandlast:r2(hypMnd), toelichting:AFLOSVORMEN[vorm] }
    },
    energie: { kosten_nu_per_maand:r2(huidigJaar/12), kosten_na_per_maand:r2((huidigJaar-tot.eur)/12), toelichting:"variabele kosten, excl. vastrecht" },
    energielabel: { huidig:LABELS[startIdx], indicatie_na:LABELS[Math.min(6,startIdx+punten)] },
    woningwaarde: { nu:r0(W.waarde), indicatieve_stijging:r0(stijging), na_verduurzaming:r0(W.waarde+stijging) },
    advies: { warmtepomp:wpAdvies, aantal_zonnepanelen:advPanelen },
    meldingen
  };
}
