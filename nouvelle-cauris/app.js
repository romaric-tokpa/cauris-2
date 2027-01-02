/* Cauris, V1 (janvier 2027)
   Appli de finances personnelles en FCFA, d'après le prototype validé en décembre 2026.
   Toutes les données restent sur le téléphone (localStorage). Rien n'est envoyé à un serveur.
   Règles : rien n'est enregistré sans une action de l'utilisateur, rien n'est mis de côté
   automatiquement, pas de clôture de fin de mois, les analyses sont dans leur propre onglet. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
const num = v => Math.max(0, parseInt(String(v ?? '').replace(/\D/g, ''), 10) || 0);
// montant qui peut être négatif (solde à découvert) : un « - » ou « − » devant
const isNeg = v => /^\s*[-−]/.test(String(v ?? ''));
const snum = v => (isNeg(v) ? -1 : 1) * num(v);
const sfmt = n => n < 0 ? '−' + nb(-n) : n ? nb(n) : '';
const sgnBtn = id => `<button class="sgn" type="button" data-act="sgn" data-v="${id}" aria-label="Solde négatif ou positif">±</button>`;
const KEY = 'cauris-v1', VERSION = '1.0.0', BUILD = '05u'; // BUILD = la fin de la version du service worker (sw.js)

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const now = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dOf = s => new Date(s + 'T12:00:00');
const addDays = (s, n) => { const d = dOf(s); d.setDate(d.getDate() + n); return iso(d); };
/* Cycles de paie : un cycle va du jour de paie au veille du suivant. Il porte le nom du mois
   que la paie finance (paie le 28 janvier = cycle de février). La clé d'un cycle est « AAAA-MM ». */
const payDayIn = (y, m0) => Math.min((S && S.payDay) || 28, new Date(y, m0 + 1, 0).getDate());
const namesNext = () => ((S && S.payDay) || 28) > 15;
const mkOf = s => {
  const d = dOf(s); let y = d.getFullYear(), m0 = d.getMonth();
  if (d.getDate() < payDayIn(y, m0)) { m0--; if (m0 < 0) { m0 = 11; y--; } }
  if (namesNext()) { m0++; if (m0 > 11) { m0 = 0; y++; } }
  return y + '-' + pad(m0 + 1);
};
const cycleRange = mk => {
  let [y, m0] = mk.split('-').map(Number); m0--;
  if (namesNext()) { m0--; if (m0 < 0) { m0 = 11; y--; } }
  const start = iso(new Date(y, m0, payDayIn(y, m0)));
  let ny = y, nm0 = m0 + 1; if (nm0 > 11) { nm0 = 0; ny++; }
  const end = addDays(iso(new Date(ny, nm0, payDayIn(ny, nm0))), -1);
  return {start: S && S.since && start < S.since ? S.since : start, rawStart: start, end};
};
const daysBetween = (a, b) => Math.round((dOf(b) - dOf(a)) / 864e5);
const cycleLabel = mk => 'cycle de ' + monthName(mk);
const prevMk = mk => { const [y, m] = mk.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1); };
const nextMk = mk => { const [y, m] = mk.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1); };
const MONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const MS = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const DAYS = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = mk => MONTHS[+mk.slice(5) - 1];
const dnum = d => d.getDate() === 1 ? '1er' : d.getDate();
const fmtDay = s => { const d = dOf(s); return cap(DAYS[d.getDay()]) + ' ' + dnum(d) + ' ' + MONTHS[d.getMonth()]; };
const fmtShort = s => { const d = dOf(s); return dnum(d) + ' ' + MS[d.getMonth()]; };
const mondayOf = s => { const d = dOf(s); const w = (d.getDay() + 6) % 7; return addDays(s, -w); };
const daysInMonth = s => { const d = dOf(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- icônes ---------- */
const ICON = {
  list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/></svg>',
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
  budget:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/></svg>',
  chart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  save:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
  debt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M7 15h4"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  eye:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  moon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
  cloud:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M12 11v6M9.5 13.5 12 11l2.5 2.5"/></svg>',
  face:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0"/></svg>'
};
const CI = {
  Famille:'<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/>',
  Transport:'<rect x="4" y="6" width="16" height="10" rx="3"/><path d="M4 12h16M7 19v-3M17 19v-3"/>',
  'Transport travail':'<rect x="4" y="6" width="16" height="10" rx="3"/><path d="M4 12h16M7 19v-3M17 19v-3"/>',
  'Repas dehors':'<path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-1 1-1.5 1-2.5M12 7c0-1 1-1.5 1-2.5M16 7c0-1 1-1.5 1-2.5"/>',
  'Maison':'<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5"/>',
  'Déplacements':'<circle cx="12" cy="10" r="3"/><path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z"/>',
  Courses:'<path d="M5 7h14l-1.5 11h-11z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  Nourriture:'<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7h3"/>',
  'Électricité':'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  Eau:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  Internet:'<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".6"/>',
  Repas:'<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7h3"/>',
  Abonnements:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
  Frais:'<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  Loyer:'<path d="M3 10.5 12 3l9 7.5V20H3z"/><path d="M10 20v-5h4v5"/>',
  Factures:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  'Téléphone':'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  'Santé':'<path d="M12 5v14M5 12h14"/>',
  'Vêtements':'<path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z"/>',
  Loisirs:'<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M8.5 14.5a5 5 0 0 0 7 0"/>',
  'Éducation':'<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  Dettes:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  Projets:'<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  Salaire:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  Commission:'<path d="M4 17l6-6 4 4 6-7"/><path d="M14 8h6v6"/>',
  'Intérêts':'<path d="M5 19 19 5"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  Remboursement:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  Autre:'<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>',
  Transfert:'<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  'Épargne':'<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/>',
  'Écart':'<path d="M12 4 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  'Prêt':'<path d="M7 11V7a5 5 0 0 1 10 0"/><path d="M4 11h16v9H4z"/>'
};
const ci = (c, cls = 'cat') => `<span class="${cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${CI[c] || CI.Autre}</svg></span>`;
const WAVE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M3 10c3-4 6 4 9 0s6 4 9 0"/><path d="M3 15c3-4 6 4 9 0s6 4 9 0"/></svg>';
const NOTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>';
const CARD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M3 10h18M7 15h3"/></svg>';
const CARD_BG = {wavec:'#1DC3F0', omc:'#FF7900', djamoc:'#111'};
const logo = (id, sm) => {
  const c = 'lg' + (sm ? ' sm' : '');
  { const ac = typeof S !== 'undefined' && S.acc ? S.acc.find(x => x.id === id) : null, par = (ac && ac.parent) || (CARD_BG[id] ? id.replace(/c$/, '') : null);
    if (par && par !== id) return `<span class="lgw${sm ? ' sm' : ''}">${logo(par, sm)}<i class="lgb">${CARD}</i></span>`; } // carte Visa : le logo de son appli, avec une petite carte
  if (id === 'sg') return `<span class="${c}" style="background:linear-gradient(#E60028 50%,#111 50%)">SG</span>`;
  if (id === 'om' || id === 'wave' || id === 'djamo') return `<span class="${c} im${id === 'wave' ? '' : ' dk'}"><img src="icons/acc-${id}.png" alt="" draggable="false"></span>`; // les vrais logos de tes applis
  if (id === 'cash') return `<span class="${c}" style="background:#8E6B4F">${NOTE}</span>`;
  return `<span class="${c}" style="background:#C0562F"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/></svg></span>`;
};

const DEP_CATS = ['Nourriture','Repas dehors','Transport travail','Déplacements','Loyer','Maison','Électricité','Eau','Internet','Famille','Loisirs','Vêtements','Dettes','Téléphone','Abonnements','Santé','Frais','Éducation','Projets','Autre'];
const DEF_NOTES = ["Fonds d'urgence · objectif 6 mois de charges", 'Pour acheter des actions', 'Tes grands projets', 'Objectif : 6 mois de charges'];
const OLD_CATS = {Repas:'Nourriture', Courses:'Nourriture', Factures:'Autre'};
const REV_CATS = ['Salaire','Commission','Freelance','Intérêts','Remboursement','Autre'];
const PRINCIPES = [
  "La vraie richesse, c'est l'argent que tu ne dépenses pas. On ne la voit pas, mais elle te protège.",
  "Assez, c'est savoir s'arrêter avant d'avoir besoin de recommencer.",
  "Garde une marge. L'imprévu n'envoie jamais de rappel.",
  "Le temps fait plus que le montant. Commence petit, mais tiens longtemps.",
  "Épargner sans but précis, c'est acheter ta liberté de choisir plus tard.",
  "Personne ne remarque ce que tu as. On remarque qui tu es."
];

/* ---------- état ---------- */
const DEF = () => ({
  v: 2, setup: false, name: '', since: today(), theme: null, hide: false,
  lock: {pin: null, salt: null, face: false, cred: null},
  alerts: true, seuil: 80, charges: 0, payDay: 28,
  acc: [
    {id:'sg', name:'Compte courant SG', short:'SG', use:'Salaire, retraits', start:0},
    {id:'wave', name:'Wave', short:'Wave', use:'En ligne, factures', start:0},
    {id:'wavec', name:'Carte Visa Wave', short:'Carte Wave', use:'Paiements par carte', start:0, parent:'wave'},
    {id:'om', name:'Orange Money', short:'O. Money', use:'Loyer, courses', start:0},
    {id:'omc', name:'Carte Visa Orange', short:'Carte OM', use:'Paiements par carte', start:0, parent:'om'},
    {id:'cash', name:'Espèces', short:'Espèces', use:'Transport, épicerie', start:0},
    {id:'djamo', name:'Djamo', short:'Djamo', use:'Passage, abonnements', start:0},
    {id:'djamoc', name:'Carte Visa Djamo', short:'Carte Djamo', use:'Paiements par carte', start:0, parent:'djamo'}
  ],
  ep: [
    {id:'prec', name:'Fonds d\'urgence', note:'Fonds d\'urgence · objectif 6 mois de charges', start:0, goal:0},
    {id:'recon', name:'Reconstitution', note:'', start:0, goal:0, gm:'rembt'},
    {id:'brvm', name:'Coffre BRVM', note:'Pour acheter des actions', start:0, goal:0},
    {id:'proj', name:'Projets', note:'Tes grands projets', start:0, goal:0},
    {id:'bloq', name:'Compte bloqué', note:'', start:0, goal:0, locked:true}
  ],
  budget: {}, plans: {}, cats: DEP_CATS.slice(), rem: [], debts: [], envies: [], envSaved: 0, tx: [], reviews: {}, revDraft: null, lastBackup: null
});

let S, B = {}, E = {};
let ui = {tab:'accueil', sub:null, aSeg:'mois', jMk:null, unlocked:false}, saisie = null, lastSnap = null, toastT = 0, notifT = 0, pendingQuick = null, hiddenAt = 0;

function migrate() {
  // ajoute les comptes apparus dans une version plus récente (ex. cartes Visa), sans toucher aux soldes existants
  DEF().acc.forEach(d => {
    if (S.acc.some(a => a.id === d.id)) return;
    const i = d.parent ? S.acc.findIndex(a => a.id === d.parent) : -1;
    if (i >= 0) S.acc.splice(i + 1, 0, d); else S.acc.push(d);
  });
  DEF().ep.forEach(d => { if (!S.ep.some(x => x.id === d.id)) { const i = d.id === 'recon' ? S.ep.findIndex(x => x.id === 'prec') : -1; if (i >= 0) S.ep.splice(i + 1, 0, d); else S.ep.push(d); } });
  S.ep.forEach(x => { if (x.id === 'prec' && x.name === 'Précaution') x.name = 'Fonds d\'urgence'; });
  if (!S.migBloq) { S.ep.forEach(x => { if (x.id === 'bloq' && x.gm === '') delete x.gm; }); S.migBloq = 1; } // le compte bloqué porte l'épargne obligatoire par défaut
  S.debts.forEach(d => { if (!d.kind) d.kind = /étudiant|etudiant|sgbci/i.test(d.name) ? 'fixe' : 'variable'; });
  S.tx.forEach(t => { if (t.cat && OLD_CATS[t.cat]) t.cat = OLD_CATS[t.cat]; });
  // Transport est séparé en deux postes : « Transport travail » (le trajet maison-travail, fixe) et « Déplacements » (petits trajets variables).
  // Ce qui était « Transport » devient « Transport travail » ; rien n'est déplacé vers Déplacements sans toi.
  const TR = 'Transport', TW = 'Transport travail';
  S.tx.forEach(t => { if (t.cat === TR) t.cat = TW; });
  (S.rem || []).forEach(r => { if (r.cat === TR) r.cat = TW; });
  [S.budget || {}].concat(Object.values(S.plans || {})).forEach(p => { if (p && p[TR] != null) { p[TW] = (p[TW] || 0) + p[TR]; delete p[TR]; } });
  if (Array.isArray(S.cats)) { const i = S.cats.indexOf(TR); if (i >= 0) S.cats.splice(i, 1, TW); if (!S.migTr) { if (!S.cats.includes(TW)) S.cats.splice(1, 0, TW); if (!S.cats.includes('Déplacements')) S.cats.splice(S.cats.indexOf(TW) + 1, 0, 'Déplacements'); S.migTr = 1; } }
  if (Array.isArray(S.cats) && !S.migMd) { // deux postes de plus : les repas pris dehors, et les achats pour la maison
    if (!S.cats.includes('Repas dehors')) S.cats.splice(Math.max(S.cats.indexOf('Nourriture'), 0) + 1, 0, 'Repas dehors');
    if (!S.cats.includes('Maison')) S.cats.splice(Math.max(S.cats.indexOf('Loyer'), 0) + 1, 0, 'Maison'); S.migMd = 1; }
  Object.keys(OLD_CATS).forEach(c => { if (S.budget[c]) { const n = OLD_CATS[c]; S.budget[n] = (S.budget[n] || 0) + S.budget[c]; delete S.budget[c]; } });
  (S.rem || []).forEach(r => { if (r.cat && OLD_CATS[r.cat]) r.cat = OLD_CATS[r.cat]; });
  if (!Array.isArray(S.cats) || !S.cats.length) S.cats = DEP_CATS.slice();
  S.cats = S.cats.map(c => OLD_CATS[c] || c).filter((c, i, a) => a.indexOf(c) === i);
  ['Dettes', 'Autre'].forEach(c => { if (!S.cats.includes(c)) S.cats.push(c); });
  if (!S.plans) S.plans = {};
  if (Object.keys(S.budget || {}).length) { const mk = mkOf(today()); if (!S.plans[mk]) S.plans[mk] = Object.assign({}, S.budget); S.budget = {}; }
  const prec = S.ep.find(x => x.id === 'prec');
  if (prec && prec.note === 'Objectif : 6 mois de charges') prec.note = DEF().ep[0].note;
}
function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  const d = DEF();
  if (saved && saved.v === 2) {
    S = Object.assign(d, saved);
    S.lock = Object.assign(DEF().lock, saved.lock || {});
    migrate();
  } else S = d;
}
function save(fromSync) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast("Impossible d'enregistrer sur le téléphone : stockage plein ?", false); }
  if (!fromSync && SY.on) { SY.dirty = true; SY.n = (SY.n || 0) + 1; sySave(); clearTimeout(syTimer); syTimer = setTimeout(syPush, 900); }
}

/* ---------- sauvegarde en ligne : chiffrée sur le téléphone, envoyée à /api/sync (Turso) ---------- */
const SKEY = 'cauris-sync';
let SY = {}; try { SY = JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) {}
let syKey = null, syTimer = null, syBusy = false, syLastPull = 0;
const sySave = () => { try { localStorage.setItem(SKEY, JSON.stringify(SY)); } catch (e) {} };
const TE = new TextEncoder(), TD = new TextDecoder();
const sb64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const sunb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function syAuth(code) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', TE.encode('cauris-auth|' + code))); return [...h].map(b => b.toString(16).padStart(2, '0')).join(''); }
async function syKeyGet() {
  if (syKey) return syKey;
  const base = await crypto.subtle.importKey('raw', TE.encode(SY.code), 'PBKDF2', false, ['deriveKey']);
  return syKey = await crypto.subtle.deriveKey({name:'PBKDF2', salt:TE.encode('cauris-sync-2027'), iterations:150000, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
}
async function syEnc() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await syKeyGet(), TE.encode(JSON.stringify({S, at:Date.now()})));
  return {iv:sb64(iv), data:sb64(new Uint8Array(c))};
}
async function syDec(r) { return JSON.parse(TD.decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:sunb64(r.iv)}, await syKeyGet(), sunb64(r.data)))); }
async function syFetch(method, body, q = '') {
  const res = await fetch('./api/sync' + q, {method, cache:'no-store', headers:{'content-type':'application/json', 'x-cauris-auth':SY.auth || ''}, body:body ? JSON.stringify(body) : undefined});
  let j = null; try { j = await res.json(); } catch (e) {}
  return {status:res.status, j};
}
const syErr = r => {
  const j = r.j || {};
  if (r.status === 401) return 'Code incorrect : ce n\'est pas celui de CAURIS_CODE dans Vercel';
  if (r.status === 429) return 'Trop d\'essais : réessaie dans 15 minutes';
  if (r.status === 503 && j.error === 'code_short') return 'Dans Vercel, CAURIS_CODE doit faire au moins 8 caractères. Change-le puis redéploie';
  if (r.status === 503 && j.missing) return 'Variable absente dans Vercel : ' + j.missing.join(', ') + '. Ajoute-la puis redéploie';
  if (r.status === 503) return 'La base en ligne n\'est pas encore branchée dans Vercel';
  if (r.status === 502 && j.why === 'token') return 'Turso refuse le jeton : vérifie CAURIS_TURSO_TOKEN';
  if (r.status === 502 && j.why === 'url') return 'Adresse Turso introuvable : vérifie CAURIS_TURSO_URL';
  if (r.status === 502) return 'Erreur de la base Turso' + (j.detail ? ' : ' + j.detail : '');
  if (r.status === 404) return 'Sauvegarde en ligne introuvable sur le serveur : redéploie Cauris';
  return 'Le serveur répond mal (code ' + r.status + ')';
};
function syMerge(loc, rem) {
  const out = Object.assign({}, loc);
  ['tx', 'debts', 'envies', 'rem'].forEach(k => { const ids = new Set((loc[k] || []).map(x => x.id)); out[k] = (loc[k] || []).concat((rem[k] || []).filter(x => x && x.id && !ids.has(x.id))); });
  out.reviews = Object.assign({}, rem.reviews || {}, loc.reviews || {});
  return out;
}
function syApply(rs) {
  const lock = S.lock;
  S = Object.assign(DEF(), rs);
  S.lock = Object.assign(DEF().lock, rs.lock || {}, {face:lock.face && !!lock.cred, cred:lock.cred});
  migrate(); save(true);
}
function syUi() { if (!saisie && !ui.modal && (ui.sub === 'reglages' || (ui.tab === 'accueil' && !ui.sub) || !S.setup)) softRender(); }
async function syPush() {
  if (!SY.on || !S.setup || syBusy) return;
  if (!navigator.onLine) { SY.err = null; sySave(); return; }
  syBusy = true;
  const sent = SY.n || 0;
  try {
    let r = await syFetch('PUT', Object.assign({baseRev:SY.rev || 0}, await syEnc()));
    if (r.status === 409 && r.j && r.j.data) {
      const remote = await syDec(r.j);
      S = syMerge(S, remote.S || {}); save(true);
      r = await syFetch('PUT', Object.assign({baseRev:r.j.rev}, await syEnc()));
      if (!saisie && !ui.modal) softRender();
    }
    if (r.status === 200) { SY.rev = r.j.rev; SY.lastOk = Date.now(); SY.err = null; if ((SY.n || 0) === sent) SY.dirty = false; }
    else SY.err = syErr(r);
  } catch (e) { SY.err = navigator.onLine ? 'Sauvegarde en ligne impossible pour l\'instant' : null; }
  syBusy = false; sySave(); syUi();
  if (SY.dirty && !SY.err && (SY.n || 0) !== sent) { clearTimeout(syTimer); syTimer = setTimeout(syPush, 1500); }
  else if (SY.dirty && SY.err) { clearTimeout(syTimer); syTimer = setTimeout(syPush, 30e3); } // réessaie tout seul tant que ce n'est pas parti
}
async function syPull(force) {
  if (!SY.on || syBusy || !navigator.onLine) return;
  if (!force && Date.now() - syLastPull < 20e3) return;
  syLastPull = Date.now();
  if (SY.dirty) return syPush();
  syBusy = true;
  try {
    const r = await syFetch('GET', null, '?rev=' + (SY.rev || 0));
    if (r.status === 200) {
      if (r.j.rev > (SY.rev || 0) && r.j.data && !SY.dirty) { const remote = await syDec(r.j); if (!SY.dirty) { syApply(remote.S); SY.rev = r.j.rev; if (!saisie && !ui.modal) softRender(); } }
      SY.lastOk = Date.now(); SY.err = null;
    } else SY.err = syErr(r);
  } catch (e) { SY.err = 'Sauvegarde en ligne impossible pour l\'instant'; }
  syBusy = false; sySave(); syUi();
}
async function syLink(code) {
  if (!window.crypto || !crypto.subtle) return {err:'Ce navigateur ne peut pas chiffrer : ouvre Cauris depuis son icône (adresse en https)'};
  const old = SY;
  SY = {code, auth:await syAuth(code), rev:0}; syKey = null;
  let r;
  try { r = await syFetch('GET', null, ''); } catch (e) { SY = old; syKey = null; return {err:'Pas de réseau : réessaie connecté'}; }
  if (r.status !== 200) { SY = old; syKey = null; return {err:syErr(r)}; }
  if (!r.j.rev || !r.j.data) { SY.on = true; SY.dirty = true; sySave(); if (S.setup) await syPush(); return {ok:'empty'}; }
  let remote;
  try { remote = await syDec(r.j); } catch (e) { SY = old; syKey = null; return {err:'Ce code ne peut pas ouvrir la sauvegarde en ligne'}; }
  if (!S.setup) { syApply(remote.S); SY.on = true; SY.rev = r.j.rev; SY.lastOk = Date.now(); sySave(); return {ok:'restored'}; }
  ui.syChoice = {rev:r.j.rev, S:remote.S, at:r.j.updated_at};
  sySave();
  return {ok:'choice'};
}
function syStatus() {
  if (!SY.on) return 'Pas connectée';
  if (SY.err) return SY.err;
  if (!navigator.onLine && SY.dirty) return 'Hors ligne : tes derniers changements partiront dès le retour du réseau';
  if (SY.dirty) return 'Envoi en cours…';
  if (SY.lastOk) { const mn = Math.round((Date.now() - SY.lastOk) / 6e4); return 'À jour · ' + (mn < 1 ? "à l'instant" : mn < 60 ? 'il y a ' + mn + ' min' : mn < 1440 ? 'il y a ' + Math.round(mn / 60) + ' h' : 'il y a ' + Math.round(mn / 1440) + ' j'); }
  return 'Connectée';
}
function syModal() {
  ui.modal = 'sync';
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Sauvegarde en ligne</b><span style="width:52px"></span></div>
    
    <div class="field gap"><input id="syCode" type="password" autocomplete="current-password" placeholder="Code" maxlength="100"></div>
    <button class="btn gap" data-act="syLink">Connecter</button>
    <div id="syMsg" class="symsg"></div>`);
  setTimeout(() => $('syCode')?.focus(), 80);
}
function syChoiceModal() {
  const c = ui.syChoice; if (!c) return;
  ui.modal = 'sync';
  const when = c.at ? fmtShort(c.at.slice(0, 10)) + ' ' + c.at.slice(0, 4) : '?';
  openModal(`<div class="sh"><span style="width:52px"></span><b>Deux versions</b><span style="width:52px"></span></div>
    
    <button class="btn gap" data-act="syUse" data-v="remote">Celle en ligne · ${when} · ${(c.S.tx || []).length} opérations</button>
    <button class="btn sec gap" data-act="syUse" data-v="local">Celle de ce téléphone · ${S.tx.length} opérations</button>`);
}

const accOf = id => S.acc.find(a => a.id === id);
const envOf = id => S.ep.find(x => x.id === id);
const isEp = id => typeof id === 'string' && id.startsWith('ep:');
const placeName = id => typeof id === 'string' && id.startsWith('wish:') ? 'Coffre · ' + (S.envies.find(e => e.id === id.slice(5))?.name || 'envie') : isEp(id) ? 'Épargne · ' + (envOf(id.slice(3))?.name || '?') : (accOf(id)?.name || '?');

function calc() {
  B = {}; E = {};
  S.acc.forEach(a => B[a.id] = a.start || 0);
  S.ep.forEach(x => E[x.id] = x.start || 0);
  const add = (place, v) => { if (isEp(place)) { const k = place.slice(3); if (k in E) E[k] += v; } else if (place in B) B[place] += v; };
  for (const t of S.tx) {
    if (t.t === 'dep' || t.t === 'lend') add(t.acc, -(t.amt + (t.fee || 0)));
    else if (t.t === 'repay' || t.t === 'wish') add(t.acc, -(t.amt + (t.fee || 0)));
    else if (t.t === 'wishout') add(t.acc, t.amt);
    else if (t.t === 'back' || t.t === 'borrow') add(t.acc, t.amt - (t.fee || 0)); // frais à ta charge déduits
    else if (t.t === 'rev' || t.t === 'adj') add(t.acc, t.amt);
    else if (t.t === 'trf') { const fi = t.feeIn ? (t.fee || 0) : 0; add(t.acc, -(t.amt + (t.fee || 0) - fi)); add(t.to, t.amt - fi); } // vers Djamo : les frais sont pris à l'arrivée
    else if (t.t === 'pass') add(t.acc, t.amt); // argent de passage : sur ton compte, mais pas à toi
    else if (t.t === 'passout') add(t.acc, -t.amt);
  }
}
const balOf = place => isEp(place) ? (E[place.slice(3)] || 0) : (B[place] || 0);
// argent de passage : reçu pour quelqu'un, ce qu'il en reste à remettre (jamais un revenu, une dépense ni dans tes 50 %)
const passLeft = id => { const p = S.tx.find(t => t.id === id); return p ? p.amt - S.tx.reduce((q, t) => q + (t.t === 'passout' && t.ref === id ? t.amt : 0), 0) : 0; };
const passOpen = () => S.tx.filter(t => t.t === 'pass' && passLeft(t.id) > 0);
const heldTotal = () => passOpen().reduce((q, t) => q + passLeft(t.id), 0);
const reste = () => S.acc.reduce((s, a) => s + B[a.id], 0) - heldTotal();
// coffre d'une envie : ce que tu y as mis à la main, moins ce que tu en as retiré ou dépensé
const wishBal = id => S.tx.reduce((q, t) => q + (t.t === 'wish' && t.wish === id ? t.amt : t.t === 'wishout' && t.wish === id ? -t.amt : t.t === 'dep' && t.acc === 'wish:' + id ? -t.amt : 0), 0);
const wishTotal = () => (S.envies || []).reduce((q, e) => q + Math.max(wishBal(e.id), 0), 0);
const epTotal = () => S.ep.reduce((s, x) => s + E[x.id], 0);
const epFree = () => S.ep.reduce((s, x) => s + (x.locked ? 0 : E[x.id]), 0);
const epLocked = () => S.ep.reduce((s, x) => s + (x.locked ? E[x.id] : 0), 0);
const inMk = (t, mk) => mkOf(t.d) === mk;
// vers Djamo, les frais sont coupés sur l'argent qui arrive (1 000 envoyés, 990 reçus) ; ailleurs, ils sortent du compte de départ
const FEE_IN = id => id === 'djamo';
const feeOf = t => ['trf', 'dep', 'lend', 'borrow', 'back', 'repay', 'wish'].includes(t.t) ? (t.fee || 0) : 0;
const spentCat = (c, mk) => S.tx.reduce((s, t) => s + (inMk(t, mk) ? ((t.t === 'dep' && t.cat === c ? t.amt : 0) + (c === 'Frais' ? feeOf(t) : 0)) : 0), 0);
const monthSpent = mk => S.tx.reduce((s, t) => s + (inMk(t, mk) ? (t.t === 'dep' ? t.amt : 0) + feeOf(t) : 0), 0);
const daySpent = d => S.tx.reduce((s, t) => s + (t.d === d ? (t.t === 'dep' ? t.amt : 0) + feeOf(t) : 0), 0);
const rangeSpent = (a, b) => S.tx.reduce((s, t) => s + (t.d >= a && t.d <= b ? (t.t === 'dep' ? t.amt : 0) + feeOf(t) : 0), 0);
const CATS = () => S.cats && S.cats.length ? S.cats : DEP_CATS;
const planOf = (mk = mkOf(today())) => (S.plans && S.plans[mk]) || {};
const hasPlan = mk => !!(S.plans && S.plans[mk] && Object.keys(S.plans[mk]).length);
const budgetCats = (mk = mkOf(today())) => { const p = planOf(mk); return Object.keys(p).filter(c => p[c] > 0).sort((a, b) => CATS().indexOf(a) - CATS().indexOf(b)); };
const budgetTotal = (mk = mkOf(today())) => { const p = planOf(mk); return budgetCats(mk).reduce((s, c) => s + p[c], 0); };
const chargesM = () => budgetTotal() || S.charges || 0; // charges fixes = total des budgets quand ils existent
const budgetSpent = mk => budgetCats(mk).reduce((s, c) => s + spentCat(c, mk), 0);
const epFlow = t => (t.t === 'trf' && isEp(t.to) && !isEp(t.acc)) ? t.amt : (t.t === 'rev' && isEp(t.acc)) ? t.amt : (t.t === 'trf' && isEp(t.acc) && !isEp(t.to)) ? -t.amt : 0;
const epSavedMk = mk => S.tx.reduce((s, t) => s + (inMk(t, mk) ? epFlow(t) : 0), 0);
function rule5050(mk) {
  // ta règle 2027 : épargner la moitié de ce que tu gagnes, et que l'autre moitié couvre tes charges.
  // Revenus : toutes tes entrées (salaire, commission, freelance, intérêts, remboursements, autre). Une entrée reçue directement sur un compte d'épargne compte aussi comme épargnée.
  const got = S.tx.reduce((q, t) => q + (t.t === 'rev' && inMk(t, mk) ? t.amt : 0), 0); // toutes les entrées comptent, quelle que soit la catégorie
  // avec ton salaire fixe net (Réglages), l'objectif part du fixe dès le début du cycle, avant que la paie arrive,
  // puis monte avec tout ce qui rentre en plus (commissions, freelance). Un calcul seulement : rien n'est mis de côté tout seul.
  const salIn = S.tx.some(t => t.t === 'rev' && t.cat === 'Salaire' && inMk(t, mk)), cr = cycleRange(mk);
  const proj = !!S.fixe && !salIn && mk >= mkOf(today()) && cr.rawStart >= S.since;
  const inc = got + (proj ? S.fixe : 0);
  const saved = epSavedMk(mk);
  const chg = monthSpent(mk), half = Math.round(inc / 2);
  const sp = inc ? Math.round(saved / inc * 100) : null, cp = inc ? Math.round(chg / inc * 100) : null;
  const sSt = sp === null ? 'wait' : sp >= 50 ? 'ok' : sp >= 40 ? 'near' : 'low', cSt = cp === null ? 'wait' : cp <= 50 ? 'ok' : cp <= 60 ? 'near' : 'over';
  return {inc, got, proj, saved, chg, half, sp, cp, sSt, cSt};
}
const ST_TXT = {ok:'Atteint', near:'Presque', low:'Pas encore', over:'Dépassé', wait:'En attente'};
function rule5050Html(mk, full, only) {
  const r = rule5050(mk), cur = mk === mkOf(today());
  const line = (lbl, pc, st, a, b) => `<div class="r50"><i class="dot ${st}"></i><b>${lbl}</b><span>${pc === null ? '–' : pc + ' %'} <small>/ 50 %</small></span><em class="${st}">${cur && st === 'low' ? 'En cours' : lbl === 'Charges' && st === 'ok' ? 'Respecté' : ST_TXT[st]}</em>${full ? `<div class="r50b"><div class="bar" style="height:3px"><i style="width:${Math.min(pc || 0, 100)}%"></i></div><u style="left:50%"></u></div><div class="r50s">${a}</div>` : ''}</div>`;
  if (only === 'Charges') return `<div class="r50w">${line('Charges', r.cp, r.cSt, r.inc ? `${m(r.chg)} dépensés pour un plafond de ${m(r.half)}, la moitié de ce que tu gagnes` : '')}</div>`;
  return `<div class="r50w">${line('Épargne', r.sp, r.sSt, r.inc ? `${m(r.saved)} mis de côté sur ${m(r.half)} visés` : 'Aucun revenu saisi sur ce cycle')}${line('Charges', r.cp, r.cSt, r.inc ? `${m(r.chg)} dépensés pour un plafond de ${m(r.half)}` : '')}</div>`;
}
const openLoans = () => S.tx.filter(t => t.t === 'lend' && !S.tx.some(x => x.t === 'back' && x.ref === t.id));
const debtPaid = d => S.tx.reduce((s, t) => s + ((t.t === 'dep' || t.t === 'repay') && t.debt === d.id ? t.amt : 0), 0);
const rateTxt = (i, b) => (Math.round(i / b * 1000) / 10).toString().replace('.', ',') + ' %';
const debtLeft = d => {
  if (d.kind === 'fixe' && d.sched && d.sched.length) {
    const {rows, last} = schedInfo(d);
    if (last >= 0 && rows[last].after != null) return Math.max(0, rows[last].after);
    if (last < 0 && !d.left && rows[0].after != null) return rows[0].after + (rows[0].principal || rows[0].amt || 0);
  }
  return Math.max(0, (d.left || 0) - debtPaid(d));
};
const debtsTotal = () => S.debts.reduce((s, d) => s + debtLeft(d), 0);
// patrimoine net à une date : refait le calcul avec les seules opérations jusqu'à ce jour (rien de prévu)
function nwAt(day) {
  const allTx = S.tx, allD = S.debts;
  try {
    S.tx = allTx.filter(t => t.d <= day);
    S.debts = allD.filter(d => { const b = allTx.find(t => t.t === 'borrow' && t.debt === d.id); return !b || b.d <= day; });
    calc(); return reste() + epTotal() + wishTotal() - debtsTotal();
  } finally { S.tx = allTx; S.debts = allD; calc(); }
}
function nwCurve() {
  if (!S.since) return '';
  const t = today(), pts = [{d:addDays(S.since, -1), l:'Départ'}];
  for (let k = mkOf(S.since); k < mkOf(t); k = nextMk(k)) pts.push({d:cycleRange(k).end, l:MS[+k.slice(5) - 1]});
  pts.push({d:t, l:'Auj.'});
  const v = pts.map(p => nwAt(p.d)); if (v.length < 2) return '';
  const W = 300, H = 64, lo = Math.min(...v), hi = Math.max(...v), rg = hi - lo || 1;
  const xy = v.map((y, i) => [Math.round(i / (v.length - 1) * (W - 8) + 4), Math.round(H - 6 - (y - lo) / rg * (H - 14))]);
  const d0 = v[v.length - 1] - v[0];
  return `<div class="nwc"><div class="nwh"><span>Depuis le ${fmtShort(S.since)}</span><b class="${d0 >= 0 ? 'up' : ''}">${S.hide ? '•••' : (d0 >= 0 ? '+' : '−') + m(Math.abs(d0))}</b></div>
  <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.map(p => p.join(',')).join(' ')}"/>${xy.map((p, i) => i === xy.length - 1 ? `<circle cx="${p[0]}" cy="${p[1]}" r="3"/>` : '').join('')}</svg>
  <div class="nwl">${pts.map(p => `<span>${p.l}</span>`).join('')}</div></div>`;
}
const ecartsMk = mk => S.tx.reduce((s, t) => s + (t.t === 'adj' && inMk(t, mk) && t.amt < 0 ? -t.amt : 0), 0);
const sortTx = list => list.slice().sort((a, b) => (b.d + b.h).localeCompare(a.d + a.h) || S.tx.indexOf(b) - S.tx.indexOf(a));
const m = n => S.hide ? '•••••' : nb(n);
const SH = ['var(--brand)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const shade = i => SH[Math.min(i, SH.length - 1)];
function ringChart(vals, total, center) {
  const R = 40, C = 2 * Math.PI * R; let off = 0;
  const segs = vals.map((v, i) => { const len = total ? v / total * C : 0, gap = vals.length > 1 ? 1.5 : 0; const el = `<circle class="rg" data-seg="${i}" cx="50" cy="50" r="${R}" fill="none" stroke="${shade(i)}" stroke-width="3" stroke-dasharray="${Math.max(len - gap, 0.01)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`; off += len; return el; }).join('');
  return `<div class="ringw"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${R}" fill="none" stroke="var(--line)" stroke-width="3"/>${segs}</svg><div class="ringc">${center}</div></div>`;
}
const ymOf = d => d.slice(0, 7);
const ymAdd = (ym, n) => { const t = +ym.slice(0, 4) * 12 + (+ym.slice(5) - 1) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const ymDiff = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5));
const ymLabel = ym => MONTHS[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4);
const goalMode = x => x.gm != null ? x.gm : (x.id === 'prec' ? 'mois' : x.id === 'bloq' ? 'vers' : x.goal ? 'fixe' : '');
const loanOf = () => S.debts.find(d => d.kind === 'fixe' && d.sched && d.sched.length);
const loanInst = () => { const d = loanOf(); if (!d) return null; const rows = d.sched.filter(r => !isFeeRow(r)); return {rows, first:rows[0].d, before:rows.filter(r => r.d < S.since).length}; };
const loanEndYm = () => { const d = S.debts.find(d => d.kind === 'fixe' && d.sched && d.sched.length); return d ? ymOf(d.sched[d.sched.length - 1].d) : null; };
const dayOf = x => x.day || (x.id === 'bloq' ? 30 : 25); // épargne obligatoire : au plus tard le 30, modifiable
const untilOf = x => x.until || (x.id === 'bloq' ? loanEndYm() : null);
const goalTitle = x => x.id === 'bloq' ? 'Épargne obligatoire' : x.id === 'recon' ? 'Reconstitution du fonds d\'urgence' : '';
const GM_LBL = {'':'Sans objectif', fixe:'Montant', mois:'Mois de charges', rembt:'Reconstitution', vers:'Versement mensuel'};
const sumAmt = l => l.reduce((t, x) => t + x.amt, 0);
function goalInfo(x) {
  const gm = goalMode(x), bal = E[x.id], ym = ymOf(today()), mo = x.mo || 0, key = 'ep:' + x.id;
  const into = S.tx.filter(t => (t.t === 'trf' && t.to === key) || (t.t === 'rev' && t.acc === key));
  const g = {gm, bal, mo, interest: sumAmt(into.filter(t => t.t === 'rev' && t.cat === 'Intérêts'))};
  if (gm === 'mois') { g.chg = x.chg || chargesM(); g.mult = x.mult || 6; g.target = g.chg * g.mult; g.main = bal; }
  else if (gm === 'fixe') { g.target = x.goal || 0; g.main = bal; }
  else if (gm === 'rembt') {
    const rec = into.filter(t => t.t === 'rev' && t.cat === 'Remboursement');
    g.target = x.goal || 0; g.main = sumAmt(rec); g.done = rec.some(t => ymOf(t.d) === ym); g.count = rec.length;
    g.left = Math.max(g.target - g.main, 0); g.months = mo && g.left ? Math.ceil(g.left / mo) : 0;
    g.end = g.months ? ymAdd(ym, g.months - (g.done ? 0 : 1)) : null;
    g.due = !g.done && g.left > 0 && mo > 0 && (!x.from || ym >= x.from);
  } else if (gm === 'vers') {
    const deps = into.filter(t => t.t === 'trf');
    g.main = bal; g.deposited = sumAmt(deps); g.done = deps.some(t => ymOf(t.d) === ym);
    g.n = untilOf(x) && mo ? Math.max(ymDiff(ym, untilOf(x)) + (g.done ? 0 : 1), 0) : 0;
    g.target = mo && untilOf(x) ? bal + g.n * mo : 0;
    const li = x.id === 'bloq' && !x.until ? loanInst() : null;
    if (li && mo) { g.whole = true; g.total = li.rows.length; g.target = mo * g.total; g.mDone = Math.min(g.total, li.before + g.deposited / mo | 0); g.since = ymOf(li.first); }
    g.due = !g.done && mo > 0 && (!untilOf(x) || ym <= untilOf(x));
  }
  if (gm === 'mois' || gm === 'fixe') { g.left = Math.max(g.target - bal, 0); g.months = mo && g.left ? Math.ceil(g.left / mo) : 0; g.end = g.months ? ymAdd(ym, g.months) : null; }
  g.p = g.target ? Math.round(g.main / g.target * 100) : 0;
  return g;
}
function goalCard(x) {
  const g = goalInfo(x), mo = m(g.mo), day = dayOf(x);
  const sub = {mois: `${g.mult} mois de charges${g.chg ? ' · ' + m(g.chg) + ' par mois' : ''}`, fixe: 'Objectif', rembt: g.mo ? `${mo}${x.day ? ' le ' + x.day : ''} chaque mois${x.from ? ' depuis ' + ymLabel(x.from) : ''}` : '', vers: g.mo ? `${mo} le ${day} de chaque mois${untilOf(x) ? " jusqu'en " + ymLabel(untilOf(x)) : ''}` : 'Versement mensuel'}[g.gm];
  const sub2 = goalTitle(x) ? goalTitle(x) + (sub ? ' · ' + sub : '') : sub;
  const k = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  let kp = '', btn = '', hint = '';
  if (g.gm === 'mois' || g.gm === 'fixe') {
    if (!g.target) hint = g.gm === 'mois' ? 'Saisis tes charges du mois ou ton plan du cycle' : "Fixe l'objectif";
    else kp = k(m(g.left), 'reste') + (g.mo ? k(mo, 'par mois') : '') + (g.end ? k(cap(ymLabel(g.end)), 'fin prévue') : g.left ? '' : k('Atteint', ''));
  } else if (g.gm === 'rembt') {
    if (!g.target || !g.mo) hint = 'Fixe le montant total et le remboursement par mois';
    else { kp = k(m(g.left), 'reste') + k(g.months || '0', 'mois restants') + (g.end ? k(cap(ymLabel(g.end)), 'fin prévue') : k('Remboursé', '')); if (g.due) btn = `<button class="btn sm" data-act="goalOk" data-v="${x.id}">Valider le versement ${x.day ? 'du ' + x.day + ' ' : 'de '}${MONTHS[+today().slice(5, 7) - 1]} · ${mo}</button>`; }
  } else if (g.gm === 'vers') {
    if (!g.mo) hint = 'Fixe le versement mensuel';
    else { kp = g.whole ? k(g.mDone + ' / ' + g.total, 'mois') + k(m(Math.max(g.target - g.bal, 0)), 'reste') + (g.interest ? k(m(g.interest), 'intérêts') : '') : k(m(g.deposited), 'versé') + (g.interest ? k(m(g.interest), 'intérêts') : '') + (untilOf(x) ? k(g.n, 'versements restants') : ''); if (g.due) btn = `<button class="btn sm" data-act="goalOk" data-v="${x.id}">Valider le versement du ${day} ${MONTHS[+today().slice(5, 7) - 1]} · ${mo}</button>`; }
  }
  const lbl = g.gm === 'rembt' ? `reçus sur ${m(g.target)}` : g.gm === 'vers' ? (g.whole ? `sur ${m(g.target)} · ${g.total} mois de prêt` : untilOf(x) && g.mo ? `≈ ${m(g.target)} en ${ymLabel(untilOf(x))}` : '') : g.target ? `sur ${m(g.target)}` : '';
  return `<div class="gl">
    <button class="glh" data-act="editEnv" data-v="${x.id}">${epIco(x)}<div class="t"><b>${esc(x.name)}</b><span>${sub2}</span></div><span class="chev">›</span></button>
    <div class="glv"><b>${m(g.main)}</b><small>FCFA</small><span>${lbl}</span></div>
    ${g.target ? `<div class="bar" style="height:3px"><i style="width:${Math.min(Math.max(g.p, 0), 100)}%"></i></div><div class="glp">${g.p} %</div>` : ''}
    ${kp ? `<div class="lk">${kp}</div>` : ''}${hint ? `<button class="glhint" data-act="envEditGo" data-v="${x.id}">${hint} ›</button>` : ''}
    ${btn || x.locked ? `<div class="inline" style="margin-top:12px">${btn}${x.locked ? `<button class="btn sm sec" data-act="interest" data-v="${x.id}">Intérêts</button>` : ''}</div>` : ''}
  </div>`;
}
function goalsBar(mk0) {
  // bande « Objectif épargne » reprise de ta page de décembre : ce cycle, par rapport à ce que tu as gagné
  const mk = mk0 || mkOf(today()), r = rule5050(mk), inc = r.inc, MAX = 80;
  const moves = S.ep.map(x => { const k = 'ep:' + x.id; return {x, amt:S.tx.reduce((q, t) => q + (inMk(t, mk) ? (t.t === 'trf' ? (t.to === k && !isEp(t.acc) ? t.amt : t.acc === k && !isEp(t.to) ? -t.amt : 0) : t.t === 'rev' && t.acc === k ? t.amt : 0) : 0), 0)}; }).filter(o => o.amt > 0);
  const plan = upcomingOf(mk).filter(o => o.act === 'goalOk' && !o.paid).map(o => ({x:envOf(o.v), amt:o.amt}));
  const pct = v => inc ? Math.max(0, v / inc * 100) : 0, w = v => Math.min(pct(v) / MAX * 100, 100);
  const saved = moves.reduce((q, o) => q + o.amt, 0), sp = inc ? Math.round(saved / inc * 100) : 0, half = Math.round(inc / 2);
  let delay = 0; const segs = moves.map((o, i) => `<i class="${i % 2 ? 'd2' : 'd1'}" style="width:${w(o.amt)}%;animation-delay:${(delay++) * .15}s"></i>`).join('') + plan.map(o => `<i class="pl" style="width:${w(o.amt)}%;animation-delay:${(delay++) * .15}s"></i>`).join('');
  return `<section class="gband">
    <div class="gbl-l">
      <h2>Objectif : épargner au moins 50 %</h2>
      <div class="gblab">${inc ? r.proj ? `Sur ton fixe de ${m(S.fixe)} FCFA${r.got ? ` et ${m(r.got)} déjà rentrés` : ''}, en attendant ta paie` : `De mon revenu de ${m(inc)} FCFA, sur le ${cycleLabel(mk)}` : `Saisis ta paie du ${cycleLabel(mk)} pour suivre ton objectif`}</div>
      <div class="gbig"><span data-count="${sp}">${sp}</span> %</div>
      <div class="gbst"><i></i>${!inc ? 'En attente de ta paie' : r.proj && !saved ? `Objectif : ${m(half)} FCFA à mettre de côté` : sp >= 50 ? `Objectif atteint : ${m(saved)} FCFA mis de côté` : `${m(saved)} FCFA mis de côté, il manque ${m(Math.max(half - saved, 0))} FCFA pour 50 %`}</div>
    </div>
    <div class="gbl-r">
      <div class="gtr">${segs}<u style="left:${50 / MAX * 100}%"></u></div>
      <div class="gtk"><span>0 %</span><span style="left:${25 / MAX * 100}%">25 %</span><b style="left:${50 / MAX * 100}%">50 %</b><span class="end">${MAX} %</span></div>
      ${moves.length || plan.length ? `<div class="gleg">${moves.map((o, i) => `<div><i class="${i % 2 ? 'd2' : 'd1'}"></i><b>${esc(goalTitle(o.x) || o.x.name)}</b><span>${m(o.amt)}</span><em>Effectué</em></div>`).join('')}${plan.map(o => `<div><i class="pl"></i><b>${esc(goalTitle(o.x) || o.x.name)}</b><span>${m(o.amt)}</span><em>Prévu</em></div>`).join('')}</div>` : ''}
    </div>
  </section>`;
}
// mois de charges couverts par le fonds d'urgence : solde ÷ charges par mois de son objectif (sinon le plan du mois)
function fundMonths() {
  const x = S.ep.find(e => e.id === 'prec'); if (!x) return null;
  const g = goalInfo(x), chg = g.gm === 'mois' ? g.chg : chargesM(), bal = g.gm === 'mois' ? g.main : (g.bal || 0);
  if (!chg) return null; return (Math.floor(Math.max(bal, 0) / chg * 10) / 10).toLocaleString('fr-FR', {maximumFractionDigits:1});
}
function goalFigs() {
  // Épargne : les trois objectifs de long terme, une ligne chacun, sur fond noir
  const gs = S.ep.filter(x => goalMode(x)).map(x => ({x, g:goalInfo(x)}));
  if (!gs.length) return '';
  const set = gs.filter(o => o.g.target > 0), tot = set.reduce((a, o) => a + o.g.target, 0), got = set.reduce((a, o) => a + Math.min(o.g.main, o.g.target), 0), pAll = tot ? Math.round(got / tot * 100) : 0;
  const hint = o => o.g.gm === 'vers' ? 'Fixe le versement mensuel' : o.g.gm === 'rembt' ? 'Fixe le montant et le versement par mois' : 'Saisis tes charges du mois';
  const row = o => {
    const p = Math.min(Math.max(o.g.p, 0), 100), sub = o.g.whole ? o.g.mDone + ' / ' + o.g.total + ' mois' : o.g.end ? 'fin ' + ymLabel(o.g.end) : '';
    if (o.g.target && o.g.gm === 'mois') return `<button class="gol golr" data-act="editEnv" data-v="${o.x.id}"><span class="gorw">${ring(o, p)}<b>${covOf(o)}<i>sur ${o.x.mult || 6} mois</i></b></span>
      <span class="gon">${esc(o.x.name)}<small>${goalTitle(o.x) ? esc(goalTitle(o.x)) : '6 mois de charges'}</small><span class="gof"><span>${m(Math.min(o.g.main, o.g.target))} <em>sur ${m(o.g.target)}</em></span></span>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
    return `<button class="gol" data-act="${o.g.target ? 'editEnv' : 'envEditGo'}" data-v="${o.x.id}">
      <span class="goh"><span class="gon">${esc(o.x.name)}${goalTitle(o.x) ? `<small>${esc(goalTitle(o.x))}</small>` : ''}</span>${o.g.target ? `<b><span data-count="${Math.min(o.g.p, 999)}">${Math.min(o.g.p, 999)}</span><i>%</i></b>` : ''}</span>
      ${o.g.target ? `${viz(o, p)}<span class="gof"><span>${m(Math.min(o.g.main, o.g.target))} <em>sur ${m(o.g.target)}</em></span><span>${sub}</span></span>`
        : `<span class="gob gob0"></span><span class="gof"><span class="gox">${hint(o)} ›</span></span>`}</button>`;
  };
  // un graphique par nature d'objectif : anneau (réserve), pas (remboursements), ligne (versements)
  const viz = (o, p) => {
    if (o.g.gm === 'rembt' && o.x.mo > 0) {
      const n = Math.min(Math.ceil(o.g.target / o.x.mo), 24), d = Math.min(Math.floor(Math.min(o.g.main, o.g.target) / o.x.mo), n);
      return `<span class="gost" style="--n:${n}">${Array.from({length:n}, (_, k) => `<i class="${k < d ? 'on' : ''}" style="animation-delay:${k * 40}ms"></i>`).join('')}</span>`;
    }
    return `<span class="gob"><i style="width:${p}%"></i>${o.g.whole && o.g.total > 12 ? Array.from({length:Math.floor((o.g.total - 1) / 12)}, (_, k) => `<u style="left:${(k + 1) * 12 / o.g.total * 100}%"></u>`).join('') : ''}</span>`;
  };
  // mois de charges couverts par la réserve (solde ÷ charges mensuelles de l'objectif)
  const covOf = o => { const c = o.g.chg ? Math.max(o.g.main, 0) / o.g.chg : 0; return (Math.floor(c * 10) / 10).toLocaleString('fr-FR', {maximumFractionDigits:1}); };
  const ring = (o, p) => { const C = 2 * Math.PI * 26; return `<svg class="gorg" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26"/><circle class="on" cx="32" cy="32" r="26" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p / 100)}" style="--c:${C}"/></svg>`; };
  return `<section class="gobj"><div class="gohd"><h2>Objectif épargne</h2>${tot ? `<span><b>${m(got)}</b> sur ${m(tot)} · ${pAll} %</span>` : ''}</div>${gs.map(row).join('')}</section>`;
}
function countUp() {
  try { document.querySelectorAll('#view [data-count]').forEach(el => { const to = +el.dataset.count, t0 = performance.now(), d = 900; if (!to) return;
    const step = now => { const k = Math.min((now - t0) / d, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }); } catch (e) {}
}
function yearsOf(x) {
  const g = goalInfo(x), until = untilOf(x); if (g.gm !== 'vers' || !g.mo || !until) return [];
  const from = ymOf(S.since), out = [], li = x.id === 'bloq' && !x.until ? loanInst() : null;
  if (li && li.before) out.push({y:ymOf(li.first).slice(0, 4) + '–' + (+from.slice(0, 4) - 1), n:li.before, plan:li.before * g.mo, done:x.start || 0, note:'solde de départ, intérêts compris'});
  for (let y = +from.slice(0, 4); y <= +until.slice(0, 4); y++) {
    const a = Math.max(+(y + '01'), +from.replace('-', '')), b = Math.min(+(y + '12'), +until.replace('-', ''));
    const n = b >= a ? (Math.floor(b / 100) - Math.floor(a / 100)) * 12 + (b % 100) - (a % 100) + 1 : 0;
    const done = sumAmt(S.tx.filter(t => t.t === 'trf' && t.to === 'ep:' + x.id && t.d.startsWith(y + '-')));
    if (n) out.push({y, n, plan:n * g.mo, done});
  }
  return out;
}
const EP_ICON = {
  prec:'<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/>',
  brvm:'<path d="M3 17l5-5 4 4 8-8"/><path d="M14 8h6v6"/>',
  proj:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  recon:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/>',
  bloq:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  def:'<path d="M4 10h16v10H4z"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const epIco = x => `<span class="cat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${EP_ICON[x.id] || (x.locked ? EP_ICON.bloq : EP_ICON.def)}</svg></span>`;
const pctTxt = (a, b) => { if (!b) return ''; const p = Math.round((a - b) / b * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + ' %'; };
const isDark = () => S.theme !== 'clair'; // noir pur par défaut, comme la page de décembre

function applyTheme() {
  const d = isDark();
  $('app').classList.toggle('dark', d);
  document.body.classList.toggle('dk', d);
}

/* ---------- écrans ---------- */
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };
const backBtn = () => `<button class="back" data-act="up">${ICON.back} Retour</button>`;
const avatar = () => S.photo ? `<img src="${S.photo}" alt="">` : initial();
const initial = () => esc((S.name || 'C').trim().charAt(0).toUpperCase() || 'C');

function vSetup() {
  const f = (id, label, val, sub = 'FCFA', signed) => `<div class="field"><span class="sub">${label}</span>${signed ? sgnBtn(id) : ''}<input id="${id}" inputmode="numeric" placeholder="0" value="${signed ? sfmt(val) : val ? nb(val) : ''}" ${signed ? 'data-signed="1"' : ''} style="text-align:right"><span class="sub" style="min-width:0">${sub}</span></div>`;
  const inSafari = navigator.standalone === false;
  // après une réinstallation (icône supprimée, nouveau téléphone) : d'abord ton code, et tout revient de la base en ligne
  if (!ui.newStart) return `<div class="welcome"><img class="mk" src="./icons/icon-192.png" alt=""><h1>Cauris</h1></div>
  ${inSafari ? `<div class="card banner" style="margin-top:18px"><span class="ico">${ICON.plus}</span><div class="grow"><b>Installe d'abord Cauris</b><div class="sub">Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite depuis l'icône.</div></div></div>` : ''}
  <div class="rst1"><div class="lbl">Récupérer mes données</div>
  <div class="field"><input id="syCode" type="password" autocomplete="current-password" placeholder="Ton code" maxlength="100"></div>
  <button class="btn gap" data-act="syLink">Récupérer</button><div id="syMsg" class="symsg"></div></div>
  <button class="link" data-act="setupNew" style="display:block;margin:26px auto 0;font-size:13px">Premier démarrage</button>`;
  return `<div class="welcome"><img class="mk" src="./icons/icon-192.png" alt=""><h1>Bienvenue dans Cauris</h1></div>
  ${inSafari ? `<div class="card banner" style="margin-top:18px"><span class="ico">${ICON.plus}</span><div class="grow"><b>Installe d'abord Cauris</b><div class="sub">Partager, puis « Sur l'écran d'accueil ». Saisis ensuite depuis l'icône.</div></div></div>` : ''}
  <div class="set">
  <h2>Toi</h2>
  <div class="field"><span class="sub">Prénom</span><input id="stName" placeholder="Ton prénom" maxlength="30" value="${esc(S.name)}"></div>
  <div class="field"><span class="sub">Début du suivi</span><input id="stSince" type="date" value="${esc(S.since)}"></div>
  <h2>Comptes du quotidien</h2>
  ${S.acc.map(a => f('st-' + a.id, esc(a.name), a.start, 'FCFA', true)).join('')}
  <h2>Épargne</h2>
  ${S.ep.map(x => f('se-' + x.id, esc(x.name), x.start)).join('')}
  <h2>Charges fixes</h2>
  ${f('stCharges', 'Par mois', S.charges)}
  </div>
  <button class="btn gap" data-act="setupDone" style="margin-top:22px">Commencer</button>
  <button class="btn sec gap" data-act="syOpen">Récupérer mes données en ligne</button>
  `;
}

function vAccueil() {
  const t = today(), mk = mkOf(t), cyc = cycleRange(mk), day = dOf(t).getDate();
  const total = daysBetween(cyc.start, cyc.end) + 1, left = daysBetween(t, cyc.end) + 1, monthPct = Math.round(daysBetween(cyc.start, t) / total * 100);
  const r = reste(), perDay = Math.max(0, Math.round(r / left / 100) * 100);
  const bt = budgetTotal(mk), bs = budgetSpent(mk), pct = bt ? Math.round(bs / bt * 100) : 0;
  const over = budgetCats(mk).filter(c => spentCat(c, mk) > planOf(mk)[c]).length;
  const C = 2 * Math.PI * 40;
  const princ = PRINCIPES[day % PRINCIPES.length];
  const prec = E.prec ?? 0;
  const marge = fundMonths(); // même calcul que l'anneau du fonds d'urgence dans Épargne
  const txs = sortTx(S.tx.filter(x => x.d === t));
  const isSun = dOf(t).getDay() === 0, wk = mondayOf(t), revDone = !!S.reviews['sun:' + t];
  const needBackup = !SY.on ? 'off' : SY.err && (!SY.lastOk || Date.now() - SY.lastOk > 2 * 864e5) ? 'err' : '';
  const remDate = day => { const st = dOf(cyc.rawStart); let y = st.getFullYear(), m0 = st.getMonth(); if (Math.min(day, new Date(y, m0 + 1, 0).getDate()) < payDayIn(y, m0)) { m0++; if (m0 > 11) { m0 = 0; y++; } } return iso(new Date(y, m0, Math.min(day, new Date(y, m0 + 1, 0).getDate()))); };
  const rems = S.rem.map(x => Object.assign({}, x, {_d: remDate(x.day)})).sort((a, b) => a._d.localeCompare(b._d));
  const remPaid = id => S.tx.some(x => x.t === 'dep' && x.rem === id && inMk(x, mk));
  const mon = MS[dOf(t).getMonth()];
  const soon = addDays(t, 7), dueSoon = [];
  S.debts.forEach(d => {
    if (d.kind === 'fixe' && d.sched && d.sched.length) { const {rows, next} = schedInfo(d); if (next >= 0 && rows[next].d <= soon) dueSoon.push({d:rows[next].d, name:d.name, amt:rows[next].amt, act:'tab', v:'dettes'}); }
    else if (d.due && d.due <= soon && debtLeft(d) > 0) dueSoon.push({d:d.due, name:d.name, amt:debtLeft(d), act:'debtPay', v:d.id});
  });
  dueSoon.sort((a, b) => a.d.localeCompare(b.d));
  return `
  <div class="top">
    <button class="av avh" data-act="go" data-v="reglages" aria-label="Réglages">${avatar()}</button>
    <div class="hi"><b>${greet()}${S.name ? ', ' + esc(S.name) : ''}</b><span>${fmtDay(t)}</span></div>
    <button class="ib" data-act="hide" aria-label="Masquer les montants">${S.hide ? ICON.eyeoff : ICON.eye}</button>
  </div>
  <div class="card hero">
    <div class="row">
      <div class="grow">
        <div class="lbl">Reste à dépenser</div>
        <div class="big">${m(r)}<small>FCFA</small></div>
        <div class="sub" style="margin-top:6px">≈ <b style="color:var(--ink)">${m(perDay)}</b> par jour jusqu'au ${fmtShort(cyc.end)}</div>
      </div>
      <div class="ring" aria-label="${left} jours restants">
        <svg viewBox="0 0 92 92"><circle cx="46" cy="46" r="40" fill="none" stroke="var(--track)" stroke-width="3"/><circle cx="46" cy="46" r="40" fill="none" class="rg" stroke="var(--brand)" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C * monthPct / 100} ${C}"/></svg>
        <div><b>${left} j</b><span>restant${left > 1 ? 's' : ''}</span></div>
      </div>
    </div>
      </div>
  ${(() => { const mk0 = mkOf(t), p0 = planOf(mk0), l = Object.keys(p0).map(c => ({c, b:p0[c], s:spentCat(c, mk0)})).filter(x => x.b && x.s <= x.b && x.s / x.b * 100 >= S.seuil);
    return l.length ? `<button class="nearh" data-act="tab" data-v="budget">${l.map(x => `<span><i></i>${esc(x.c)} à ${Math.round(x.s / x.b * 100)} % · reste ${m(x.b - x.s)}</span>`).join('')}</button>` : ''; })()}
  <div class="prin gap">${princ}</div>
  ${(() => { const st = lastSalary(); if (!st) return ''; const l = paySteps(st).filter(x => !x.ok && !x.skip && x.amt > 0).length; return l ? `<button class="card banner" data-act="payday" data-v="${st.id}"><span class="ico">${ICON.cal}</span><div class="grow"><b>Jour de paie</b><div class="sub">${l} étape${l > 1 ? 's' : ''} à faire</div></div><span class="chev">›</span></button>` : ''; })()}
  ${!isSun ? '' : revDone ? `<div class="card banner"><span class="ico" style="background:var(--greenSoft);color:var(--green)">${ICON.cal}</span><div class="grow"><b>Revue faite</b></div></div>`
  : `<button class="card banner" data-act="go" data-v="revue"><span class="ico">${ICON.cal}</span><div class="grow"><b>Revue du dimanche</b></div><span class="chev">›</span></button>`}
  ${needBackup ? `<button class="card banner" data-act="syOpen"><span class="ico" style="background:var(--card2);color:var(--ink)">${ICON.cloud}</span><div class="grow"><b>${needBackup === 'off' ? 'Activer la sauvegarde' : 'Sauvegarde en échec'}</b>${needBackup === 'off' ? '' : `<div class="sub">${esc(SY.err)}</div>`}</div><span class="chev">›</span></button>` : ''}
  <button class="card gap" style="width:100%;text-align:left;display:block" data-act="tab" data-v="budget">
    <div class="row" style="margin-bottom:10px"><b class="grow">Budget du ${cycleLabel(mk)}</b>${!bt ? `<span class="pill n">À fixer</span>` : over ? `<span class="pill o">${over} dépassement${over > 1 ? 's' : ''}</span>` : `<span class="pill">Dans les clous</span>`}</div>
    ${bt ? `<div class="row" style="align-items:baseline;margin-bottom:8px"><span style="font-size:22px;font-weight:800;letter-spacing:-.02em">${m(bs)}</span><span class="sub grow">sur ${m(bt)}</span><span class="sub">${pct} % ›</span></div>
    <div class="bar"><i class="${pct >= 100 ? 'o' : ''}" style="width:${Math.min(pct, 100)}%"></i></div>` : `<div class="sub">Planifier ›</div>`}
  </button>
  <button class="card gap" style="width:100%;text-align:left;display:block" data-act="tab" data-v="analyses"><div class="row" style="margin-bottom:6px"><b class="grow">Règle 50/50</b><span class="sub">${rule5050(mk).inc ? m(rule5050(mk).inc) + ' gagnés ›' : '›'}</span></div>${rule5050Html(mk, false)}</button>
  ${marge !== null ? `<div class="card gap"><div class="row"><div class="grow"><b>Marge de sécurité</b></div><span style="font-size:22px;font-weight:800">${S.hide ? '•••' : marge} mois</span></div></div>` : ''}
  ${(() => {
    const tops = S.acc.filter(a => !a.parent), kids = id => S.acc.filter(c => c.parent === id);
    const grp = tops.map((a, i) => ({a, i, v:B[a.id] + kids(a.id).reduce((t, c) => t + B[c.id], 0)}));
    const pos = grp.reduce((t, g) => t + Math.max(g.v, 0), 0);
    const held = heldTotal();
    return `<h2>Comptes du quotidien <small>${m(r)}</small></h2>${held ? `<button class="lnk2 held" data-act="passList">+ ${m(held)} pas à moi ›</button>` : ''}
    ${pos ? `<div class="sb">${grp.filter(g => g.v > 0).map(g => `<i style="flex:${g.v};background:${shade(g.i)}"></i>`).join('')}</div>` : ''}
    <div class="acl">${grp.map(g => `<div class="ac" data-act="accView" data-v="${g.a.id}"><i style="background:${shade(g.i)}"></i><b>${esc(g.a.name)}</b><span class="n ${B[g.a.id] < 0 ? 'neg' : ''}">${m(B[g.a.id])}</span><em>${pos && g.v > 0 ? Math.round(g.v / pos * 100) + ' %' : ''}</em></div>${kids(g.a.id).map(c => `<div class="ac kid" data-act="accView" data-v="${c.id}"><span>Carte</span><span class="n ${B[c.id] < 0 ? 'neg' : ''}">${m(B[c.id])}</span><button class="swap" data-act="cardTrf" data-v="${c.id}" aria-label="Transfert entre ${esc(g.a.name)} et sa carte">⇄</button></div>`).join('')}`).join('')}</div>`;
  })()}
  <h2 class="row" style="align-items:baseline">Reste à payer<button class="lnk2 grow" data-act="go" data-v="avenir" style="text-align:right;margin:0">Tout le cycle ›</button></h2>
  <div class="card list">${rems.length ? rems.map(x => `<div class="it"><div class="date"><small>${MS[dOf(x._d).getMonth()]}</small><b>${dOf(x._d).getDate()}</b></div><div class="t"><b>${esc(x.name)}</b><span>${remPaid(x.id) ? '' : esc(accOf(x.acc)?.name || '') + (x.fee ? ' · dont ' + nb(x.fee) + ' de frais' : '')}</span></div>${remPaid(x.id) ? `<span class="pill">Payé</span>` : `<span class="amt" style="margin-right:6px">${m(x.amt + (x.fee || 0))}</span><button class="btn sm sec" data-act="payRem" data-v="${x.id}">Payer</button>`}</div>`).join('')
    : `<button class="it" data-act="go" data-v="rappels"><div class="t"><b>Ajouter un rappel</b></div><span class="chev">›</span></button>`}
    ${upcomingOf(mk).filter(x => x.act === 'goalOk').map(x => `<div class="it"><div class="date"><small>${MS[dOf(x.d).getMonth()]}</small><b>${dOf(x.d).getDate()}</b></div><div class="t"><b>${esc(x.name)}</b><span>${x.paid ? '' : 'Au plus tard le ' + fmtShort(x.d)}</span></div>${x.paid ? `<span class="pill">Payé</span>` : `<span class="amt" style="margin-right:6px">${m(x.amt)}</span><button class="btn sm sec" data-act="goalOk" data-v="${x.v}">Valider</button>`}</div>`).join('')}</div>
  ${dueSoon.length ? `<h2>À rembourser</h2>
  <div class="card list">${dueSoon.map(x => `<div class="it"><div class="date" style="${x.d < t ? 'background:var(--orSoft);color:var(--or)' : ''}"><small>${MS[dOf(x.d).getMonth()]}</small><b>${dOf(x.d).getDate()}</b></div><div class="t"><b>${esc(x.name)}</b><span>${x.d < t ? 'Date promise passée' : x.d === t ? 'Aujourd\'hui' : fmtDay(x.d)}</span></div><span class="amt" style="margin-right:6px">${m(x.amt)}</span><button class="btn sm sec" data-act="${x.act}" data-v="${x.v}">Rembourser</button></div>`).join('')}</div>` : ''}
  ${S.courseDraft && Array.isArray(S.courseDraft.items) ? (() => { const c = S.courseDraft, tr = legTot(c), n = c.items.length; return `<button class="scanl" data-act="courseNew" style="margin-top:14px;color:var(--ink)">${SCAN_ICO}<span style="flex:1">${esc(c.title || 'Course en cours')}</span><span class="sub">${n ? n + ' article' + (n > 1 ? 's' : '') : ''}${n && tr ? ' · ' : ''}${tr ? m(tr) + ' de trajet' : ''}</span><span class="chev">›</span></button>`; })() : ''}
  <h2>Aujourd'hui</h2>
  ${(() => { // un bref résumé du jour ; le détail ligne par ligne est dans le Journal
    const sp = daySpent(t), rc = txs.filter(x => x.t === 'rev').reduce((q, x) => q + x.amt, 0), n = txs.filter(x => !x.trip).length;
    return `<button class="dsum" data-act="tab" data-v="journal">${n ? `<div><b>${m(sp)}</b><span>dépensé</span></div>${rc ? `<div><b class="in">${m(rc)}</b><span>reçu</span></div>` : ''}<div class="dsn"><span>${n} opération${n > 1 ? 's' : ''}</span><i>›</i></div>` : `<div class="dse">Rien aujourd'hui</div><div class="dsn"><span>Journal</span><i>›</i></div>`}</button>`; })()}`;
}

const feeT = t => t.fee ? ' · ' + nb(t.fee) + ' de frais' : '';
const dailyAccs = () => S.acc.filter(x => x.id !== 'sg').concat(S.acc.filter(x => x.id === 'sg'));
// frais à ta charge : rappel du dernier montant pour ce type d'opération, rien n'est pré-rempli
const feeBox = (id, type) => { const lf = (S.tx.slice().reverse().find(t => t.t === type && t.fee) || {}).fee || 0;
  return `<div class="field gap"><span class="sub">Frais à ta charge</span><input id="${id}" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>${lf ? `<div class="chips" style="margin-top:8px"><button class="chip" data-act="feeLast" data-v="${id}|${lf}">Comme la dernière fois · ${nb(lf)}</button></div>` : ''}`; };
function txRow(t) {
  const when = (t.d === today() ? '' : fmtShort(t.d) + ' · ') + t.h;
  const open = `<button class="it" data-act="tx" data-v="${t.id}">`;
  if (t.t === 'trf') return `${open}${ci('Transfert')}<div class="t"><b>${esc(placeName(t.acc))} → ${esc(placeName(t.to))}</b><span>Transfert · ${when}${t.fee ? ' · ' + nb(t.fee) + ' de frais' + (t.feeIn ? ', reçu ' + nb(t.amt - t.fee) : '') : ''}${t.label ? ' · ' + esc(t.label) : ''}</span></div><span class="amt">${m(t.amt)}</span></button>`;
  if (t.t === 'rev') return `${open}${ci(t.cat)}<div class="t"><b>${esc(t.label || t.cat)}</b><span>${esc(t.cat)} · ${esc(placeName(t.acc))} · ${when}</span></div><span class="amt pos">+${m(t.amt)}</span></button>`;
  if (t.t === 'adj') return `${open}${ci('Écart')}<div class="t"><b>Écart non retrouvé</b><span>Revue · ${esc(placeName(t.acc))} · ${when}</span></div><span class="amt ${t.amt < 0 ? 'neg' : 'pos'}">${t.amt < 0 ? '−' : '+'}${m(Math.abs(t.amt))}</span></button>`;
  if (t.t === 'lend') return `${open}${ci('Famille')}<div class="t"><b>Prêté à ${esc(t.who)}</b><span>Argent prêté · ${esc(placeName(t.acc))} · ${when}${feeT(t)}</span></div><span class="amt neg">−${m(t.amt)}</span></button>`;
  if (t.t === 'borrow') return `${open}${ci('Dettes')}<div class="t"><b>Prêt reçu · ${esc(S.debts.find(d => d.id === t.debt)?.name || '')}</b><span>Emprunt, pas un revenu · ${esc(placeName(t.acc))} · ${when}${feeT(t)}</span></div><span class="amt pos">+${m(t.amt)}</span></button>`;
  if (t.t === 'back') return `${open}${ci('Remboursement')}<div class="t"><b>${esc(t.who)} a remboursé</b><span>Argent prêté · ${esc(placeName(t.acc))} · ${when}${feeT(t)}</span></div><span class="amt pos">+${m(t.amt)}</span></button>`;
  if (t.t === 'wish' || t.t === 'wishout') return `${open}${ci('Loisirs')}<div class="t"><b>${t.t === 'wish' ? 'Vers le coffre' : 'Retrait du coffre'} · ${esc(t.label || '')}</b><span>Envie, pas une dépense · ${esc(placeName(t.acc))} · ${when}${feeT(t)}</span></div><span class="amt">${m(t.amt)}</span></button>`;
  if (t.t === 'pass') return `${open}${ci('Transfert')}<div class="t"><b>Pour ${esc(t.who || 'quelqu\'un')}</b><span>Pas à toi · ${esc(placeName(t.acc))} · ${when}${passLeft(t.id) > 0 ? ' · reste ' + nb(passLeft(t.id)) : ' · remis'}</span></div><span class="amt sv">+${m(t.amt)}</span></button>`;
  if (t.t === 'passout') { const p = S.tx.find(x => x.id === t.ref); return `${open}${ci('Transfert')}<div class="t"><b>Remis · ${esc(p?.who || '')}</b><span>Pas à toi · ${esc(placeName(t.acc))} · ${when}${t.label ? ' · ' + esc(t.label) : ''}</span></div><span class="amt sv">−${m(t.amt)}</span></button>`; }
  if (t.t === 'repay') return `${open}${ci('Dettes')}<div class="t"><b>Remboursé · ${esc(S.debts.find(d => d.id === t.debt)?.name || '')}</b><span>Dette, pas une dépense · ${esc(placeName(t.acc))} · ${when}${feeT(t)}</span></div><span class="amt neg">−${m(t.amt)}</span></button>`;
  if (t.items) { const tr = tripsOf(t.id).reduce((q, x) => q + x.amt, 0); return `${open}${ci(t.cat)}<div class="t"><b>${esc(t.label || 'Courses')}</b><span>Course${t.shop && t.shop !== t.label ? ' · ' + esc(t.shop) : ''} · ${esc(t.cat)} · ${t.items.length} article${t.items.length > 1 ? 's' : ''}${tr ? ' · ' + nb(tr) + ' de trajet' : ''} · ${when}</span></div><span class="amt neg">−${m(t.amt + tr)}</span></button>`; }
  return `${open}${ci(t.cat)}<div class="t"><b>${esc(t.label || t.cat)}</b><span>${t.label ? esc(t.cat) + ' · ' : ''}${esc(placeName(t.acc))} · ${when}${t.out ? ' · dehors' : ''}${t.tag ? ' · ' + esc(t.tag) : ''}${t.fee ? ' · ' + nb(t.fee) + ' de frais' : ''}${t.need ? ' · ' + t.need : ''}</span></div><span class="amt neg">−${m(t.amt)}</span></button>`;
}

// page d'un compte : tout ce qui l'a touché, avec le solde en fin de journée
const effOn = (t, id) => {
  if (t.t === 'trf') { const fi = t.feeIn ? (t.fee || 0) : 0; return (t.acc === id ? -(t.amt + (t.fee || 0) - fi) : 0) + (t.to === id ? t.amt - fi : 0); }
  if (t.acc !== id) return 0;
  if (['dep', 'lend', 'repay', 'wish'].includes(t.t)) return -(t.amt + (t.fee || 0));
  if (t.t === 'back' || t.t === 'borrow') return t.amt - (t.fee || 0);
  if (t.t === 'passout') return -t.amt;
  return t.amt; // rev, adj, wishout, pass
};
function vCompte() {
  const isE = String(ui.accId).startsWith('ep:'), ex = isE ? envOf(ui.accId.slice(3)) : null;
  const a = isE ? (ex && {id:ui.accId, name:ex.name, start:ex.start || 0}) : accOf(ui.accId); if (!a) return backBtn() + '<div class="empty">Compte introuvable</div>';
  const bal = isE ? E[ex.id] : B[a.id];
  const mk = ui.cMk || mkOf(today()), all = !!ui.cAll;
  const mine = S.tx.filter(t => effOn(t, a.id) !== 0 || (t.acc === a.id || t.to === a.id));
  const list = sortTx(mine.filter(t => all || inMk(t, mk)));
  const inn = list.reduce((q, t) => q + Math.max(effOn(t, a.id), 0), 0), out = list.reduce((q, t) => q + Math.max(-effOn(t, a.id), 0), 0);
  const endOf = d => (a.start || 0) + mine.reduce((q, t) => q + (t.d <= d ? effOn(t, a.id) : 0), 0);
  const days = []; list.forEach(t => { const g = days[days.length - 1]; if (g && g.d === t.d) g.l.push(t); else days.push({d:t.d, l:[t]}); });
  // sorties séparées : ce que tu as vraiment dépensé, ce que tu as mis de côté, et les virements entre tes comptes
  const out1 = t => t.acc === a.id, toEp = t => t.t === 'trf' && out1(t) && isEp(t.to) && !isE;
  const dep = list.reduce((q, t) => q + (out1(t) ? (t.t === 'dep' ? t.amt : 0) + feeOf(t) : 0), 0);
  const pIn = list.reduce((q, t) => q + (t.t === 'pass' && t.acc === a.id ? t.amt : 0), 0), pOut = list.reduce((q, t) => q + (t.t === 'passout' && t.acc === a.id ? t.amt : 0), 0);
  const sav = list.reduce((q, t) => q + (toEp(t) ? t.amt : 0), 0), oth = Math.max(out - dep - sav - pOut, 0), rec = inn - pIn;
  const row = t => { const v = effOn(t, a.id), sv = toEp(t); return txRow(t).replace(/<span class="amt[^"]*">[^<]*<\/span><\/button>$/, `<span class="amt ${v > 0 ? 'pos' : sv ? 'sv' : ''}">${v > 0 ? '+' : v < 0 ? '−' : ''}${m(Math.abs(v))}</span></button>`); };
  const canNext = mk < mkOf(today()), canPrev = mk > mkOf(S.since || today());
  return `${backBtn()}<div class="acch">${isE ? epIco(ex) : logo(a.id, true)}<h1>${esc(a.name)}</h1></div>
  <div class="big ${bal < 0 ? 'neg' : ''}">${m(bal)}<small>FCFA</small></div>
  <div class="seg jsc">${[[0, 'Par cycle'], [1, 'Tout']].map(([k, l]) => `<button class="${(all ? 1 : 0) === k ? 'on' : ''}" data-act="cAll" data-v="${k}">${l}</button>`).join('')}</div>
  ${all ? '' : `<div class="mnav"><button data-act="cMk" data-v="${prevMk(mk)}" ${canPrev ? '' : 'disabled'} aria-label="Cycle précédent">‹</button><b>${cap(cycleLabel(mk))}<span class="sub" style="display:block;font-weight:500">${fmtShort(cycleRange(mk).start)} – ${fmtShort(cycleRange(mk).end)}</span></b><button data-act="cMk" data-v="${nextMk(mk)}" ${canNext ? '' : 'disabled'} aria-label="Cycle suivant">›</button></div>`}
  ${!list.length ? '' : isE ? `<div class="jtot"><span>${list.length} opération${list.length > 1 ? 's' : ''}</span>${inn ? `<span>entrées <b class="in">${m(inn)}</b></span>` : ''}${out ? `<span>sorties <b>${m(out)}</b></span>` : ''}</div>`
    : `<div class="lk acy acs3"><div><b class="in">${m(rec)}</b><span>reçu</span></div><div><b>${m(dep)}</b><span>dépensé</span></div><div><b>${m(sav)}</b><span>épargné</span></div>${oth ? `<div><b>${m(oth)}</b><span>virements</span></div>` : ''}${pIn || pOut ? `<div><b>${m(pIn - pOut)}</b><span>pas à moi</span></div>` : ''}</div>`}
  ${days.map(g => `<div class="day"><span>${fmtDay(g.d)}</span><span>solde ${m(endOf(g.d))}</span></div><div class="list jl">${g.l.map(row).join('')}</div>`).join('') || `<div class="emptyst"><div class="sub">Aucune opération ${all ? 'sur ce compte' : 'sur ce cycle'}</div></div>`}`;
}
const norm = x => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// recherche du journal : libellé, poste, compte, personne, montant (sans accents)
function jMatch(t, q) { const d = t.debt ? S.debts.find(x => x.id === t.debt)?.name : '';
  return norm([t.label, t.cat, t.tag, t.who, d, placeName(t.acc), t.to ? placeName(t.to) : '', t.amt, nb(t.amt)].join(' ')).includes(q); }
function jResults() {
  const q = norm((ui.jq || '').trim()), mk = ui.jMk || mkOf(today());
  const list = sortTx(S.tx.filter(t => (ui.jAll ? true : inMk(t, mk)) && jMatch(t, q)));
  const out = list.reduce((s, t) => s + (['dep', 'lend', 'repay', 'wish'].includes(t.t) ? t.amt : 0) + feeOf(t), 0), inn = list.reduce((s, t) => s + (['rev', 'back', 'borrow'].includes(t.t) ? t.amt : 0), 0);
  const days = []; list.forEach(t => { const g = days[days.length - 1]; if (g && g.d === t.d) g.l.push(t); else days.push({d:t.d, l:[t]}); });
  return `<div class="jtot"><span>${list.length} résultat${list.length > 1 ? 's' : ''}</span>${out ? `<span>sorties <b>${m(out)}</b></span>` : ''}${inn ? `<span>entrées <b class="in">${m(inn)}</b></span>` : ''}</div>
  ${days.map(g => `<div class="day"><span>${fmtDay(g.d)}</span><span></span></div><div class="list jl">${g.l.map(txRow).join('')}</div>`).join('') || '<div class="empty" style="padding:14px 0">Rien ne correspond</div>'}`;
}
function vJournal() {
  const mk = ui.jMk || mkOf(today());
  const searching = !!(ui.jq || '').trim();
  const sbar = `<div class="jsr"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg><input id="jQ" type="search" placeholder="Chercher : taxi, un nom, un montant" value="${esc(ui.jq || '')}" autocomplete="off" enterkeyhint="search">${searching ? '<button data-act="jqClear" aria-label="Effacer">✕</button>' : ''}</div>
  ${searching ? `<div class="seg jsc">${[[0, 'Ce cycle'], [1, 'Tout']].map(([k, l]) => `<button class="${(ui.jAll ? 1 : 0) === k ? 'on' : ''}" data-act="jAll" data-v="${k}">${l}</button>`).join('')}</div>` : ''}`;
  if (searching) return `${ui.sub === 'journal' ? backBtn() : ''}<h1>Journal</h1>${sbar}<div id="jRes">${jResults()}</div>`;
  const list = sortTx(S.tx.filter(t => inMk(t, mk) && !t.trip));
  const days = [];
  list.forEach(t => { const g = days[days.length - 1]; if (g && g.d === t.d) g.l.push(t); else days.push({d:t.d, l:[t]}); });
  const canNext = mk < mkOf(today()), canPrev = mk > mkOf(S.since || today());
  return `${ui.sub === 'journal' ? backBtn() : ''}<h1>Journal</h1>${list.length ? `<div class="sub">${list.length} opération${list.length > 1 ? 's' : ''} · ${m(monthSpent(mk))} dépensés</div>` : ''}
  ${sbar}
  <div class="mnav"><button data-act="jMk" data-v="${prevMk(mk)}" ${canPrev ? '' : 'disabled'} aria-label="Cycle précédent">‹</button><b>${cap(cycleLabel(mk))}<span class="sub" style="display:block;font-weight:500">${fmtShort(cycleRange(mk).start)} – ${fmtShort(cycleRange(mk).end)}</span></b><button data-act="jMk" data-v="${nextMk(mk)}" ${canNext ? '' : 'disabled'} aria-label="Cycle suivant">›</button></div>
  ${days.length ? days.map(g => `<div class="day"><span>${fmtDay(g.d)}</span><span>${daySpent(g.d) ? '−' + m(daySpent(g.d)) : ''}</span></div><div class="list jl">${g.l.map(txRow).join('')}</div>`).join('') : `<div class="emptyst"><div class="sub">Aucune opération sur ce cycle</div><button class="btn sm" data-act="openSaisie" style="margin:16px auto 0">+ Ajouter</button></div>`}`;
}

function vBudget() {
  const cur = mkOf(today()), mk = ui.bMk || cur, p = planOf(mk), past = mk < cur;
  const cyc = cycleRange(mk), canPrev = mk > mkOf(S.since || today()), canNext = mk <= cur;
  const nav = `<div class="mnav"><button data-act="bMk" data-v="${prevMk(mk)}" ${canPrev ? '' : 'disabled'} aria-label="Cycle précédent">‹</button><b>${cap(cycleLabel(mk))}<span class="sub" style="display:block;font-weight:500">${fmtShort(cyc.start)} – ${fmtShort(cyc.end)}</span></b><button data-act="bMk" data-v="${nextMk(mk)}" ${canNext ? '' : 'disabled'} aria-label="Cycle suivant">›</button></div>`;
  if (!hasPlan(mk)) {
    const src = [prevMk(mk), prevMk(prevMk(mk))].find(hasPlan);
    return `<h1>Budget</h1>${nav}
    <div class="card gap" style="text-align:center;padding:26px 18px"><b style="font-size:17px">Pas encore de plan</b>
    <div class="inline" style="justify-content:center;margin-top:16px"><button class="btn sm" data-act="plan" data-v="${mk}">Planifier</button>${src ? `<button class="btn sm sec" data-act="planCopy" data-v="${src}|${mk}">Reprendre ${esc(cycleLabel(src))}</button>` : ''}</div></div>`;
  }
  const bt = budgetTotal(mk), bs = budgetSpent(mk), pct = bt ? Math.round(bs / bt * 100) : 0;
  const rows = budgetCats(mk).map(c => ({c, b:p[c], s:spentCat(c, mk)}));
  const over = rows.filter(r => r.s > r.b), ok = rows.length - over.length;
  const overAmt = over.reduce((t, r) => t + r.s - r.b, 0);
  const off = CATS().filter(c => !(p[c] > 0)).map(c => ({c, s:spentCat(c, mk)})).filter(x => x.s);
  const offAmt = off.reduce((t, x) => t + x.s, 0);
  const verdict = past ? (over.length ? `<div class="pill o" style="margin-top:12px">Bilan : ${ok} respecté${ok > 1 ? 's' : ''} sur ${rows.length} · ${m(overAmt)} de dépassement</div>` : `<div class="pill" style="margin-top:12px">Bilan : plan respecté sur tous les postes</div>`)
    : over.length ? `<div class="pill o" style="margin-top:12px">${over.length} poste${over.length > 1 ? 's' : ''} dépassé${over.length > 1 ? 's' : ''} · +${m(overAmt)}</div>` : `<div class="pill" style="margin-top:12px">Tout est dans le plan</div>`;
  return `<h1>Budget</h1>${nav}
  <div class="card hero gap">
    <div class="row"><div class="grow"><div class="lbl">Réel</div><div class="big">${m(bs)}<small>FCFA</small></div><div class="sub">sur ${m(bt)} prévus${!past && bt > bs ? ' · reste ' + m(bt - bs) : ''}</div></div><div style="font-size:28px;font-weight:800;letter-spacing:-.03em">${pct} %</div></div>
    <div class="bar" style="margin-top:14px;height:8px"><i class="${pct > 100 ? 'o' : ''}" style="width:${Math.min(pct, 100)}%"></i></div>
    ${verdict}
  </div>
  <h2>Prévu et réel</h2>
  <div class="card list">${rows.map(r => {
    const q = Math.round(r.s / r.b * 100), d = r.s - r.b;
    const near = !past && d <= 0 && q >= S.seuil; // signal discret : la ligne approche de son plafond
    const tag = d > 0 ? `<span class="pill o">+${m(d)}</span>` : past ? `<span class="pill">Respecté</span>` : near ? `<span class="nearp">${q} %</span>` : `<span class="sub">${q} %</span>`;
    return `<button class="it" data-act="plan" data-v="${mk}" style="flex-wrap:wrap">${ci(r.c)}<div class="t"><b>${esc(r.c)}</b><span>${m(r.s)} sur ${m(r.b)}${near ? ' · reste ' + m(r.b - r.s) : ''}</span></div>${tag}<div class="bar" style="flex-basis:100%;margin-left:50px;height:5px"><i class="${d > 0 ? 'o' : q >= S.seuil ? '' : 'g'}" style="width:${Math.min(q, 100)}%"></i></div></button>`;
  }).join('')}</div>
  ${off.length ? `<h2>Hors plan <small>${m(offAmt)}</small></h2><div class="card list">${off.map(x => `<div class="it">${ci(x.c)}<div class="t"><b>${esc(x.c)}</b><span>Pas prévu sur ce cycle</span></div><span class="amt">${m(x.s)}</span></div>`).join('')}</div>` : ''}
  <div class="inline" style="justify-content:center"><button class="btn sm sec" data-act="plan" data-v="${mk}">Modifier le plan</button><button class="btn sm sec" data-act="cats">Postes</button></div>`;
}

// salaire fixe et variable : la part d'un salaire au-dessus de ton fixe, plus tes commissions
function fixVarHtml(pred) {
  if (!S.fixe) return '';
  let fx = 0, vr = 0; S.tx.forEach(t => { if (t.t !== 'rev' || !pred(t)) return; if (t.cat === 'Salaire') { const f = Math.min(t.amt, S.fixe); fx += f; vr += t.amt - f; } else if (t.cat === 'Commission') vr += t.amt; });
  if (!fx && !vr) return '';
  return `<div class="fxv">Fixe <b>${m(fx)}</b> · variable <b class="v">${m(vr)}</b></div>`;
}
// d'où vient l'argent : revenus par type (les remboursements de prêts faits ne sont pas des revenus)
function incomeHtml(pred) {
  const by = {}; S.tx.forEach(t => { if (t.t === 'rev' && pred(t)) by[t.cat || 'Autre'] = (by[t.cat || 'Autre'] || 0) + t.amt; });
  const l = Object.entries(by).sort((a, b) => b[1] - a[1]), tot = l.reduce((q, x) => q + x[1], 0);
  if (!tot) return '<div class="sub" style="padding:6px 0">Aucun revenu saisi</div>';
  return `<div class="inc"><span class="incb">${l.map(([c, v], i) => `<i style="flex:${v};background:${i ? shade(i) : 'var(--brand)'}"></i>`).join('')}</span>
  ${l.map(([c, v], i) => `<div class="incr"><em style="background:${i ? shade(i) : 'var(--brand)'}"></em><span>${esc(c)}</span><b>${m(v)}</b><small>${Math.round(v / tot * 100)} %</small></div>`).join('')}</div>`;
}
// jours sans dépense du cycle : un point par jour écoulé (virements, épargne et remboursements ne comptent pas)
function noSpendHtml(mk) {
  // un point par jour du cycle, comme la Reconstitution : plein = rien dépensé, vide = dépense, pâle = à venir
  const {start, end} = cycleRange(mk), t = today(), last = end < t ? end : t; if (start > last) return '';
  const days = []; for (let d = start; d <= end; d = addDays(d, 1)) days.push(d > last ? 'fu' : S.tx.some(x => x.t === 'dep' && x.d === d) ? '' : 'on');
  const n = days.filter(c => c === 'on').length;
  return `<div class="lbl" style="margin-top:18px">Jours sans dépense <small class="nsdn">${n}</small></div><div class="nsdd">${days.map((c, i) => `<i class="${c}" style="animation-delay:${Math.min(i * 25, 700)}ms"></i>`).join('')}</div>`;
}
// occasions : ce que chaque étiquette t'a coûté en tout, tous postes confondus
function occHtml() {
  const by = {}; S.tx.forEach(t => { if (t.t === 'dep' && t.tag) { const o = by[t.tag] || (by[t.tag] = {n:0, s:0, last:t.d}); o.n++; o.s += t.amt + (t.fee || 0); if (t.d > o.last) o.last = t.d; } });
  const l = Object.entries(by).sort((a, b) => b[1].last.localeCompare(a[1].last));
  if (!l.length) return '';
  return `<div class="lbl" style="margin-top:18px">Occasions</div><div class="list">${l.map(([g, o]) => `<button class="it" data-act="occOpen" data-v="${esc(g)}"><div class="t"><b>${esc(g)}</b><span>${o.n} dépense${o.n > 1 ? 's' : ''} · ${fmtShort(o.last)}</span></div><span class="amt">${m(o.s)}</span></button>`).join('')}</div>`;
}
// tous les postes, du plus gros au plus petit, avec une synthèse en une ligne
function postesHtml(cats) {
  const l = cats.filter(x => x.s > 0).sort((a, b) => b.s - a.s), tot = l.reduce((q, x) => q + x.s, 0);
  if (!tot) return '';
  const pc = x => Math.round(x.s / tot * 100) + ' %', hi = l[0], lo = l[l.length - 1];
  return `<div class="lbl" style="margin-top:18px">Postes de dépense</div>
  <div class="ysyn">Plus gros : <b>${esc(hi.c)}</b> ${pc(hi)}${l.length > 1 ? ` · plus petit : ${esc(lo.c)} ${pc(lo)}` : ''}</div>
  <div class="list">${l.map(x => `<div class="it">${ci(x.c)}<div class="t"><b>${esc(x.c)}</b><span>${pc(x)}</span></div><span class="amt">${m(x.s)}</span></div>`).join('')}</div>`;
}
const catsRange = (a, b) => { const by = {}; S.tx.forEach(t => { if (t.d < a || t.d > b) return; if (t.t === 'dep') by[t.cat] = (by[t.cat] || 0) + t.amt; const f = feeOf(t); if (f) by.Frais = (by.Frais || 0) + f; }); return Object.entries(by).map(([c, s]) => ({c, s})); };
// bilan annuel
function yearHtml(y) {
  const cmk = mkOf(today()), first = mkOf(S.since), mks = []; for (let i = 1; i <= 12; i++) { const k = y + '-' + pad(i); if (k >= first && k <= cmk) mks.push(k); }
  const inY = t => mks.includes(mkOf(t.d));
  const earned = mks.reduce((q, k) => q + rule5050(k).got, 0), spent = mks.reduce((q, k) => q + monthSpent(k), 0), saved = mks.reduce((q, k) => q + epSavedMk(k), 0);
  const rate = earned ? Math.round(saved / earned * 100) : null, rp = rate === null ? 0 : Math.min(Math.max(rate, 0), 80);
  const cats = CATS().map(c => ({c, s:mks.reduce((q, k) => q + spentCat(c, k), 0)})).filter(x => x.s).sort((a, b) => b.s - a.s);
  const cyc = mks.map(k => ({k, r:rule5050(k).got, sv:epSavedMk(k)})), cmax = Math.max(1, ...cyc.map(c => c.r));
  const years = []; for (let yy = +first.slice(0, 4); yy <= +cmk.slice(0, 4); yy++) years.push(yy);
  return `<div class="mnav"><button data-act="aYear" data-v="${+y - 1}" ${years.includes(+y - 1) ? '' : 'disabled'} aria-label="Année précédente">‹</button><b>${y}<span class="sub" style="display:block;font-weight:500">Bilan de l'année</span></b><button data-act="aYear" data-v="${+y + 1}" ${years.includes(+y + 1) ? '' : 'disabled'} aria-label="Année suivante">›</button></div>
  <div class="lbl">Gagné en ${y}</div><div class="big">${m(earned)}<small>FCFA</small></div>
  <div class="lk acy"><div><b>${m(spent)}</b><span>dépensé</span></div><div><b>${m(saved)}</b><span>épargné</span></div><div><b>${rate === null ? '–' : rate + ' %'}</b><span>taux d'épargne</span></div></div>
  <div class="lbl" style="margin-top:18px">Règle des 50 %</div>
  <div class="yr50"><span class="gtr"><i class="d1" style="width:${rp / 80 * 100}%"></i><u style="left:${50 / 80 * 100}%"></u></span><div class="sub">${rate === null ? 'Saisis tes revenus pour suivre la règle' : rate >= 50 ? 'Objectif atteint sur l\'année' : `Il manque ${m(Math.max(Math.round(earned / 2) - saved, 0))} pour atteindre 50 %`}</div></div>
  <div class="lbl" style="margin-top:18px">D'où vient l'argent</div>${fixVarHtml(inY)}${incomeHtml(inY)}
  ${cyc.length ? `<div class="lbl" style="margin-top:18px">Chaque cycle</div><div class="ycy">${cyc.map(c => `<div><span class="ycb"><i style="height:${Math.round(c.r / cmax * 100)}%"></i><b style="height:${Math.round(Math.max(c.sv, 0) / cmax * 100)}%"></b></span><small>${MS[+c.k.slice(5) - 1]}</small></div>`).join('')}</div><div class="sub">Trait clair : gagné · terracotta : épargné</div>` : ''}
  <div class="lbl" style="margin-top:18px">Regrets de l'année</div>${regretHtml(inY)}
  ${postesHtml(cats)}
  ${occHtml()}`;
}
function vAnalyses() {
  const t = today(), cmk = mkOf(t), mk = ui.aSeg !== 'jour' && ui.aSeg !== 'semaine' && ui.aMk && ui.aMk < cmk && ui.aMk >= mkOf(S.since) ? ui.aMk : cmk, pmk = prevMk(mk), ms = monthSpent(mk), pms = monthSpent(pmk), td = daySpent(t);
  const mon = mondayOf(t), week = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(mon, i); return d > t ? 0 : daySpent(d); });
  const wmax = Math.max(...week, 1), ti = (dOf(t).getDay() + 6) % 7;
  const cats = CATS().map(c => ({c, s:spentCat(c, mk)})).filter(x => x.s).sort((a, b) => b.s - a.s);
  const deps = S.tx.filter(x => x.t === 'dep' && inMk(x, mk));
  const nd = deps.reduce((s, x) => s + (x.need === 'besoin' ? x.amt : 0), 0), ev = deps.reduce((s, x) => s + (x.need === 'envie' ? x.amt : 0), 0);
  const np = nd + ev ? Math.round(nd / (nd + ev) * 100) : 0;
  const sm = deps.filter(x => x.amt < 1000), smallS = sm.reduce((s, x) => s + x.amt, 0);
  const ep = epSavedMk(mk), pep = epSavedMk(pmk);
  const fraisY = S.tx.reduce((s, x) => s + (x.d.startsWith(t.slice(0, 4)) ? feeOf(x) + (x.t === 'dep' && x.cat === 'Frais' ? x.amt : 0) : 0), 0);
  const routes = {}; S.tx.forEach(x => { if (!inMk(x, mk) || !feeOf(x)) return; const k = x.t === 'trf' ? placeName(x.acc) + ' → ' + placeName(x.to) : 'Paiement · ' + placeName(x.acc); const r = routes[k] || (routes[k] = {k, n:0, f:0}); r.n++; r.f += feeOf(x); });
  const feeRoutes = Object.values(routes).sort((a, b) => b.f - a.f).slice(0, 5);
  const ec = ecartsMk(mk), pec = ecartsMk(pmk);
  const recvOf = k => S.tx.reduce((s, x) => s + (x.t === 'rev' && inMk(x, k) ? x.amt : 0), 0);
  const recv = recvOf(mk), rate = recv ? Math.round(ep / recv * 100) : null;
  const cycles = []; for (let k = mk, i = 0; k >= mkOf(S.since) && i < 24; k = prevMk(k), i++) { const r = recvOf(k), sv = epSavedMk(k); cycles.push({mk:k, recv:r, spent:monthSpent(k), saved:sv, rate: r ? Math.round(sv / r * 100) : null}); }
  let top;
  if (ui.aSeg === 'annee') {
    top = yearHtml(ui.aYear || t.slice(0, 4));
  } else if (ui.aSeg === 'jour') {
    // Analyses : les chiffres seulement ; le détail des opérations reste dans le Journal
    top = `<div class="big">${m(td)}<small>FCFA</small></div><div class="sub">dépensés aujourd'hui, frais compris</div>` + (td ? postesHtml(catsRange(t, t)) : '');
  } else if (ui.aSeg === 'semaine') {
    top = `<div class="big">${m(week.reduce((a, b) => a + b, 0))}<small>FCFA</small></div><div class="sub">cette semaine · aujourd'hui en orange</div><div class="wk">${week.map((v, i) => `<div><em>${v ? (v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : nb(v)) : '–'}</em><i class="${i === ti ? 't' : ''}" style="height:${v / wmax * 80}%"></i><span>${'LMMJVSD'[i]}</span></div>`).join('')}</div>`;
    top += postesHtml(catsRange(mon, t));
  } else {
    const main = cats.slice(0, 6), rest = cats.slice(6).reduce((t, x) => t + x.s, 0);
    const parts = rest ? main.concat([{c:'Autres', s:rest}]) : main;
    const ctr = cap(cycleLabel(mk)), cr = cycleRange(mk), canP = prevMk(mk) >= mkOf(S.since), canN = mk < cmk;
    const bt = budgetTotal(mk), over = bt && ms > bt;
    const mnav = `<div class="mnav"><button data-act="aMk" data-v="${prevMk(mk)}" ${canP ? '' : 'disabled'} aria-label="Cycle précédent">‹</button><b>${ctr}<span class="sub" style="display:block;font-weight:500">${fmtShort(cr.start)} – ${fmtShort(cr.end)}${mk === cmk ? ' · en cours' : ''}</span></b><button data-act="aMk" data-v="${nextMk(mk)}" ${canN ? '' : 'disabled'} aria-label="Cycle suivant">›</button></div>`;
    const money = `<div class="lk acy"><div><b>${m(recv)}</b><span>reçu</span></div><div><b>${m(ms)}</b><span>dépensé</span></div><div><b>${m(ep)}</b><span>épargné${rate !== null ? ' · ' + rate + ' %' : ''}</span></div></div>${bt ? `<div class="sub acyp ${over ? 'bad' : ''}">Prévu ${m(bt)} · ${over ? 'dépassé de ' + m(ms - bt) : mk === cmk ? 'reste ' + m(bt - ms) : 'respecté'}</div>` : ''}${noSpendHtml(mk)}`;
    const r50 = goalsBar(mk) + rule5050Html(mk, true, 'Charges');
    top = mnav + (cats.length ? `<div class="lbl">Le cycle en un coup d'œil</div>
    <div class="glance">${ringChart(parts.map(x => x.s), ms, `<b data-rc data-t0="${m(ms)}">${m(ms)}</b><small data-rcs data-t0="FCFA · ${ctr}">FCFA · ${ctr}</small>`)}</div>
    ${pms ? `<div class="sub" style="text-align:center">${pctTxt(ms, pms)} vs ${cycleLabel(pmk)}</div>` : ''}
    <div class="rl">${parts.map((x, i) => { const pc = Math.round(x.s / ms * 100) + ' %'; return `<button data-act="ringHl" data-v="${i}" data-n="${esc(x.c)}" data-a="${m(x.s)}" data-p="${pc}"><i style="background:${shade(i)}"></i><b>${esc(x.c)}</b><span class="n">${m(x.s)}</span><em>${pc}</em></button>`; }).join('')}</div>`
      : `<div class="emptyst"><div class="big">0<small>FCFA</small></div><div class="sub">Rien dépensé sur le ${cycleLabel(mk)}</div></div>`) + money + `<div class="lbl" style="margin-top:18px">D'où vient l'argent</div>` + fixVarHtml(x => inMk(x, mk)) + incomeHtml(x => inMk(x, mk)) + postesHtml(cats) + r50 + `<div class="lbl" style="margin-top:18px">Regrets du cycle</div>` + regretHtml(x => inMk(x, mk));
  }

  return `
  <h1>Analyses</h1>
  <div class="seg gap">${[['jour', "Aujourd'hui"], ['semaine', 'Cette semaine'], ['mois', 'Cycle'], ['annee', 'Année']].map(([k, l]) => `<button class="${ui.aSeg === k ? 'on' : ''}" data-act="aseg" data-v="${k}">${l}</button>`).join('')}</div>
  <div class="card gap">${top}</div>
  ${ui.aSeg === 'annee' ? '' : (() => { const cm = mkOf(t), cc = courses().filter(x => inMk(x, cm)), ct = cc.reduce((q, x) => q + x.amt, 0); const wk = ui.aSeg === 'semaine' || ui.aSeg === 'jour', ro = wk ? outOf(x => x.d >= mon && x.d <= t) : outOf(x => inMk(x, mk)); return `<button class="scanl" data-act="go" data-v="courses" style="margin-top:14px;color:var(--ink)">${SCAN_ICO}<span style="flex:1">Mes courses</span><span class="sub">${cc.length ? m(ct) + ' ce cycle' : 'Aucune ce cycle'}</span><span class="chev">›</span></button><div class="rdo"><span>Repas dehors<small>${wk ? 'cette semaine' : mk === cmk ? 'ce cycle' : cycleLabel(mk)}</small></span><b class="${ro.n ? '' : 'in'}">${outTxt(ro)}</b></div>`; })()}
  <div class="kpis akpi gap">
    <div class="card"><span class="sub">Taux d'épargne</span><b>${rate === null ? '–' : rate + ' %'}</b><span class="sub">${rate === null ? '' : m(ep) + ' mis de côté sur ' + m(recv) + ' reçus'}</span></div>
    <div class="card"><span class="sub">Frais du cycle</span><b>${m(spentCat('Frais', mk))}</b><span class="sub">${m(fraisY)} sur l'année</span></div>
  </div>
  ${feeRoutes.length ? `<h2>Frais du cycle <small>${m(spentCat('Frais', mk))}</small></h2><div class="card list">${feeRoutes.map(r => `<div class="it">${ci('Frais')}<div class="t"><b>${esc(r.k)}</b><span>${r.n} fois</span></div><span class="amt">${m(r.f)}</span></div>`).join('')}</div>` : ''}
  <h2>Par cycle de paie</h2>
  <div class="card list">${cycles.map(c => `<div class="it"><div class="t"><b>${cap(cycleLabel(c.mk))}</b><span>Reçu ${m(c.recv)} · dépensé ${m(c.spent)} · épargné ${m(c.saved)}</span></div><span class="amt ${c.rate !== null && c.rate < 0 ? 'o' : c.rate ? 'pos' : ''}">${c.rate === null ? '–' : c.rate + ' %'}</span></div>`).join('')}</div>
  <h2>Besoins et envies</h2>
  <div class="card">${nd + ev ? `<div class="row"><b style="font-size:22px">${np} %</b><span class="sub grow">besoins</span><b style="font-size:22px;color:var(--or)">${100 - np} %</b><span class="sub">envies · ${m(ev)}</span></div><div class="split"><i style="width:${np}%"></i><i class="o" style="width:${100 - np}%"></i></div>` : '<div class="empty">Rien de marqué</div>'}</div>
  <h2>Petites dépenses</h2>
  <div class="card"><div class="row"><div class="grow"><div class="big" style="font-size:30px">${m(smallS)}</div><div class="sub">en ${sm.length} dépense${sm.length > 1 ? 's' : ''} sur ce cycle</div></div>${smallS ? `<span class="pill o">≈ ${m(smallS * 12)} sur l'année</span>` : ''}</div><div class="sub" style="margin-top:10px"></div></div>
  <h2>Écarts non justifiés</h2>
  <div class="card"><div class="row"><div class="grow"><b style="font-size:22px">${m(ec)}</b><div class="sub">${cap(cycleLabel(pmk))} : ${m(pec)}${pec && ec < pec ? ' · ta saisie devient plus solide' : ''}</div></div></div></div>`;
}

function vEpargne() {
  const tot = epTotal(), free = epFree(), locked = epLocked(), lib = chargesM() ? (free / chargesM()).toFixed(1).replace('.', ',') : null;
  const loans = openLoans(), lentT = loans.reduce((s, l) => s + l.amt, 0);
  const log = sortTx(S.tx.filter(t => epFlow(t) || (t.t === 'trf' && isEp(t.acc) && isEp(t.to)))).slice(0, 6);
  return `
  <h1>Épargne</h1>
  <div class="card hero gap"><div class="lbl">Patrimoine net</div><div class="big">${m(reste() + tot + wishTotal() - debtsTotal())}<small>FCFA</small></div>${S.debts.filter(d => d.kind === 'fixe').reduce((t, d) => t + debtLeft(d), 0) ? `<div class="sub" style="margin-top:4px">Hors prêt étudiant : ${m(reste() + tot + wishTotal() - debtsTotal() + S.debts.filter(d => d.kind === 'fixe').reduce((t, d) => t + debtLeft(d), 0))}</div>` : ''}${nwCurve()}
  <div class="lk"><div><b>${m(reste())}</b><span>quotidien</span></div><div><b>${m(free)}</b><span>épargne</span></div>${locked ? `<div><b>${m(locked)}</b><span>bloqué</span></div>` : ''}${debtsTotal() ? `<div><b>−${m(debtsTotal())}</b><span>dettes</span></div>` : ''}</div>
  ${lib !== null ? `<div class="row" style="margin-top:12px"><span class="pill">≈ ${S.hide ? '•••' : lib} mois de liberté</span></div>` : ''}</div>
  ${(() => {
    const goals = S.ep.filter(x => goalMode(x)), plain = S.ep.filter(x => !goalMode(x) && !x.locked), lockedP = S.ep.filter(x => !goalMode(x) && x.locked);
    const row = x => `<button class="it" data-act="editEnv" data-v="${x.id}">${epIco(x)}<div class="t"><b>${esc(x.name)}</b><span>${DEF_NOTES.includes(x.note) ? '' : esc(x.note)}</span></div><span class="amt">${m(E[x.id])}</span></button>`;
    return `${goals.length ? goalFigs() : ''}
    ${plain.length ? `<h2>Comptes d'épargne <small>${m(plain.reduce((t, x) => t + E[x.id], 0))}</small></h2><div class="card list">${plain.map(row).join('')}</div>` : ''}
    <button class="btn gap" data-act="openSaisie" data-v="trf-ep">Virement vers l'épargne</button>
    ${lockedP.length ? `<h2>Épargne bloquée <small>${m(lockedP.reduce((t, x) => t + E[x.id], 0))}</small></h2><div class="card list">${lockedP.map(row).join('')}</div>
    <div class="inline">${lockedP.map(x => `<button class="btn sm sec" data-act="interest" data-v="${x.id}">Intérêts${lockedP.length > 1 ? ' · ' + esc(x.name) : ''}</button>`).join('')}</div>` : ''}
    <button class="lnk" data-act="envNew">+ Nouveau compte d'épargne</button>`;
  })()}
  <h2>Derniers virements</h2>
  <div class="card list">${log.length ? log.map(t => { const f = epFlow(t); return `<button class="it" data-act="tx" data-v="${t.id}">${ci('Épargne')}<div class="t"><b>${esc(f >= 0 ? placeName(t.t === 'rev' ? t.acc : t.to).replace('Épargne · ', '') : 'Retrait de ' + placeName(t.acc).replace('Épargne · ', ''))}</b><span>${fmtShort(t.d)} · ${t.t === 'rev' ? esc(t.cat) : 'fait par toi'}</span></div><span class="amt ${f >= 0 ? 'pos' : ''}">${f >= 0 ? '+' : '−'}${m(Math.abs(f) || t.amt)}</span></button>`; }).join('') : '<div class="empty">Aucun virement</div>'}</div>
  `;
}

function vReglages() {
  const sw = (k, on) => `<button class="sw ${on ? 'on' : ''}" data-act="sw" data-v="${k}" role="switch" aria-checked="${on}"></button>`;
  const bk = S.lastBackup ? new Date(S.lastBackup) : null;
  return `<div class="rg">${backBtn()}
  <h1>Réglages</h1>
  <div class="card row gap"><button class="av avp" data-act="photoPick" aria-label="${S.photo ? 'Changer la photo' : 'Ajouter une photo'}" style="width:56px;height:56px;font-size:20px">${avatar()}<i>${S.photo ? '' : '+'}</i></button><div class="grow"><div class="field" style="box-shadow:none;background:var(--card2);height:40px"><input data-f="name" placeholder="Ton prénom" maxlength="30" value="${esc(S.name)}" aria-label="Prénom"></div><div class="sub" style="margin-top:4px">Suivi depuis le ${fmtShort(S.since)} ${S.since.slice(0, 4)} · ${S.tx.length} opérations</div><div class="inline" style="margin-top:6px"><button class="lnk2" data-act="photoPick">${S.photo ? 'Changer la photo' : 'Ajouter ta photo'}</button>${S.photo ? `<button class="lnk2" data-act="photoDel" style="color:var(--sub)">Retirer</button>` : ''}</div></div></div>
  <h2>Apparence</h2>
  <div class="seg">${[[null, 'Noir'], ['clair', 'Clair']].map(([k, l]) => `<button class="${S.theme === k ? 'on' : ''}" data-act="setTheme" data-v="${k ?? ''}">${l}</button>`).join('')}</div>
  <h2>Sécurité</h2>
  <div class="card list">
    <div class="it"><div class="t"><b>Face ID</b></div>${sw('face', S.lock.face && !!S.lock.cred)}</div>
    <div class="it"><div class="t"><b>Code de secours</b>${S.lock.pin ? '<span>4 chiffres</span>' : ''}</div>${S.lock.pin ? `<button class="btn sm sec" data-act="pinOff">Retirer</button>` : `<button class="btn sm sec" data-act="pinSet">Choisir</button>`}</div>
    ${S.lock.pin ? `<button class="it" data-act="lockNow"><div class="t"><b>Verrouiller</b></div><span class="chev">›</span></button>` : ''}
  </div>
  <h2>Alertes</h2>
  <div class="card list">
    <div class="it"><div class="t"><b>Alertes de budget</b></div>${sw('alerts', S.alerts)}</div>
    <div class="it"><div class="t"><b>Seuil d'alerte</b></div><div class="field" style="height:38px;box-shadow:none;background:var(--card2);width:96px"><select id="seuil" aria-label="Seuil d'alerte">${[70, 80, 90, 100].map(v => `<option value="${v}" ${S.seuil === v ? 'selected' : ''}>${v} %</option>`).join('')}</select></div></div>
  </div>
  <h2>Budget et charges</h2>
  <div class="card list">
    <button class="it" data-act="tab" data-v="budget"><div class="t"><b>Budget sur salaire fixe</b></div><span class="chev">›</span></button>
    <div class="it"><div class="t"><b>Salaire fixe net</b><span>Ce qui dépasse compte comme commission</span></div><span class="acsf" style="width:130px"><input id="salFixe" inputmode="numeric" placeholder="0" value="${S.fixe ? nb(S.fixe) : ''}" aria-label="Salaire fixe net"></span></div>
    <div class="it"><div class="t"><b>Jour de paie</b><span>${fmtShort(cycleRange(mkOf(today())).start)} – ${fmtShort(cycleRange(mkOf(today())).end)}</span></div><div class="field" style="height:38px;box-shadow:none;background:var(--card2);width:84px"><select id="payDay" aria-label="Jour de paie">${Array.from({length:31}, (_, i) => `<option value="${i + 1}" ${(S.payDay || 28) === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div></div>
    ${budgetTotal() ? `<button class="it" data-act="tab" data-v="budget"><div class="t"><b>Charges fixes prévues</b><span>Plan du cycle en cours</span></div><span class="amt">${m(budgetTotal())}</span></button>` : `<div class="it"><div class="t"><b>Charges fixes par mois</b></div><div class="field" style="height:38px;box-shadow:none;background:var(--card2);width:130px"><input data-f="charges" inputmode="numeric" placeholder="0" value="${S.charges ? nb(S.charges) : ''}" style="text-align:right" aria-label="Charges par mois"></div></div>`}
    <button class="it" data-act="go" data-v="rappels"><div class="t"><b>Rappels de paiement</b><span>${S.rem.length ? S.rem.length + ' rappel' + (S.rem.length > 1 ? 's' : '') : ''}</span></div><span class="chev">›</span></button>
  </div>
  <h2>Comptes <small>Solde de départ au ${fmtShort(S.since)}</small></h2>
  <div class="card list set acl">${S.acc.map(a => `<div class="it acr">${logo(a.id)}<div class="t"><b>${esc(a.name)}</b><span>aujourd'hui <i>${m(B[a.id])}</i></span></div><label class="acs"><small>départ</small><span class="acsf">${sgnBtn('start-' + a.id)}<input id="start-${a.id}" data-start="${a.id}" data-signed="1" inputmode="numeric" placeholder="0" value="${sfmt(a.start)}" aria-label="Solde de départ ${esc(a.name)}"></span></label></div>`).join('')}</div>
  <h2>Sauvegarde en ligne</h2>
  <div class="card list">
    <div class="it"><span class="dot${SY.on && !SY.err ? ' ok' : ''}"></span><div class="t"><b>${SY.on ? 'Connectée' : 'Pas connectée'}</b>${SY.on ? `<span>${esc(syStatus())}</span>` : ''}</div>${SY.on ? `<button class="btn sm sec" data-act="syNow">Synchroniser</button>` : `<button class="btn sm" data-act="syOpen">Connecter</button>`}</div>
  </div>
  <h2>Sauvegarde et export</h2>
  <div class="card list">
    <div class="it"><div class="t"><b>Sauvegarder</b><span>${bk ? 'Dernière : ' + fmtShort(iso(bk)) + ' à ' + pad(bk.getHours()) + ':' + pad(bk.getMinutes()) : 'Drive ou Fichiers'}</span></div><button class="btn sm sec" data-act="backup">Sauvegarder</button></div>
    <div class="it"><div class="t"><b>Restaurer</b></div><button class="btn sm sec" data-act="restore">Choisir</button></div>
    <div class="it"><div class="t"><b>Exporter vers Excel</b><span>.xlsx</span></div><button class="btn sm sec" data-act="export">Exporter</button></div>
  </div>
  <h2>Revue et saisie</h2>
  <div class="card list">
    <button class="it" data-act="go" data-v="revue"><div class="t"><b>Revue du dimanche</b></div><span class="chev">›</span></button>
    <button class="it" data-act="go" data-v="envies"><div class="t"><b>Liste d'envies</b><span>${S.envies.length} en réflexion${S.envSaved ? ' · ' + m(S.envSaved) + ' économisés' : ''}</span></div><span class="chev">›</span></button>
    <button class="it" data-act="go" data-v="journal"><div class="t"><b>Historique complet</b></div><span class="chev">›</span></button>
  </div>
  <h2>Données</h2>
  <div class="card list"><button class="it" data-act="wipe"><div class="t"><b style="color:var(--or)">${ui.wipeArmed ? 'Touche encore pour tout effacer' : 'Effacer toutes les données'}</b><span>${SY.on ? 'La copie en ligne reste' : ''}</span></div></button></div>
  <p class="note" style="text-align:center;opacity:.5">Version ${VERSION} · ${BUILD}</p></div>`;
}

const CAL_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M12 13v4M10 15h4"/></svg>';
function remNext(day) { const t = today(), y = +t.slice(0, 4), mo = +t.slice(5, 7); const last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  let d = Math.min(day, last(y, mo)), s = y + '-' + pad(mo) + '-' + pad(d); if (s >= t) return s;
  const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1; return ny + '-' + pad(nm) + '-' + pad(Math.min(day, last(ny, nm))); }
function icsHref(list) { const j = JSON.stringify(list.map(x => ({id:x.id, n:x.name, a:x.amt, f:x.fee || 0, day:x.day, s:remNext(x.day)})));
  return '/api/ics?d=' + btoa(unescape(encodeURIComponent(j))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function vRappels() {
  return `${backBtn()}<div class="row" style="align-items:center"><h1 class="grow">Rappels de paiement</h1>${S.rem.length > 1 ? `<a class="calb" href="${icsHref(S.rem)}" data-ics="1" aria-label="Ajouter tous les rappels au calendrier">${CAL_ICO}</a>` : ''}</div>
  ${(() => { const up = upcomingOf(mkOf(today())).filter(u => u.act === 'payRem'), t = today(), DEL = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
    return S.rem.length ? `<div class="dlist">${S.rem.slice().sort((a, b) => a.day - b.day).map(x => { const u = up.find(q => q.v === x.id), st = !u ? '' : u.paid ? 'payé' : u.d < t ? 'date passée' : 'le ' + fmtShort(u.d);
      return `<div class="drow rmr${u && u.paid ? ' paid' : u && u.d < t ? ' late' : ''}"><div class="dtop"><button class="dmain" data-act="payRem" data-v="${x.id}"><span class="dav">${x.day}</span><span class="dtx"><b>${esc(x.name)}</b><span><i>${m(x.amt)}</i>${x.fee ? ' + ' + nb(x.fee) + ' de frais' : ''} · ${esc(accOf(x.acc)?.name || '')}${st ? ` <em>${st}</em>` : ''}</span></span></button><span class="dacts"><a class="dic" href="${icsHref([x])}" data-ics="1" aria-label="Ajouter ${esc(x.name)} au calendrier">${CAL_ICO}</a><button class="dic del${ui.remDel === x.id ? ' sure' : ''}" data-act="remDel" data-v="${x.id}" aria-label="Retirer">${ui.remDel === x.id ? '<b>Sûr ?</b>' : DEL}</button></span></div></div>`; }).join('')}</div>` : '<div class="empty" style="padding:14px 0">Aucun rappel.</div>'; })()}
  <button class="btn gap" data-act="remNew">+ Ajouter un rappel</button>
  ${S.rem.length ? `<a class="lnk" href="${webcalHref(S.rem)}">Le calendrier ne s'ouvre pas ? S'abonner aux rappels</a>` : ''}`;
}
function webcalHref(list) { try { return 'webcal://' + location.host + icsHref(list); } catch (e) { return icsHref(list); } }
function remModal() {
  // nouveau rappel en feuille, comme la saisie : Annuler ferme sans rien enregistrer
  ui.modal = 'rem';
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Nouveau rappel</b><button data-act="remAdd" style="font-weight:700">Ajouter</button></div>

  <div class="field"><input id="remName" placeholder="Nom" maxlength="30"></div>
  <div class="two gap"><div class="field"><input id="remAmt" inputmode="numeric" placeholder="Montant"><span class="sub">FCFA</span></div><div class="field"><span class="sub">Le</span><select id="remDay">${Array.from({length:31}, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></div></div>
  <div class="field gap"><span class="sub">Frais</span><input id="remFee" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Payé avec</span><select id="remAcc">${dailyAccs().map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
  <div class="field gap"><span class="sub">Catégorie</span><select id="remCat">${CATS().map(c => `<option>${c}</option>`).join('')}</select></div>
  <button class="btn gap" data-act="remAdd">Ajouter le rappel</button>`);

}

const IC_REG = '<svg viewBox="0 0 24 24"><path d="M10 15v4a3 3 0 003 3l4-9V2H5.7a2 2 0 00-2 1.7l-1.4 9a2 2 0 002 2.3zM17 2h2.7A2.3 2.3 0 0122 4v7a2.3 2.3 0 01-2.3 2H17"/></svg>';
// regrets : les dépenses que tu as marquées toi-même à la revue du dimanche
function regretHtml(pred) {
  const l = S.tx.filter(t => t.t === 'dep' && t.regret && pred(t)), tot = l.reduce((q, t) => q + t.amt, 0);
  if (!tot) return '<div class="sub" style="padding:6px 0">Aucun regret noté. Tu les marques à la revue du dimanche.</div>';
  const by = {}; l.forEach(t => { by[t.cat] = (by[t.cat] || 0) + t.amt; });
  return `<div class="rgs"><b>${m(tot)}<small> FCFA</small></b><span>en ${l.length} dépense${l.length > 1 ? 's' : ''} que tu regrettes</span></div>
  <div class="list">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="it">${ci(c)}<div class="t"><b>${esc(c)}</b><span>${Math.round(v / tot * 100)} %</span></div><span class="amt">${m(v)}</span></div>`).join('')}</div>`;
}
const GAP_CAUSES = ['Opération oubliée', 'Frais oubliés', 'Mauvais montant', 'Mauvais compte', 'Transfert non noté', 'Je ne sais pas'];
// combien de revues (les 8 dernières) ont eu cette cause
const causeWeeks = c => (S.revHist || []).slice(-8).filter(h => h.gaps.some(g => g.cause === c)).length;
const ordSem = n => n === 1 ? '1re semaine' : n + 'e semaine';
// la revue ne se fait que le dimanche, une fois ; les autres jours tu retrouves ta dernière revue, en lecture
const canReview = (t = today()) => dOf(t).getDay() === 0 && !S.reviews['sun:' + t];
function lastReview() {
  const h = (S.revHist || []).filter(x => x.at).sort((a, b) => b.at - a.at)[0];
  if (h) return h;
  const ts = Object.values(S.reviews || {}).filter(x => typeof x === 'number').sort((a, b) => b - a)[0]; // revue faite avant qu'on garde le détail
  if (ts) return {at:ts, d:iso(new Date(ts)), gaps:[], old:true};
  const r = S.revDraft; // une revue commencée mais pas terminée : on montre ce que tu avais vérifié
  if (r && r.ok && Object.keys(r.ok).length) return {d:r.d || today(), gaps:[], partial:true, bal:r.ok};
  if (r && r.real && Object.keys(r.real).length) return {d:r.d || today(), gaps:[], partial:true, bal:r.real}; // revue commencée avec l'ancienne version
  return null;
}
function vRevueLast() {
  const h = lastReview(), t = today(), dw = dOf(t).getDay(), next = addDays(t, dw === 0 ? 7 : 7 - dw);
  const nextTxt = `Prochaine revue : dimanche ${fmtShort(next)}`;
  if (!h) return `${backBtn()}<div class="sub">Revue du dimanche</div><h1>Pas encore de revue terminée</h1><div class="sub">${nextTxt}</div><div class="sub" style="margin-top:4px">En attendant, tes soldes maintenant :</div>
  <div class="rvs2">${dailyAccs().map(a => `<div class="rvr"><div class="rvh">${logo(a.id, true)}<div class="rvn"><b>${esc(a.name)}</b><span>dans Cauris</span></div><div class="rvb"><b>${sfmt(B[a.id]) || '0'}</b></div></div></div>`).join('')}</div>`;
  const gl = h.gaps || [];
  return `${backBtn()}<div class="sub">Revue du dimanche · ${fmtDay(h.d)}</div><h1>Ta dernière revue</h1>
  ${h.spent != null || h.regrets ? `<div class="lk" style="margin-top:14px">${h.spent != null ? `<div><b>${m(h.spent)}</b><span>dépensé la semaine</span></div>` : ''}<div><b>${h.regrets || 0}</b><span>regret${(h.regrets || 0) > 1 ? 's' : ''}</span></div><div><b class="${gl.length ? 'in' : ''}">${gl.length}</b><span>écart${gl.length > 1 ? 's' : ''}</span></div></div>` : ''}
  <h2>${gl.length ? 'Les écarts et leur cause' : 'Tes soldes'}</h2>
  ${gl.length ? `<div class="rvs2">${gl.map(g => { const n = causeWeeks(g.cause); return `<div class="rvr"><div class="rvh">${logo(g.acc, true)}<div class="rvn"><b>${esc(g.cause)}</b><span>${esc(accOf(g.acc)?.name || '')}${n > 1 ? ' · ' + ordSem(n) : ''}</span></div><div class="rvb"><b class="in">${g.gap > 0 ? '+' : '−'}${nb(Math.abs(g.gap))}</b></div></div></div>`; }).join('')}</div>`
    : `<div class="sub" style="margin-top:6px">${h.partial ? 'Commencée, pas terminée : voici les comptes que tu avais confirmés.' : h.old ? 'Tous tes soldes avaient été vérifiés.' : 'Tout était juste.'}</div>`}
  ${h.bal ? `<div class="rvs2">${dailyAccs().filter(a => h.bal[a.id] != null).map(a => `<div class="rvr"><div class="rvh">${logo(a.id, true)}<div class="rvn"><b>${esc(a.name)}</b><span>vérifié</span></div><div class="rvb"><b>${sfmt(h.bal[a.id]) || '0'}</b></div></div></div>`).join('')}</div>` : ''}
  <div class="sub" style="margin-top:16px;text-align:center">${nextTxt}</div>`;
}
function vRevue() {
  const t = today(), wk = 'sun:' + t;
  if (!(S.revDraft && S.revDraft.step === 3) && !canReview(t)) return vRevueLast();
  if (!S.revDraft || S.revDraft.wk !== wk) S.revDraft = {wk, d:t, step:1, real:null};
  const r = S.revDraft;
  if (r.step === 1) {
    const week = rangeSpent(wk, t), last = rangeSpent(addDays(wk, -7), addDays(wk, -1));
    const lent = openLoans().reduce((s, l) => s + l.amt, 0);
    const wtx = S.tx.filter(x => x.d >= wk && x.d <= t), by = {};
    wtx.forEach(x => { if (x.t === 'dep') by[x.cat] = (by[x.cat] || 0) + x.amt; const f = feeOf(x); if (f) by.Frais = (by.Frais || 0) + f; });
    const cats = Object.entries(by).map(([c, v]) => ({c, s:v})).filter(x => x.s).sort((a, b) => b.s - a.s);
    const main = cats.slice(0, 6), rest = cats.slice(6).reduce((q, x) => q + x.s, 0), parts = rest ? main.concat([{c:'Autres', s:rest}]) : main, tot = parts.reduce((q, x) => q + x.s, 0);
    const days = []; sortTx(wtx.filter(x => x.t !== 'rev' || true)).forEach(x => { let g = days.find(d => d.d === x.d); if (!g) days.push(g = {d:x.d, l:[]}); g.l.push(x); });
    return `${backBtn()}<div class="stepper"><i class="on"></i><i></i></div>
    <div class="sub">Revue du dimanche · 1 sur 2</div><h1>Ta semaine</h1>
    ${tot ? `<div class="glance">${ringChart(parts.map(x => x.s), tot, `<b data-rc data-t0="${m(week)}">${m(week)}</b><small data-rcs data-t0="FCFA · depuis lundi">FCFA · depuis lundi</small>`)}</div>
    <div class="sub" style="text-align:center">${last ? pctTxt(week, last) + ' vs la semaine dernière (' + m(last) + ')' : 'Rien la semaine dernière'}</div>
    <div class="rl">${parts.map((x, i) => { const pc = Math.round(x.s / tot * 100) + ' %'; return `<button data-act="ringHl" data-v="${i}" data-n="${esc(x.c)}" data-a="${m(x.s)}" data-p="${pc}"><i style="background:${shade(i)}"></i><b>${esc(x.c)}</b><span class="n">${m(x.s)}</span><em>${pc}</em></button>`; }).join('')}</div>`
      : `<div class="emptyst"><div class="big">0<small>FCFA</small></div><div class="sub">Rien dépensé depuis lundi${last ? ' · ' + m(last) + ' la semaine dernière' : ''}</div></div>`}
    <div class="lk" style="margin-top:18px"><div><b>${S.envies.length}</b><span>envie${S.envies.length > 1 ? 's' : ''} en réflexion</span></div><div><b>${m(lent)}</b><span>à récupérer</span></div></div>
    ${days.length ? `<h2>Les opérations</h2>${days.map(g => `<div class="day"><span>${fmtDay(g.d)}</span><span>${daySpent(g.d) ? '−' + m(daySpent(g.d)) : ''}</span></div><div class="list jl">${g.l.map(x => x.t === 'dep' ? `<div class="rgw${x.regret ? ' on' : ''}">${txRow(x)}<button class="rgt" data-act="regret" data-v="${x.id}" aria-label="${x.regret ? 'Retirer le regret' : 'Je regrette cette dépense'}">${IC_REG}</button></div>` : txRow(x)).join('')}</div>`).join('')}${wtx.some(x => x.t === 'dep') ? '<div class="sub" style="margin-top:10px">Touche le pouce sur une dépense qui ne valait pas le coup.</div>' : ''}` : ''}
    <button class="btn gap brandb" data-act="revNext">Continuer : tes soldes</button>`;
  }
  if (r.step === 3) { // ce que la revue t'apprend : les écarts de la semaine et leur cause
    const gl = Object.entries(r.gaps || {}).filter(([, g]) => g.cause);
    return `${backBtn()}<div class="sub">Revue du dimanche · terminée</div><h1>Ce qui a causé les écarts</h1>
    <div class="rvs2">${gl.map(([id, g]) => { const n = causeWeeks(g.cause); return `<div class="rvr"><div class="rvh">${logo(id, true)}<div class="rvn"><b>${esc(g.cause)}</b><span>${esc(accOf(id)?.name || '')}${n > 1 ? ' · ' + ordSem(n) : ''}</span></div><div class="rvb"><b class="${n > 1 ? 'in' : ''}">${g.gap > 0 ? '+' : '−'}${nb(Math.abs(g.gap))}</b></div></div></div>`; }).join('')}</div>
    ${(() => { const rep = [...new Set(gl.map(([, g]) => g.cause))].filter(c => c !== 'Je ne sais pas' && causeWeeks(c) > 1); return rep.length ? `<div class="sub" style="margin-top:14px">À surveiller cette semaine : <b style="color:var(--brand)">${rep.map(esc).join(', ')}</b>.</div>` : ''; })()}
    <button class="btn gap brandb" data-act="revClose">Fermer</button>`;
  }
  // tes soldes : le solde que Cauris calcule maintenant (toutes tes opérations jusqu'à cette minute), à comparer avec chaque appli.
  // « Juste » le confirme ; « Autre » pour recopier le vrai solde ; un écart ne se corrige que par toi.
  r.ent = r.ent || {}; r.ok = r.ok || {};
  const accs = dailyAccs(), CHK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const stOf = a => { const e = r.ent[a.id]; if (e != null && e !== B[a.id]) return 'gap'; if (r.ok[a.id] === B[a.id] || (e != null && e === B[a.id])) return 'ok'; return r.open === a.id ? 'edit' : 'todo'; };
  const rows = accs.map(a => {
    const st = stOf(a), e = r.ent[a.id], gap = e != null ? e - B[a.id] : 0;
    return `<div class="rvr ${st}">
      <div class="rvh">${logo(a.id, true)}<div class="rvn"><b>${esc(a.name)}</b><span>${st === 'gap' ? `Sur ton appli : ${sfmt(e) || '0'}` : 'Dans Cauris'}</span></div>
        <div class="rvb"><b>${sfmt(B[a.id]) || '0'}</b>${st === 'gap' ? `<em>écart ${gap > 0 ? '+' : '−'}${nb(Math.abs(gap))}</em>` : ''}</div></div>
      ${st === 'ok' ? `<div class="rva"><span class="rvok">${CHK}Juste</span><button class="rvl" data-act="rvEdit" data-v="${a.id}">Modifier</button></div>`
        : st === 'todo' ? `<div class="rva"><button class="prm" data-act="rvOk" data-v="${a.id}">Juste</button><button class="rvl" data-act="rvEdit" data-v="${a.id}">Autre montant</button></div>`
        : `<div class="rvf">${sgnBtn('real-' + a.id)}<input id="real-${a.id}" inputmode="numeric" data-real="${a.id}" data-signed="1" value="${e != null ? sfmt(e) : ''}" placeholder="Solde sur ton appli" aria-label="Solde réel ${esc(a.name)}"><span>FCFA</span></div>
          ${st === 'gap' ? (() => { const c = ((r.gaps || {})[a.id] || {}).cause; return `<div class="rvq"><span>Pourquoi ?</span>${GAP_CAUSES.map(x => `<button class="rvc${c === x ? ' on' : ''}" data-act="gapCause" data-v="${a.id}" data-c="${esc(x)}">${esc(x)}</button>`).join('')}</div>
          ${c ? `<div class="rva"><button class="prm" data-act="gapFound" data-v="${a.id}">${c === 'Je ne sais pas' ? 'Saisir quand même' : 'Saisir la correction'}</button><button class="rvl" data-act="gapLost" data-v="${a.id}">Noter l'écart</button></div>` : ''}`; })() : ''}`}
    </div>`;
  }).join('');
  const left = accs.filter(a => stOf(a) !== 'ok').length;
  return `${backBtn()}<div class="stepper"><i class="on"></i><i class="on"></i></div>
  <div class="sub">Revue du dimanche · 2 sur 2</div><h1>Tes soldes</h1>
  <div class="sub">Compare avec chaque appli, maintenant.</div>
  ${(() => { const h = (S.revHist || []).slice(-8), by = {}; h.forEach(x => [...new Set(x.gaps.map(g => g.cause))].forEach(c => { if (c && c !== 'Je ne sais pas') by[c] = (by[c] || 0) + 1; })); const top = Object.entries(by).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1])[0]; return top ? `<div class="rvwarn">${esc(top[0])} · ${top[1]} semaines sur ${h.length}</div>` : ''; })()}
  <div class="rvs2">${rows}</div>
  ${accs.filter(a => stOf(a) === 'todo').length > 1 ? `<div class="inline" style="justify-content:center;margin-top:12px"><button class="rvl" data-act="rvAll">Tout le reste est juste</button></div>` : ''}
  <button class="btn gap brandb" data-act="revDone" ${left ? 'disabled' : ''}>${left ? `${left} compte${left > 1 ? 's' : ''} à vérifier` : 'Terminer la revue'}</button>`;
}

// jour de paie : ce que tu fais à la main quand ton salaire arrive, dans l'ordre (rien ne part tout seul)
function paySteps(st) {
  const mk = mkOf(st.d), {start, end} = cycleRange(mk), out = [], half = Math.round(st.amt / 2);
  const saved = S.tx.filter(t => t.t === 'trf' && isEp(t.to) && !isEp(t.acc) && t.d >= st.d && inMk(t, mk)).reduce((q, t) => q + t.amt, 0);
  out.push({name:'Épargne · 50 %', sub: saved ? `${m(Math.min(saved, half))} mis de côté` : 'La moitié de ton salaire', amt:half, ok: saved >= half, act:'payEp', v:st.id});
  S.debts.forEach(dt => { if (dt.kind !== 'fixe' || !dt.sched || !dt.sched.length) return; const si = schedInfo(dt);
    const j = si.next >= 0 && si.rows[si.next].d <= end ? si.next : si.rows.findIndex(r => !isFeeRow(r) && r.d >= start && r.d <= end);
    if (j >= 0) out.push({name:dt.name, sub:'Échéance · depuis SG courant', amt:si.rows[j].amt, ok:!!si.paid[j], act:'schedOk', v:dt.id + '|' + j}); });
  const up = upcomingOf(mk);
  up.filter(x => x.act === 'goalOk').forEach(x => out.push(Object.assign({}, x, {sub:x.paid ? 'Versé' : x.sub, ok:x.paid})));
  up.filter(x => x.act === 'payRem' || x.act === 'debtPay').forEach(x => out.push(Object.assign({}, x, {sub:x.paid ? 'Payé' : (x.sub ? x.sub + ' · ' : '') + 'le ' + fmtShort(x.d), ok:x.paid})));
  // loyer : ta ligne du plan du cycle, s'il n'y a pas déjà un rappel pour lui
  const rent = planOf(mk).Loyer || 0;
  if (rent && !out.some(x => /loyer/i.test(x.name || ''))) { const paidR = spentCat('Loyer', mk); out.push({name:'Loyer', sub: paidR >= rent ? 'Payé' : paidR ? `${m(paidR)} déjà payés` : 'Selon ton plan du cycle', amt:rent, ok: paidR >= rent, act:'payRent', v:st.id}); }
  // épargne forcée : ton versement mensuel sur le compte bloqué, à chaque paie (même si le 30 tombe hors du cycle)
  { const bq = S.ep.find(x => x.id === 'bloq') || S.ep.find(x => x.locked) || S.ep.find(x => /bloqu/i.test(x.name || ''));
    if (bq) { for (let i = out.length - 1; i >= 0; i--) if (out[i].act === 'goalOk' && out[i].v === bq.id) out.splice(i, 1); // une seule ligne, la nôtre
      const mo = bq.mo || 30000 /* le versement du cycle en cours seulement, pas de cumul */, put = S.tx.filter(t => t.t === 'trf' && t.to === 'ep:' + bq.id && !isEp(t.acc) && t.d >= st.d && inMk(t, mk)).reduce((q, t) => q + t.amt, 0);
      out.push({name:'Épargne forcée', sub:'', amt:mo, ok:false, put, act:'payBloq', v:st.id + '~' + bq.id}); } }
  // famille : ce que tu envoies à la famille, montant que tu règles toi-même (repris d'une paie à l'autre)
  { const fam = S.payFam != null ? S.payFam : (planOf(mk).Famille || 0);
    out.push({name:'Famille', sub:'', amt:fam, ok:false, act:'payFam', v:st.id}); }
  // budgets : le montant réservé par ligne est le tien (modifiable), ce qui est fait vient de tes vraies opérations
  const sk = (S.paySkip || {})[st.id] || [], al = (S.payAlloc || {})[st.id] || {};
  out.forEach(x => { x.key = x.act + '|' + x.v; const base = x.amt;
    if (al[x.key] != null) x.amt = al[x.key];
    x.done = x.act === 'payEp' ? Math.min(saved, Math.max(x.amt, 0)) : x.act === 'payRent' ? spentCat('Loyer', mk) : x.act === 'payFam' ? spentCat('Famille', mk) : x.act === 'payBloq' ? x.put : x.ok ? base : 0;
    if (x.act === 'payEp' || x.act === 'payRent' || x.act === 'payFam' || x.act === 'payBloq') x.ok = x.amt > 0 && x.done >= x.amt;
    x.skip = !x.ok && sk.includes(x.key); });
  return out;
}
const lastSalary = () => S.tx.filter(t => t.t === 'rev' && t.cat === 'Salaire' && inMk(t, mkOf(today()))).sort((a, b) => (b.d + b.h).localeCompare(a.d + a.h))[0];
// comptes rangés selon ton usage : le plus utilisé pour tes opérations du quotidien (60 derniers jours) en premier, SG courant en dernier
function byUse(ids) {
  const from = addDays(today(), -60), n = {}, last = {};
  S.tx.forEach(t => { if (t.d < from || !['dep', 'pass', 'passout', 'lend', 'repay'].includes(t.t)) return; n[t.acc] = (n[t.acc] || 0) + 1; if (!last[t.acc] || t.d + (t.h || '') > last[t.acc]) last[t.acc] = t.d + (t.h || ''); });
  return ids.slice().sort((a, b) => (a === 'sg') - (b === 'sg') || (n[b] || 0) - (n[a] || 0) || String(last[b] || '').localeCompare(String(last[a] || '')) || ids.indexOf(a) - ids.indexOf(b));
}
function payFlush() {
  // enregistre les montants tapés dans le Jour de paie (sur iPhone, toucher Payer peut arriver avant la fin de la saisie)
  document.querySelectorAll('.pdin').forEach(el => { const [sid, key] = (el.dataset.pkey || '').split('#'); if (!sid || !key) return;
    S.payAlloc = S.payAlloc || {}; (S.payAlloc[sid] = S.payAlloc[sid] || {})[key] = num(el.value); if (key.startsWith('payFam|')) S.payFam = num(el.value); });
  save();
}
function paydayModal(id) {
  // jour de paie = tes budgets du cycle : 50 % réservés à l'épargne, le reste réparti sur tes charges fixes.
  // Rien n'est payé ni transféré ici : chaque ligne a son bouton, à toucher le jour où tu fais vraiment l'opération.
  const st = S.tx.find(t => t.id === id); if (!st) return;
  ui.modal = 'payday'; ui.payday = id;
  const steps = paySteps(st), live = steps.filter(x => !x.skip), ep = steps.find(x => x.act === 'payEp');
  const chg = live.filter(x => x.act !== 'payEp').reduce((q, x) => q + x.amt, 0), epA = ep && !ep.skip ? ep.amt : 0, free = st.amt - epA - chg;
  const CHK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const row = x => {
    const state = x.ok ? 'Fait' : x.skip ? 'Passé ce cycle' : x.done ? `${m(x.done)} fait · reste ${m(Math.max(x.amt - x.done, 0))}` : 'Réservé';
    const verb = ['payEp', 'goalOk', 'payBloq'].includes(x.act) ? 'Transférer' : 'Payer';
    return `<div class="pdr${x.ok ? ' ok' : ''}${x.skip ? ' skip' : ''}"><div class="t"><b>${esc(x.name)}</b><span>${state}</span></div>
      ${x.ok ? `<span class="amt">${m(x.amt)}</span><span class="pdn">${CHK}</span>` : `<input class="pdin" inputmode="numeric" data-pkey="${esc(id + '#' + x.key)}" value="${nb(x.amt)}" aria-label="Budget ${esc(x.name)}"${x.skip ? ' disabled' : ''}>
      <div class="pdact">${x.skip ? '' : `<button class="prm" data-act="${x.act === 'schedOk' ? 'schedPay' : x.act}" data-v="${esc(x.v)}" data-pay="1">${verb}</button>`}<button class="pskip" data-act="paySkip" data-v="${esc(id + '#' + x.key)}">${x.skip ? 'Reprendre' : 'Passer'}</button></div>`}</div>`; };
  openModal(`<div class="sh"><button data-act="payClose">Fermer</button><b>Jour de paie</b><span style="width:52px"></span></div>
  <div class="pdh"><span>Salaire du ${fmtShort(st.d)}</span><b>${m(st.amt)}<small> FCFA</small></b></div>
  <div class="lk acy pdsp"><div><b>${m(epA)}</b><span>épargne</span></div><div><b>${m(chg)}</b><span>charges</span></div><div><b class="${free < 0 ? 'neg' : 'in'}">${m(free)}</b><span>libre</span></div></div>
  <div class="pdl">${steps.map(row).join('')}</div>
  <div class="pdf">Ce sont tes budgets. Rien n'est payé tant que tu ne touches pas Payer ou Transférer.</div>`);
}
function upcomingOf(mk) {
  // dépenses datées du cycle : rappels, échéances du prêt, versements mensuels d'épargne, petits prêts à rendre (seulement ce que tu as saisi)
  const {start, end} = cycleRange(mk), out = [];
  const daysIn = day => { const l = []; for (let d = start; d <= end; d = addDays(d, 1)) { const n = +d.slice(8), last = new Date(+d.slice(0, 4), +d.slice(5, 7), 0).getDate(); if (n === Math.min(day, last)) l.push(d); } return l; };
  S.rem.forEach(r => daysIn(r.day).forEach(d => out.push({d, name:r.name, amt:r.amt + (r.fee || 0), sub:accOf(r.acc)?.name || '', paid:S.tx.some(x => x.t === 'dep' && x.rem === r.id && inMk(x, mk)), act:'payRem', v:r.id})));
  S.debts.forEach(dt => {
    if (dt.kind === 'fixe' && dt.sched && dt.sched.length) { const si = schedInfo(dt); si.rows.forEach((r, i) => { if (r.d >= start && r.d <= end && !isFeeRow(r)) out.push({d:r.d, name:dt.name, amt:r.amt, sub:'Échéance n° ' + (r.n || i + 1) + ' · SG courant', paid:si.paid[i], act:'tab', v:'dettes'}); }); }
    else if (dt.due && dt.due >= start && dt.due <= end && debtLeft(dt) > 0) out.push({d:dt.due, name:dt.name, amt:debtLeft(dt), sub:'Dette à rendre', paid:false, act:'debtPay', v:dt.id});
  });
  S.ep.forEach(x => { if (goalMode(x) === 'vers' && x.mo && (!x.until || ymOf(start) <= x.until)) daysIn(dayOf(x)).forEach(d => out.push({d, name:goalTitle(x) || 'Versement · ' + x.name, amt:x.mo, sub:'Vers ' + x.name + ' · au plus tard ce jour', paid:S.tx.some(t => t.t === 'trf' && t.to === 'ep:' + x.id && ymOf(t.d) === ymOf(d)), act:'goalOk', v:x.id})); });
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.name.localeCompare(b.name));
}
function vAvenir() {
  const t = today(), cmk = mkOf(t), mk = ui.avMk && ui.avMk >= cmk ? ui.avMk : cmk, {start, end} = cycleRange(mk);
  const l = upcomingOf(mk), tot = l.reduce((q, x) => q + x.amt, 0), paid = l.filter(x => x.paid).reduce((q, x) => q + x.amt, 0), left = tot - paid;
  let marked = false;
  const rows = l.map(x => { let pre = ''; if (!marked && mk === cmk && x.d >= t) { marked = true; pre = `<div class="tlnow"><span>Aujourd'hui · ${fmtShort(t)}</span></div>`; }
    return pre + `<button class="tl ${x.paid ? 'done' : x.d < t ? 'late' : ''}" data-act="${x.act}" data-v="${x.v}"><div class="date"><small>${MS[dOf(x.d).getMonth()]}</small><b>${dOf(x.d).getDate()}</b></div><div class="t"><b>${esc(x.name)}</b><span>${x.paid ? 'Payé' : x.d < t ? 'Date passée' : esc(x.sub)}</span></div><span class="amt">${m(x.amt)}</span></button>`; }).join('')
    + (!marked && mk === cmk && l.length ? `<div class="tlnow"><span>Aujourd'hui · ${fmtShort(t)}</span></div>` : '');
  return `${backBtn()}<h1>À venir</h1>
  <div class="mnav"><button data-act="avMk" data-v="${prevMk(mk)}" ${mk > cmk ? '' : 'disabled'} aria-label="Cycle précédent">‹</button><b>${cap(cycleLabel(mk))}<span class="sub" style="display:block;font-weight:500">${fmtShort(start)} – ${fmtShort(end)}</span></b><button data-act="avMk" data-v="${nextMk(mk)}" ${nextMk(mk) <= nextMk(nextMk(cmk)) ? '' : 'disabled'} aria-label="Cycle suivant">›</button></div>
  ${l.length ? `<div class="lbl" style="margin-top:14px">Reste à payer</div><div class="big">${m(left)}<small>FCFA</small></div>
  <div class="bar" style="height:3px;margin-top:10px"><i style="width:${tot ? Math.round(paid / tot * 100) : 0}%"></i></div>
  <div class="lk"><div><b>${m(paid)}</b><span>payé</span></div><div><b>${m(tot)}</b><span>prévu au total</span></div><div><b>${l.filter(x => !x.paid).length}</b><span>à venir</span></div></div>
  <div class="tll">${rows}</div>`
  : `<div class="emptyst"><div class="sub">Rien de daté sur ce cycle</div><button class="btn sm" data-act="go" data-v="rappels" style="margin:16px auto 0">+ Ajouter un rappel</button></div>`}`;
}
function vEnvies() {
  // un coffre par envie : tu y mets de l'argent à la main, tu n'achètes que quand il est plein
  const IC = {add:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', out:'<svg viewBox="0 0 24 24"><path d="M9 14l-4-4 4-4M5 10h9a5 5 0 010 10h-2"/></svg>', buy:'<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', del:'<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>'};
  const rows = S.envies.map(e => { const b = Math.max(wishBal(e.id), 0), p = e.price ? Math.min(Math.round(b / e.price * 100), 100) : 0, full = b >= e.price;
    return `<div class="drow wsh${full ? ' full' : ''}"><div class="dtop"><div class="dmain"><span class="dav">${esc((e.name || '?')[0].toUpperCase())}</span><span class="dtx"><b>${esc(e.name)}</b><span>${full ? '<i>Coffre plein, prêt à acheter</i>' : `<i>${m(b)}</i> sur ${m(e.price)} · ${p} %`}</span></span></div>
      <span class="dacts"><button class="dic wv" data-act="wishIn" data-v="${e.id}" aria-label="Verser dans le coffre">${IC.add}<small>Verser</small></button>${b > 0 ? `<button class="dic del" data-act="wishOut" data-v="${e.id}" aria-label="Retirer de l'argent">${IC.out}</button>` : ''}${full ? `<button class="dic" data-act="wishBuy" data-v="${e.id}" aria-label="Je l'achète">${IC.buy}</button>` : ''}<button class="dic del${ui.debtDel === e.id ? ' sure' : ''}" data-act="envDrop" data-v="${e.id}" aria-label="Laisser tomber">${ui.debtDel === e.id ? '<b>Sûr ?</b>' : IC.del}</button></span></div>
      <span class="dbar"><i style="width:${p}%"></i></span></div>`; }).join('');
  return `${backBtn()}
  <h1>Liste d'envies</h1>
  <div class="sub" style="margin:-4px 0 14px">Un coffre par envie. Tu y mets de l'argent à la main, et tu achètes quand il est plein.</div>
  ${S.envSaved ? `<div class="lk" style="margin-bottom:14px"><div><b>${m(S.envSaved)}</b><span>économisés sur des envies laissées</span></div>${wishTotal() ? `<div><b>${m(wishTotal())}</b><span>dans tes coffres</span></div>` : ''}</div>` : ''}
  <div class="dlist">${rows || '<div class="empty" style="padding:14px 0">Ta liste est vide.</div>'}</div>
  <button class="btn gap" data-act="envNewW">+ Ajouter une envie</button>`;
}
function wishNewModal() {
  // nouvelle envie en feuille : crée aussi son coffre, Annuler ferme sans rien enregistrer
  ui.modal = 'envie';
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Nouvelle envie</b><button data-act="envAdd" style="font-weight:700">Créer</button></div>
  <div class="sub" style="margin:2px 4px 8px">Son coffre est créé en même temps. Tu y verses de l'argent quand tu veux.</div>
  <div class="field gap"><input id="envName" placeholder="Ce qui te fait envie" maxlength="40"></div>
  <div class="field gap"><span class="sub">Prix</span><input id="envPrice" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <button class="btn gap" data-act="envAdd">Créer l'envie et son coffre</button>`);
}
function wishModal(id, dir) {
  const e = S.envies.find(x => x.id === id); if (!e) return;
  ui.modal = 'wish'; ui.wishId = id; ui.wishDir = dir;
  const b = Math.max(wishBal(id), 0), left = Math.max(e.price - b, 0);
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>${dir === 'in' ? 'Coffre · ' : 'Retirer · '}${esc(e.name)}</b><button data-act="wishSave" style="font-weight:700">OK</button></div>
  <div class="sub" style="margin:2px 4px 8px">${m(b)} dans le coffre${dir === 'in' && left ? ' · il manque ' + m(left) : ''}</div>
  <div class="field gap"><span class="sub">Montant</span><input id="wAmt" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">${dir === 'in' ? 'Depuis' : 'Vers'}</span><select id="wAcc"><option value="">Choisis le compte</option>${dailyAccs().map(a => `<option value="${a.id}">${esc(a.name)} · ${m(B[a.id])}</option>`).join('')}</select></div>
  ${dir === 'in' ? feeBox('wFee', 'wish') : ''}
  <button class="btn gap" data-act="wishSave">${dir === 'in' ? 'Mettre dans le coffre' : 'Retirer du coffre'}</button>`);
}
function wishBuyModal(id) {
  const e = S.envies.find(x => x.id === id); if (!e) return;
  ui.modal = 'wishbuy'; ui.wishId = id;
  const b = Math.max(wishBal(id), 0);
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Acheter · ${esc(e.name)}</b><button data-act="wishBuySave" style="font-weight:700">OK</button></div>
  <div class="sub" style="margin:2px 4px 8px">Payé avec le coffre (${m(b)}). Ça compte comme une dépense.</div>
  <div class="field gap"><span class="sub">Prix payé</span><input id="wbAmt" inputmode="numeric" value="${nb(Math.min(e.price, b))}" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Poste</span><select id="wbCat">${CATS().map(c => `<option${c === 'Loisirs' ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
  <div class="field gap"><span class="sub">S'il reste de l'argent</span><select id="wbAcc"><option value="">Choisis le compte</option>${dailyAccs().map(a => `<option value="${a.id}">Retour sur ${esc(a.name)}</option>`).join('')}</select></div>
  <button class="btn gap" data-act="wishBuySave">J'ai acheté</button>`);
}

function vPrete() {
  const loans = openLoans();
  return `${backBtn()}
  <h1>Argent prêté</h1>
  <div class="card list gap">${loans.length ? loans.map(l => `<div class="it" style="flex-wrap:wrap"><span class="av" style="width:38px;height:38px;font-size:14px;background:var(--card2);color:var(--ink)">${esc((l.who || '?')[0].toUpperCase())}</span><div class="t"><b>${esc(l.who)}</b><span>Prêté le ${fmtShort(l.d)} · depuis ${esc(placeName(l.acc))}${l.label ? ' · ' + esc(l.label) : ''}</span></div><span class="amt">${m(l.amt)}</span><div class="inline" style="flex-basis:100%;margin-left:50px"><button class="btn sm sec" data-act="lentBack" data-v="${l.id}">Remboursé</button></div></div>`).join('') : '<div class="empty">Personne.</div>'}</div>
  <h2>Noter un prêt</h2>
  <div class="field"><input id="lentName" placeholder="À qui" maxlength="30"></div>
  <div class="field gap"><input id="lentAmt" inputmode="numeric" placeholder="Montant"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Sorti de</span><select id="lentAcc">${S.acc.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
  <div class="field gap"><input id="lentNote" placeholder="Note (ex. rembourse fin du mois)" maxlength="40"></div>
  <button class="btn gap" data-act="lentAdd">Noter le prêt</button>`;
}

const isFeeRow = r => !!r.fees && !r.principal;
function schedInfo(d) {
  const rows = d.sched || [];
  const txOf = rows.map(() => null);
  S.tx.forEach(t => {
    if (t.t !== 'dep' || t.debt !== d.id || t.sched == null) return;
    let i = t.schedD ? rows.findIndex(r => r.d === t.schedD) : t.sched;
    if (i >= 0 && i < rows.length && !txOf[i]) txOf[i] = t;
  });
  const pre = rows.map((r, i) => !txOf[i] && (r.st === 'paid' || r.d < S.since));
  const paid = rows.map((r, i) => !!txOf[i] || pre[i]);
  let last = -1; paid.forEach((p, i) => { if (p) last = i; });
  const inst = rows.map((r, i) => i).filter(i => !isFeeRow(rows[i]));
  return {rows, paid, last, next: paid.findIndex(p => !p), pre, txOf, inst, instPaid: inst.filter(i => paid[i]).length};
}
function debtIcon(d) { return ci(d.kind === 'fixe' ? 'Éducation' : 'Dettes'); }

function vDettes() {
  const fixed = S.debts.filter(d => d.kind === 'fixe'), vari = S.debts.filter(d => d.kind !== 'fixe');
  const tot = debtsTotal();
  const anim = ui._last !== 'dettes';
  const fixedCard = d => {
    const left = debtLeft(d), paidPct = d.total ? Math.round((d.total - left) / d.total * 100) : 0;
    const {rows, paid, next, pre, txOf, inst, instPaid} = schedInfo(d);
    if (!rows.length) return `<div class="card hero gap">
      <div class="lbl">${esc(d.name)} · reste à rembourser</div><div class="big">${m(left)}<small>FCFA</small></div>
      <div class="inline"><button class="btn sm" data-act="schedImport" data-v="${d.id}">Ajouter le tableau</button><button class="btn sm sec" data-act="debtPay" data-v="${d.id}">Noter un paiement</button><button class="btn sm sec" data-act="debtDel" data-v="${d.id}">${ui.debtDel === d.id ? 'Confirmer' : 'Retirer'}</button></div></div>`;
    const nx = next >= 0 ? rows[next] : null, end = rows[rows.length - 1];
    const cost = rows.reduce((t, r, i) => t + (paid[i] ? 0 : Math.max(0, r.amt - (r.principal || 0))), 0);
    const hasSplit = rows.some(r => r.principal != null);
    const monYr = iso => MS[dOf(iso).getMonth()] + ' ' + iso.slice(0, 4);
    const inDays = iso => { const n = daysBetween(today(), iso); return n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : n > 0 ? 'dans ' + n + ' jours' : 'depuis ' + (-n) + ' jour' + (-n > 1 ? 's' : ''); };
    const payAcc = accOf('sg') || S.acc[0];
    const parts = r => [['Capital', r.principal, 'g'], ['Intérêts', r.interest, 'o'], ['Taxe', r.tax, 'n'], ['Assurance', r.ins, 'n'], ['Frais', r.fees, 'n']].filter(x => x[1]);
    const detail = r => parts(r).map(([l, v]) => `${l} ${m(v)}`).join(' · ');
    const no = (r, i) => r.n || pad(i + 1);
    const lo = Math.max(0, next < 0 ? rows.length - 3 : next - 1);
    const show = ui.schedAll === d.id ? rows.map((r, i) => i) : rows.map((r, i) => i).filter(i => i >= lo && i < lo + 6);
    let yr = '';
    const rowHtml = i => {
      const r = rows[i], open = ui.schedOpen === d.id + '|' + i, y = r.d.slice(0, 4);
      const head = ui.schedAll === d.id && y !== yr ? (yr = y, `<div class="yr">${y}</div>`) : '';
      const pill = paid[i] ? `<span class="pill${pre[i] ? ' n' : ''}">${pre[i] ? 'Réglé' : 'Payé'}</span>` : i === next ? `<span class="pill o">${r.d < today() ? 'En retard' : 'Prochaine'}</span>` : '';
      return `${head}<button class="it sch${paid[i] ? ' done' : ''}${ui.justPaid === d.id + '|' + i ? ' just' : ''}" data-act="schedRow" data-v="${d.id}|${i}"><div class="date"><small>${MS[dOf(r.d).getMonth()]}</small><b>${dOf(r.d).getDate()}</b></div><div class="t"><b>${m(r.amt)}</b><span>N° ${esc(String(no(r, i)))}${r.after != null ? ' · reste ' + m(r.after) : ''}</span></div>${pill}</button>
      ${open ? `<div class="schd">${hasSplit ? detail(r) || 'Pas de détail' : fmtDay(r.d)}${txOf[i] ? `<br>Noté le ${fmtShort(txOf[i].d)} sur ${esc(placeName(txOf[i].acc))} · <a data-act="tx" data-v="${txOf[i].id}">voir</a>` : pre[i] ? '<br>Réglé avant ton suivi, sans toucher à tes comptes' : ''}</div>` : ''}`;
    };
    return `<div class="card hero gap">
      <div class="lbl">${esc(d.name)}</div>
      <div class="big">${m(left)}<small>FCFA</small></div>
      ${d.total ? `<div class="sub">sur ${m(d.total)}</div>` : ''}
      ${d.total ? `<div class="bar${anim ? ' grow' : ''}" style="margin-top:16px;height:6px"><i class="g" style="width:${Math.min(Math.max(paidPct, 0), 100)}%"></i></div>` : ''}
      <div class="lk">${d.total ? `<div><b>${paidPct} %</b><span>remboursé</span></div>` : ''}<div><b>${instPaid}/${inst.length}</b><span>échéances</span></div><div><b>${monYr(end.d)}</b><span>dernière</span></div></div>
    </div>
    ${nx ? `<div class="card gap nextd">
      <div class="row"><div class="date${nx.d < today() ? ' late' : ''}"><small>${MS[dOf(nx.d).getMonth()]}</small><b>${dOf(nx.d).getDate()}</b></div><div class="grow"><b>Prochaine échéance</b><div class="sub">${inDays(nx.d)} · n° ${esc(String(no(nx, next)))}</div></div><span class="amt">${m(nx.amt)}</span></div>
      ${hasSplit && nx.principal != null ? `<div class="split">${parts(nx).map(([l, v, c]) => `<i class="${c}" style="flex:${v}"></i>`).join('')}</div><div class="legend">${parts(nx).map(([l, v, c]) => `<span><em class="${c}"></em>${l} ${m(v)}</span>`).join('')}</div>` : ''}
      <button class="btn gap" data-act="schedOk" data-v="${d.id}|${next}">Valider · payé depuis ${esc(payAcc.name)}</button>
    </div>` : `<div class="card gap"><div class="row">${debtIcon(d)}<div class="grow"><b>Prêt entièrement remboursé</b><div class="sub">Dernière échéance le ${fmtShort(end.d)} ${end.d.slice(0, 4)}</div></div></div></div>`}
    
    <h2>Échéancier <button class="fold${ui.schedAll === d.id ? ' on' : ''}" data-act="schedAll" data-v="${d.id}" aria-label="${ui.schedAll === d.id ? 'Plier' : 'Tout voir'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button></h2>
    <div class="card list">${show.map(rowHtml).join('')}</div>`;
  };
  // petits prêts : une ligne fine par personne, actions en icônes
  const IC_PAY = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', IC_DEL = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
  const icBtns = (payAct, payV, delAct, delV, done) => `<span class="dacts">${done ? '' : `<button class="dic" data-act="${payAct}" data-v="${payV}" aria-label="Noter un remboursement">${IC_PAY}</button>`}<button class="dic del${ui.debtDel === delV ? ' sure' : ''}" data-act="${delAct}" data-v="${delV}" aria-label="Retirer">${ui.debtDel === delV ? '<b>Sûr ?</b>' : IC_DEL}</button></span>`;
  const dueTxt = (due, left) => due && left > 0 ? `<em class="${due < today() ? 'late' : due <= addDays(today(), 7) ? 'soon' : ''}">${due < today() ? 'promis le ' : 'le '}${fmtShort(due)}</em>` : '';
  const varRow = d => {
    const left = debtLeft(d), p = d.total ? Math.min(Math.max(Math.round((d.total - left) / d.total * 100), 0), 100) : 0;
    const pays = sortTx(S.tx.filter(t => (t.t === 'dep' || t.t === 'repay') && t.debt === d.id)), intr = d.borrowed && d.total > d.borrowed ? d.total - d.borrowed : 0, open = ui.dOpen === d.id;
    return `<div class="drow"><div class="dtop"><button class="dmain" data-act="dOpen" data-v="${d.id}"><span class="dav">${esc((d.name || '?')[0].toUpperCase())}</span><span class="dtx"><b>${esc(d.name)}</b><span>${left > 0 ? `reste <i>${m(left)}</i> sur ${m(d.total)}` : 'remboursé'} ${dueTxt(d.due, left)}</span></span></button>${icBtns('debtPay', d.id, 'debtDel', d.id, left <= 0)}</div>
      ${d.total ? `<span class="dbar"><i style="width:${p}%"></i></span>` : ''}
      ${open ? `<div class="ddet">${intr ? `<div>Emprunté ${m(d.borrowed)} · intérêts ${m(intr)} (${rateTxt(intr, d.borrowed)})</div>` : ''}${d.monthly ? `<div>${m(d.monthly)} par mois</div>` : ''}${pays.length ? pays.slice(0, 5).map(t => `<div>${fmtShort(t.d)} · ${esc(placeName(t.acc))}${t.fee ? ' · ' + nb(t.fee) + ' de frais' : ''}<span>−${m(t.amt)}</span></div>`).join('') : '<div>Aucun remboursement noté</div>'}</div>` : ''}</div>`;
  };
  const lendRow = l => `<div class="drow"><div class="dtop"><div class="dmain"><span class="dav">${esc((l.who || '?')[0].toUpperCase())}</span><span class="dtx"><b>${esc(l.who)}</b><span>te doit <i>${m(l.amt)}</i> · depuis ${esc(placeName(l.acc))} ${dueTxt(l.due, l.amt)}</span></span></div>${icBtns('lentBack', l.id, 'lendDel', l.id, false)}</div></div>`;
  return `
  <h1>Dettes</h1>
  <div class="card hero gap"><div class="lbl">Reste à rembourser</div><div class="big">${m(tot)}<small>FCFA</small></div></div>
  <h2>Prêt</h2>
  ${fixed.map(fixedCard).join('') || `<div class="card"><div class="empty">Aucun prêt</div><div class="inline" style="justify-content:center"><button class="btn sm" data-act="schedImport" data-v="new">Importer le tableau</button></div></div>`}
  <h2>Petits prêts</h2>
  ${vari.length || openLoans().length ? `<div class="dlist">${vari.length ? `<div class="dgrp">Je dois</div>${vari.map(varRow).join('')}` : ''}${openLoans().length ? `<div class="dgrp">On me doit</div>${openLoans().map(lendRow).join('')}` : ''}</div>` : '<div class="empty" style="padding:14px 0">Aucun</div>'}
  <div class="inline" style="justify-content:center;margin-top:18px"><button class="btn sm sec" data-act="dAddOpen">+ Ajouter une dette</button></div>`;
}

function parseSched(txt) {
  const rows = [];
  const dateOf = c => {
    let mm = c.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (mm) return (mm[3].length === 2 ? '20' + mm[3] : mm[3]) + '-' + pad(+mm[2]) + '-' + pad(+mm[1]);
    mm = c.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return mm ? mm[1] + '-' + pad(+mm[2]) + '-' + pad(+mm[3]) : null;
  };
  const numOf = c => {
    c = String(c).replace(/[\s\u00a0\u202f]/g, '').replace(/FCFA|F$/i, '');
    if (/^-?\d{1,3}(\.\d{3})+$/.test(c)) c = c.replace(/\./g, '');
    return /^-?\d+([.,]\d+)?$/.test(c) ? Math.round(parseFloat(c.replace(',', '.'))) : null;
  };
  const KEYS = [[/^date/i, 'd'], [/^n[°o]|^num/i, 'n'], [/capital|amort/i, 'principal'], [/int[ée]r/i, 'interest'], [/taxe/i, 'tax'], [/assur/i, 'ins'], [/frais/i, 'fees'], [/reste|restant|solde/i, 'after'], [/statut|[ée]tat|pay[ée]/i, 'st'], [/[ée]ch[ée]ance|montant|mensualit/i, 'amt']];
  let map = null;
  String(txt || '').replace(/^\ufeff/, '').split(/\r?\n/).forEach(line => {
    if (!line.trim()) return;
    const raw = line.split(/\t|;|\|/).map(c => c.trim());
    if (!map && !raw.some(dateOf) && raw.filter(c => /[a-zé]/i.test(c)).length >= 3 && raw.some(c => /date/i.test(c))) {
      map = raw.map(c => { const k = KEYS.find(([re]) => re.test(c)); return k ? k[1] : null; });
      return;
    }
    if (map) {
      const r = {};
      raw.forEach((c, i) => { const k = map[i]; if (!k || c === '') return; if (k === 'd') r.d = dateOf(c); else if (k === 'st') { if (/pay|cpt|r[ée]gl|oui|^x$|✓/i.test(c)) r.st = 'paid'; } else if (k === 'n') r.n = c; else { const v = numOf(c); if (v != null) r[k] = v; } });
      if (!r.d) return;
      if (r.amt == null) r.amt = ['principal', 'interest', 'tax', 'ins', 'fees'].reduce((t, k) => t + (r[k] || 0), 0);
      if (!r.amt) return;
      rows.push(r); return;
    }
    const cells = raw.filter(Boolean);
    let di = cells.findIndex(dateOf); if (di < 0) return;
    const d = dateOf(cells[di]);
    const nums = cells.slice(di + 1).map(numOf).filter(v => v != null);
    if (!nums.length) return;
    const r = {d, amt: nums[0]};
    if (nums.length >= 4) Object.assign(r, {principal: nums[1], interest: nums[2], after: nums[3]});
    else if (nums.length === 3) Object.assign(r, {principal: nums[1], interest: nums[2]});
    else if (nums.length === 2) r.after = nums[1];
    if (/pay|cpt|r[ée]gl/i.test(line)) r.st = 'paid';
    rows.push(r);
  });
  return rows.sort((a, b) => a.d.localeCompare(b.d));
}

function schedModal(id) {
  const d = id === 'new' ? null : S.debts.find(x => x.id === id); if (id !== 'new' && !d) return;
  ui.modal = id; ui.schedDraft = null;
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Tableau d'amortissement</b><span style="width:52px"></span></div>
    ${d ? '' : `<div class="field"><span class="sub">Nom</span><input id="schedName" value="Prêt étudiant" maxlength="30"></div>`}
    <div class="inline"><button class="btn sm" data-act="schedFile">Fichier</button></div>
    
    <textarea id="schedTxt" class="ta" rows="5" placeholder="Date;Échéance;Capital;Intérêts;Reste"></textarea>
    <div class="prev" id="schedPrev" style="margin-top:10px"></div>
    <button class="btn gap" data-act="schedSave" data-v="${id}">Enregistrer le tableau</button>`);
}
function schedPreview() {
  const rows = parseSched($('schedTxt')?.value);
  ui.schedDraft = rows;
  const el = $('schedPrev'); if (!el) return;
  const done = rows.filter(r => r.st === 'paid' || r.d < S.since).length;
  el.innerHTML = rows.length ? `<b>${rows.length} ligne${rows.length > 1 ? 's' : ''}</b> du ${fmtShort(rows[0].d)} ${rows[0].d.slice(0, 4)} au ${fmtShort(rows[rows.length - 1].d)} ${rows[rows.length - 1].d.slice(0, 4)}${done ? ` · ${done} déjà réglée${done > 1 ? 's' : ''}` : ''}` : 'Aucune ligne reconnue pour l\'instant';
}

/* ---------- saisie ---------- */
function quickChips() {
  // raccourcis tirés de ton historique : même libellé, catégorie et compte saisis au moins deux fois en 90 jours.
  // Le montant proposé est le dernier que tu as payé, et tu peux le changer avant d'enregistrer. Sans libellé, seules les dépenses identiques se regroupent.
  const since = addDays(today(), -90), hr = new Date().getHours(), seen = {};
  S.tx.filter(t => t.t === 'dep' && t.d >= since && !t.rem && !t.debt && t.sched == null).sort((a, b) => (a.d + (a.h || '')).localeCompare(b.d + (b.h || ''))).forEach(t => {
    const lb = (t.label || '').trim().toLowerCase(), k = (lb || '#' + t.amt) + '|' + t.cat + '|' + t.acc, x = seen[k] || (seen[k] = {n:0, near:0});
    x.n++; x.l = (t.label || '').trim(); x.c = t.cat; x.ac = t.acc; x.amt = t.amt;
    const h = +(t.h || '12').slice(0, 2); if (Math.abs(h - hr) <= 2) x.near++;
  });
  return Object.values(seen).filter(x => x.n >= 2).sort((a, b) => (b.n + 2 * b.near) - (a.n + 2 * a.near)).slice(0, 6).map(x => [x.l, String(x.amt), x.c, x.ac]);
}

function openSaisie(pre = {}) {
  hideToast(); // le petit message s'efface dès que tu ouvres une opération
  const draft = !Object.keys(pre).length && S.opDraft && typeof S.opDraft === 'object' ? S.opDraft : null;
  saisie = Object.assign({mode:'dep', amt:'', d:today(), acc:'cash', to:'djamo', cat:'Transport travail', label:'', need:null, fee:'', env:S.ep[0].id, fromEnv:S.ep[0].id, revCat:'Salaire'}, draft || pre, draft ? {restored:true} : {});
  if (draft && (saisie.d > today() || saisie.d < S.since)) saisie.d = today();
  renderSaisie();
  $('veil').classList.add('on'); $('sheet').classList.add('on');
  if (!saisie.amt) setTimeout(() => $('sAmt')?.focus({preventScroll:true}), 60);
}
function closeSheet() { if (saisie) saisieKeep(true); if (ui.scan && ui.modal === 'course' && !ui.scan.editId && (ui.scan.items.length || legTot(ui.scan) || (ui.scan.trips || []).length || String(ui.scan.title || '').trim())) { S.courseDraft = JSON.parse(JSON.stringify(Object.assign({}, ui.scan, {open:null}))); save(); } ui.scan = null; $('veil').classList.remove('on'); $('sheet').classList.remove('on'); saisie = null; ui.modal = null; ui.payRet = false; }

function withoutEdit(fn) {
  // calcule les soldes comme si l'opération modifiée n'existait pas
  if (!saisie?.editId) return fn();
  const keep = S.tx; S.tx = S.tx.filter(t => t.id !== saisie.editId); calc();
  try { return fn(); } finally { S.tx = keep; calc(); }
}

// toute opération en cours de saisie est gardée à chaque frappe : si l'appli se ferme ou se met à jour, tu la retrouves en rouvrant Nouvelle opération
let sKeepT = 0;
function saisieKeep(now) {
  clearTimeout(sKeepT); const run = () => { const x = saisie; if (!x || x.editId || x._done) return; const has = +x.amt > 0 || ['label', 'lfrom', 'lto', 'who', 'tag'].some(k => String(x[k] || '').trim());
    if (!has) { if (S.opDraft) { delete S.opDraft; save(); } return; }
    const c = Object.assign({}, x); ['catOpen', 'open', 'xOpen', '_xa', 'restored', 'force'].forEach(k => delete c[k]); S.opDraft = JSON.parse(JSON.stringify(c)); save(); };
  if (now) run(); else sKeepT = setTimeout(run, 350);
}
function renderSaisie() {
  if (saisie && saisie.mode === 'rev' && saisie.revCat === 'Salaire' && accOf('sg')) saisie.acc = 'sg'; // salaire : toujours SG courant
  withoutEdit(() => {
    const s = saisie, a = +s.amt || 0, fee = +s.fee || 0;
    const src = s.acc === 'ep' ? 'ep:' + s.fromEnv : s.acc, dst = s.to === 'ep' ? 'ep:' + s.env : s.to;
    let prev = '', short = 0;
    if (s.mode === 'dep' && a) { const x = accOf(s.acc); short = a + fee - B[x.id]; prev = short > 0 ? `<span style="color:var(--or)">Pas assez sur ${esc(x.name)} : il manque <b style="color:var(--or)">${nb(short)}</b></span>` : `${esc(x.name)} : ${m(B[x.id])} → <b>${m(B[x.id] - a - fee)}</b>`; }
    if (s.mode === 'rev' && a) prev = s.acc === 'ep' ? `Va sur ton épargne : <b>hors reste à dépenser</b>` : `${esc(accOf(s.acc).name)} : ${m(B[s.acc])} → <b>${m(B[s.acc] + a)}</b>`;
    const fIn = s.mode === 'trf' && FEE_IN(dst) && fee > 0;
    if (s.mode === 'trf' && a) {
      short = a + (fIn ? 0 : fee) - balOf(src);
      if (short > 0) prev = `<span style="color:var(--or)">Pas assez sur ${esc(placeName(src))} : il manque <b style="color:var(--or)">${nb(short)}</b></span>`;
      else if (isEp(dst) && !isEp(src)) prev = `Ton reste à dépenser baisse de <b>${m(a + fee)}</b>`;
      else if (isEp(src) && !isEp(dst)) prev = `Ton reste à dépenser monte de <b>${m(a - fee)}</b>`;
      else prev = fee ? `Seuls les frais baissent ton reste : <b>−${m(fee)}</b>` : `Transfert neutre : ton reste ne change pas`;
    }
    const tile = (id, label, bal, sel, act) => `<button class="acct ${sel ? 'on' : ''}" data-act="${act}" data-v="${id}">${logo(id, true)}<span>${esc(label)}</span>${bal != null ? `<em>${m(bal)}</em>` : ''}</button>`;
    const daily = () => S.acc.filter(x => x.id !== 'sg').concat(S.acc.filter(x => x.id === 'sg')); // dépenses : comptes du quotidien d'abord, SG courant en dernier
    // choix du compte : une seule ligne avec le compte choisi ; on la touche pour voir la liste, on touche un compte, la liste se referme
    const accName = id => id === 'ep' ? 'Épargne' : (accOf(id) ? accOf(id).name : '');
    const accTiles = (sel, act, withEp) => {
      const ids = byUse((withEp ? S.acc : daily()).map(x => x.id)).concat(withEp ? ['ep'] : []);
      const bal = id => id === 'ep' ? epFree() : B[id];
      const CHEV = '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>', CHK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      const ico = id => id === 'ep' ? '<span class="lg sm ep">É</span>' : logo(id, true);
      if (s.open !== act) return `<button class="apick" data-act="accOpen" data-v="${act}">${ico(sel)}<span class="an">${esc(accName(sel))}</span><span class="ab">${m(bal(sel))}</span><span class="ach">${CHEV}</span></button>`;
      return `<div class="alist">${ids.map(id => `<button class="arow${sel === id ? ' on' : ''}" data-act="${act}" data-v="${id}">${ico(id)}<span class="an">${esc(accName(id))}</span><span class="ab">${m(bal(id))}</span><span class="ack">${sel === id ? CHK : ''}</span></button>`).join('')}</div>`;
    };
    const envChips = (key) => `<div class="chips">${S.ep.filter(x => key !== 'fromEnv' || !x.locked).map(x => `<button class="chip ${s[key] === x.id ? 'on' : ''}" data-act="sEnv" data-k="${key}" data-v="${x.id}">${esc(x.name)} · ${m(E[x.id])}</button>`).join('')}</div>`;
    const yd = addDays(today(), -1), isT = s.d === today(), isY = s.d === yd, canY = yd >= S.since;
    const dateRow = `<div class="lab">Date</div><div class="drow"><button class="chip ${isT ? 'on' : ''}" data-act="sDay" data-v="0">Aujourd'hui</button>${canY ? `<button class="chip ${isY ? 'on' : ''}" data-act="sDay" data-v="-1">Hier</button>` : ''}<label class="dpick ${!isT && !isY ? 'on' : ''}"><span>${isT || isY ? 'Autre jour' : fmtShort(s.d)}</span><input type="date" id="sDate" value="${s.d}" max="${today()}" min="${S.since}" aria-label="Choisir une date"></label></div>${canY ? '' : `<div class="dnote">Suivi depuis le ${fmtShort(S.since)} : pas de date avant</div>`}`;
    const lastFee = () => { const x = S.tx.slice().reverse().find(t => t.fee && t.t === s.mode && t.acc === (s.mode === 'trf' && s.acc === 'ep' ? 'ep:' + s.fromEnv : s.acc) && (s.mode !== 'trf' || t.to === (s.to === 'ep' ? 'ep:' + s.env : s.to))); return x ? x.fee : 0; };
    const lf = s.fee ? 0 : lastFee();
    const feeField = `<div class="ln"><span>Frais</span><input id="sFee" inputmode="numeric" placeholder="0" value="${esc(s.fee)}" style="text-align:right"><span>FCFA</span></div>${lf ? `<div class="chips" style="margin-top:8px"><button class="chip" data-act="sFeeLast" data-v="${lf}">Comme la dernière fois · ${nb(lf)}</button></div>` : ''}`;
    let body = '';
    if (s.mode === 'dep') body = `
      ${s.editId || s.rem || s.debt || (s.trajet && TRANS.includes(s.cat)) ? '' : `<div class="qact">${(() => { const d = S.courseDraft && Array.isArray(S.courseDraft.items) ? S.courseDraft : null, n = d ? d.items.length : 0, tr = d ? legTot(d) : 0;
        return `<button class="qa${d ? ' on' : ''}" data-act="courseNew"><span class="qi">${SCAN_ICO}</span><span class="qt"><b>${d ? 'Reprendre ta course' : 'Une course'}</b><small>${d ? (n ? n + ' article' + (n > 1 ? 's' : '') : 'En cours') + (tr ? ' · ' + nb(tr) + ' trajet' : '') : 'Articles et trajet'}</small></span></button>`; })()}<button class="qa" data-act="sTrajet"><span class="qi">${TRAJ_ICO}</span><span class="qt"><b>Un trajet</b><small>De → À</small></span></button></div>`}
      ${s.editId || s.rem || s.debt || (s.trajet && TRANS.includes(s.cat)) ? '' : (() => { const q = quickChips();
        return q.length ? `<div class="chips qk">${q.map(([l, v, c, ac]) => `<button class="chip" data-act="quick" data-v="${esc(l)}|${v}|${esc(c)}|${ac}">${esc(l || c)} <b>${nb(+v)}</b></button>`).join('')}</div>` : ''; })()}
      ${s.trajet && TRANS.includes(s.cat) ? (() => { // un trajet : de → à, le moyen, le prix dans le montant en haut
        const sug = pastLegs().filter(l => !(itemKey(l.from) === itemKey(s.lfrom) && itemKey(l.to) === itemKey(s.lto) && l.mode === (s.mode2 || ''))).slice(0, 5);
        return `<div class="lab">Trajet</div><div class="chips">${TRANS.filter(c => CATS().includes(c)).map(c => `<button class="chip${s.cat === c ? ' on' : ''}" data-act="sCatPick" data-v="${esc(c)}">${c === 'Déplacements' ? 'Déplacement' : esc(c)}</button>`).join('')}</div>
        <div class="lgt" style="margin-top:6px"><input id="sLf" value="${esc(s.lfrom || '')}" placeholder="De" autocomplete="off" aria-label="Départ"><span class="lga">→</span><input id="sLt" value="${esc(s.lto || '')}" placeholder="À" autocomplete="off" aria-label="Arrivée"></div>
        <div class="lgm">${MODES.map(md => `<button class="mchip${s.mode2 === md ? ' on' : ''}" data-act="sLegMode" data-v="${md}">${md}</button>`).join('')}</div>
        ${sug.length ? `<div class="chips csug">${sug.map(l => `<button class="chip" data-act="sLegSug" data-v="${esc(l.k)}">${esc(l.from || '…')} → ${esc(l.to || '…')}${l.mode ? ' · ' + esc(l.mode) : ''} <b>${nb(l.amt)}</b></button>`).join('')}</div>` : ''}`; })() : ''}
      <div class="lab">Payé avec</div>${accTiles(s.acc, 'sAcc')}
      ${s.trajet && TRANS.includes(s.cat) ? '' : `      <div class="lab">Catégorie</div>
      <button class="crow ${s.catOpen ? 'on' : ''}" data-act="sCatOpen">${ci(s.cat)}<span>${esc(s.cat)}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
      ${s.catOpen ? `<div class="cgrid">${CATS().map(c => `<button class="cg ${c === s.cat ? 'on' : ''}" data-act="sCatPick" data-v="${esc(c)}">${ci(c)}<span>${esc(c)}</span></button>`).join('')}</div>` : ''}`}
      ${(() => { // reste du poste sur le plan du cycle, avant de valider
        const mk0 = mkOf(s.d || today()), pl = planOf(mk0)[s.cat]; if (!pl) return '';
        const left = withoutEdit(() => pl - spentCat(s.cat, mk0)) - num(s.amt) - (s.cat === 'Frais' ? 0 : 0);
        return `<div class="crest${left < 0 ? ' over' : ''}">${esc(s.cat)} · ${left < 0 ? 'dépassé de ' + m(-left) : 'reste ' + m(left)}</div>`; })()}
      ${s.cat === 'Nourriture' ? `<div class="chips" style="margin-top:8px"><button class="chip${s.out ? ' on' : ''}" data-act="sOut">Repas dehors</button></div>` : ''}
      ${(() => { // options : une rangée discrète, une seule ouverte à la fois, chacune se referme
        const X = [['fee', 'Frais', +s.fee ? nb(+s.fee) : ''], ...(s.editId ? [] : [['chg', 'Monnaie rendue', +s.chg ? nb(+s.chg) : ''], ['plus', 'Deux comptes', +s.plus ? nb(+s.plus) : '']]), ['tag', 'Occasion', s.tag || '']];
        const chipsAcc = (sel, act) => `<div class="chips">${daily().filter(x => x.id !== s.acc).map(x => `<button class="chip ${sel === x.id ? 'on' : ''}" data-act="${act}" data-v="${x.id}">${esc(x.short)}</button>`).join('')}</div>`;
        const amtLn = (id, lab, val) => `<div class="ln"><span>${lab}</span><input id="${id}" inputmode="numeric" placeholder="0" value="${val ? nb(+val) : ''}" style="text-align:right"><span>FCFA</span></div>`;
        const o = s.xOpen, tags = o === 'tag' ? [...new Set(S.tx.slice().reverse().map(t => t.tag).filter(Boolean))].slice(0, 8) : [];
        const panel = !o ? '' : o === 'fee' ? amtLn('sFee', 'Frais', s.fee) + (lf ? `<div class="chips"><button class="chip" data-act="sFeeLast" data-v="${lf}">Comme la dernière fois · ${nb(lf)}</button></div>` : '')
          : o === 'chg' ? amtLn('sChg', 'Rendu', s.chg) + `<div class="xh">Arrivée sur</div>` + chipsAcc(s.chgAcc, 'sChgAcc')
          : o === 'plus' ? amtLn('sPlus', 'Payé avec', s.plus) + `<div class="xh">Depuis</div>` + chipsAcc(s.plusAcc, 'sPlusAcc')
          : (tags.length ? `<div class="chips">${tags.map(g => `<button class="chip ${s.tag === g ? 'on' : ''}" data-act="sTagPick" data-v="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : '') + `<div class="ln"><input id="sTag" placeholder="Nouvelle occasion" maxlength="30" value="${esc(s.tag || '')}"></div>`;
        return `<div class="xrow">${X.map(([k, l, v]) => `<button class="xt${o === k ? ' open' : ''}${v ? ' set' : ''}" data-act="sX" data-v="${k}">${l}${v ? ` <b>${esc(v)}</b>` : ''}</button>`).join('')}</div>
        ${o ? `<div class="xp${s._xa ? ' in' : ''}"><div class="xpb">${panel}</div><div class="xpa"><button class="link" data-act="sXClear" data-v="${o}">Retirer</button><button class="link ok" data-act="sX" data-v="${o}">OK</button></div></div>` : ''}`; })()}
      <div class="ln"><input id="sLabel" placeholder="Note (facultatif)" maxlength="40" value="${esc(s.label)}"></div>
      <div class="lab">Besoin ou envie</div>
      <div class="drow"><button class="chip ${s.need === 'besoin' ? 'on' : ''}" data-act="need" data-v="besoin">Besoin</button><button class="chip ${s.need === 'envie' ? 'on' : ''}" data-act="need" data-v="envie">Envie</button><span class="grow"></span>${s.editId ? '' : `<button class="link" data-act="toEnvies" style="font-size:13px">Liste d'envies ›</button>`}</div>`;
    if (s.mode === 'rev') body = `
      <div class="lab">Catégorie</div>
      <div class="chips">${REV_CATS.map(c => `<button class="chip ${s.revCat === c ? 'on' : ''}" data-act="revCat" data-v="${c}">${c}</button>`).join('')}</div>
      ${s.revCat === 'Salaire' && accOf('sg') ? `<div class="lab">Arrive sur</div><div class="fixacc">${logo('sg', true)}<span class="an">${esc(accOf('sg').name)}</span><span class="ab">${m(B.sg)}</span></div>` : `<div class="lab">Arrive sur</div>${accTiles(s.acc, 'sAcc', true)}
      ${s.acc === 'ep' ? envChips('env') : ''}`}
      <div class="ln"><input id="sLabel" placeholder="Note (facultatif)" maxlength="40" value="${esc(s.label)}"></div>`;
    if (s.mode === 'trf') body = `
      <div class="lab" style="display:flex;justify-content:space-between">De<button class="link" data-act="sSwap" style="font-size:12.5px">⇅ Inverser</button></div>${accTiles(s.acc, 'sAcc', true)}
      ${s.acc === 'ep' ? envChips('fromEnv') : ''}
      <div class="lab">Vers</div>${accTiles(s.to, 'sTo', true)}
      ${s.to === 'ep' ? envChips('env') : ''}
      ${feeField}
      ${fIn && a ? `<div class="fin"><span>Frais pris à l'arrivée</span><b>${esc(placeName(dst))} reçoit ${m(a - fee)}</b></div>` : ''}
      <div class="ln"><input id="sLabel" placeholder="Note (facultatif)" maxlength="40" value="${esc(s.label)}"></div>`;
    if (s.mode === 'pass') { const xk = s.pk === 'xch';
      body = `<div class="seg">${[['garde', 'Je garde pour lui'], ['xch', 'Échange']].map(([k, l]) => `<button class="${(xk ? 'xch' : 'garde') === k ? 'on' : ''}" data-act="sPk" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="ln" style="margin-top:12px"><input id="sWho" placeholder="${xk ? 'Avec qui (facultatif)' : 'Pour qui'}" maxlength="30" value="${esc(s.who || '')}"></div>
      ${xk ? `<div class="lab">Sorti de</div>${accTiles(s.acc, 'sAcc')}<div class="lab">Rendu sur</div>${accTiles(s.to, 'sTo')}<div class="sub" style="margin:8px 2px 0">Mets le montant avec les frais : c'est la personne qui les paie.</div>`
        : `<div class="lab">Reçu sur</div>${accTiles(s.acc, 'sAcc')}<div class="sub" style="margin:8px 2px 0">Pas à toi : ni revenu, ni dépense, ni dans tes 50 %.</div>`}`; }
    const canMode = !s.editId && !s.rem && !s.debt && !s.envId;
    $('sheetIn').innerHTML = `<div class="sai">
      <div class="sh"><button data-act="close">Annuler</button><b>${s.editId ? 'Modifier l\'opération' : 'Nouvelle opération'}</b><span style="width:52px"></span></div>
      ${s.restored ? `<div class="drft"><span>Ta saisie en cours, reprise</span><button class="rvl" data-act="sDraftDrop">Effacer</button></div>` : ''}
      ${canMode ? `<div class="stabs">${[['dep', 'Dépense'], ['rev', 'Revenu'], ['trf', 'Transfert'], ['pass', 'Pour quelqu\'un']].map(([k, l]) => `<button class="${s.mode === k ? 'on' : ''}" data-act="sMode" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
      <label class="amtbig">${s.mode === 'rev' && a ? '+' : ''}<input id="sAmt" inputmode="numeric" pattern="[0-9]*" autocomplete="off" enterkeyhint="done" placeholder="0" aria-label="Montant" value="${a ? nb(a) : ''}" style="width:${Math.max(1, a ? nb(a).length : 1) + .2}ch"><small>FCFA</small></label>
      <div class="prev">${prev || 'Tape le montant'}</div>
      ${body}
      ${dateRow}
      ${short > 0 && s.mode === 'dep' ? `<button class="btn or" style="margin-top:16px" data-act="refill">Approvisionner ${esc(accOf(s.acc).name)} d'abord</button>` : ''}
      <button class="btn${short > 0 ? ' sec' : ''}" style="margin-top:${short > 0 && s.mode === 'dep' ? 8 : 16}px" data-act="sSave" ${a && short <= 0 ? '' : 'disabled'}>Enregistrer</button>
      ${short > 0 && s.mode === 'dep' ? `<button class="link" style="display:block;margin:12px auto 0;font-size:13px" data-act="sForce">Enregistrer quand même : ${esc(accOf(s.acc).name)} passe à ${m(B[s.acc] - a)}</button>` : ''}</div>`;
  });
  saisieKeep();
}

function applyAlert(t, before) {
  if (t.t !== 'dep' || !S.alerts || !(planOf(mkOf(t.d))[t.cat] > 0)) return;
  const b = planOf(mkOf(t.d))[t.cat], after = spentCat(t.cat, mkOf(t.d)), p = Math.round(after / b * 100);
  if (after > b) notify(`${t.cat} : budget dépassé`, `${m(after)} sur ${m(b)}, soit +${m(after - b)} (+${Math.round((after - b) / b * 100)} %)`);
  else if (p >= S.seuil && before / b * 100 < S.seuil) notify(`${t.cat} : ${p} % du budget`, `Il reste ${m(b - after)} jusqu'à la fin du cycle`);
}

function saveSaisie() {
  if (saisie && saisie.mode === 'rev' && saisie.revCat === 'Salaire' && accOf('sg')) saisie.acc = 'sg'; // le salaire arrive toujours sur SG courant
  const s = saisie; if (!s) return; const a = +s.amt || 0; if (!a) return;
  const fee = +s.fee || 0;
  const src = s.acc === 'ep' ? 'ep:' + s.fromEnv : s.acc, dst = s.to === 'ep' ? 'ep:' + s.env : s.to;
  const ok = withoutEdit(() => {
    const plus = s.mode === 'dep' && !s.editId ? +s.plus || 0 : 0, chg = s.mode === 'dep' && !s.editId ? +s.chg || 0 : 0;
    if (plus && (!accOf(s.plusAcc) || s.plusAcc === s.acc)) { toast('Choisis le deuxième compte', false); return false; }
    if (chg && (!accOf(s.chgAcc) || s.chgAcc === s.acc)) { toast('Choisis le compte où la monnaie est arrivée', false); return false; }
    if (plus && plus >= a) { toast('Le deuxième compte paie moins que le total', false); return false; }
    if (plus && plus > B[s.plusAcc]) { toast(`Solde insuffisant sur ${accOf(s.plusAcc).name}`, false); return false; }
    if (s.mode === 'dep' && a + fee + chg - plus > B[s.acc] && !s.force) { toast(`Solde insuffisant sur ${accOf(s.acc).name}`, false); return false; }
    if (s.mode === 'trf') {
      if (src === dst || (s.acc === 'ep' && s.to === 'ep' && s.fromEnv === s.env)) { toast('Choisis deux comptes différents', false); return false; }
      if (a + (FEE_IN(dst) ? 0 : fee) > balOf(src)) { toast(`Solde insuffisant sur ${placeName(src)}`, false); return false; }
      if (FEE_IN(dst) && fee >= a) { toast('Les frais dépassent le montant envoyé', false); return false; }
    }
    return true;
  });
  if (!ok) return;
  const base = {id:s.editId || uid(), amt:a, d:s.d || today(), h:s.h || now(), label:(s.label || '').trim()};
  let t;
  if (s.mode === 'pass') {
    const who = (s.who || '').trim().slice(0, 30);
    if (s.pk === 'xch') { if (!accOf(s.to) || s.to === s.acc) { toast('Choisis deux comptes différents', false); return; } if (a > B[s.acc]) { toast(`Solde insuffisant sur ${accOf(s.acc).name}`, false); return; }
      t = Object.assign(base, {t:'trf', acc:s.acc, to:s.to, label:'Échange' + (who ? ' · ' + who : ''), xch:true}); }
    else { if (!who) { toast('Pour qui ?', false); return; } t = Object.assign(base, {t:'pass', acc:s.acc, who}); }
  } else
  if (s.mode === 'dep' && s.trajet && TRANS.includes(s.cat) && (String(s.lfrom || '').trim() || String(s.lto || '').trim() || s.mode2)) { const f = String(s.lfrom || '').trim().slice(0, 40), to = String(s.lto || '').trim().slice(0, 40); base.leg = {dir:'a', from:f, to, mode:s.mode2 || ''}; if (!base.label) base.label = (f || '…') + ' → ' + (to || '…') + (s.mode2 ? ' (' + s.mode2 + ')' : ''); }
  else if (s.mode === 'dep' && s.editId) base.leg = undefined;
  if (s.mode === 'dep') t = Object.assign(base, {t:'dep', acc:s.acc, cat:s.cat, out:s.cat === 'Nourriture' && s.out ? true : undefined, need:s.need, tag:(s.tag || '').trim().slice(0, 30) || undefined, rem:s.rem || undefined, debt:s.debt || undefined, sched:s.sched != null ? s.sched : undefined, schedD:s.schedD || undefined, fee:fee || undefined});
  else if (s.mode === 'rev') t = Object.assign(base, {t:'rev', acc:s.acc === 'ep' ? 'ep:' + s.env : s.acc, cat:s.revCat});
  else t = Object.assign(base, {t:'trf', acc:src, to:dst, fee}, FEE_IN(dst) && fee ? {feeIn:true} : {});
  snap();
  const before = t.t === 'dep' ? spentCat(t.cat, mkOf(t.d)) - (s.editId ? (S.tx.find(x => x.id === s.editId)?.cat === t.cat ? S.tx.find(x => x.id === s.editId).amt : 0) : 0) : 0;
  if (s.editId) { const i = S.tx.findIndex(x => x.id === s.editId), old = S.tx[i]; if (old && old.items && t.t === 'dep') { t.items = old.items; t.shop = old.shop; } S.tx[i] = t; }
  else S.tx.push(t);
  if (s.envId) S.envies = S.envies.filter(e => e.id !== s.envId);
  // la monnaie rendue sur un autre compte, et le complément payé avec un autre compte, sont des transferts liés (pas des dépenses)
  if (t.t === 'dep' && !s.editId) {
    if (+s.chg && accOf(s.chgAcc)) S.tx.push({id:uid(), t:'trf', amt:+s.chg, acc:t.acc, to:s.chgAcc, d:t.d, h:t.h, label:'Monnaie rendue', link:t.id});
    if (+s.plus && accOf(s.plusAcc)) S.tx.push({id:uid(), t:'trf', amt:+s.plus, acc:s.plusAcc, to:t.acc, d:t.d, h:t.h, label:'Complément de paiement', link:t.id});
  }
  const after = s.after;
  const backPay = ui.payRet && ui.payday, isSal = !s.editId && t.t === 'rev' && t.cat === 'Salaire';
  if (!s.editId) delete S.opDraft; s._done = true;
  save(); closeSheet(); render();
  if (after) { setTimeout(() => openSaisie(after), 350); toast('Transfert enregistré, place au paiement'); return; }
  if (isSal) { toast('Salaire enregistré'); setTimeout(() => paydayModal(t.id), 350); return; } // jour de paie : s'ouvre quand tu saisis ton salaire, quelle que soit la date
  if (backPay) setTimeout(() => paydayModal(ui.payday), 350);
  toast(s.editId ? 'Opération modifiée' : t.t === 'pass' ? `Gardé pour ${t.who}` : t.xch ? 'Échange enregistré' : t.t === 'dep' ? `Dépense enregistrée · reste ${m(reste())}` : t.t === 'rev' ? 'Revenu enregistré' : 'Transfert enregistré');
  applyAlert(t, before);
}

/* ---------- fenêtres ---------- */
function debtModal() {
  // nouvelle dette en feuille : Annuler ferme sans rien enregistrer
  ui.modal = 'debt';
  const k = ui.dKind || 'variable', accOpts = first => `<option value="">${first}</option>${dailyAccs().map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}`;
  let body = '';
  if (k === 'pret') body = `
  <div class="field gap"><input id="dName" placeholder="À qui tu prêtes" maxlength="30"></div>
  <div class="field gap"><span class="sub">Montant prêté</span><input id="dTotal" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Sorti de</span><select id="dFrom">${accOpts('Choisis le compte')}</select></div>
  ${feeBox('dFee', 'lend')}
  <div class="field gap"><span class="sub">Il rembourse le</span><input id="dDue" type="date" min="${today()}"></div>
  <div class="field gap"><input id="dNote" placeholder="Note (facultatif)" maxlength="40"></div>`;
  else if (k === 'fixe') body = `
  <div class="field gap"><input id="dName" placeholder="Nom" maxlength="30"></div>
  <div class="field gap"><span class="sub">Emprunté</span><input id="dTotal" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Reste aujourd'hui</span><input id="dLeft" inputmode="numeric" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Échéance</span><input id="dMonthly" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">par mois</span></div>`;
  else body = `
  <div class="field gap"><input id="dName" placeholder="Qui t'a prêté" maxlength="30"></div>
  <div class="field gap"><span class="sub">Emprunté</span><input id="dTotal" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">À rembourser</span><input id="dRepay" inputmode="numeric" placeholder="facultatif" style="text-align:right"><span class="sub">FCFA</span></div><div class="drate" id="dRate"></div>
  <div class="field gap"><span class="sub">Reçu sur</span><select id="dArrive">${accOpts('Choisis le compte')}<option value="avant">Reçu avant le ${fmtShort(S.since)}</option></select></div>
  ${feeBox('dFee', 'borrow')}
  <div class="field gap"><span class="sub">Reste aujourd'hui</span><input id="dLeft" inputmode="numeric" placeholder="" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="field gap"><span class="sub">Échéance</span><input id="dMonthly" inputmode="numeric" placeholder="0" style="text-align:right"><span class="sub">par mois</span></div>
  <div class="field gap"><span class="sub">Rembourser le</span><input id="dDue" type="date" min="${today()}"></div>`;
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>${k === 'pret' ? 'Nouveau prêt' : 'Nouvelle dette'}</b><button data-act="debtAdd" style="font-weight:700">Ajouter</button></div>
  <div class="seg">${[['variable', "J'emprunte"], ['pret', 'Je prête'], ['fixe', 'Prêt bancaire']].map(([kk, l]) => `<button class="${k === kk ? 'on' : ''}" data-act="dKind" data-v="${kk}">${l}</button>`).join('')}</div>
  <div class="dkh">${{variable:"Quelqu'un te prête · tu rembourses quand tu peux, à la date promise", pret:'Tu prêtes à quelqu\'un · il te rembourse plus tard', fixe:'Banque · même montant chaque mois, avec un échéancier'}[k]}</div>
  ${body}
  <button class="btn gap" data-act="debtAdd">${k === 'pret' ? 'Noter le prêt' : 'Ajouter la dette'}</button>`);
}
// remboursement d'une petite dette : montant, compte d'où part l'argent, frais à ta charge
function repayModal(d) {
  ui.modal = 'repay'; ui.repayId = d.id;
  const arrived = S.tx.find(t => t.t === 'borrow' && t.debt === d.id)?.acc, left = debtLeft(d), sug = d.monthly ? Math.min(d.monthly, left) : left;
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Rembourser ${esc(d.name)}</b><button data-act="repaySave" style="font-weight:700">OK</button></div>
  <div class="field gap"><span class="sub">Montant</span><input id="rpAmt" inputmode="numeric" value="${nb(sug)}" style="text-align:right"><span class="sub">FCFA</span></div>
  <div class="sub" style="margin:6px 4px 0">Reste ${m(left)} FCFA</div>
  <div class="field gap"><span class="sub">Payé depuis</span><select id="rpAcc"><option value="">Choisis le compte</option>${dailyAccs().map(a => `<option value="${a.id}"${a.id === arrived ? ' selected' : ''}>${esc(a.name)} · ${m(B[a.id])}</option>`).join('')}</select></div>
  ${feeBox('rpFee', 'repay')}
  <button class="btn gap" data-act="repaySave">Noter le remboursement</button>`);
}
function openModal(html) { $('sheetIn').innerHTML = '<div class="sai">' + html + '</div>'; $('veil').classList.add('on'); $('sheet').classList.add('on'); }

/* ---------- courses : saisies à la main, une dépense avec ses articles et leurs prix ---------- */
const TRANS = ['Transport travail', 'Déplacements'];
const TRAJ_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/></svg>';
const SCAN_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
const itemKey = n => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const courses = () => S.tx.map((t, i) => [t, i]).filter(([t]) => t.t === 'dep' && Array.isArray(t.items)).sort((a, b) => (b[0].d + b[0].h).localeCompare(a[0].d + a[0].h) || b[1] - a[1]).map(x => x[0]); // la plus récente d'abord
// le dernier achat du même article avant une date (pour comparer les prix)
function lastBuy(name, skipId) { // skipId : la course elle-même ; on ne regarde que les courses plus anciennes qu'elle
  const k = itemKey(name); if (!k) return null; const l = courses(), from = skipId ? l.findIndex(c => c.id === skipId) + 1 : 0;
  for (const c of l.slice(Math.max(from, 0))) { const it = c.items.find(x => itemKey(x.n) === k); if (it) return {p:it.p, q:it.q || 1, d:c.d, shop:c.shop || c.label}; }
  return null;
}
const unitP = (p, q) => q && q !== 1 ? p / q : p;
const tripsOf = id => S.tx.filter(x => x.trip && x.link === id); // le transport pris pour aller faire une course (poste Déplacements)
function priceDiff(it, prev) { if (!prev) return ''; const d = Math.round(unitP(it.p, it.q) - unitP(prev.p, prev.q)); return `<small class="${d > 0 ? 'up' : ''}">${d === 0 ? 'même prix' : (d > 0 ? '+' : '−') + nb(Math.abs(d))} · ${fmtShort(prev.d)}</small>`; }

// une course saisie à la main : article + prix, les articles déjà achetés se retrouvent en un geste avec leur dernier prix
function courseNew() {
  const acc = saisie && accOf(saisie.acc) ? saisie.acc : 'cash';
  saisie = null;
  if (S.courseDraft && Array.isArray(S.courseDraft.items)) { ui.scan = S.courseDraft; courseModal(); return; } // ta course en cours : tu la reprends où tu l'as laissée
  ui.scan = {title:'', store:'', d:today(), items:[], total:0, auto:true, acc, cat:'Nourriture', trips:[], qn:'', qp:''};
  courseModal(); setTimeout(() => { const el = $('cQn'); if (el && el.focus) el.focus(); }, 320);
}
// tes articles déjà achetés, les plus fréquents d'abord, avec leur dernier prix
function pastArts() {
  const by = {}; courses().forEach((c, ci) => c.items.forEach(x => { const k = itemKey(x.n); if (!k) return; if (!by[k]) by[k] = {k, n:x.n, p:Math.round(unitP(x.p, x.q || 1)), q:1, wv:x.wv, wu:x.wu, c:0, r:ci}; by[k].c++; }));
  return Object.values(by).sort((a, b) => b.c - a.c || a.r - b.r);
}
function lev(a, b) { const d = Array.from({length:b.length + 1}, (_, j) => j); for (let i = 1; i <= a.length; i++) { let pv = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, pv + (a[i - 1] === b[j - 1] ? 0 : 1)); pv = t; } } return d[b.length]; }
// un article connu correspond à ce que tu tapes, même avec une petite faute (« poison » → « poisson »)
function artMatch(q, k) { if (!q) return true; if (k.includes(q) || k.split(' ').some(w => w.startsWith(q))) return true; if (q.length < 4) return false; const tol = q.length >= 6 ? 2 : 1; return lev(q, k.slice(0, q.length)) <= tol || k.split(' ').some(w => lev(q, w.slice(0, q.length)) <= tol); }
function sugHtml() {
  const c = ui.scan; if (!c) return ''; const q = itemKey(c.qn), have = new Set(c.items.map(x => itemKey(x.n)));
  const l = pastArts().filter(a => !have.has(a.k) && artMatch(q, a.k)).slice(0, q ? 6 : 8);
  return l.map(a => `<button class="chip" data-act="scPick" data-v="${esc(a.k)}">${esc(a.n)} <b>${nb(a.p)}</b></button>`).join('');
}
// quand tu corriges le nom d'une ligne : tes articles connus qui correspondent, pour la rattacher au bon article
function lineSug(i) {
  const c = ui.scan, x = c && c.items[i]; if (!x) return ''; const q = itemKey(x.n); if (!q) return '';
  const others = new Set(c.items.filter((_, j) => j !== i).map(y => itemKey(y.n)));
  const l = pastArts().filter(a => !others.has(a.k) && !(a.k === q && a.n === x.n) && artMatch(q, a.k)).slice(0, 4);
  return l.map(a => `<button class="chip" data-act="scLinePick" data-v="${i}|${esc(a.k)}">${esc(a.n)} <b>${nb(a.p)}</b></button>`).join('');
}
// tes intitulés et magasins déjà saisis, les plus récents d'abord (rien n'est pré-rempli)
function pickSug(f) {
  const c = ui.scan; if (!c) return ''; const cur = String(c[f] || ''), q = itemKey(cur), seen = new Set(), out = [];
  courses().forEach(t => { const v = f === 'store' ? t.shop : t.title; const k = itemKey(v); if (k && !seen.has(k)) { seen.add(k); out.push(v); } });
  return out.filter(v => itemKey(v) !== q && (!q || artMatch(q, itemKey(v)))).slice(0, 4).map(v => `<button class="chip" data-act="scPickF" data-k="${f}" data-v="${esc(v)}">${esc(v)}</button>`).join('');
}
function rowW(c) { const w = parseFloat(String(c.qw || '').replace(',', '.')); return w > 0 ? {wv:w, wu:c.qwu === 'g' ? 'g' : 'kg'} : null; }
function rowReset(c) { c.qn = ''; c.qp = ''; c.qw = ''; c.qq = 1; c.qwu = 'kg'; }
// un article saisi d'un coup : nom, poids, quantité et prix à l'unité ; le dernier ajouté passe en haut de la liste
// ta liste préparée à la maison : au magasin, tu touches un article pour l'ajouter, il se coche ; les articles achetés quittent la liste à l'enregistrement
const listDone = (c, l) => (c.items || []).some(x => x.lid === l.id || itemKey(x.n) === itemKey(l.n));
function listAdd() { const el = $('mlIn'), n = String(el && el.value || '').trim().slice(0, 60); if (!n) return; S.list = S.list || []; if (!S.list.some(x => itemKey(x.n) === itemKey(n))) S.list.push({id:uid(), n}); save(); render(); const f = $('mlIn'); if (f && f.focus) f.focus(); }
function listHtml(c) { const l = S.list || []; if (!l.length) return ''; const todo = l.filter(x => !listDone(c, x)), done = l.filter(x => listDone(c, x));
  return `<div class="clst"><small>Ta liste · ${done.length}/${l.length}</small><div class="chips">${todo.map(x => `<button class="chip" data-act="scList" data-v="${x.id}">${esc(x.n)}</button>`).join('')}${done.map(x => `<span class="chip done">✓ ${esc(x.n)}</span>`).join('')}</div></div>`; }
// ce qui reste sur la ligne du budget de la course (Nourriture) pour le cycle, cette course comprise
function courseRest(c) { const mk = mkOf(c.d), pl = planOf(mk)[c.cat] || 0; if (!pl) return ''; const spent = spentCat(c.cat, mk) - (c.editId ? ((S.tx.find(t => t.id === c.editId) || {}).amt || 0) : 0), left = pl - spent - (c.total || 0);
  return `${esc(c.cat)} : <b class="${left < 0 ? 'neg' : ''}">${left < 0 ? 'dépassé de ' + m(-left) : 'reste ' + m(left)}</b>`; }
function courseAddQuick() {
  const c = ui.scan; if (!c) return; const n = String(c.qn || '').trim(); if (!n) return;
  const prev = pastArts().find(a => a.k === itemKey(n)), u = String(c.qp).trim() === '' && prev ? prev.p : snum(c.qp), q = Math.max(1, Math.min(99, c.qq || 1));
  const w = rowW(c) || (prev && prev.wv && itemKey(prev.n) === itemKey(n) ? {wv:prev.wv, wu:prev.wu} : null);
  const j = c.items.findIndex(x => itemKey(x.n) === itemKey(n) && Math.round((+x.p || 0) / (x.q || 1)) === Math.round(+u || 0) && String(x.wv || '') + (x.wu || '') === (w ? String(w.wv) + w.wu : ''));
  if (j >= 0) { const same = c.items.splice(j, 1)[0]; same.q = Math.min(99, (same.q || 1) + q); same.p = Math.round((+u || 0) * same.q); c.items.push(same); } // le même article : une seule ligne, quantités additionnées
  else c.items.push(Object.assign({n:prev && itemKey(prev.n) === itemKey(n) ? prev.n : n, q, p:Math.round((+u || 0) * q)}, w || {}, c.fromList ? {lid:c.fromList} : {}));
  if (j >= 0 && c.fromList) c.items[c.items.length - 1].lid = c.fromList;
  c.fromList = null; rowReset(c); courseModal(); const el = $('cQn'); if (el && el.focus) el.focus(); // tout de suite : l'iPhone garde le clavier ouvert
}
const wTxt = x => x && +x.wv > 0 ? String(x.wv).replace('.', ',') + ' ' + (x.wu === 'g' ? 'g' : 'kg') : '';
// la course ouverte est gardée à chaque changement (articles, trajet, magasin…), sur le téléphone et en ligne : rien ne se perd si l'appli se ferme
let keepT = 0;
function courseKeep(now) {
  clearTimeout(keepT); const run = () => { const c = ui.scan; if (!c || c.editId || ui.modal !== 'course') return; if (!(c.items.length || (c.trips || []).length || String(c.title || '').trim() || String(c.store || '').trim())) return; S.courseDraft = JSON.parse(JSON.stringify(Object.assign({}, c, {open:null}))); save(); };
  if (now) run(); else keepT = setTimeout(run, 350);
}
const courseSum = c => c.items.reduce((q, x) => q + (+x.p || 0), 0);
// même ligne « Payé avec » que dans Nouvelle opération : une ligne, la liste s'ouvre au toucher
function courseAcc(sel, key, pick) {
  const c = ui.scan, CHEV = '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>', CHK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  if (c.open !== key) return `<button class="apick" data-act="scOpen" data-v="${key}">${logo(sel, true)}<span class="an">${esc(accOf(sel) ? accOf(sel).name : '')}</span><span class="ab">${m(B[sel])}</span><span class="ach">${CHEV}</span></button>`;
  return `<div class="alist">${byUse(dailyAccs().map(a => a.id)).map(id => `<button class="arow${sel === id ? ' on' : ''}" data-act="${pick}" data-v="${key === 'm' ? id : key + '|' + id}">${logo(id, true)}<span class="an">${esc(accOf(id).name)}</span><span class="ab">${m(B[id])}</span><span class="ack">${sel === id ? CHK : ''}</span></button>`).join('')}</div>`;
}
// le trajet de la course : l'aller et le retour, chacun en étapes (de → à, moyen, prix, compte)
const MODES = ['Taxi', 'Gbaka', 'Woro-woro', 'Bus', 'Moto', 'VTC', 'Bateau'];
const legTot = c => (c.trips || []).reduce((q, x) => q + (+x.amt || 0), 0);
function pastLegs() { // tes étapes déjà faites, les plus fréquentes d'abord, avec leur dernier prix et compte
  const by = {}; S.tx.filter(x => x.leg && (x.leg.from || x.leg.to)).slice().reverse().forEach((x, r) => { const k = itemKey(x.leg.from) + '>' + itemKey(x.leg.to) + '>' + (x.leg.mode || ''); if (!by[k]) by[k] = {k, from:x.leg.from || '', to:x.leg.to || '', mode:x.leg.mode || '', amt:x.amt, acc:x.acc, c:0, r}; by[k].c++; });
  return Object.values(by).sort((a, b) => b.c - a.c || a.r - b.r);
}
function trajetHtml(c, dir) {
  // la frise du parcours : le départ, puis chaque lieu atteint avec le moyen et le prix pour y arriver, jusqu'à l'arrivée
  const legs = (c.trips || []).map((x, i) => [x, i]).filter(([x]) => (x.dir || 'a') === dir), sub = legs.reduce((q, [x]) => q + (+x.amt || 0), 0);
  const last = legs.length ? legs[legs.length - 1][0] : null, have = new Set(legs.map(([x]) => itemKey(x.from) + '>' + itemKey(x.to) + '>' + (x.mode || '')));
  const edIdx = legs.findIndex(([x]) => !x.ok), editing = edIdx >= 0;
  const sug = editing ? [] : pastLegs().filter(l => !have.has(l.k) && (!last || !last.to || itemKey(l.from) === itemKey(last.to))).slice(0, 4);
  const aller = (c.trips || []).filter(x => (x.dir || 'a') === 'a');
  const stop = (name, cls, sub2, amt, act, v, tag) => `<div class="fr ${cls}"${act ? ` role="button" data-act="${act}" data-v="${v}"` : ''}><span class="fm"><i></i><b></b></span><span class="fn"><span class="fp">${esc(name || '…')}${tag ? `<em>${tag}</em>` : ''}</span>${sub2 ? `<small>${sub2}</small>` : ''}</span>${amt != null ? `<span class="fa">${m(amt)}</span>` : ''}</div>`;
  const editor = (x, i, first) => `<div class="fed">
    ${first ? `<label class="fl"><small>Départ</small><input data-sc="lf" data-i="${i}" value="${esc(x.from || '')}" placeholder="Ex. Maison" autocomplete="off" aria-label="Départ"></label>` : `<div class="ffrom">Depuis <b>${esc(x.from || '…')}</b></div>`}
    <label class="fl"><small>Arrivée</small><input data-sc="lt" data-i="${i}" value="${esc(x.to || '')}" placeholder="Ex. Gare" autocomplete="off" aria-label="Arrivée"></label>
    <label class="fl"><small>Prix</small><input data-sc="tp" data-i="${i}" inputmode="numeric" value="${x.amt ? nb(x.amt) : ''}" placeholder="0" aria-label="Prix"><span>FCFA</span></label>
    <div class="fmodes">${MODES.map(md => `<button class="mchip${x.mode === md ? ' on' : ''}" data-act="scMode" data-v="${i}|${md}">${md}</button>`).join('')}</div>
    ${courseAcc(x.acc, String(i), 'scTripPick')}
    <div class="fact"><button class="rvl" data-act="scTripDel" data-v="${i}">Retirer</button><button class="lgv" data-act="scLegOk" data-v="${i}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Valider l'étape</button></div></div>`;
  let rows = '', prevTo = null;
  legs.forEach(([x, i], k) => {
    const first = k === 0, isLast = k === legs.length - 1;
    if ((first && x.ok) || (!first && itemKey(prevTo) !== itemKey(x.from))) rows += stop(x.from || '…', 'start', first ? 'Départ' : '', null);
    if (!x.ok) rows += editor(x, i, first);
    else rows += stop(x.to, isLast && !editing ? 'end' : 'mid', [x.mode, accOf(x.acc) ? (accOf(x.acc).short || accOf(x.acc).name) : ''].filter(Boolean).map(esc).join(' · '), +x.amt || 0, 'scLegEdit', i, isLast && !editing ? 'Arrivée' : '');
    prevTo = x.to;
  });
  const okl = legs.filter(([x]) => x.ok).map(([x]) => x);
  const addRow = editing ? '' : legs.length ? `<div class="fr add" role="button" data-act="scLegAdd" data-v="${dir}"><span class="fm"><i></i></span><span class="fn"><span class="fp">Ajouter une étape</span></span></div>` : '';
  return `<div class="trj"><div class="trh"><b>${dir === 'a' ? 'Aller' : 'Retour'}</b><span id="cSub${dir}">${sub ? m(sub) : ''}</span></div>
  ${rows || addRow ? `<div class="frise">${rows}${addRow}</div>` : ''}
  ${okl.length && !editing ? `<div class="trec">${okl.length} étape${okl.length > 1 ? 's' : ''} · arrivé à ${esc(okl[okl.length - 1].to || '…')} · <b>${m(okl.reduce((q, x) => q + (+x.amt || 0), 0))}</b></div>` : ''}
  ${!legs.length ? `<div class="tradd"><button class="trb" data-act="scLegAdd" data-v="${dir}"><svg viewBox="0 0 24 24"><path d="${dir === 'a' ? 'M5 19L19 5M9 5h10v10' : 'M19 5L5 19M15 19H5V9'}"/></svg>${dir === 'a' ? 'Ajouter l\'aller' : 'Ajouter le retour'}</button>${dir === 'r' && aller.length ? `<button class="rvl trm" data-act="scMirror">Même trajet qu'à l'aller</button>` : ''}</div>` : ''}
  ${sug.length ? `<div class="chips csug">${sug.map(l => `<button class="chip" data-act="scLegSug" data-v="${dir}|${esc(l.k)}">${esc(l.from || '…')} → ${esc(l.to || '…')} <b>${nb(l.amt)}</b></button>`).join('')}</div>` : ''}</div>`;
}
// met à jour les totaux sans redessiner (le clavier reste ouvert)
// aller et retour, chacun avec son montant, pour le total général du trajet
function trSplit(c) { const sd = d => (c.trips || []).filter(x => (x.dir || 'a') === d).reduce((q, x) => q + (+x.amt || 0), 0), a = sd('a'), r = sd('r'); return a && r ? `aller ${nb(a)} + retour ${nb(r)}` : a ? 'aller' : r ? 'retour' : ''; }
function courseLive() {
  const c = ui.scan; if (!c) return; if (c.auto) c.total = courseSum(c); const tr = legTot(c);
  const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  const rs = $('cRest'); if (rs) rs.innerHTML = courseRest(c);
  set('cTot', m(c.total)); set('cTotH', c.total + tr ? nb(c.total + tr) : ''); set('cAll', m(c.total + tr)); set('cAllS', `${m(c.total)} d'articles + ${m(tr)} de trajet`); set('cTr', m(tr)); set('cTrS', trSplit(c));
  const tw = $('cTrW'); if (tw && tw.style) tw.style.display = tr ? '' : 'none';
  ['a', 'r'].forEach(d => set('cSub' + d, (() => { const s2 = (c.trips || []).filter(x => (x.dir || 'a') === d).reduce((q, x) => q + (+x.amt || 0), 0); return s2 ? m(s2) : ''; })()));
  const w = $('cAllW'); if (w && w.style) w.style.display = tr ? '' : 'none';
  const b = $('cSave'); if (b) { b.textContent = 'Enregistrer' + (c.total + tr > 0 ? ' · ' + m(c.total + tr) : ''); b.disabled = !(c.total > 0); }
}
function courseModal() {
  const c = ui.scan; if (!c) return; ui.modal = 'course';
  if (c.auto) c.total = courseSum(c);
  const sum = courseSum(c), tr = legTot(c);
  openModal(`<div class="sh csh"><button data-act="close">${c.editId ? 'Annuler' : 'Fermer'}</button><b>${c.editId ? 'Course' : 'Ta course'}</b><span class="shtot" id="cTotH">${c.total + tr ? nb(c.total + tr) : ''}</span></div>
  <div class="csum"><input class="cstore" data-sc="title" value="${esc(c.title || '')}" placeholder="Intitulé de la course" autocomplete="off" aria-label="Intitulé"><label class="cdate"><span>${c.d === today() ? 'Aujourd\'hui' : fmtShort(c.d)}</span><input type="date" data-sc="d" value="${c.d}" max="${today()}" min="${S.since}" aria-label="Date"></label></div>
  <div class="chips csug" id="cTts">${pickSug('title')}</div>
  <div class="cshop"><small>Magasin</small><input data-sc="store" value="${esc(c.store)}" placeholder="Ex. Carrefour" autocomplete="off" aria-label="Magasin"></div>
  <div class="chips csug" id="cShs">${pickSug('store')}</div>
  <div class="cadd"><label class="cf"><small>Article</small><input id="cQn" data-sc="qn" value="${esc(c.qn || '')}" placeholder="Ex. poulet" autocomplete="off" autocorrect="off" enterkeyhint="next" aria-label="Article"></label></div>
  <div class="cadd cadd2"><div class="cf cfw"><small>Poids</small><span class="cwi"><input id="cQw" data-sc="qw" inputmode="decimal" value="${esc(c.qw || '')}" placeholder="—" enterkeyhint="next" aria-label="Poids"><button class="wu${c.qwu !== 'g' ? ' on' : ''}" data-act="scQwu" data-v="kg">kg</button><button class="wu${c.qwu === 'g' ? ' on' : ''}" data-act="scQwu" data-v="g">g</button></span></div><div class="cf cfq"><small>Qté</small><span class="cq${(c.qq || 1) > 1 ? ' on' : ''}" id="cQqs"><button data-act="scQq" data-v="-1" aria-label="Moins">−</button><b id="cQq">${c.qq || 1}</b><button data-act="scQq" data-v="1" aria-label="Plus">+</button></span></div><label class="cf cfp"><small>Prix</small><input id="cQp" data-sc="qp" inputmode="numeric" value="${esc(c.qp || '')}" placeholder="0" enterkeyhint="done" aria-label="Prix à l'unité"></label><button class="cplus" data-act="scQuick" aria-label="Ajouter l'article"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>
  <div class="chips csug" id="cSug">${sugHtml()}</div>
  ${c.editId ? '' : listHtml(c)}
  ${c.items.length ? `<div class="cl">${c.items.map((x, i) => `<div class="clr e"><div class="cn"><input data-sc="n" data-i="${i}" value="${esc(x.n)}" autocomplete="off" autocorrect="off" aria-label="Article"><span class="cdf" id="cDf${i}">${priceDiff(x, lastBuy(x.n, c.editId))}</span></div><span class="cq${(x.q || 1) > 1 ? ' on' : ''}"><button data-act="scQ" data-v="${i}|-1" aria-label="Moins">−</button><b>${x.q || 1}</b><button data-act="scQ" data-v="${i}|1" aria-label="Plus">+</button></span><input class="cp" inputmode="numeric" data-sc="p" data-i="${i}" value="${sfmt(Math.round((+x.p || 0) / (x.q || 1))) || ''}" placeholder="0" aria-label="Prix à l'unité"><button class="cx" data-act="scDel" data-v="${i}" aria-label="Retirer">×</button></div><div class="cmeta"><span class="cw">${+x.wv > 0 || c.wOpen === i ? `<input id="cW${i}" data-sc="wv" data-i="${i}" inputmode="decimal" value="${x.wv ? esc(String(x.wv).replace('.', ',')) : ''}" placeholder="Poids" aria-label="Poids"><button class="wu${x.wu !== 'g' ? ' on' : ''}" data-act="scWu" data-v="${i}|kg">kg</button><button class="wu${x.wu === 'g' ? ' on' : ''}" data-act="scWu" data-v="${i}|g">g</button>` : `<button class="cwb" data-act="scWOpen" data-v="${i}">+ poids</button>`}</span><span class="clt" id="cLt${i}">${(x.q || 1) > 1 ? `${x.q} × ${nb(Math.round(x.p / x.q))} = <b>${nb(x.p)}</b>` : ''}</span></div><div class="chips csug lsug" id="cLs${i}"></div>`).reverse().join('')}</div>` : ''}
  ${c.auto && !c.totEdit ? `<div class="ctot2"><div><span>Total payé</span><small>${c.items.length ? c.items.length + ' article' + (c.items.length > 1 ? 's' : '') : 'Ajoute tes articles'}</small><small class="crst" id="cRest">${courseRest(c)}</small></div><b id="cTot">${m(c.total)}</b></div><div class="rva" style="margin-left:0"><button class="rvl" data-act="scTotEdit">Ajuster le total</button></div>`
    : `<div class="ctot"><span>Total payé</span><input id="cTotIn" inputmode="numeric" data-sc="total" value="${c.total ? nb(c.total) : ''}" placeholder="0" aria-label="Total payé"><span>FCFA</span></div>${c.items.length && sum !== c.total ? `<div class="sub" style="margin-top:6px">Tes articles font ${m(sum)}. <button class="rvl" data-act="scAuto">Prendre ce total</button></div>` : ''}`}
  <div class="lab">Payé avec</div>${courseAcc(c.acc, 'm', 'scAcc')}
  <div class="lab">Budget</div>
  <div class="chips">${(() => { const pl = planOf(mkOf(c.d)), on = CATS().filter(x => pl[x] > 0 && x !== 'Nourriture'), rest = CATS().filter(x => x !== 'Nourriture' && !on.includes(x));
    return ['Nourriture'].concat(on, c.catAll ? rest : []).map(x => `<button class="chip${c.cat === x ? ' on' : ''}" data-act="scCat" data-v="${esc(x)}">${esc(x)}</button>`).join('') + (c.catAll || !rest.length ? '' : `<button class="chip" data-act="scCatAll">Autre…</button>`); })()}</div>
  ${(() => { const mk = mkOf(c.d), pl = planOf(mk)[c.cat] || 0; if (!pl) return ''; const spent = spentCat(c.cat, mk) - (c.editId ? ((S.tx.find(t => t.id === c.editId) || {}).amt || 0) : 0), left = pl - spent - c.total;
    return `<div class="cbud"><span>${esc(c.cat)} · après cette course</span><b class="${left < 0 ? 'neg' : 'in'}">${left < 0 ? 'dépassé de ' + m(-left) : m(left) + ' restent'}</b><small>sur ${m(pl)} prévus ce cycle</small></div>`; })()}
  <div class="lab">Trajet</div>
  ${trajetHtml(c, 'a')}${trajetHtml(c, 'r')}
  <div class="trtot" id="cTrW"${tr ? '' : ' style="display:none"'}><span>Total du trajet</span><small id="cTrS">${trSplit(c)}</small><b id="cTr">${m(tr)}</b></div>
  <div class="ctot2 call" id="cAllW"${tr ? '' : ' style="display:none"'}><div><span>Course complète</span><small id="cAllS">${m(c.total)} d'articles + ${m(tr)} de trajet</small></div><b id="cAll">${m(c.total + tr)}</b></div>
  <button class="btn gap brandb" id="cSave" data-act="scSave" ${c.total > 0 ? '' : 'disabled'}>Enregistrer${c.total + tr > 0 ? ' · ' + m(c.total + tr) : ''}</button>
  ${!c.editId && S.courseDraft ? `<div class="rva" style="margin-left:0;justify-content:center"><button class="rvl" data-act="scDrop">Abandonner la course</button></div>` : ''}`);
  courseKeep();
}
function courseSave() {
  const c = ui.scan; if (!c) return;
  if (String(c.qn || '').trim() && snum(c.qp) > 0) { c.items.push({n:String(c.qn).trim(), q:1, p:snum(c.qp)}); c.qn = c.qp = ''; if (c.auto) c.total = courseSum(c); } // l'article tapé mais pas encore ajouté
  if (!(c.total > 0) || !accOf(c.acc)) return;
  const items = c.items.filter(x => String(x.n || '').trim()).map(x => Object.assign({n:String(x.n).trim().slice(0, 80), q:+x.q || 1, p:Math.round(+x.p || 0)}, +x.wv > 0 ? {wv:+x.wv, wu:x.wu === 'g' ? 'g' : 'kg'} : {}));
  snap();
  let cid = c.editId;
  if (cid) { const t = S.tx.find(x => x.id === cid); if (t) Object.assign(t, {amt:c.total, acc:c.acc, cat:c.cat, label:c.title || c.store || 'Courses', title:c.title || '', shop:c.store, items}); }
  else { cid = uid(); S.tx.push({id:cid, t:'dep', amt:c.total, acc:c.acc, cat:c.cat, need:'besoin', label:c.title || c.store || 'Courses', title:c.title || '', shop:c.store, items, d:c.d, h:now()}); }
  // le transport de la course : une dépense par trajet, sur son compte, dans Déplacements, liée à la course (supprimée avec elle)
  const co = S.tx.find(x => x.id === cid);
  S.tx = S.tx.filter(x => !(x.trip && x.link === cid));
  (c.trips || []).filter(x => +x.amt > 0 && accOf(x.acc)).forEach(x => { const f = String(x.from || '').trim().slice(0, 40), to = String(x.to || '').trim().slice(0, 40);
    S.tx.push({id:uid(), t:'dep', amt:Math.round(+x.amt), acc:x.acc, cat:CATS().includes('Déplacements') ? 'Déplacements' : 'Autre', need:'besoin', label:'Transport · ' + (f || to ? (f || '…') + ' → ' + (to || '…') : (c.store || 'courses')) + (x.mode ? ' (' + x.mode + ')' : ''), d:co.d, h:co.h, link:cid, trip:1, leg:{dir:x.dir || 'a', from:f, to, mode:x.mode || ''}}); });
  const ed = !!c.editId; if (!ed) { delete S.courseDraft; if ((S.list || []).length) S.list = S.list.filter(x => !listDone(c, x)); } ui.scan = null; save(); closeSheet(); render();
  toast(ed ? 'Course modifiée' : `Course enregistrée · ${m(c.total + legTot(c))}`);
}
function courseEdit(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  ui.scan = {editId:id, title:t.title != null ? t.title : (t.shop ? '' : t.label || ''), store:t.shop || '', d:t.d, items:(t.items || []).map(x => Object.assign({}, x)), total:t.amt, auto:(t.items || []).reduce((q, x) => q + (+x.p || 0), 0) === t.amt, qn:'', qp:'', acc:t.acc, cat:t.cat, trips:tripsOf(id).map(x => Object.assign({amt:x.amt, acc:x.acc, dir:'a', from:'', to:'', mode:''}, x.leg || {}, {ok:true}))};
  courseModal();
}
// mes courses : l'historique, et l'évolution du prix de chaque article d'un cycle à l'autre
// repas dehors : ce que tu dépenses encore en nourriture prise dehors (seulement les opérations que tu as mises dans ce poste)
// repas dehors : une dépense de Nourriture marquée d'un toucher, ou l'ancien poste « Repas dehors » ; reste dans ton budget Nourriture
const isOut = x => x.t === 'dep' && (x.cat === 'Repas dehors' || (x.cat === 'Nourriture' && x.out));
function outOf(f) { const l = S.tx.filter(x => isOut(x) && f(x)); return {n:l.length, s:l.reduce((q, x) => q + x.amt, 0)}; }
const outTxt = o => o.n ? `${o.n} fois · ${m(o.s)}` : 'aucun';
function repasHtml(mk) {
  const l = []; let k = mk; for (let i = 0; i < 4; i++) { const o = outOf(x => inMk(x, k)); l.unshift({mk:k, s:o.s, n:o.n}); k = prevMk(k); if (k < mkOf(S.since)) break; }
  if (!l.some(x => x.n) && !CATS().includes('Repas dehors')) return '';
  const mx = Math.max(...l.map(x => x.s), 1), cur = l[l.length - 1], prv = l.length > 1 ? l[l.length - 2] : null, wk = outOf(x => x.d >= mondayOf(today()) && x.d <= today());
  return `<h2>Repas dehors</h2><div class="rpd"><div class="rph"><b class="${cur.s ? '' : 'in'}">${m(cur.s)}</b><span>ce cycle${cur.n ? ' · ' + cur.n + ' fois' : ''}${prv ? ' · ' + m(prv.s) + ' le cycle d\'avant' : ''}</span></div>
    <div class="rpb">${l.map(x => `<div><i style="height:${Math.max(3, Math.round(x.s / mx * 44))}px" class="${x.mk === mk ? 'on' : ''}"></i><span>${MS[+x.mk.slice(5) - 1] || ''}</span></div>`).join('')}</div>
    <div class="sub">Cette semaine : ${outTxt(wk)}. Ton objectif : tout préparer à la maison.</div></div>`;
}
// une courbe fine : un point par achat, le dernier plus marqué ; un seul point s'affiche seul, sans rien inventer
function curve(v, W, H) {
  if (!v.length) return ''; const lo = Math.min(...v), hi = Math.max(...v), rg = hi - lo || 1, p = 4;
  const xy = v.map((y, i) => [v.length === 1 ? W / 2 : Math.round(p + i / (v.length - 1) * (W - 2 * p)), hi === lo ? H / 2 : Math.round(H - p - (y - lo) / rg * (H - 2 * p))]);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${xy.length > 1 ? `<polyline points="${xy.map(q => q.join(',')).join(' ')}"/>` : ''}${xy.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="${i === xy.length - 1 ? 3 : 1.6}"/>`).join('')}</svg>`;
}
// tout se déduit de tes achats, rien de plus à saisir : poids en grammes, prix au kilo, temps passé entre deux achats
const gramsOf = x => +x.wv > 0 ? (x.wu === 'g' ? +x.wv : +x.wv * 1000) : 0;
const gTxt = g => g >= 1000 ? String(+(g / 1000).toFixed(2)).replace('.', ',') + ' kg' : Math.round(g) + ' g';
function artStats(a) {
  const ds = [...new Set(a.h.map(x => x.d))].sort(), gaps = [];
  for (let i = 1; i < ds.length; i++) gaps.push(Math.round((new Date(ds[i] + 'T12:00') - new Date(ds[i - 1] + 'T12:00')) / 864e5));
  const avg = gaps.length ? Math.round(gaps.reduce((q, x) => q + x, 0) / gaps.length) : 0;
  const kg = a.h.filter(x => x.g > 0 && x.p > 0).map(x => ({v:x.p / x.g * 1000, s:x.s})), lst = a.h[a.h.length - 1], pv = a.h[a.h.length - 2];
  const perKg = lst.g > 0 && lst.p > 0 ? lst.p / lst.g * 1000 : 0, best = kg.length > 1 ? kg.slice().sort((x, y) => x.v - y.v)[0] : null;
  const shrink = pv && lst.g > 0 && pv.g > lst.g && Math.round(lst.p) >= Math.round(pv.p) ? pv.g - lst.g : 0; // même prix (ou plus) pour moins de poids
  // formats : le dernier prix au kilo de chaque poids acheté ; comparé seulement quand tu as acheté au moins deux poids différents
  const fm = {}; a.h.forEach(x => { if (x.g > 0 && x.p > 0) fm[x.g] = {g:x.g, v:x.p / x.g * 1000}; }); const fl = Object.values(fm).sort((x, y) => x.g - y.g);
  const fmt = fl.length > 1 && !shrink && fl[fl.length - 1].g >= fl[0].g * 1.5 ? (() => { const sm = fl[0], big = fl[fl.length - 1]; return {sm, big, gain:(sm.v - big.v) * big.g / 1000}; })() : null;
  return {gaps, avg, lo:gaps.length ? Math.min(...gaps) : 0, hi:gaps.length ? Math.max(...gaps) : 0, perKg, best, shrink, fmt};
}
function vCourses() {
  const mk = mkOf(today()), l = courses(), cyc = l.filter(t => inMk(t, mk)), tot = cyc.reduce((q, t) => q + t.amt, 0), plan = planOf(mk).Nourriture || 0;
  const by = {}; l.slice().reverse().forEach(c => c.items.forEach(x => { const k = itemKey(x.n); if (!k) return; (by[k] = by[k] || {n:x.n, h:[]}).h.push({p:unitP(x.p, x.q), d:c.d, s:c.shop || '', g:gramsOf(x)}); }));
  const arts = Object.values(by).filter(a => a.h.length > 1).sort((a, b) => b.h.length - a.h.length).slice(0, 15);
  return `${backBtn()}<div class="sub">Courses</div><h1>Mes courses</h1>
  <div class="lk" style="margin-top:14px"><div><b>${m(tot)}</b><span>en courses ce cycle</span></div><div><b>${cyc.length}</b><span>course${cyc.length > 1 ? 's' : ''}</span></div></div>
  <button class="scanl" data-act="courseNew" style="margin-top:14px">${SCAN_ICO}<span>${S.courseDraft ? 'Reprendre ta course' : 'Saisir une course'}</span></button>
  <h2>Ta liste</h2><div class="mlst">${(S.list || []).map(x => `<div class="mli"><span>${esc(x.n)}</span><button class="cx" data-act="mlDel" data-v="${x.id}" aria-label="Retirer">×</button></div>`).join('')}<div class="cadd mla"><label class="cf"><small>${(S.list || []).length ? 'Ajouter' : 'Ce que tu comptes acheter'}</small><input id="mlIn" placeholder="Ex. riz" autocomplete="off" autocorrect="off" enterkeyhint="done" aria-label="Article à acheter"></label><button class="cplus" data-act="mlAdd" aria-label="Ajouter à la liste"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div></div>
  ${(() => { if (!l.length) return ''; const ch = l.slice(0, 10).reverse(), v = ch.map(c => ({c, a:c.amt, t:tripsOf(c.id).reduce((q, x) => q + x.amt, 0)})), tot = v.map(x => x.a + x.t), mx = Math.max(...tot, 1), avg = Math.round(tot.reduce((q, x) => q + x, 0) / tot.length), H = 96;
    // une colonne par course, de la plus ancienne à la plus récente : on voit tout de suite si ça monte ou si ça baisse ; touche une colonne pour la voir
    const sel = ui.cbSel != null && ui.cbSel < v.length ? ui.cbSel : v.length - 1, cs = v[sel], k2 = n => n >= 1000 ? (Math.round(n / 100) / 10).toString().replace('.', ',') + 'k' : String(n);
    return `<h2>Chaque course</h2><div class="ccol"><div class="cch"><div><b>${esc(cs.c.label || cs.c.shop || 'Courses')}</b><span>${fmtShort(cs.c.d)}${cs.t ? ' · dont ' + m(cs.t) + ' de trajet' : ''}</span></div><em>${m(cs.a + cs.t)}</em></div>
    <div class="ccw" style="height:${H + 16}px">${v.length > 1 ? `<i class="cavg" style="bottom:${Math.round(avg / mx * H) + 16}px"><span>moy. ${k2(avg)}</span></i>` : ''}${v.map((x, i) => `<button class="cc${i === sel ? ' on' : ''}" data-act="cbSel" data-v="${i}" style="animation-delay:${i * 35}ms" aria-label="${esc(x.c.label || 'Course')} ${m(x.a + x.t)}"><small>${k2(x.a + x.t)}</small>${x.t ? `<i class="t" style="height:${Math.max(2, Math.round(x.t / mx * H))}px"></i>` : ''}<i class="a" style="height:${Math.max(3, Math.round(x.a / mx * H))}px"></i><span>${+x.c.d.slice(8)}/${+x.c.d.slice(5, 7)}</span></button>`).join('')}</div>
    ${v.length > 1 ? `<div class="sub" style="margin-top:8px">Moyenne ${m(avg)} par course${v.some(x => x.t) ? ' · le haut clair, c\'est le trajet' : ''}</div>` : ''}</div>`; })()}
  ${(() => { const src = cyc.length ? cyc : l, g = {}; src.forEach(c => c.items.forEach(x => { const k = itemKey(x.n); if (!k) return; (g[k] = g[k] || {n:x.n, s:0, c:0}).s += +x.p || 0; g[k].c += +x.q || 1; }));
    const top = Object.values(g).sort((a, b) => b.s - a.s).slice(0, 6); if (!top.length) return ''; const mx = top[0].s || 1;
    return `<h2>Ce qui te coûte le plus</h2><div class="sub" style="margin:-4px 0 8px">${cyc.length ? 'Ce cycle' : 'Toutes tes courses'}</div><div class="hbars">${top.map((x, i) => `<div class="hb"><div class="hbt"><span>${esc(x.n)}</span><em>${x.c} fois</em><b>${m(x.s)}</b></div><div class="hbl"><i style="width:${Math.max(2, Math.round(x.s / mx * 100))}%;animation-delay:${i * 40}ms"></i></div></div>`).join('')}</div>`; })()}
  ${repasHtml(mk)}
  ${(() => { const g = {}; cyc.forEach(c => { g[c.cat] = (g[c.cat] || 0) + c.amt; }); const ks = Object.keys(g); if (ks.length < 1) return '';
    const tt = ks.reduce((q, k) => q + g[k], 0) || 1, srt = ks.slice().sort((a, b) => g[b] - g[a]);
    return `<h2>Par budget ce cycle</h2>${ks.length > 1 ? `<div class="stk">${srt.map((k, i) => `<i style="flex:${g[k]};opacity:${Math.max(.3, 1 - i * .22)}" title="${esc(k)}"></i>`).join('')}</div><div class="cleg">${srt.map((k, i) => `<span><i style="opacity:${Math.max(.3, 1 - i * .22)}"></i>${esc(k)} ${Math.round(g[k] / tt * 100)} %</span>`).join('')}</div>` : ''}<div class="rvs2">${ks.sort((a, b) => g[b] - g[a]).map(k => { const pl = planOf(mk)[k] || 0, sp = spentCat(k, mk); return `<div class="rvr"><div class="rvh">${ci(k)}<div class="rvn"><b>${esc(k)}</b><span>${m(g[k])} en courses${pl ? ' · ' + m(pl) + ' prévus' : ''}</span></div><div class="rvb">${pl ? `<b class="${sp > pl ? 'neg' : 'in'}">${sp > pl ? '−' + nb(sp - pl) : nb(pl - sp)}</b><em class="dn">${sp > pl ? 'dépassé' : 'restent'}</em>` : ''}</div></div></div>`; }).join('')}</div>`; })()}
  ${l.length ? `<h2>Historique</h2><div class="rvs2">${l.slice(0, 40).map(c => { const open = ui.courseOpen === c.id; return `<div class="rvr"><button class="rvh crow2" data-act="courseOpen" data-v="${c.id}"><div class="rvn"><b>${esc(c.label || c.shop || 'Courses')}</b><span>${fmtDay(c.d)}${c.shop && c.shop !== c.label ? ' · ' + esc(c.shop) : ''} · ${esc(c.cat)} · ${c.items.length} article${c.items.length > 1 ? 's' : ''}</span></div><div class="rvb"><b>${m(c.amt + tripsOf(c.id).reduce((q, x) => q + x.amt, 0))}</b>${tripsOf(c.id).length ? `<em class="dn">dont ${nb(tripsOf(c.id).reduce((q, x) => q + x.amt, 0))} trajet</em>` : ''}</div></button>
    ${open ? `<div class="cl">${c.items.map(x => `<div class="clr"><div class="cn"><span>${esc(x.n)}${wTxt(x) ? ` <em>${wTxt(x)}</em>` : ''}${x.q && x.q !== 1 ? ` <em>× ${nb(x.q)}</em>` : ''}</span>${priceDiff(x, lastBuy(x.n, c.id))}</div><b>${sfmt(x.p) || '0'}</b></div>`).join('')}<div class="rva" style="margin-left:0"><button class="rvl" data-act="courseEdit" data-v="${c.id}">Modifier</button></div></div>` : ''}</div>`; }).join('')}</div>` : `<div class="sub" style="margin-top:16px">Saisis ta première course : tes articles et leurs prix apparaîtront ici.</div>`}
  ${arts.length ? `<h2>Tes articles</h2><div class="rvs2">${arts.map(a => { const lst = a.h[a.h.length - 1], pv = a.h[a.h.length - 2], d = Math.round(lst.p - pv.p), k = itemKey(a.n), open = ui.artOpen === k, st = artStats(a), lo = Math.min(...a.h.map(x => x.p)), hi = Math.max(...a.h.map(x => x.p));
    return `<div class="rvr"><button class="rvh crow2" data-act="artOpen" data-v="${esc(k)}"><div class="rvn"><b>${esc(a.n)}</b><span>${a.h.length} achats${st.avg ? ' · ' + st.avg + ' j entre deux' : ''}${st.perKg ? ' · ' + nb(Math.round(st.perKg)) + ' le kg' : ''}</span></div><span class="msp">${curve(a.h.map(x => x.p), 56, 22)}</span><div class="rvb"><b>${nb(Math.round(lst.p))}</b><em class="${st.shrink || d > 0 ? '' : 'dn'}">${st.shrink ? gTxt(st.shrink) + ' de moins' : d === 0 ? 'même prix' : (d > 0 ? '+' : '−') + nb(Math.abs(d))}</em></div></button>
    ${open ? `<div class="nwc ccv"><div class="nwh"><span>${lo === hi ? 'Toujours ' + nb(Math.round(lo)) : 'De ' + nb(Math.round(lo)) + ' à ' + nb(Math.round(hi))}</span><b>${nb(Math.round(lst.p))}</b></div>${curve(a.h.map(x => x.p), 300, 56)}<div class="nwl"><span>${fmtShort(a.h[0].d)}</span><span>${fmtShort(lst.d)}</span></div>${(() => { const bs = {}; a.h.forEach(x => { if (x.s) { const k2 = itemKey(x.s); if (!bs[k2] || x.p < bs[k2].p) bs[k2] = {s:x.s, p:x.p}; } }); const l2 = Object.values(bs).sort((p1, p2) => p1.p - p2.p); return l2.length > 1 && Math.round(l2[0].p) < Math.round(l2[l2.length - 1].p) && !a.h.some(x => x.g > 0) ? `<div class="sub" style="margin-top:8px">Le moins cher : <b style="color:var(--brand)">${esc(l2[0].s)}</b> à ${nb(Math.round(l2[0].p))}, contre ${nb(Math.round(l2[l2.length - 1].p))} chez ${esc(l2[l2.length - 1].s)}</div>` : ''; })()}
    <div class="ast">${st.avg ? `<div><span>Entre deux achats</span><b>${st.gaps.length > 1 && st.lo !== st.hi ? st.avg + ' jours en moyenne · de ' + st.lo + ' à ' + st.hi : st.avg + ' jours'}</b></div>` : ''}${st.perKg ? `<div><span>Au kilo</span><b>${nb(Math.round(st.perKg))}${lst.g ? ' · ' + gTxt(lst.g) + ' à ' + nb(Math.round(lst.p)) : ''}</b></div>` : ''}${st.best && Math.round(st.best.v) < Math.round(st.perKg) ? `<div><span>Le moins cher au kilo</span><b>${nb(Math.round(st.best.v))}${st.best.s ? ' chez ' + esc(st.best.s) : ''}</b></div>` : ''}${st.shrink ? `<div><span>Même prix, moins lourd</span><b>${gTxt(st.shrink)} de moins qu'avant</b></div>` : ''}${st.fmt ? `<div><span>Grand format ${gTxt(st.fmt.big.g)}</span><b>${nb(Math.round(st.fmt.big.v))} le kg</b></div><div><span>Petit format ${gTxt(st.fmt.sm.g)}</span><b>${nb(Math.round(st.fmt.sm.v))} le kg</b></div><div><span>${st.fmt.gain > 0 ? 'En grand format, tu gagnes' : 'Le petit format revient moins cher'}</span><b>${st.fmt.gain > 0 ? nb(Math.round(st.fmt.gain)) + ' sur ' + gTxt(st.fmt.big.g) : nb(Math.round(-st.fmt.gain / st.fmt.big.g * 1000)) + ' de moins le kg'}</b></div>` : ''}</div></div>` : ''}</div>`; }).join('')}</div>` : ''}`;
}

function txModal(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  ui.modal = id;
  const editable = ['dep', 'rev', 'trf'].includes(t.t) && !String(t.acc).startsWith('wish:');
  openModal(`<div class="sh"><button data-act="close">Fermer</button><b>Opération</b><span style="width:52px"></span></div>
    <div class="card list">${txRow(t).replace('<button', '<div').replace(/<\/button>$/, '</div>').replace(/data-act="tx"/, '')}</div>
    <div class="sub" style="margin:10px 2px 0">${fmtDay(t.d)} à ${t.h}</div>
    ${t.items && t.items.length ? `<div class="cl" style="margin-top:12px">${t.items.map(x => `<div class="clr"><span>${esc(x.n)}${x.q && x.q !== 1 ? ` <em>× ${nb(x.q)}</em>` : ''}</span><b>${sfmt(x.p) || '0'}</b></div>`).join('')}</div>` : ''}
    ${editable ? `<button class="btn sec gap" data-act="${t.items ? 'courseEdit' : 'txEdit'}" data-v="${id}">Modifier</button>` : ''}
    ${t.t === 'pass' && passLeft(id) > 0 ? `<button class="btn gap" data-act="passOut" data-v="${id}">Remettre à ${esc(t.who)} · ${m(passLeft(id))}</button>` : ''}
    
    <button class="btn or gap" data-act="txDel" data-v="${id}">Supprimer l'opération</button>`);
}

// argent de passage : ce que tu gardes pour d'autres, et le bouton pour le remettre
function passModal() {
  ui.modal = 'pass'; const l = passOpen();
  openModal(`<div class="sh"><button data-act="close">Fermer</button><b>Pas à moi</b><span style="width:52px"></span></div>
    ${l.length ? `<div class="psum"><b>${m(heldTotal())}</b><small>FCFA à remettre</small></div>
    <div class="plist">${l.map((t, i) => `<div class="prow" style="animation-delay:${i * 50}ms"><div class="pt"><b>${esc(t.who)}</b><span>${esc(placeName(t.acc))} · ${fmtShort(t.d)}${passLeft(t.id) < t.amt ? ' · sur ' + nb(t.amt) : ''}</span></div><span class="pa">${m(passLeft(t.id))}</span><button class="prm" data-act="passOut" data-v="${t.id}">Remettre</button></div>`).join('')}</div>`
      : '<div class="empty" style="padding:24px 0">Rien en garde</div>'}`);
}
function passOutModal(id, keep) {
  const p = S.tx.find(x => x.id === id); if (!p) return; if (!keep) ui.poAcc = p.acc; ui.modal = id; const left = passLeft(id), acc = ui.poAcc || p.acc;
  const keepA = keep ? $('poAmt')?.value : '', keepL = keep ? $('poLabel')?.value : '';
  openModal(`<div class="sh"><button data-act="passList">Retour</button><b>Remettre · ${esc(p.who)}</b><span style="width:52px"></span></div>
    <div class="sub" style="text-align:center">Il reste ${m(left)} à ${esc(p.who)}</div>
    <div class="lab">Montant sorti, frais compris</div><div class="ln"><input id="poAmt" inputmode="numeric" placeholder="${nb(left)}" value="${esc(keepA || nb(left))}" style="text-align:right"><span>FCFA</span></div>
    <div class="lab">Depuis</div><div class="chips">${S.acc.map(x => `<button class="chip ${acc === x.id ? 'on' : ''}" data-act="poAcc" data-v="${x.id}">${esc(x.short)}</button>`).join('')}</div>
    <div class="ln"><input id="poLabel" placeholder="Note : envoyé à…, plat acheté… (facultatif)" maxlength="40" value="${esc(keepL || '')}"></div>
    <button class="btn gap" data-act="passOutSave" data-v="${id}">Remettre</button>`);
}
function txEdit(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  if (Array.isArray(t.items)) return courseEdit(id); // une course se modifie dans son propre formulaire
  if (t.trip && t.link && S.tx.some(x => x.id === t.link && Array.isArray(x.items))) return courseEdit(t.link);
  const pre = {editId:id, mode:t.t, amt:String(t.amt), d:t.d, h:t.h, label:t.label || '', rem:t.rem, debt:t.debt, sched:t.sched, schedD:t.schedD, fee:t.fee ? String(t.fee) : ''};
  if (t.t === 'dep') Object.assign(pre, {acc:t.acc, cat:t.cat, out:!!t.out, need:t.need || null, tag:t.tag || ''}, t.leg ? {trajet:true, lfrom:t.leg.from, lto:t.leg.to, mode2:t.leg.mode, label:t.label === (t.leg.from || '…') + ' → ' + (t.leg.to || '…') + (t.leg.mode ? ' (' + t.leg.mode + ')' : '') ? '' : t.label || ''} : {});
  if (t.t === 'rev') Object.assign(pre, isEp(t.acc) ? {acc:'ep', env:t.acc.slice(3), revCat:t.cat} : {acc:t.acc, revCat:t.cat});
  if (t.t === 'trf') Object.assign(pre, {fee:t.fee ? String(t.fee) : ''}, isEp(t.acc) ? {acc:'ep', fromEnv:t.acc.slice(3)} : {acc:t.acc}, isEp(t.to) ? {to:'ep', env:t.to.slice(3)} : {to:t.to});
  closeSheet(); setTimeout(() => openSaisie(pre), 250);
}


function planModal(mk) {
  ui.modal = 'plan'; ui.planMk = mk;
  const p = planOf(mk);
  // repère du cycle d'avant, à côté de chaque ligne : prévu contre réel (information seulement)
  const pm = prevMk(mk), pp = planOf(pm), had = !!S.since && cycleRange(pm).end >= S.since;
  // ne s'affiche que pendant la saisie de la ligne, puis disparaît
  const pvLine = c => { const pl = had ? pp[c] || 0 : 0, re = had ? spentCat(c, pm) : 0, now = spentCat(c, mk); if (!pl && !re && !now) return '';
    const over = pl && re > pl;
    return `<div class="pvl">${pl || re ? `<div class="${over ? 'over' : ''}"><span>${esc(cap(cycleLabel(pm)))}</span><span>${pl ? `prévu ${m(pl)} · ` : ''}réel <b>${m(re)}</b>${over ? ` · +${m(re - pl)}` : ''}</span></div>` : ''}${now ? `<div><span>${esc(cap(cycleLabel(mk)))}</span><span>déjà dépensé <b>${m(now)}</b></span></div>` : ''}</div>`; };
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Plan · ${esc(cycleLabel(mk))}</b><button data-act="planSave" style="font-weight:700">OK</button></div>
    
    <div class="set">${CATS().map(c => `<div class="field"><span class="sub">${esc(c)}</span><input data-ball="${esc(c)}" inputmode="numeric" placeholder="0" value="${p[c] ? nb(p[c]) : ''}" style="text-align:right"></div>${pvLine(c)}`).join('')}</div>
    <div class="prev" id="bAllTot" style="margin-top:12px">Total prévu : <b>${m(budgetTotal(mk))}</b></div>
    <button class="btn gap" data-act="planSave">Enregistrer le plan</button>
    <div class="inline" style="justify-content:center"><button class="btn sm sec" data-act="cats">Ajouter ou renommer un poste</button></div>`);
}
function catsModal() {
  ui.modal = 'cats';
  const fixed = ['Dettes', 'Autre'];
  openModal(`<div class="sh"><button data-act="close">Fermer</button><b>Postes</b><span style="width:52px"></span></div>
    <div class="card list">${CATS().map(c => `<div class="it">${ci(c)}<div class="field" style="flex:1;height:38px;box-shadow:none;background:var(--card2)"><input data-cat="${esc(c)}" value="${esc(c)}" maxlength="24" ${fixed.includes(c) ? 'disabled' : ''}></div>${fixed.includes(c) ? '<span class="sub" style="width:64px;text-align:center">fixe</span>' : `<button class="btn sm sec" data-act="catDel" data-v="${esc(c)}">${ui.catDel === c ? 'Sûr ?' : 'Retirer'}</button>`}</div>`).join('')}</div>
    <div class="field gap"><input id="catNew" placeholder="Nouveau poste" maxlength="24"><button class="btn sm" data-act="catAdd">Ajouter</button></div>`);
}
function renameCat(a, b) {
  b = b.trim().slice(0, 24);
  if (!b || a === b || CATS().includes(b)) return false;
  S.cats = CATS().map(c => c === a ? b : c);
  S.tx.forEach(t => { if (t.cat === a) t.cat = b; });
  (S.rem || []).forEach(r => { if (r.cat === a) r.cat = b; });
  Object.values(S.plans || {}).forEach(p => { if (a in p) { p[b] = p[a]; delete p[a]; } });
  return true;
}

function envModal(id) {
  const x = envOf(id); if (!x) return;
  if (!ui.evEdit) return envDetail(x);
  ui.modal = id; ui.evGm = goalMode(x);
  openModal(`<div class="sh"><button data-act="envBack" data-v="${id}">Retour</button><b>Modifier</b><span style="width:52px"></span></div>
    <div class="sub">Solde aujourd'hui : ${m(E[id])}</div>
    <div class="lab">Nom</div><div class="field"><input id="evName" maxlength="24" value="${esc(x.name)}"></div>
    <div class="lab">À quoi elle sert</div><div class="field"><input id="evNote" maxlength="60" value="${esc(x.note)}"></div>
    <div class="lab">Objectif</div><div class="chips">${Object.keys(GM_LBL).map(k => `<button class="chip ${goalMode(x) === k ? 'on' : ''}" data-act="envGm" data-v="${k}">${GM_LBL[k]}</button>`).join('')}</div>
    <div data-m="fixe rembt"><div class="lab"><span data-m="fixe">Montant visé</span><span data-m="rembt">Montant à reconstituer</span></div><div class="field"><input id="evGoal" inputmode="numeric" placeholder="0" value="${x.goal ? nb(x.goal) : ''}"><span class="sub">FCFA</span></div></div>
    <div data-m="mois"><div class="lab">Charges par mois</div><div class="field"><input id="evChg" inputmode="numeric" placeholder="${chargesM() ? nb(chargesM()) + ' (ton plan)' : '0'}" value="${x.chg ? nb(x.chg) : ''}"><span class="sub">FCFA</span></div>
      <div class="lab">Nombre de mois</div><div class="field"><input id="evMult" inputmode="numeric" placeholder="6" value="${x.mult && x.mult !== 6 ? x.mult : ''}"></div></div>
    <div data-m="fixe mois rembt vers"><div class="lab"><span data-m="fixe mois">Versement prévu par mois</span><span data-m="rembt">Versé chaque mois</span><span data-m="vers">Versement mensuel</span></div><div class="field"><input id="evMo" inputmode="numeric" placeholder="0" value="${x.mo ? nb(x.mo) : ''}"><span class="sub">FCFA</span></div></div>
    <div class="evprev" id="evPrev"></div>
    <div data-m="rembt"><div class="lab">À partir de</div><div class="field"><input id="evFrom" type="month" value="${x.from || ymOf(today())}"></div></div>
    <div data-m="vers rembt"><div class="lab">Jour du versement</div><div class="field"><input id="evDay" inputmode="numeric" placeholder="${goalMode(x) === 'rembt' ? 'par ex. 5' : dayOf(x)}" value="${x.day ? x.day : ''}"></div></div>
    <div data-m="vers"><div class="lab">Jusqu'à${x.id === 'bloq' && loanEndYm() && !x.until ? ' <small>(fin du prêt : ' + ymLabel(loanEndYm()) + ')</small>' : ''}</div><div class="field"><input id="evUntil" type="month" value="${x.until || ''}"></div></div>
    <div class="row" style="margin-top:14px"><div class="grow"><b>Épargne bloquée</b><div class="sub">Pas de retrait possible, hors mois de liberté</div></div><button class="sw ${x.locked ? 'on' : ''}" data-act="envLock" data-v="${id}" role="switch" aria-checked="${!!x.locked}"></button></div>
    <div class="lab">Solde de départ au ${fmtShort(S.since)}</div><div class="field"><input id="evStart" inputmode="numeric" placeholder="0" value="${x.start ? nb(x.start) : ''}"><span class="sub">FCFA</span></div>
    <button class="btn gap" data-act="envSave" data-v="${id}">Enregistrer</button>
    ${!DEF().ep.some(d => d.id === id) && !S.tx.some(t => t.acc === 'ep:' + id || t.to === 'ep:' + id) ? `<button class="lnk" data-act="envDel" data-v="${id}" style="color:var(--or)">Supprimer ce compte</button>` : ''}`);
  gmShow();
}
function envDetail(x) {
  ui.modal = x.id; const g = goalInfo(x), key = 'ep:' + x.id, mo = m(g.mo), day = dayOf(x);
  const hist = sortTx(S.tx.filter(t => t.acc === key || t.to === key)).slice(0, 6);
  const row = (l, v, sub) => `<div class="ln evr"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b>${v}</b></div>`;
  let rows = '';
  if (g.gm === 'mois') rows = row('Objectif', g.target ? m(g.target) : '–', g.chg ? `${g.mult} × ${m(g.chg)} de charges par mois${x.chg ? '' : ', selon ton plan du cycle'}` : 'Saisis tes charges du mois ou ton plan du cycle')
    + (g.target ? row('Reste à mettre', m(g.left)) + row('Mois de charges couverts', (g.chg ? (g.bal / g.chg).toFixed(1).replace('.', ',') : '0') + ' sur ' + g.mult) : '')
    + (g.mo ? row('Versement prévu', mo + ' par mois') : '') + (g.end ? row('Fin prévue', cap(ymLabel(g.end))) : '');
  else if (g.gm === 'fixe') rows = row('Objectif', g.target ? m(g.target) : '–') + (g.target ? row('Reste à mettre', m(g.left)) : '') + (g.mo ? row('Versement prévu', mo + ' par mois') : '') + (g.end ? row('Fin prévue', cap(ymLabel(g.end))) : '');
  else if (g.gm === 'rembt') rows = row('Montant total', m(g.target)) + row('Reçu', m(g.main), g.count ? g.count + ' versement' + (g.count > 1 ? 's' : '') : '') + row('Reste', m(g.left)) + (g.mo ? row('Par mois', mo) + row('Mois restants', g.months || 0) : '') + (g.end ? row('Fin prévue', cap(ymLabel(g.end))) : '');
  else if (g.gm === 'vers' && g.whole) rows = row('Versement', `${mo} le ${day}`) + row('Objectif', m(g.target), `${g.total} × ${mo}, du début à la fin du prêt (${ymLabel(g.since)} – ${ymLabel(untilOf(x))})`) + row('Sur le compte', m(g.bal), 'intérêts compris') + row('Reste à mettre', m(Math.max(g.target - g.bal, 0))) + row('Mois', g.mDone + ' sur ' + g.total);
  else if (g.gm === 'vers') rows = (g.mo ? row('Versement', `${mo} le ${day}`) : '') + row('Versé depuis le début', m(g.deposited)) + (g.interest ? row('Intérêts', m(g.interest)) : '') + (untilOf(x) ? row('Versements restants', g.n, "jusqu'en " + ymLabel(untilOf(x))) + row('Projection', '≈ ' + m(g.target), 'sans compter les intérêts à venir') : '');
  const main = g.gm === 'rembt' ? g.main : g.bal;
  const act = g.due ? `<button class="btn gap brandb" data-act="goalOk" data-v="${x.id}">${g.gm === 'rembt' ? 'Valider le versement reçu ce mois' : 'Valider le versement du mois'} · ${mo}</button>`
    : '';
  openModal(`<div class="sh"><button data-act="close">Fermer</button><b>${esc(x.name)}</b><button data-act="envEdit" data-v="${x.id}">Modifier</button></div>
    ${goalTitle(x) ? `<div class="sub" style="text-align:center;margin-top:6px">${goalTitle(x)}${x.id === 'bloq' ? ' · liée au prêt' : ''}</div>` : ''}
    <div class="evtop">${g.target ? ringChart([Math.min(main, g.target)], g.target, `<b>${Math.min(g.p, 999)} %</b><small>${g.gm === 'rembt' ? 'reçu' : "de l'objectif"}</small>`) : epIco(x)}
      <div class="evbig"><div class="lbl">${g.gm === 'rembt' ? 'Reçu' : x.locked ? 'Solde bloqué' : 'Solde'}</div><b>${m(main)}</b><small>FCFA</small>${g.gm === 'rembt' ? `<div class="sub">Sur le compte : ${m(g.bal)}</div>` : ''}</div></div>
    ${rows ? `<div class="evrows">${rows}</div>` : `<div class="dnote">Pas d'objectif. Touche Modifier pour en fixer un.</div>`}
    ${yearsOf(x).length ? `<h2>Par année</h2><div class="yrs">${yearsOf(x).map(o => `<div><b>${o.y}</b><span>${o.n} × ${m(g.mo)}</span><div class="bar" style="height:3px"><i style="width:${Math.min(100, Math.round(o.done / o.plan * 100))}%"></i></div><em>${m(o.done)} <small>sur ${m(o.plan)}</small></em>${o.note ? `<small class="yn">${o.note}</small>` : ''}</div>`).join('')}</div>` : ''}
    ${act}<div class="epact"><button class="btn" data-act="envTrf" data-v="${x.id}">Déposer</button>${!x.locked && E[x.id] > 0 ? `<button class="btn" data-act="envOut" data-v="${x.id}">Retirer</button>` : ''}</div>${x.locked ? `<button class="lnk" data-act="interest" data-v="${x.id}">+ Ajouter des intérêts</button>` : ''}
    <h2 class="row" style="align-items:baseline">Mouvements${hist.length ? `<button class="lnk2 grow" data-act="accViewEp" data-v="${x.id}" style="text-align:right;margin:0">Tout voir ›</button>` : ''}</h2>
    <div class="list jl">${hist.length ? hist.map(txRow).join('') : '<div class="empty">Aucun mouvement</div>'}</div>`);
}
function evPreview() {
  try {
    const x = envOf(ui.modal), el = $('evPrev'); if (!x || !el) return;
    const v = id => $(id) ? $(id).value : '';
    const y = Object.assign({}, x, {gm: ui.evGm || '', goal: num(v('evGoal')), mo: num(v('evMo')), chg: num(v('evChg')), mult: Math.min(Math.max(num(v('evMult')) || 6, 1), 60), day: num(v('evDay')) || x.day, from: /^\d{4}-\d{2}$/.test(v('evFrom')) ? v('evFrom') : null, until: /^\d{4}-\d{2}$/.test(v('evUntil')) ? v('evUntil') : null, start: num(v('evStart'))});
    const keep = E[x.id]; E[x.id] = keep - (x.start || 0) + (y.start || 0); const g = goalInfo(y); E[x.id] = keep;
    let t = '';
    if (g.gm === 'mois' && g.target) t = `Objectif : ${g.mult} × ${m(g.chg)} = <b>${m(g.target)}</b> · ${g.p} % atteint`;
    else if (g.gm === 'fixe' && g.target) t = `Objectif <b>${m(g.target)}</b> · ${g.p} % atteint`;
    else if (g.gm === 'rembt' && g.target && g.mo) t = `${g.months} mois de ${m(g.mo)} · fin prévue <b>${g.end ? ymLabel(g.end) : '–'}</b> · ${g.p} % reçu`;
    else if (g.gm === 'vers' && g.whole) t = `Objectif : ${g.total} × ${m(g.mo)} = <b>${m(g.target)}</b> sur toute la durée du prêt · ${g.p} % atteint`;
    else if (g.gm === 'vers' && g.mo && untilOf(y)) t = `Objectif : ${m(g.bal)} + ${g.n} × ${m(g.mo)} = <b>${m(g.target)}</b> en ${ymLabel(untilOf(y))} · ${g.p} % atteint`;
    el.innerHTML = t;
  } catch (e) {}
}
function gmShow() { evPreview(); try { document.querySelectorAll('#sheetIn [data-m]').forEach(el => { el.style.display = el.dataset.m.split(' ').includes(ui.evGm) ? '' : 'none'; }); } catch (e) {} }

function pinModal() {
  ui.modal = 'pin';
  openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Code à l'ouverture</b><span style="width:52px"></span></div>
    <div class="sub">Choisis 4 chiffres. Si tu l'oublies, Face ID peut le remplacer une fois activé.</div>
    <div class="lab">Code</div><div class="field"><input id="pin1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password"></div>
    <div class="lab">Encore une fois</div><div class="field"><input id="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password"></div>
    <button class="btn gap" data-act="pinSave">Activer le code</button>`);
  setTimeout(() => $('pin1')?.focus(), 60);
}

/* ---------- verrou ---------- */
async function hash(pin, salt) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let code = '';
function showLock() {
  code = ''; ui.unlocked = false;
  $('lock').innerHTML = `<div class="mark"><img src="./icons/icon-192.png" alt=""></div><h1>Cauris</h1>
    ${S.lock.face && S.lock.cred ? `<button class="btn" data-act="unlockFace">${ICON.face} Face ID</button>` : ''}
    <button class="alt" data-act="lockCode">${S.lock.face && S.lock.cred ? 'Code' : 'Entrer le code'}</button>`;
  $('lock').classList.remove('off');
  if (!(S.lock.face && S.lock.cred)) lockCode();
  else if (S.lock.auto !== false) setTimeout(async () => {
    if (ui.unlocked || $('lock').classList.contains('off')) return;
    if (await faceCheck()) { unlock(); return; }
    if (faceErr && faceErr.fast) { S.lock.auto = false; save(); } // iOS a refusé sans geste : la prochaine fois, un seul toucher sur Face ID
  }, 350);
}
function lockCode(err) {
  $('lock').innerHTML = `<p>${err ? 'Code incorrect' : 'Entre ton code'}</p><div class="dots ${err ? 'err' : ''}">${[0, 1, 2, 3].map(i => `<i class="${i < code.length ? 'f' : ''}"></i>`).join('')}</div>
    <div class="keys">${['1','2','3','4','5','6','7','8','9','','0','⌫'].map(k => k ? `<button data-act="lockKey" data-v="${k}" aria-label="${k === '⌫' ? 'Effacer' : k}">${k}</button>` : '<span></span>').join('')}</div>
    ${S.lock.face && S.lock.cred ? `<button class="alt" data-act="unlockFace">Face ID</button>` : ''}`;
}
function unlock() {
  ui.unlocked = true; ui.unlockedAt = Date.now(); hiddenAt = 0; $('lock').classList.add('off');
  if (pendingQuick) { const p = pendingQuick; pendingQuick = null; setTimeout(() => openSaisie(p), 300); }
}
async function faceCreate() {
  if (!window.PublicKeyCredential) { toast("Face ID n'est pas disponible ici", false); return false; }
  try {
    const cred = await navigator.credentials.create({publicKey:{
      challenge: rnd(32), rp:{name:'Cauris', id: location.hostname}, user:{id: rnd(16), name:'cauris', displayName:'Cauris'},
      pubKeyCredParams:[{type:'public-key', alg:-7}, {type:'public-key', alg:-257}],
      authenticatorSelection:{authenticatorAttachment:'platform', userVerification:'required', residentKey:'discouraged'}, timeout:60000
    }});
    S.lock.cred = b64(cred.rawId); return true;
  } catch (e) { toast('Face ID non activé', false); return false; }
}
let faceP = null, faceErr = null;
function faceCheck() {
  // une seule demande à la fois : un toucher pendant la demande automatique attend la même réponse
  if (faceP) return faceP;
  const t0 = Date.now();
  faceP = navigator.credentials.get({publicKey:{challenge: rnd(32), rpId: location.hostname, allowCredentials:[{type:'public-key', id: unb64(S.lock.cred), transports:['internal']}], userVerification:'required', timeout:60000}})
    .then(() => { faceErr = null; return true; }, e => { faceErr = {name: e && e.name, fast: Date.now() - t0 < 900}; return false; })
    .finally(() => { setTimeout(() => { faceP = null; }, 0); });
  return faceP;
}

/* ---------- sauvegarde et export ---------- */
async function shareFile(blob, name, title) {
  const file = new File([blob], name, {type: blob.type});
  if (navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title}); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}
async function backup() {
  const data = {app:'cauris', v:S.v, at:new Date().toISOString(), S};
  const blob = new Blob([JSON.stringify(data)], {type:'application/json'});
  const ok = await shareFile(blob, `cauris-sauvegarde-${today()}.json`, 'Sauvegarde Cauris');
  if (ok) { S.lastBackup = Date.now(); save(); render(); toast('Sauvegarde prête. Choisis Drive ou Fichiers.', false); }
}
function exportXlsx() {
  const TYPES = {dep:'Dépense', rev:'Revenu', trf:'Transfert', adj:'Écart revue', lend:'Prêt accordé', back:'Prêt remboursé', borrow:'Emprunt reçu', repay:'Dette remboursée', wish:'Vers un coffre', wishout:'Retrait d\'un coffre'};
  const sign = t => t.t === 'dep' || t.t === 'lend' || t.t === 'repay' || t.t === 'wish' ? -t.amt : t.t === 'trf' ? t.amt : t.amt;
  const ops = [['Date', 'Heure', 'Type', 'Montant', 'Frais', 'Compte', 'Vers', 'Catégorie', 'Note', 'Besoin / envie'],
    ...S.tx.slice().sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h)).map(t => [t.d, t.h, TYPES[t.t], sign(t), t.fee || '', placeName(t.acc), t.to ? placeName(t.to) : '', t.cat || (t.t === 'lend' || t.t === 'back' ? 'Argent prêté' : ''), t.who ? t.who + (t.label ? ' · ' + t.label : '') : (t.label || ''), t.need || ''])];
  const bal = [['Compte', 'Solde de départ', "Solde aujourd'hui"], ...S.acc.map(a => [a.name, a.start || 0, B[a.id]]), ...S.ep.map(x => ['Épargne · ' + x.name, x.start || 0, E[x.id]]), ['Reste à dépenser', '', reste()], ['Total épargne', '', epTotal()]];
  const mk = mkOf(today());
  const bud = [['Catégorie', 'Prévu ' + cycleLabel(mk), 'Réel ' + cycleLabel(mk)], ...CATS().map(c => [c, planOf(mk)[c] || 0, spentCat(c, mk)])];
  const loans = [['Date', 'Personne', 'Montant', 'Compte', 'Note'], ...openLoans().map(l => [l.d, l.who, l.amt, placeName(l.acc), l.label || ''])];
  const blob = window.CaurisXlsx([
    {name:'Opérations', cols:[12, 8, 14, 12, 8, 24, 24, 16, 30, 14], rows:ops},
    {name:'Soldes', cols:[28, 16, 18], rows:bal},
    {name:'Budget', cols:[18, 16, 18], rows:bud},
    {name:'Argent prêté', cols:[12, 20, 12, 22, 30], rows:loans}
  ]);
  shareFile(blob, `cauris-${today()}.xlsx`, 'Export Cauris').then(ok => ok && toast('Fichier Excel prêt', false));
}
function restoreFrom(file) {
  const r = new FileReader();
  r.onload = () => {
    let data; try { data = JSON.parse(r.result); } catch (e) { toast("Ce fichier n'est pas une sauvegarde Cauris", false); return; }
    if (!data || data.app !== 'cauris' || !data.S || data.S.v !== 2) { toast("Ce fichier n'est pas une sauvegarde Cauris", false); return; }
    ui.restore = data;
    const d = new Date(data.at);
    openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Restaurer</b><span style="width:52px"></span></div>
      <div class="card"><b>Sauvegarde du ${fmtShort(iso(d))} ${d.getFullYear()} à ${pad(d.getHours())}:${pad(d.getMinutes())}</b><div class="sub">${data.S.tx.length} opérations</div></div>
      <p class="note">Remplace ce qui est sur ce téléphone.</p>
      <button class="btn or gap" data-act="restoreOk">Remplacer par la sauvegarde</button>`);
  };
  r.readAsText(file);
}

/* ---------- messages ---------- */
function snap() { lastSnap = JSON.stringify(S); }
function undo() { if (!lastSnap) return; S = JSON.parse(lastSnap); lastSnap = null; if (ui.modal === 'payday') { ui.payday = null; closeSheet(); } save(); hideToast(); render(); toast('Opération retirée', false); }
function toast(msg, canUndo = true) {
  $('toastT').textContent = msg; $('toastU').classList.toggle('hide', !canUndo || !lastSnap);
  $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => { hideToast(); if (canUndo) lastSnap = null; }, 6000); // Annuler reste possible 6 s, pas plus tard
}
function hideToast() { $('toast').classList.remove('on'); }
function notify(b, s) {
  $('notifB').textContent = b; $('notifS').textContent = s;
  $('notif').classList.add('on'); clearTimeout(notifT); notifT = setTimeout(() => $('notif').classList.remove('on'), 4200);
}

/* ---------- rendu ---------- */
// rendu en arrière-plan (synchro, changement de jour) : jamais pendant qu'un champ est en cours de saisie
function softRender() {
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName || '')) { ui.pendingRender = true; return; }
  render();
}
function render() {
  ui.pendingRender = false;
  calc(); applyTheme();
  const v = S.setup ? (ui.sub || ui.tab) : 'setup';
  const views = VIEWS();
  const sc = $('view'), same = ui._last === v, keep = same ? sc.scrollTop : 0;
  if (!same && S.setup && ui._last && ui._last !== 'setup' && !ui._navBack) {
    NAV.push({tab:ui._lastTab, sub:ui._lastSub, scroll:sc.scrollTop}); if (NAV.length > 30) NAV.shift();
    try { history.pushState({c:1}, ''); } catch (e) {}
  }
  ui._lastTab = ui.tab; ui._lastSub = ui.sub;
  let html; try { html = views[v](); } catch (e) { html = `${S.setup && ui.sub ? backBtn() : ''}<h1>Page indisponible</h1><div class="sub">Cette page n'a pas pu s'afficher. Dis-moi ce message : ${esc(String(e && e.message || e)).slice(0, 160)}</div>`; }
  sc.innerHTML = html;
  if (!same && !ui._navBack) countUp(); // au retour, les chiffres sont là tout de suite
  // au retour, la page revient telle quelle, sans animation d'entrée (iOS la laissait vide quelques secondes)
  if (!same && ui._navBack) { sc.classList.remove('enter', 'back'); sc.classList.add('still'); ui._noEnter = false; }
  else if (!same && ui._noEnter) { sc.classList.remove('enter'); ui._noEnter = false; }
  else if (!same) { sc.classList.remove('enter', 'back', 'still'); void sc.offsetWidth; sc.classList.add('enter'); if (ui._navBack) sc.classList.add('back'); clearTimeout(ui._enterT); ui._enterT = setTimeout(() => sc.classList.remove('enter', 'back'), 900); }
  if (same) sc.querySelectorAll(':scope>*').forEach(el => el.style.animation = 'none');
  sc.scrollTop = keep; ui._last = v;
  const nav = S.setup;
  $('nav').classList.toggle('hide', !nav); sc.classList.toggle('nonav', !nav);
  const tabs = [['accueil', 'Accueil', ICON.home], ['budget', 'Budget', ICON.budget], ['analyses', 'Analyses', ICON.chart], null, ['journal', 'Journal', ICON.list], ['epargne', 'Épargne', ICON.save], ['dettes', 'Dettes', ICON.debt]];
  $('nav').innerHTML = tabs.map(t => t ? `<button class="${!ui.sub && ui.tab === t[0] ? 'on' : ''}" data-act="tab" data-v="${t[0]}" aria-label="${t[1]}">${t[2]}${t[1]}</button>` : `<button class="plus" data-act="openSaisie" aria-label="Nouvelle opération">${ICON.plus}</button>`).join('');
  if (saisie) renderSaisie();
}

/* pas de zoom au pincement (iOS ignore parfois user-scalable=no) ; le double toucher est coupé par touch-action */
try { ['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), {passive:false})); } catch (e) {}
/* ---------- navigation : retour, geste depuis le bord gauche ---------- */
const NAV = [];
const VIEWS = () => ({compte:vCompte, avenir:vAvenir, setup:vSetup, accueil:vAccueil, budget:vBudget, analyses:vAnalyses, epargne:vEpargne, reglages:vReglages, revue:vRevue, envies:vEnvies, prete:vPrete, dettes:vDettes, journal:vJournal, rappels:vRappels, courses:vCourses});
const prevState = () => (ui.sub === 'revue' && S.revDraft && S.revDraft.step === 2 ? {tab:ui.tab, sub:'revue', rstep:1} : null) || NAV[NAV.length - 1] || (ui.sub ? {tab:ui.tab, sub:null} : ui.tab !== 'accueil' ? {tab:'accueil', sub:null} : null);
function viewHtml(st) { const t = ui.tab, sb = ui.sub, rs = S.revDraft && S.revDraft.step; ui.tab = st.tab; ui.sub = st.sub; if (st.rstep && S.revDraft) S.revDraft.step = st.rstep; let h = ''; try { h = VIEWS()[st.sub || st.tab](); } catch (e) { h = '<h1>Page indisponible</h1>'; } ui.tab = t; ui.sub = sb; if (st.rstep && S.revDraft) S.revDraft.step = rs; return h; }
function goBack(quiet) {
  if ($('sheet').classList.contains('on')) { closeSheet(); return true; }
  const st = prevState(); if (!st) return false;
  if (st.rstep) { S.revDraft.step = st.rstep; save(); ui._noEnter = !!quiet; render(); $('view').scrollTop = 0; return true; }
  if (NAV[NAV.length - 1] === st) NAV.pop();
  ui._navBack = true; ui._noEnter = !!quiet; ui.tab = st.tab; ui.sub = st.sub; ui.wipeArmed = false;
  render(); ui._navBack = false; const sc = $('view'), y = st.scroll || 0; sc.scrollTop = y;
  try { requestAnimationFrame(() => { sc.scrollTop = y; }); } catch (e) {} return true;
}
try { history.replaceState({c:1}, ''); addEventListener('popstate', () => { if (S && S.setup && $('lock').classList.contains('off')) goBack(); }); } catch (e) {}
(function gestures() {
  try {
    const app = $('app'), sc = $('view'), sheet = $('sheet'), sin = $('sheetIn');
    if (!app || !app.insertBefore || !document.createElement) return;
    const under = document.createElement('div'); under.className = 'scr under'; under.setAttribute('aria-hidden', 'true'); app.insertBefore(under, sc);
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    let g = null;
    app.addEventListener('touchstart', e => {
      if (g || e.touches.length !== 1 || !S || !S.setup || !$('lock').classList.contains('off')) return;
      const t = e.touches[0];
      if (sheet.classList.contains('on')) {
        if (!sheet.contains(e.target) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        const top = sheet.getBoundingClientRect().top;
        if (e.target.closest('.grab,.sh') || (sin.scrollTop <= 0 && t.clientY - top < 90)) g = {k:'sheet', y:t.clientY, x:t.clientX, dy:0, on:false, ly:t.clientY, lt:Date.now(), vel:0};
        return;
      }
      if (t.clientX > 24) return;
      const prev = prevState(); if (!prev) return;
      g = {k:'back', x:t.clientX, y:t.clientY, dx:0, on:false, prev, lx:t.clientX, lt:Date.now(), vel:0};
    }, {passive:true});
    app.addEventListener('touchmove', e => {
      if (!g) return; const t = e.touches[0], now = Date.now();
      if (g.k === 'back') {
        const dx = t.clientX - g.x, dy = t.clientY - g.y;
        if (!g.on) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > dx) { g = null; return; }
          if (dx < 6) return;
          g.on = true; under.innerHTML = viewHtml(g.prev); under.scrollTop = g.prev.scroll || 0; app.classList.add('swiping');
        }
        e.preventDefault();
        g.vel = (t.clientX - g.lx) / Math.max(now - g.lt, 1); g.lx = t.clientX; g.lt = now;
        g.dx = Math.max(0, dx); const w = app.clientWidth || innerWidth, p = Math.min(g.dx / w, 1);
        sc.style.transform = `translateX(${g.dx}px)`; under.style.transform = `translateX(${-28 * (1 - p)}%)`; under.style.opacity = String(.5 + .5 * p);
      } else {
        const dy = t.clientY - g.y;
        if (!g.on) { if (Math.abs(t.clientX - g.x) > 12 && Math.abs(t.clientX - g.x) > dy) { g = null; return; } if (dy < 6) return; g.on = true; sheet.style.transition = 'none'; }
        e.preventDefault();
        g.vel = (t.clientY - g.ly) / Math.max(now - g.lt, 1); g.ly = t.clientY; g.lt = now;
        g.dy = Math.max(0, dy); sheet.style.transform = `translateY(${g.dy}px)`; $('veil').style.opacity = String(Math.max(0, 1 - g.dy / 400));
      }
    }, {passive:false});
    const end = () => {
      if (!g) return; const c = g; g = null; if (!c.on) return;
      if (c.k === 'back') {
        const w = app.clientWidth || innerWidth, go = c.dx > w * .35 || (c.vel > .45 && c.dx > 30);
        sc.style.transition = under.style.transition = `transform .3s ${ease}, opacity .3s ${ease}`;
        sc.style.transform = go ? `translateX(${w}px)` : 'translateX(0)'; under.style.transform = go ? 'translateX(0)' : 'translateX(-28%)'; under.style.opacity = go ? '1' : '.5';
        setTimeout(() => {
          if (go) goBack(true);
          sc.style.transition = sc.style.transform = under.style.transition = under.style.transform = under.style.opacity = '';
          app.classList.remove('swiping'); under.innerHTML = '';
        }, 300);
      } else {
        const go = c.dy > 120 || (c.vel > .5 && c.dy > 30);
        sheet.style.transition = ''; sheet.style.transform = ''; $('veil').style.opacity = '';
        if (go) closeSheet();
      }
    };
    app.addEventListener('touchend', end); app.addEventListener('touchcancel', end);
  } catch (e) {}
})();

/* ---------- actions ---------- */
/* ---------- appui long : les options de la ligne (modifier, supprimer…) ---------- */
const LP_ROW = '.it[data-act="tx"], .it[data-act="editEnv"], .drow, .prow, .gol, .ac[data-act]';
let lp = null, lpFired = false;
function lpItems(row) {
  const a = row.dataset.act, v = row.dataset.v, it = [];
  if (a === 'tx') { const t = S.tx.find(x => x.id === v); if (!t) return it;
    if (['dep', 'rev', 'trf'].includes(t.t) && !String(t.acc).startsWith('wish:')) it.push({l:'Modifier', a:'txEdit', v});
    if (t.t === 'pass' && passLeft(v) > 0) it.push({l:'Remettre', a:'passOut', v});
    it.push({l:'Supprimer', a:'txDel', v, del:1}); return it; }
  if (a === 'editEnv' || a === 'envEditGo') { const ex = envOf(v); it.push({l:'Voir le compte', a:'editEnv', v}, {l:'Déposer', a:'envTrf', v}); if (ex && !ex.locked && E[v] > 0) it.push({l:'Retirer', a:'envOut', v}); it.push({l:'Modifier', a:'envEdit', v}, {l:'Toutes les opérations', a:'accViewEp', v});
    if (!S.tx.some(t => t.acc === 'ep:' + v || t.to === 'ep:' + v)) it.push({l:'Supprimer', a:'envDel', v, del:1}); return it; }
  if (a === 'accView') return [{l:'Voir les opérations', a:'accView', v}, {l:'Nouvelle dépense', a:'lpSaisie', v}];
  if (row.classList.contains('gol')) { const w = row.dataset.v; return [{l:'Voir le compte', a:'editEnv', v:w}, {l:'Modifier', a:'envEdit', v:w}]; }
  const main = row.querySelector('.dmain[data-act]'); if (main) it.push({l:'Ouvrir', a:main.dataset.act, v:main.dataset.v});
  row.querySelectorAll('.dacts [data-act], .prm[data-act]').forEach(b => { const ba = b.dataset.act, del = ['remDel', 'debtDel', 'lendDel', 'envDrop'].includes(ba);
    it.push({l: del ? 'Supprimer' : (b.textContent.trim() || b.getAttribute('aria-label') || 'Ouvrir'), a:ba, v:b.dataset.v, del, arm: ['remDel', 'debtDel', 'lendDel'].includes(ba)}); });
  return it;
}
function lpMenu(row) {
  const it = lpItems(row); if (!it.length) return;
  ui.lpTitle = (row.querySelector('b')?.textContent || '').trim(); ui.modal = 'lp';
  openModal(`<div class="lpm">${ui.lpTitle ? `<div class="lpt">${esc(ui.lpTitle)}</div>` : ''}${it.map(i => `<button class="lpb${i.del ? ' del' : ''}" data-act="${i.del ? 'lpAsk' : 'lpGo'}" data-a="${i.a}" data-v="${esc(i.v)}"${i.arm ? ' data-arm="1"' : ''}>${esc(i.l)}</button>`).join('')}<button class="lpb cancel" data-act="close">Annuler</button></div>`);
}
function lpFire(a, v) { const x = document.createElement('button'); x.dataset.act = a; x.dataset.v = v; x.style.display = 'none'; $('app').appendChild(x); x.click(); x.remove(); }
try {
  document.addEventListener('pointerdown', e => {
    lpFired = false; if (e.button > 0) return;
    const row = e.target.closest && e.target.closest(LP_ROW); if (!row || e.target.closest('.dacts, .prm, .swap, input, a')) return;
    clearTimeout(lp?.t); lp = {row, x:e.clientX, y:e.clientY, t:setTimeout(() => { lpFired = true; row.classList.add('lpon'); setTimeout(() => row.classList.remove('lpon'), 260); lpMenu(row); lp = null; }, 480)};
  }, {passive:true});
  const lpStop = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  document.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) lpStop(); }, {passive:true});
  ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, lpStop, {passive:true}));
  document.addEventListener('scroll', lpStop, {passive:true, capture:true});
  document.addEventListener('click', e => { if (lpFired) { lpFired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true); // le toucher qui a ouvert le menu n'ouvre rien d'autre
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest(LP_ROW)) e.preventDefault(); });
} catch (e) {}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, v = b.dataset.v;
  if (b.dataset.pay) { ui.payRet = true; payFlush(); } // le montant que tu viens de taper compte, même sans avoir quitté la case
  switch (act) {
    case 'tab': ui.tab = v; ui.sub = null; if (v === 'analyses') ui.aMk = null; if (v === 'budget') ui.bMk = null; if (v === 'journal') ui.jMk = mkOf(today()); render(); $('view').scrollTop = 0; break;
    case 'accView': ui.accId = v; ui.cMk = null; ui.cAll = false; ui.sub = 'compte'; render(); $('view').scrollTop = 0; break;
    case 'accViewEp': closeSheet(); ui.accId = 'ep:' + v; ui.cMk = null; ui.cAll = true; ui.sub = 'compte'; render(); $('view').scrollTop = 0; break;
    case 'cAll': ui.cAll = v === '1'; render(); break;
    case 'cMk': ui.cMk = v; render(); break;
    case 'go': ui.sub = v; ui.wipeArmed = false; ui.remDel = null; ui.debtDel = null; if (v === 'journal') ui.jMk = mkOf(today()); render(); $('view').scrollTop = 0; break;
    case 'up': if (!goBack()) { ui.sub = null; render(); } break;
    case 'hide': S.hide = !S.hide; save(); render(); break;
    case 'theme': S.theme = isDark() ? 'clair' : 'sombre'; save(); render(); break;
    case 'setTheme': S.theme = v || null; save(); render(); break;
    case 'aseg': ui.aSeg = v; render(); break;
    case 'aYear': ui.aYear = String(v); render(); break;
    case 'regret': { const x = S.tx.find(t => t.id === v && t.t === 'dep'); if (!x) break; snap(); if (x.regret) delete x.regret; else x.regret = 1; save(); render(); break; }
    case 'aMk': ui.aMk = v; render(); break;
    case 'avMk': ui.avMk = v; render(); $('view').scrollTop = 0; break;
    case 'jMk': ui.jMk = v; render(); $('view').scrollTop = 0; break;
    case 'setupDone': {
      S.name = $('stName').value.trim().slice(0, 30);
      const since = $('stSince').value; S.since = /^\d{4}-\d{2}-\d{2}$/.test(since) ? since : today();
      S.acc.forEach(a => a.start = snum($('st-' + a.id).value));
      S.ep.forEach(x => x.start = num($('se-' + x.id).value));
      S.charges = num($('stCharges').value);
      S.setup = true; save(); ui.tab = 'accueil'; ui.sub = null; render(); $('view').scrollTop = 0;
      toast('Cauris est prêt. Bonne année !', false);
      if (pendingQuick) { const p = pendingQuick; pendingQuick = null; setTimeout(() => openSaisie(p), 400); }
      break;
    }
    case 'lpGo': { const a2 = b.dataset.a; closeSheet(); if (b.dataset.arm) { ui.remDel = v; ui.debtDel = v; } setTimeout(() => lpFire(a2, v), 30); break; }
    case 'lpAsk': ui.modal = 'lp'; openModal(`<div class="lpm"><div class="lpt">Supprimer${ui.lpTitle ? ' « ' + esc(ui.lpTitle) + ' »' : ''} ?</div><button class="lpb del" data-act="lpGo" data-a="${b.dataset.a}" data-v="${esc(v)}"${b.dataset.arm ? ' data-arm="1"' : ''}>Supprimer</button><button class="lpb cancel" data-act="close">Annuler</button></div>`); break;
    case 'envOut': { const ex = envOf(v); if (!ex || ex.locked) break; closeSheet(); setTimeout(() => openSaisie({mode:'trf', acc:'ep', fromEnv:v, to:'cash', label:'Retrait · ' + ex.name}), 250); break; }
    case 'lpSaisie': openSaisie({mode:'dep', acc:v}); break;
    case 'openSaisie': openSaisie(v === 'trf-ep' ? {mode:'trf', acc:'sg', to:'ep'} : {}); break;
    case 'close': closeSheet(); break;
    case 'sMode': saisie.mode = v; if (v === 'trf' && saisie.to === saisie.acc) saisie.to = saisie.acc === 'djamo' ? 'sg' : 'djamo'; if ((v === 'dep' || v === 'pass') && saisie.acc === 'ep') saisie.acc = v === 'pass' ? 'cash' : 'sg'; renderSaisie(); break;
    case 'quick': { const [l, n, c, ac] = v.split('|'); Object.assign(saisie, {mode:'dep', label:l, amt:n, cat:CATS().includes(c) ? c : 'Autre', acc:accOf(ac) ? ac : 'cash', catOpen:false}); renderSaisie(); setTimeout(() => { const el = $('sAmt'); if (el && el.focus) { el.focus(); try { el.setSelectionRange(0, el.value.length); } catch (e) {} } }, 60); break; }
    case 'accOpen': saisie.open = saisie.open === v ? null : v; renderSaisie(); break;
    case 'sAcc': saisie.acc = v; saisie.open = null; renderSaisie(); break;
    case 'sFeeShow': saisie.showFee = true; renderSaisie(); setTimeout(() => $('sFee')?.focus(), 50); break;
    case 'sFeeLast': saisie.fee = String(+v); saisie.xOpen = null; renderSaisie(); break;
    case 'sTo': saisie.to = v; saisie.open = null; renderSaisie(); break;
    case 'sEnv': saisie[b.dataset.k] = v; renderSaisie(); break;
    case 'photoPick': $('photoIn').value = ''; $('photoIn').click(); break;
    case 'photoDel': snap(); delete S.photo; save(); render(); toast('Photo retirée'); break;
    case 'sCatPick': saisie.cat = v; saisie.catOpen = false; renderSaisie(); break;
    case 'occOpen': ui.jq = v; ui.jAll = true; ui.tab = 'journal'; ui.sub = null; render(); break;
    case 'sX': saisie.xOpen = saisie.xOpen === v ? null : v; saisie._xa = true; renderSaisie(); saisie._xa = false; if (saisie.xOpen) setTimeout(() => $({fee:'sFee', chg:'sChg', plus:'sPlus', tag:'sTag'}[v])?.focus(), 60); break;
    case 'sXClear': if (v === 'fee') saisie.fee = ''; if (v === 'chg') { saisie.chg = ''; saisie.chgAcc = null; } if (v === 'plus') { saisie.plus = ''; saisie.plusAcc = null; } if (v === 'tag') saisie.tag = ''; saisie.xOpen = null; renderSaisie(); break;
    case 'sChgOpen': saisie.chgOpen = true; renderSaisie(); break;
    case 'sPlusOpen': saisie.plusOpen = true; renderSaisie(); break;
    case 'sChgAcc': saisie.chgAcc = v; renderSaisie(); break;
    case 'sPlusAcc': saisie.plusAcc = v; renderSaisie(); break;
    case 'sPk': saisie.pk = v; if (v === 'xch' && (!saisie.to || saisie.to === saisie.acc)) saisie.to = saisie.acc === 'cash' ? 'om' : 'cash'; renderSaisie(); break;
    case 'passList': passModal(); break;
    case 'passOut': passOutModal(v); break;
    case 'passOutSave': { const p = S.tx.find(x => x.id === v); if (!p) break; const amt = num($('poAmt')?.value), acc = ui.poAcc || p.acc, left = passLeft(v);
      if (!amt) break; if (amt > left) { toast(`Pas plus de ${m(left)} : c'est ce qui reste à ${p.who}`, false); break; } calc(); if (amt > B[acc]) { toast(`Solde insuffisant sur ${accOf(acc).name}`, false); break; }
      snap(); S.tx.push({id:uid(), t:'passout', ref:v, acc, amt, d:today(), h:now(), label:($('poLabel')?.value || '').trim().slice(0, 40)}); save(); closeSheet(); render(); toast(passLeft(v) > 0 ? `Remis · reste ${m(passLeft(v))} à ${p.who}` : `Tout est remis à ${p.who}`); break; }
    case 'poAcc': ui.poAcc = v; passOutModal(ui.modal, true); break;
    case 'sTagShow': saisie.tagOpen = true; renderSaisie(); setTimeout(() => $('sTag')?.focus(), 50); break;
    case 'sTagPick': saisie.tag = saisie.tag === v ? '' : v; saisie.xOpen = saisie.tag ? null : 'tag'; renderSaisie(); break;
    case 'sCatOpen': saisie.catOpen = !saisie.catOpen; renderSaisie(); break;
    case 'sDay': saisie.d = addDays(today(), +v); if (saisie.d < S.since) saisie.d = S.since; renderSaisie(); break;
    case 'need': saisie.need = saisie.need === v ? null : v; renderSaisie(); break;
    case 'sOut': saisie.out = !saisie.out; renderSaisie(); break;
    case 'revCat': saisie.revCat = v; if (v === 'Salaire' && accOf('sg')) saisie.acc = 'sg'; renderSaisie(); break;
    case 'sSave': saveSaisie(); break;
    case 'sDraftDrop': delete S.opDraft; save(); saisie = null; closeSheet(); openSaisie(); toast('Saisie effacée', false); break;
    case 'sSwap': { const a = saisie.acc, f = saisie.fromEnv; saisie.acc = saisie.to; saisie.to = a; saisie.fromEnv = saisie.env; saisie.env = f; renderSaisie(); break; }
    case 'cardTrf': { const c = accOf(v); if (!c) break; openSaisie({mode:'trf', acc:c.parent, to:c.id, label:''}); break; }
    case 'sForce': saisie.force = true; saveSaisie(); break;
    case 'refill': {
      const dep = Object.assign({}, saisie), short = (+dep.amt) - B[dep.acc];
      const from = S.acc.filter(x => x.id !== dep.acc).sort((x, y) => B[y.id] - B[x.id])[0];
      saisie = {mode:'trf', amt:String(Math.ceil(short / 500) * 500), d:dep.d, acc:from.id, to:dep.acc, fee:'', env:S.ep[0].id, fromEnv:S.ep[0].id, cat:dep.cat, label:'', need:null, revCat:'Salaire', after:dep};
      renderSaisie(); break;
    }
    case 'toEnvies': {
      const a = +saisie.amt || 0;
      if (!a) { closeSheet(); ui.sub = 'envies'; render(); break; }
      snap(); S.envies.unshift({id:uid(), name:(saisie.label.trim() || saisie.cat).slice(0, 40), price:a, at:Date.now()}); save(); closeSheet(); ui.sub = 'envies'; render(); toast('Ajoutée à ta liste d\'envies'); break;
    }
    case 'tx': txModal(v); break;
    case 'txEdit': txEdit(v); break;
    case 'txDel': {
      const t = S.tx.find(x => x.id === v); if (!t) break;
      snap(); S.tx = S.tx.filter(x => x.id !== v && x.link !== v && !(t.t === 'pass' && x.t === 'passout' && x.ref === v) && !(t.t === 'lend' && x.t === 'back' && x.ref === v));
      save(); closeSheet(); render(); toast('Opération supprimée'); break;
    }
    case 'editB': planModal(mkOf(today())); break;
    case 'bQuick': $('bAmt').value = nb(+v); break;
    
    case 'bMk': ui.bMk = v; render(); $('view').scrollTop = 0; break;
    case 'plan': planModal(v); break;
    case 'planCopy': { const [src, dst] = v.split('|'); snap(); S.plans[dst] = Object.assign({}, planOf(src)); save(); render(); planModal(dst); break; }
    case 'planSave': { const mk = ui.planMk || mkOf(today()); snap(); const p = {}; document.querySelectorAll('[data-ball]').forEach(el => { const n = num(el.value); if (n) p[el.dataset.ball] = n; }); if (Object.keys(p).length) S.plans[mk] = p; else delete S.plans[mk]; save(); closeSheet(); ui.bMk = mk; render(); toast(`Plan ${cycleLabel(mk)} : ${m(budgetTotal(mk))}`); break; }
    case 'cats': catsModal(); break;
    case 'catAdd': { const n = ($('catNew')?.value || '').trim().slice(0, 24); if (!n || CATS().includes(n)) { toast(n ? 'Ce poste existe déjà' : 'Donne un nom au poste', false); break; } S.cats = CATS().slice(); S.cats.splice(Math.max(0, S.cats.indexOf('Dettes')), 0, n); save(); catsModal(); render(); break; }
    case 'catDel': { if (ui.catDel !== v) { ui.catDel = v; catsModal(); break; } ui.catDel = null; snap(); S.cats = CATS().filter(c => c !== v); S.tx.forEach(t => { if (t.cat === v) t.cat = 'Autre'; }); (S.rem || []).forEach(r => { if (r.cat === v) r.cat = 'Autre'; }); Object.values(S.plans).forEach(p => { delete p[v]; }); save(); catsModal(); render(); toast(`Poste ${v} retiré`); break; }
    case 'editEnv': ui.evEdit = false; envModal(v); break;
    case 'envLock': { const x = envOf(v); if (!x) break; x.locked = !x.locked; save(); render(); envModal(v); break; }
    case 'envEdit': ui.evEdit = true; envModal(v); break;
    case 'envEditGo': ui.evEdit = true; envModal(v); break;
    case 'envBack': ui.evEdit = false; envModal(v); break;
    case 'envTrf': openSaisie({mode:'trf', acc:'sg', to:'ep', env:v}); break;
    case 'envGm': { ui.evGm = v; try { document.querySelectorAll('#sheetIn [data-act="envGm"]').forEach(c => c.classList.toggle('on', c.dataset.v === v)); } catch (e) {} gmShow(); break; }
    case 'envNew': { snap(); const id = 'e' + Date.now().toString(36); S.ep.push({id, name:'Nouveau compte', note:'', start:0, goal:0}); save(); render(); ui.evEdit = true; envModal(id); break; }
    case 'envDel': { const i = S.ep.findIndex(x => x.id === v); if (i < 0 || S.tx.some(t => t.acc === 'ep:' + v || t.to === 'ep:' + v)) break; snap(); S.ep.splice(i, 1); save(); closeSheet(); render(); toast('Compte supprimé'); break; }
    case 'goalOk': { const x = envOf(v); if (!x) break; const g = goalInfo(x);
      if (g.gm === 'rembt') openSaisie({mode:'rev', acc:'ep', env:x.id, revCat:'Remboursement', amt:String(Math.min(g.mo, g.left)), label:'Remboursement · ' + x.name});
      else if (g.gm === 'vers') openSaisie({mode:'trf', acc:'sg', to:'ep', env:x.id, amt:String(g.mo), label:'Versement du mois'});
      break; }
    case 'ringHl': { const w = document.querySelector('#view .glance'); if (!w) break; const on = w.dataset.hl === v ? '' : v; w.dataset.hl = on;
      w.querySelectorAll('[data-seg]').forEach(c => c.classList.toggle('dim', on !== '' && c.dataset.seg !== on));
      document.querySelectorAll('#view .rl button').forEach(x => x.classList.toggle('dim', on !== '' && x.dataset.v !== on));
      const rc = w.querySelector('[data-rc]'), rs = w.querySelector('[data-rcs]'), r = on !== '' ? document.querySelector(`#view .rl button[data-v="${on}"]`) : null;
      rc.textContent = r ? r.dataset.a : rc.dataset.t0; rs.textContent = r ? r.dataset.n + ' · ' + r.dataset.p : rs.dataset.t0; break; }
    case 'interest': openSaisie({mode:'rev', acc:'ep', env:v, revCat:'Intérêts', label:'Intérêts'}); break;
    case 'envSave': {
      const x = envOf(v); if (!x) break; snap();
      x.name = $('evName').value.trim().slice(0, 24) || x.name; x.note = $('evNote').value.trim().slice(0, 60);
      x.goal = num($('evGoal').value); x.start = num($('evStart').value);
      x.gm = ui.evGm || ''; x.mo = num($('evMo').value); x.chg = num($('evChg').value); x.mult = Math.min(Math.max(num($('evMult').value) || 6, 1), 60);
      x.day = num($('evDay').value) ? Math.min(Math.max(num($('evDay').value), 1), 31) : (ui.evGm === 'vers' ? (x.id === 'bloq' ? 30 : 25) : 0);
      x.from = /^\d{4}-\d{2}$/.test($('evFrom').value) ? $('evFrom').value : null; x.until = /^\d{4}-\d{2}$/.test($('evUntil').value) ? $('evUntil').value : null;
      ui.evEdit = false; save(); render(); envModal(v); toast('Enregistré'); break;
    }
    case 'payRem': { const x = S.rem.find(r => r.id === v); if (!x) break; openSaisie({mode:'dep', amt:String(x.amt), fee:x.fee ? String(x.fee) : '', acc:accOf(x.acc) ? x.acc : 'sg', cat:x.cat, label:x.name, need:'besoin', rem:x.id}); break; }
    case 'remAdd': {
      const n = $('remName').value.trim(), a = num($('remAmt').value);
      if (!n || !a) { toast('Indique le nom et le montant', false); break; }
      snap(); S.rem.push({id:uid(), name:n.slice(0, 30), amt:a, fee:num($('remFee')?.value) || 0, day:+$('remDay').value, acc:$('remAcc').value, cat:$('remCat').value}); save(); closeSheet(); render(); toast('Rappel ajouté'); break;
    }
    case 'remNew': remModal(); break;
    case 'jqClear': ui.jq = ''; render(); break;
    case 'jAll': ui.jAll = v === '1'; { const r = $('jRes'); if (r) r.innerHTML = jResults(); else render(); } document.querySelectorAll && document.querySelectorAll('.jsc button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); break;
    case 'remDel': if (ui.remDel !== v) { ui.remDel = v; render(); break; } snap(); S.rem = S.rem.filter(r => r.id !== v); ui.remDel = null; save(); render(); toast('Rappel retiré'); break;
    case 'debtAdd': {
      if (ui.dKind === 'pret') {
        const n = $('dName').value.trim(), a = num($('dTotal').value), id = $('dFrom').value, fee = num($('dFee').value), due = /^\d{4}-\d{2}-\d{2}$/.test($('dDue').value || '') ? $('dDue').value : '';
        if (!n || !a) { toast('Indique à qui et le montant', false); break; }
        if (!id || !accOf(id)) { toast("Choisis le compte d'où part l'argent", false); break; }
        snap(); S.tx.push({id:uid(), t:'lend', amt:a, fee: fee || undefined, acc:id, who:n.slice(0, 30), label:($('dNote').value || '').trim().slice(0, 40), due: due || undefined, d:today(), h:now()});
        save(); closeSheet(); render(); toast(`Prêt noté, ${accOf(id).name} : ${nb(B[id])}`); break;
      }
      if (ui.dKind !== 'fixe' && !$('dArrive').value) { toast("Choisis le compte où l'argent est arrivé", false); break; }
      const n = $('dName').value.trim(), total = num($('dTotal').value), arrive = ui.dKind === 'fixe' ? '' : (($('dArrive')?.value || '') === 'avant' ? '' : ($('dArrive')?.value || ''));
      const repay = ui.dKind === 'fixe' ? 0 : num($('dRepay')?.value || ''), owed = Math.max(repay, total);
      const left = num($('dLeft').value) || (ui.dKind === 'fixe' ? (arrive ? total : 0) : owed);
      if (ui.dKind === 'fixe' && n && !left) {
        snap(); const d = {id:uid(), kind:'fixe', name:n.slice(0, 30), total, left:0, monthly:num($('dMonthly').value)}; S.debts.push(d);
        save(); closeSheet(); render(); toast('Dette ajoutée, ajoute son tableau d\'amortissement'); break;
      }
      if (!n || !left) { toast('Indique le nom et le montant emprunté', false); break; }
      const due = ui.dKind === 'fixe' ? '' : (/^\d{4}-\d{2}-\d{2}$/.test($('dDue')?.value || '') ? $('dDue').value : '');
      snap(); const d = {id:uid(), kind: ui.dKind === 'fixe' ? 'fixe' : 'variable', name:n.slice(0, 30), total:owed || total || left, borrowed: repay > total && total ? total : undefined, left, monthly:num($('dMonthly').value), due: due || undefined}; S.debts.push(d);
      if (arrive && accOf(arrive)) S.tx.push({id:uid(), t:'borrow', amt:total || left, fee: num($('dFee')?.value || '') || undefined, acc:arrive, debt:d.id, d:today(), h:now(), label:''});
      save(); closeSheet(); render(); toast(arrive ? `Prêt ajouté, ${nb(total || left)} sur ${accOf(arrive).name}` : 'Dette ajoutée'); break;
    }
    case 'debtDel': if (ui.debtDel !== v) { ui.debtDel = v; render(); break; } snap(); S.debts = S.debts.filter(d => d.id !== v); ui.debtDel = null; save(); render(); toast('Dette retirée du suivi'); break;
    case 'dKind': { const keep = ['dName', 'dTotal', 'dLeft', 'dMonthly', 'dFee', 'dDue'].map(k => [k, $(k) ? $(k).value : '']); ui.dKind = v; debtModal(); keep.forEach(([k, x]) => { if ($(k)) $(k).value = x; }); break; }
    case 'dAddOpen': ui.dKind = 'variable'; debtModal(); break;
    case 'schedAll': ui.schedAll = ui.schedAll === v ? null : v; render(); break;
    case 'schedImport': schedModal(v); break;
    case 'schedFile': $('schedFileIn').value = ''; $('schedFileIn').click(); break;
    case 'schedSave': {
      schedPreview(); const rows = ui.schedDraft || [];
      if (!rows.length) { toast('Aucune échéance reconnue', false); break; }
      snap();
      let d = S.debts.find(x => x.id === v);
      if (!d && v === 'new') { d = {id:uid(), kind:'fixe', name:($('schedName')?.value || '').trim().slice(0, 30) || 'Prêt', total:0, left:0, monthly:0}; S.debts.push(d); }
      if (!d) break;
      d.sched = rows;
      const cnt = {}; rows.forEach(r => { if (!isFeeRow(r)) cnt[r.amt] = (cnt[r.amt] || 0) + 1; });
      d.monthly = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || rows[0].amt;
      const cap = rows.reduce((t, r) => t + (r.principal || 0), 0);
      d.total = cap || (rows[0].after != null ? rows[0].after + (rows[0].principal || 0) : d.total || d.left);
      save(); closeSheet(); ui.tab = 'dettes'; ui.sub = null; render(); toast(`Tableau enregistré : ${rows.length} lignes · reste ${m(debtLeft(d))}`); break;
    }
    case 'schedRow': ui.schedOpen = ui.schedOpen === v ? null : v; render(); break;
    case 'schedOk': {
      const [id, i] = v.split('|'), d = S.debts.find(x => x.id === id); if (!d || !d.sched) break;
      const r = d.sched[+i]; if (!r) break;
      const acc = accOf('sg') || S.acc[0], dt = r.d <= today() && r.d >= S.since ? r.d : today();
      if (schedInfo(d).paid[+i]) { toast('Cette échéance est déjà réglée', false); break; }
      snap();
      S.tx.push({id:uid(), t:'dep', amt:r.amt, acc:acc.id, cat:'Dettes', need:'besoin', label:d.name, debt:d.id, sched:+i, schedD:r.d, d:dt, h:now()});
      ui.justPaid = id + '|' + i; save(); render(); setTimeout(() => { ui.justPaid = null; }, 1500);
      if (ui.payRet && ui.payday) { ui.payRet = false; paydayModal(ui.payday); }
      toast(`Échéance validée · reste ${m(debtLeft(d))}`); break;
    }
    case 'schedPay': {
      const [id, i] = v.split('|'), d = S.debts.find(x => x.id === id); if (!d || !d.sched) break;
      const r = d.sched[+i];
      openSaisie({mode:'dep', amt:String(r.amt), acc:accOf('sg') ? 'sg' : S.acc[0].id, cat:'Dettes', label:d.name, need:'besoin', debt:d.id, sched:+i, schedD:r.d, d:r.d <= today() && r.d >= S.since ? r.d : today()});
      break;
    }
    case 'debtPay': {
      const d = S.debts.find(x => x.id === v); if (!d) break;
      if (d.kind !== 'fixe') { repayModal(d); break; }
      const arrived = S.tx.find(t => t.t === 'borrow' && t.debt === d.id)?.acc;
      openSaisie({mode:'dep', amt:String(d.monthly ? Math.min(d.monthly, debtLeft(d)) : debtLeft(d)), acc:d.kind === 'fixe' ? 'sg' : (arrived || 'sg'), cat:'Dettes', label:d.name, need:'besoin', debt:d.id});
      break;
    }
    case 'revNext': if (!S.revDraft) break; S.revDraft.step = 2; save(); render(); $('view').scrollTop = 0; break;
    case 'gapCause': { const r = S.revDraft; if (!r) break; r.gaps = r.gaps || {}; const e = (r.ent || {})[v], gap = e != null ? e - B[v] : 0; r.gaps[v] = {gap, cause:b.dataset.c}; save(); render(); break; }
    case 'revClose': S.revDraft = null; save(); ui.sub = null; ui.tab = 'accueil'; render(); break;
    case 'courseNew': courseNew(); break;
    case 'scQuick': courseAddQuick(); break;
    case 'scQq': if (ui.scan) { const c = ui.scan; c.qq = Math.max(1, Math.min(99, (c.qq || 1) + +v)); const b = $('cQq'), sp = $('cQqs'); if (b) b.textContent = c.qq; if (sp && sp.classList) sp.classList.toggle('on', c.qq > 1); courseKeep(); } break;
    case 'scQwu': if (ui.scan) { ui.scan.qwu = v === 'g' ? 'g' : 'kg'; courseModal(); const el = $('cQw'); if (el && el.focus) el.focus(); } break;
    case 'scPick': if (ui.scan) { const a = pastArts().find(x => x.k === v); if (a) { const c = ui.scan, q = Math.max(1, Math.min(99, c.qq || 1)), w = rowW(c) || (a.wv ? {wv:a.wv, wu:a.wu} : null); c.items.push(Object.assign({n:a.n, q, p:Math.round(a.p * q)}, w || {})); rowReset(c); courseModal(); const el = $('cQn'); if (el && el.focus) el.focus(); } } break;
    case 'scWOpen': if (ui.scan) { ui.scan.wOpen = +v; courseModal(); const el = $('cW' + v); if (el && el.focus) el.focus(); } break;
    case 'scWu': if (ui.scan) { const [i, u] = v.split('|'), it = ui.scan.items[+i]; if (it) { it.wu = u; courseModal(); } } break;
    case 'scQ': if (ui.scan) { const [i, d] = v.split('|'), it = ui.scan.items[+i]; if (it) { const q = it.q || 1, u = (+it.p || 0) / q, nq = Math.max(1, Math.min(99, q + +d)); it.q = nq; it.p = Math.round(u * nq); courseModal(); } } break;
    case 'scLinePick': if (ui.scan) { const j = v.indexOf('|'), i = +v.slice(0, j), a = pastArts().find(x => x.k === v.slice(j + 1)), it = ui.scan.items[i]; if (a && it) { const q = it.q || 1; it.n = a.n; if (a.wv && !it.wv) { it.wv = a.wv; it.wu = a.wu; } it.p = Math.round(unitP(a.p, a.q) * q); courseModal(); } } break;
    case 'cbSel': ui.cbSel = +v; render(); break;
    case 'artOpen': ui.artOpen = ui.artOpen === v ? null : v; render(); break;
    case 'scPickF': if (ui.scan) { const c = ui.scan, k = b.dataset.k === 'store' ? 'store' : 'title'; c[k] = v;
      // ta course habituelle : le magasin, le compte, le budget et le trajet de la dernière fois, tu ne saisis que les articles du jour
      if (k === 'title' && !c.editId) { const last = courses().find(t => itemKey(t.title) === itemKey(v)); if (last) { if (!String(c.store || '').trim() && last.shop) c.store = last.shop; if (accOf(last.acc)) c.acc = last.acc; if (CATS().includes(last.cat)) c.cat = last.cat;
        if (!(c.trips || []).length) c.trips = tripsOf(last.id).map(x => Object.assign({amt:x.amt, acc:x.acc, dir:'a', from:'', to:'', mode:''}, x.leg || {}, {ok:true})); toast('Repris de ta dernière course « ' + v + ' »'); } }
      courseModal(); } break;
    case 'scList': if (ui.scan) { const it = (S.list || []).find(x => x.id === v); if (it) { ui.scan.qn = it.n; ui.scan.fromList = it.id; courseModal(); const el = $('cQp'); if (el && el.focus) el.focus(); } } break;
    case 'mlAdd': listAdd(); break;
    case 'mlDel': S.list = (S.list || []).filter(x => x.id !== v); save(); render(); break;
    case 'scDrop': delete S.courseDraft; ui.scan = null; save(); closeSheet(); render(); toast('Course abandonnée', false); break;
    case 'sTrajet': if (saisie) { const lt = S.tx.slice().reverse().find(x => x.t === 'dep' && TRANS.includes(x.cat) && !x.trip); saisie.cat = lt ? lt.cat : 'Transport travail'; saisie.trajet = true; saisie.catOpen = false; renderSaisie(); try { const sc = document.querySelector('#sheet .in'); if (sc) sc.scrollTop = 0; } catch (e) {} const el = $('sLf'); if (el && el.focus) el.focus(); } break;
    case 'sLegMode': if (saisie) { saisie.mode2 = saisie.mode2 === v ? '' : v; renderSaisie(); } break;
    case 'sLegSug': if (saisie) { const l = pastLegs().find(x => x.k === v); if (l) { Object.assign(saisie, {lfrom:l.from, lto:l.to, mode2:l.mode, amt:String(l.amt)}); if (accOf(l.acc) && dailyAccs().some(a => a.id === l.acc)) saisie.acc = l.acc; renderSaisie(); } } break;
    case 'scAuto': if (ui.scan) { ui.scan.auto = true; ui.scan.totEdit = false; courseModal(); } break;
    case 'scTotEdit': if (ui.scan) { ui.scan.totEdit = true; courseModal(); setTimeout(() => { const el = $('cTotIn'); if (el && el.focus) el.focus(); }, 40); } break;
    case 'scDel': if (ui.scan) { ui.scan.items.splice(+v, 1); courseModal(); } break;
    case 'scAcc': if (ui.scan) { ui.scan.acc = v; ui.scan.open = null; courseModal(); } break;
    case 'scOpen': if (ui.scan) { ui.scan.open = ui.scan.open === v ? null : v; courseModal(); } break;
    case 'scCat': if (ui.scan) { ui.scan.cat = v; courseModal(); } break;
    case 'scCatAll': if (ui.scan) { ui.scan.catAll = true; courseModal(); } break;
    case 'scLegAdd': if (ui.scan) { (ui.scan.trips || []).forEach(y => { if (!y.ok && +y.amt > 0) y.ok = true; }); const c = ui.scan, tl = (c.trips = c.trips || []), same = tl.filter(x => (x.dir || 'a') === v), lst = same[same.length - 1] || tl[tl.length - 1];
      tl.push({dir:v, from:same.length ? same[same.length - 1].to || '' : '', to:'', mode:'', amt:0, acc:lst ? lst.acc : 'cash'}); courseModal();
      try { const f = [...document.querySelectorAll('.sai input[data-sc="' + (same.length ? 'lt' : 'lf') + '"]')].find(e => +e.dataset.i === tl.length - 1); if (f && f.focus) f.focus(); } catch (e) {} } break;
    case 'scLegOk': if (ui.scan) { const x = (ui.scan.trips || [])[+v]; if (x) { if (!(+x.amt > 0)) { toast('Mets le prix de cette étape', false); break; } x.ok = true; ui.scan.open = null; courseModal(); } } break;
    case 'scLegEdit': if (ui.scan) { (ui.scan.trips || []).forEach((y, j) => { if (j !== +v && !y.ok && +y.amt > 0) y.ok = true; }); const x = (ui.scan.trips || [])[+v]; if (x) { x.ok = false; courseModal(); } } break;
    case 'scLegSug': if (ui.scan) { const [d, k] = [v.slice(0, 1), v.slice(2)], l = pastLegs().find(x => x.k === k); if (l) { (ui.scan.trips = ui.scan.trips || []).push({dir:d, from:l.from, to:l.to, mode:l.mode, amt:l.amt, acc:accOf(l.acc) ? l.acc : 'cash', ok:true}); courseModal(); } } break;
    case 'scMirror': if (ui.scan) { const al = (ui.scan.trips || []).filter(x => (x.dir || 'a') === 'a'); al.slice().reverse().forEach(x => ui.scan.trips.push({dir:'r', from:x.to, to:x.from, mode:x.mode, amt:x.amt, acc:x.acc, ok:true})); courseModal(); } break;
    case 'scMode': if (ui.scan) { const [i, md] = v.split('|'), x = (ui.scan.trips || [])[+i]; if (x) { x.mode = x.mode === md ? '' : md; courseModal(); } } break;
    case 'scTripDel': if (ui.scan && ui.scan.trips) { ui.scan.trips.splice(+v, 1); courseModal(); } break;
    case 'scTripPick': if (ui.scan && ui.scan.trips) { const [i, id] = v.split('|'); if (ui.scan.trips[+i]) ui.scan.trips[+i].acc = id; ui.scan.open = null; courseModal(); } break;
    case 'scSave': courseSave(); break;
    case 'courseEdit': closeSheet(); setTimeout(() => courseEdit(v), 200); break;
    case 'courseOpen': ui.courseOpen = ui.courseOpen === v ? null : v; render(); break;
    case 'rvAll': { const r = S.revDraft; if (!r) break; r.ok = r.ok || {}; r.ent = r.ent || {}; dailyAccs().forEach(a => { if (r.ent[a.id] == null && r.open !== a.id) r.ok[a.id] = B[a.id]; }); save(); render(); break; }
    case 'rvOk': { const r = S.revDraft; if (!r) break; r.ok = r.ok || {}; r.ent = r.ent || {}; r.ok[v] = B[v]; delete r.ent[v]; if (r.gaps) delete r.gaps[v]; if (r.open === v) r.open = null; save(); render(); break; }
    case 'rvEdit': { const r = S.revDraft; if (!r) break; r.ent = r.ent || {}; r.ok = r.ok || {}; delete r.ok[v]; delete r.ent[v]; if (r.gaps) delete r.gaps[v]; r.open = v; save(); render(); setTimeout(() => { const el = $('real-' + v); if (el && el.focus) el.focus(); }, 60); break; }
    case 'gapFound': { const gap = ((S.revDraft.ent || {})[v] ?? B[v]) - B[v]; if (gap < 0) openSaisie({mode:'dep', amt:String(-gap), acc:v, cat:'Autre'}); else openSaisie({mode:'rev', amt:String(gap), acc:v, revCat:'Autre'}); break; }
    case 'gapLost': {
      const gap = ((S.revDraft.ent || {})[v] ?? B[v]) - B[v]; if (!gap) break;
      snap(); S.tx.push({id:uid(), t:'adj', amt:gap, acc:v, d:today(), h:now(), cat:'Écart', label:''}); save(); render();
      toast(gap < 0 ? `Écart de ${nb(-gap)} noté dans Analyses` : 'Solde corrigé'); break;
    }
    case 'revDone': { const r = S.revDraft; if (!r) break; S.reviews[r.wk] = Date.now();
      const gaps = Object.entries(r.gaps || {}).filter(([, g]) => g.cause).map(([acc, g]) => ({acc, gap:g.gap, cause:g.cause}));
      const t0 = today(), bal = {}; dailyAccs().forEach(a => bal[a.id] = B[a.id]);
      const regrets = S.tx.filter(x => x.regret && x.d >= mondayOf(t0) && x.d <= t0).length;
      S.revHist = (S.revHist || []).filter(h => h.wk !== r.wk); S.revHist.push({wk:r.wk, d:t0, at:Date.now(), bal, spent:rangeSpent(mondayOf(t0), t0), regrets, gaps}); if (S.revHist.length > 52) S.revHist = S.revHist.slice(-52);
      if (gaps.length) { r.step = 3; save(); render(); $('view').scrollTop = 0; break; }
      S.revDraft = null; save(); ui.sub = null; ui.tab = 'accueil'; render(); toast('Revue terminée, tout était juste', false); break; }
    case 'envAdd': { const n = $('envName').value.trim(), p = num($('envPrice').value); if (!n || !p) { toast('Indique ce qui te fait envie et son prix', false); break; } snap(); S.envies.unshift({id:uid(), name:n.slice(0, 40), price:p, at:Date.now()}); save(); if (ui.modal === 'envie') closeSheet(); render(); toast('Envie et coffre créés'); break; }
    case 'envDrop': { const en = S.envies.find(x => x.id === v); if (!en) break; if (wishBal(v) > 0) { toast("Retire d'abord l'argent du coffre", false); break; }
      if (ui.debtDel !== v) { ui.debtDel = v; render(); break; } ui.debtDel = null; snap(); S.envSaved += en.price; S.envies = S.envies.filter(x => x.id !== v); save(); render(); toast(`${nb(en.price)} gardés dans ta poche`); break; }
    case 'envBuy': wishBuyModal(v); break;
    case 'envNewW': wishNewModal(); break;
    case 'wishIn': wishModal(v, 'in'); break;
    case 'wishOut': wishModal(v, 'out'); break;
    case 'wishBuy': wishBuyModal(v); break;
    case 'wishSave': { const e = S.envies.find(x => x.id === ui.wishId); if (!e) break; const a = num($('wAmt').value), id = $('wAcc').value, fee = ui.wishDir === 'in' ? num($('wFee')?.value || '') : 0, b = Math.max(wishBal(e.id), 0);
      if (!a) { toast('Indique le montant', false); break; }
      if (!id || !accOf(id)) { toast('Choisis le compte', false); break; }
      if (ui.wishDir === 'out' && a > b) { toast(`Le coffre contient ${nb(b)}`, false); break; }
      snap(); S.tx.push({id:uid(), t:ui.wishDir === 'in' ? 'wish' : 'wishout', amt:a, fee: fee || undefined, acc:id, wish:e.id, label:e.name, d:today(), h:now()});
      save(); closeSheet(); render(); const nb2 = Math.max(wishBal(e.id), 0); toast(nb2 >= e.price ? `Coffre plein : ${e.name} est prêt` : `Coffre ${e.name} : ${nb(nb2)} sur ${nb(e.price)}`); break; }
    case 'wishBuySave': { const e = S.envies.find(x => x.id === ui.wishId); if (!e) break; const a = num($('wbAmt').value), b = Math.max(wishBal(e.id), 0), rest = b - a, acc = $('wbAcc').value;
      if (!a) { toast('Indique le prix payé', false); break; }
      if (a > b) { toast(`Le coffre contient ${nb(b)}, complète-le d'abord`, false); break; }
      if (rest > 0 && !accOf(acc)) { toast(`Il reste ${nb(rest)} : choisis où il retourne`, false); break; }
      snap(); S.tx.push({id:uid(), t:'dep', amt:a, acc:'wish:' + e.id, cat:$('wbCat').value || 'Loisirs', need:'envie', label:e.name, d:today(), h:now()});
      if (rest > 0) S.tx.push({id:uid(), t:'wishout', amt:rest, acc, wish:e.id, label:e.name, d:today(), h:now()});
      S.envies = S.envies.filter(x => x.id !== e.id); save(); closeSheet(); render(); toast(`${e.name} acheté avec ton coffre`); break; }
    case 'dOpen': ui.dOpen = ui.dOpen === v ? null : v; render(); break;
    case 'lendDel': if (ui.debtDel !== v) { ui.debtDel = v; render(); break; } snap(); S.tx = S.tx.filter(x => x.id !== v && !(x.t === 'back' && x.ref === v)); ui.debtDel = null; save(); render(); toast('Prêt retiré'); break;
    case 'payday': paydayModal(v); break;
    case 'paySkip': { const [sid, key] = v.split('#'); S.paySkip = S.paySkip || {}; const l = S.paySkip[sid] || (S.paySkip[sid] = []); const i = l.indexOf(key); if (i < 0) l.push(key); else l.splice(i, 1); save(); paydayModal(sid); render(); break; }
    case 'payRent': { const st = S.tx.find(t => t.id === v); if (!st) break; const r = paySteps(st).find(x => x.act === 'payRent'), left = r ? Math.max(r.amt - r.done, 0) : 0; openSaisie({mode:'dep', cat:'Loyer', amt:String(left), label:'Loyer'}); break; }
    case 'payBloq': { const [sid, eid] = v.split('~'), st = S.tx.find(t => t.id === sid); if (!st || !envOf(eid)) break; const r = paySteps(st).find(x => x.act === 'payBloq' && x.v === v), left = r ? Math.max(r.amt - r.done, 0) : 0; openSaisie({mode:'trf', acc:accOf('sg') ? 'sg' : S.acc[0].id, to:'ep', env:eid, amt:left ? String(left) : '', label:'Épargne forcée'}); break; }
    case 'payFam': { const st = S.tx.find(t => t.id === v); if (!st) break; const r = paySteps(st).find(x => x.act === 'payFam'), left = r ? Math.max(r.amt - r.done, 0) : 0; openSaisie({mode:'dep', cat:'Famille', amt:left ? String(left) : '', label:'Famille'}); break; }
    case 'payClose': ui.payday = null; closeSheet(); break;
    case 'payEp': { const st = S.tx.find(t => t.id === v); if (!st) break; const step = paySteps(st)[0], done = Math.min(num(step.sub) || 0, step.amt);
      openSaisie({mode:'trf', acc:accOf(st.acc) ? st.acc : 'sg', to:'ep', env:(S.ep.find(e => e.id === 'prec') || S.ep[0]).id, amt:String(Math.max(step.amt - done, 0)), label:'Épargne 50 %'}); break; }
    case 'feeLast': { const [id, val] = v.split('|'); if ($(id)) $(id).value = nb(+val); break; }
    case 'repaySave': {
      const d = S.debts.find(x => x.id === ui.repayId); if (!d) break;
      const a = num($('rpAmt').value), id = $('rpAcc').value, fee = num($('rpFee').value);
      if (!a) { toast('Indique le montant', false); break; }
      if (!id || !accOf(id)) { toast("Choisis le compte d'où part l'argent", false); break; }
      snap(); S.tx.push({id:uid(), t:'repay', amt:Math.min(a, debtLeft(d) || a), fee: fee || undefined, acc:id, debt:d.id, d:today(), h:now(), label:''});
      save(); closeSheet(); render(); toast(`Remboursement noté, ${accOf(id).name} : ${nb(B[id])}`); break;
    }
    case 'lentAdd': {
      const n = $('lentName').value.trim(), a = num($('lentAmt').value), id = $('lentAcc').value, ac = accOf(id);
      if (!n || !a) { toast('Indique le nom et le montant', false); break; }
      if (a > B[id]) { toast(`Solde insuffisant sur ${ac.name}`, false); break; }
      snap(); S.tx.push({id:uid(), t:'lend', amt:a, acc:id, who:n.slice(0, 30), label:$('lentNote').value.trim().slice(0, 40), d:today(), h:now()}); save(); render();
      toast(`Prêt noté, ${ac.name} : ${nb(B[id])}`); break;
    }
    case 'lentBack': ui.modal = v; openModal(`<div class="sh"><button data-act="close">Annuler</button><b>Remboursement</b><span style="width:52px"></span></div><div class="sub">Sur quel compte l'argent est revenu ?</div>${feeBox('backFee', 'back')}<div class="accs" style="margin-top:12px">${dailyAccs().map(x => `<button class="acct" data-act="lentTo" data-v="${x.id}">${logo(x.id, true)}<span>${esc(x.short)}</span><em>${m(B[x.id])}</em></button>`).join('')}</div>`); break;
    case 'lentTo': { const l = S.tx.find(x => x.id === ui.modal && x.t === 'lend'); if (!l) break; snap(); S.tx.push({id:uid(), t:'back', amt:l.amt, fee: num($('backFee')?.value || '') || undefined, acc:v, who:l.who, ref:l.id, d:today(), h:now(), label:''}); save(); closeSheet(); render(); toast(`${l.who} a remboursé ${nb(l.amt)}`); break; }
    case 'sw':
      if (v === 'face') {
        if (!S.lock.face || !S.lock.cred) { if (!S.lock.pin) { ui.wantFace = true; pinModal(); toast('Choisis d\'abord un code de secours', false); break; } if (await faceCreate()) { S.lock.face = true; toast('Face ID activé', false); } }
        else { S.lock.face = false; S.lock.cred = null; }
      } else S[v] = !S[v];
      save(); render(); break;
    case 'pinSet': pinModal(); break;
    case 'pinSave': {
      const p1 = $('pin1').value, p2 = $('pin2').value;
      if (!/^\d{4}$/.test(p1)) { toast('Le code fait 4 chiffres', false); break; }
      if (p1 !== p2) { toast('Les deux codes ne sont pas pareils', false); break; }
      const salt = b64(rnd(12)); S.lock.salt = salt; S.lock.pin = await hash(p1, salt); ui.unlocked = true;
      save(); closeSheet(); render();
      if (ui.wantFace) { ui.wantFace = false; if (await faceCreate()) { S.lock.face = true; save(); render(); toast('Face ID activé', false); } }
      else toast('Code activé', false);
      break;
    }
    case 'pinOff': S.lock = {pin:null, salt:null, face:false, cred:null}; save(); render(); toast('Code retiré', false); break;
    case 'lockNow': showLock(); break;
    case 'lockCode': lockCode(); break;
    case 'unlockFace': if (await faceCheck()) { S.lock.auto = true; save(); unlock(); } break;
    case 'lockKey':
      code = v === '⌫' ? code.slice(0, -1) : (code + v).slice(0, 4);
      if (code.length === 4) { const ok = (await hash(code, S.lock.salt)) === S.lock.pin; code = ''; if (ok) unlock(); else lockCode(true); }
      else { // seuls les points changent : la touche garde son cercle allumé
        const dots = document.querySelectorAll ? document.querySelectorAll('#lock .dots i') : [];
        if (dots.length === 4) { dots.forEach((d, i) => d.classList.toggle('f', i < code.length)); const p = document.querySelector && document.querySelector('#lock .dots'); if (p) p.classList.remove('err'); } else lockCode();
      }
      break;
    case 'sgn': {
      const el = $(v); if (!el) break;
      const n = num(el.value), neg = !isNeg(el.value);
      el.value = (neg ? '−' : '') + (n ? nb(n) : '');
      el.dispatchEvent?.(new Event('change', {bubbles:true}));
      if (el.dataset.real && S.revDraft) { (S.revDraft.ent = S.revDraft.ent || {})[el.dataset.real] = snum(el.value); save(); if (ui.sub === 'revue') render(); }
      break;
    }
    case 'backup': backup(); break;
    case 'setupNew': ui.newStart = true; render(); break;
    case 'syOpen': if (SY.on) { ui.tab = 'accueil'; ui.sub = 'reglages'; render(); $('view').scrollTop = 0; } else syModal(); break;
    case 'syLink': {
      const c = ($('syCode')?.value || '').trim();
      const say = (t, bad) => { const el = $('syMsg'); if (el) { el.textContent = t; el.className = bad ? 'symsg bad' : 'symsg'; } };
      if (c.length < 8) { say('Le code fait au moins 8 caractères, comme CAURIS_CODE dans Vercel', true); break; }
      const btn = document.querySelector && document.querySelector('[data-act="syLink"]'); if (btn) { btn.disabled = true; btn.textContent = 'Connexion…'; }
      say('Connexion…');
      syLink(c).then(r => {
        if (btn) { btn.disabled = false; btn.textContent = 'Connecter'; }
        if (r.err) { say(r.err, true); return; }
        if (r.ok === 'choice') { syChoiceModal(); return; }
        closeSheet(); render();
        toast(r.ok === 'restored' ? 'Données récupérées. Bon retour !' : SY.err ? SY.err : 'Sauvegarde en ligne connectée', false);
      }).catch(e => { if (btn) { btn.disabled = false; btn.textContent = 'Connecter'; } say('Erreur : ' + (e && e.message || e), true); });
      break;
    }
    case 'syUse': {
      const c = ui.syChoice; if (!c) break;
      if (v === 'remote') { snap(); syApply(c.S); SY.on = true; SY.rev = c.rev; SY.dirty = false; SY.lastOk = Date.now(); sySave(); closeSheet(); ui.syChoice = null; render(); toast('Version en ligne reprise'); }
      else { SY.on = true; SY.rev = c.rev; SY.dirty = true; sySave(); ui.syChoice = null; closeSheet(); render(); syPush(); toast('Ce téléphone devient la référence', false); }
      break;
    }
    case 'syNow': syPull(true).then(() => { render(); toast(SY.err || 'Sauvegarde en ligne à jour', false); }); break;
    case 'syOff': if (!ui.syOffArmed) { ui.syOffArmed = true; render(); break; } ui.syOffArmed = false; SY = {}; syKey = null; sySave(); render(); toast('Téléphone déconnecté. La copie en ligne reste.', false); break;
    case 'export': exportXlsx(); break;
    case 'restore': $('restoreFile').value = ''; $('restoreFile').click(); break;
    case 'restoreOk': { const d = ui.restore; if (!d) break; snap(); S = Object.assign(DEF(), d.S); S.lock = Object.assign(DEF().lock, d.S.lock || {}); migrate(); ui.restore = null; save(); closeSheet(); ui.sub = null; ui.tab = 'accueil'; render(); toast('Sauvegarde restaurée'); break; }
    case 'wipe': if (!ui.wipeArmed) { ui.wipeArmed = true; render(); break; } SY = {}; syKey = null; sySave(); localStorage.removeItem(KEY); S = DEF(); lastSnap = null; ui = {tab:'accueil', sub:null, aSeg:'mois', unlocked:true}; save(); render(); toast('Toutes les données sont effacées', false); break;
  }
});
$('veil').addEventListener('click', closeSheet);
$('toastU').addEventListener('click', undo);
$('photoIn').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { const img = new Image(); img.onload = () => {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const k = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext('2d').drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, n, n);
    snap(); S.photo = c.toDataURL('image/jpeg', 0.82); save(); render(); toast('Photo ajoutée');
  }; img.onerror = () => toast('Image illisible, essaie une autre photo', false); img.src = r.result; };
  r.readAsDataURL(f);
});
$('restoreFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) restoreFrom(f); });
$('schedFileIn').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { if ($('schedTxt')) { $('schedTxt').value = String(r.result); schedPreview(); } }; r.readAsText(f); });
document.addEventListener('change', e => {
  const el = e.target;
  if (/^ev(From|Until)$/.test(el.id)) evPreview();
  if (el.id === 'sCat') { saisie.cat = el.value; renderSaisie(); }
  if (el.id === 'sDate' && saisie) { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value) && el.value <= today()) saisie.d = el.value < S.since ? S.since : el.value; renderSaisie(); }
  if (el.id === 'seuil') { S.seuil = +el.value; save(); }
  if (el.id === 'salFixe') { S.fixe = num(el.value); save(); }
  if (el.dataset && el.dataset.pkey) { const [sid, key] = el.dataset.pkey.split('#'); S.payAlloc = S.payAlloc || {}; (S.payAlloc[sid] = S.payAlloc[sid] || {})[key] = num(el.value); if (key.startsWith('payFam|')) S.payFam = num(el.value); save(); paydayModal(sid); render(); }
  if (el.id === 'payDay') { S.payDay = +el.value; save(); render(); }
  if (el.dataset && el.dataset.sc === 'n' && ui.scan && ui.scan.items[+el.dataset.i]) { const it = ui.scan.items[+el.dataset.i], a = pastArts().find(x => x.k === itemKey(it.n)); if (a && a.n !== it.n) { it.n = a.n; el.value = a.n; } } // même article, même nom : l'historique des prix suit
  if (el.dataset && el.dataset.sc && ui.scan && ui.modal === 'course' && !['store', 'title', 'n', 'qn', 'qp', 'qw', 'p', 'tp', 'lf', 'lt', 'wv'].includes(el.dataset.sc)) { if (el.dataset.sc === 'd' && /^\d{4}-\d{2}-\d{2}$/.test(el.value) && el.value <= today()) ui.scan.d = el.value < S.since ? S.since : el.value; courseModal(); }
  if (el.dataset && el.dataset.real && S.revDraft && ui.sub === 'revue') { const rr = S.revDraft; rr.ent = rr.ent || {}; if (String(el.value).trim() === '') delete rr.ent[el.dataset.real]; else rr.ent[el.dataset.real] = snum(el.value); rr.open = null; save(); render(); }
  if (el.dataset.f === 'name') { S.name = el.value.trim().slice(0, 30); save(); render(); }
  if (el.dataset.ball != null && $('bAllTot')) { let t = 0; document.querySelectorAll('[data-ball]').forEach(x => t += num(x.value)); $('bAllTot').innerHTML = 'Total prévu : <b>' + m(t) + '</b>'; }
  if (el.dataset.cat != null && ui.modal === 'cats') { if (renameCat(el.dataset.cat, el.value)) { save(); catsModal(); render(); } else el.value = el.dataset.cat; }
  if (el.dataset.f === 'charges') { S.charges = num(el.value); save(); render(); }
  if (el.dataset.start) { const a = accOf(el.dataset.start); if (a) { snap(); a.start = snum(el.value); save(); render(); toast(`Solde de départ ${a.name} : ${sfmt(a.start) || '0'}`); } }
});
document.addEventListener('input', e => {
  if (e.target.dataset && e.target.dataset.sc && ui.scan) courseKeep();
  if (saisie) setTimeout(() => saisieKeep(), 0);
  if (e.target.dataset && e.target.dataset.sc && ui.scan) { const k = e.target.dataset.sc, i = +e.target.dataset.i, v = e.target.value;
    if (k === 'wv') { const it = ui.scan.items[i]; if (it) { const w = parseFloat(String(v).replace(',', '.')); it.wv = w > 0 ? w : ''; if (!it.wu) it.wu = 'kg'; } }
    else if (k === 'qn') { ui.scan.qn = v; const g = $('cSug'); if (g) g.innerHTML = sugHtml(); }
    else if (k === 'qp') ui.scan.qp = v; else if (k === 'qw') ui.scan.qw = v; else if (k === 'd') {}
    else if (k === 'store') { ui.scan.store = v; const g = $('cShs'); if (g) g.innerHTML = pickSug('store'); } else if (k === 'title') { ui.scan.title = v; const g = $('cTts'); if (g) g.innerHTML = pickSug('title'); } else if (k === 'total') { ui.scan.total = num(v); ui.scan.auto = false; courseLive(); } else if (k === 'tp') { if (ui.scan.trips && ui.scan.trips[i]) ui.scan.trips[i].amt = num(v); courseLive(); } else if (k === 'lf' || k === 'lt') { if (ui.scan.trips && ui.scan.trips[i]) ui.scan.trips[i][k === 'lf' ? 'from' : 'to'] = v; } else if (ui.scan.items[i]) { const it = ui.scan.items[i]; if (k === 'p') { it.p = snum(v) * (it.q || 1); courseLive(); const lt = $('cLt' + i); if (lt) lt.innerHTML = (it.q || 1) > 1 ? `${it.q} × ${nb(snum(v))} = <b>${nb(it.p)}</b>` : ''; } else it[k] = v;
      if (k === 'n') { const g = $('cLs' + i); if (g) g.innerHTML = lineSug(i); }
      const df = $('cDf' + i); if (df) df.innerHTML = priceDiff(ui.scan.items[i], lastBuy(ui.scan.items[i].n, ui.scan.editId)); } }
  if (e.target.classList && e.target.classList.contains('pdin')) { const [sid, key] = (e.target.dataset.pkey || '').split('#'); if (sid && key) { S.payAlloc = S.payAlloc || {}; (S.payAlloc[sid] = S.payAlloc[sid] || {})[key] = num(e.target.value); if (key.startsWith('payFam|')) S.payFam = num(e.target.value); } }
  if (e.target.id === 'jQ') { ui.jq = e.target.value; const r = $('jRes'); if (r && ui.jq.trim()) { r.innerHTML = jResults(); return; } const pos = e.target.selectionStart; render(); const q = $('jQ'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) {} } return; }
  if (/^ev(Goal|Mo|Chg|Mult|Day|Start)$/.test(e.target.id)) evPreview();
  if ((e.target.id === 'dTotal' || e.target.id === 'dRepay') && $('dRate')) { const b = num($('dTotal').value), r = num($('dRepay')?.value || ''); $('dRate').textContent = b && r > b ? `Intérêts ${m(r - b)} · soit ${rateTxt(r - b, b)}` : b && r && r < b ? 'Le montant à rembourser est plus petit que l\'emprunt' : ''; }
  const el = e.target;
  if (el.id === 'sLabel') saisie.label = el.value;
  if (el.id === 'sLf' && saisie) saisie.lfrom = el.value;
  if (el.id === 'sLt' && saisie) saisie.lto = el.value;
  if (el.id === 'sTag') saisie.tag = el.value;
  if (el.id === 'sWho') saisie.who = el.value;
  if (el.id === 'sChg') saisie.chg = String(num(el.value) || '');
  if (el.id === 'sPlus') saisie.plus = String(num(el.value) || '');
  if (el.id === 'schedTxt') schedPreview();
  if (el.id === 'sAmt') { saisie.amt = String(num(el.value) || '').slice(0, 9); renderSaisie(); const f = $('sAmt'); f.focus(); try { const l = f.value.length; f.setSelectionRange(l, l); } catch (x) {} }
  if (el.id === 'sFee') { saisie.fee = String(num(el.value) || ''); renderSaisie(); const f = $('sFee'); f.focus(); try { const l = f.value.length; f.setSelectionRange(l, l); } catch (x) {} }
  if (el.dataset.real && S.revDraft) { const rr = S.revDraft; rr.ent = rr.ent || {}; if (String(el.value).trim() === '') delete rr.ent[el.dataset.real]; else rr.ent[el.dataset.real] = snum(el.value); save(); }
  // montants : séparateur de milliers pendant la frappe (champs hors saisie)
  if (el.inputMode === 'numeric' && !['sAmt', 'sFee', 'pin1', 'pin2'].includes(el.id) && el.type !== 'password') {
    const n = num(el.value), neg = el.dataset.signed && isNeg(el.value), txt = (neg ? '−' : '') + (n ? nb(n) : '');
    if (el.value !== txt) { el.value = txt; try { el.setSelectionRange(txt.length, txt.length); } catch (x) {} }
  }
});
document.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.real && ui.sub === 'revue') render(); else if (ui.pendingRender) setTimeout(softRender, 350); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('sheet').classList.contains('on')) closeSheet();
  if (saisie && e.key === 'Enter' && document.activeElement.id === 'sAmt') { e.preventDefault(); $('sAmt').blur(); }
  if (e.key === 'Enter' && document.activeElement && document.activeElement.id === 'mlIn') { e.preventDefault(); listAdd(); }
  if (ui.scan && e.key === 'Enter' && document.activeElement && document.activeElement.id === 'cQn') { e.preventDefault(); const p = $('cQp'); if (p && p.focus) p.focus(); }
  else if (ui.scan && e.key === 'Enter' && document.activeElement && document.activeElement.id === 'cQw') { e.preventDefault(); const p = $('cQp'); if (p && p.focus) p.focus(); }
  else if (ui.scan && e.key === 'Enter' && document.activeElement && document.activeElement.id === 'cQp') { e.preventDefault(); courseAddQuick(); }
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => !S.theme && applyTheme());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (S.lock.pin && ui.unlocked && !faceP && hiddenAt && Date.now() - hiddenAt > 60000 && Date.now() - (ui.unlockedAt || 0) > 5000) { closeSheet(); showLock(); }
  if (ui._day && ui._day !== today()) softRender();
  ui._day = today();
});

/* ---------- saisie rapide : ?montant=1500&note=Taxi ---------- */
function readQuick() {
  const p = new URLSearchParams(location.search);
  if (![...p.keys()].length) return null;
  const type = (p.get('type') || '').toLowerCase();
  const pre = {mode: type.startsWith('rev') ? 'rev' : type.startsWith('tra') ? 'trf' : 'dep'};
  const a = num(p.get('montant') || p.get('m'));
  if (a) pre.amt = String(a).slice(0, 9);
  if (p.get('note')) pre.label = p.get('note').slice(0, 40);
  const c = p.get('cat'); if (c && CATS().includes(c)) pre.cat = c;
  history.replaceState(null, '', location.pathname);
  return p.has('ajout') || p.has('montant') || p.has('m') || p.has('note') || p.has('type') ? pre : null;
}

/* ---------- démarrage ---------- */
load();
ui._day = today();
pendingQuick = readQuick();
render();
if (S.lock.pin) showLock(); else ui.unlocked = true;
if (ui.unlocked && S.setup && pendingQuick) { const p = pendingQuick; pendingQuick = null; setTimeout(() => openSaisie(p), 200); }
navigator.storage?.persist?.();
if (SY.on) setTimeout(() => syPull(true), 600);
window.addEventListener('online', () => syPull(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syPull(); else { courseKeep(true); if (saisie) saisieKeep(true); if (SY.dirty) syPush(); } });
addEventListener('pagehide', () => { courseKeep(true); if (saisie) saisieKeep(true); if (SY.dirty) syPush(); });
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Nouvelle version : on recharge seulement quand rien n'est en cours (jamais pendant une saisie ou l'écran de départ)
  const busy = () => !S.setup || saisie || ui.modal || $('sheet').classList.contains('on') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  let upd = false;
  const apply = () => { if (upd && !busy()) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; upd = true; apply(); });
  document.addEventListener('visibilitychange', () => { if (upd && document.hidden && S.setup && !saisie && !ui.modal) location.reload(); });
  document.addEventListener('focusout', () => setTimeout(apply, 300));
}
})();
// le petit message disparaît dès que tu touches ailleurs
try { document.addEventListener('pointerdown', e => { const t = $('toast'); if (t && t.classList.contains('on') && !(e.target.closest && e.target.closest('#toast'))) hideToast(); }, {passive:true}); } catch (e) {}
// retour visuel net sur les touches du code, même pour un toucher très bref (iOS n'allume pas toujours :active)
try { $('lock').addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('.keys button'); if (!b) return; b.classList.add('pr'); setTimeout(() => b.classList.remove('pr'), 180); }, {passive:true}); } catch (e) {}
