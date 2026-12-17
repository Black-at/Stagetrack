'use strict';
/* StageTrack — script.js
   Tous les calculs se font en minutes entières. Données : localStorage (clé « stagetrack.v1 »).
   Structure (v2) : { v:2, settings:{…}, days:{ "AAAA-MM-JJ": {a,bs,be,e,adj,note,type} },
                      journal:{ "AAAA-MM-JJ": {mood,tasks,learn,note} }, archives:[{id,archivedAt,settings,days,journal}],
                      ach:{ idSuccès: "AAAA-MM-JJ" }, tried:[idThème] }
   Tests de calcul : ouvrir la page avec #tests ou lancer StageTrackTests() dans la console. */

/* ───────── Utilitaires ───────── */
const KEY = 'stagetrack.v1', $ = s => document.querySelector(s), pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const dl = (k, o) => pd(k).toLocaleDateString('fr-FR', o || { weekday: 'long', day: 'numeric', month: 'long' });
const bc = b => b > 0 ? 'pos' : b < 0 ? 'neg' : 'neu';
const okDate = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(pd(k));
const addD = (k, n) => { const d = pd(k); d.setDate(d.getDate() + n); return iso(d); };
const dayDiff = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const isWE = k => { const w = pd(k).getDay(); return w === 0 || w === 6; };
const prevWD = k => { do k = addD(k, -1); while (isWE(k)); return k; };
const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ───────── Retours haptiques ─────────
   iPhone : un <input switch> invisible déclenche le petit « tic » de Safari (iOS 17.4+).
   Android : navigator.vibrate. Désactivable dans Réglages. */
let hpL;
function haptic(kind) {
  if (typeof S !== 'undefined' && S && S.settings && !S.settings.haptic) return;
  try {
    if (navigator.vibrate && !/iPhone|iPad/.test(navigator.userAgent)) return navigator.vibrate(kind === 'success' ? [12, 40, 18] : 9);
    if (!hpL) { const w = document.createElement('div'); w.className = 'hp'; w.innerHTML = '<input type="checkbox" switch id="hp" tabindex="-1"><label for="hp"></label>'; document.body.append(w); hpL = w.querySelector('label'); }
    hpL.click(); hpL.control && hpL.control.blur(); if (kind === 'success') setTimeout(() => hpL.click(), 75);
  } catch (e) { }
}

/* ───────── Calculs horaires ───────── */
const tm = s => { const m = /^(\d{2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };        // "09:30" → 570
/* Durées : "37:30", "37h30", "7", "7.5" → minutes ; null si invalide */
const pm = s => {
  s = String(s || '').trim().toLowerCase().replace(/\s/g, '');
  const dec = /^(\d{1,3})[.,](\d{1,2})$/.exec(s); if (dec && !/h/.test(s)) return Math.round(parseFloat(dec[1] + '.' + dec[2]) * 60);
  s = s.replace(/h/, ':'); if (/^\d{1,3}:?$/.test(s)) s = s.replace(':', '') + ':00';
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(s); return m ? +m[1] * 60 + +m[2] : null;
};
/* Saisie souple : 9, 930, 9h30, 9:30 → "09:30" ; null si invalide */
const norm = s => { s = (s || '').trim().toLowerCase().replace(/[h.\s]/g, ':'); let m = /^(\d{1,2}):?(\d{0,2})$/.exec(s); if (/^\d{3,4}$/.test(s)) m = [0, s.slice(0, -2), s.slice(-2)];
  if (!m) return null; const h = +m[1], n = +(m[2] || 0); return h < 24 && n < 60 ? pad(h) + ':' + pad(n) : null; };
const fd = (m, signed) => (m < 0 ? '−' : signed && m > 0 ? '+' : '') + pad(Math.floor(Math.abs(m) / 60)) + ' h ' + pad(Math.abs(m) % 60);
const fdIn = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const fdS = m => { const a = Math.abs(Math.round(m)), s = m < 0 ? '−' : ''; return s + Math.floor(a / 60) + ' h' + (a % 60 ? ' ' + pad(a % 60) : ''); }; /* forme courte : 7 h 30 */
const ft = s => { const m = tm(s); if (m === null) return '—'; if (S.settings.h24) return s; const h = Math.floor(m / 60); return ((h + 11) % 12 + 1) + ':' + pad(m % 60) + (h < 12 ? ' AM' : ' PM'); };

/* Retourne un message d'erreur si les horaires saisis sont incohérents, sinon null */
function check(d) {
  const [a, bs, be, e] = [d.a, d.bs, d.be, d.e].map(tm);
  const seq = [[a, bs, 1, "La pause doit commencer après l’arrivée."], [bs, be, 0, "Le retour de pause ne peut pas précéder le départ en pause."],
    [be, e, 1, "Le départ doit être après le retour de pause."], [a, e, 1, "Le départ doit être après l’arrivée."]];
  for (const [x, y, strict, msg] of seq) if (x !== null && y !== null && (strict ? y <= x : y < x)) return msg;
  return null;
}
/* Temps travaillé = (bs − a) + (e − be) ; solde = travaillé − objectif + ajustement validé.
   o : réglages du stage (objectif + horaires), ou directement l'objectif journalier en minutes. */
function calc(d, o) {
  const st = o && typeof o === 'object' ? o : S.settings, daily = typeof o === 'number' ? o : st.daily;
  const [a, bs, be, e] = [d.a, d.bs, d.be, d.e].map(tm);
  if (d.type === 'rec' && a !== null && e !== null && !check(d)) { /* récupération : arrivée + départ, la pause prévue est déduite */
    const ps = bs ?? tm(st.sched.bs), pe = be ?? tm(st.sched.be), ov = Math.max(0, Math.min(e, pe) - Math.max(a, ps)), worked = e - a - ov, adj = parseInt(d.adj) || 0;
    return { ok: true, rec: true, state: 'done', am: Math.max(0, Math.min(e, ps) - a), pmn: Math.max(0, e - Math.max(a, pe)), worked, pause: ov, adj, bal: worked - daily + adj };
  }
  if ([a, bs, be, e].some(x => x === null) || check(d)) return { ok: false, state: a !== null ? 'run' : 'none' };
  const worked = (bs - a) + (e - be), adj = parseInt(d.adj) || 0;
  return { ok: true, state: 'done', am: bs - a, pmn: e - be, worked, pause: be - bs, adj, bal: worked - daily + adj };
}

/* ───────── Données et sauvegarde ───────── */
const DEF_STAGE = { company: '', tutor: '', start: '', end: '', daily: 420, weekly: 2100, sched: { a: '09:00', bs: '12:00', be: '14:30', e: '18:30' } };
const STAGE_KEYS = Object.keys(DEF_STAGE);
const DEF = { v: 2, settings: { ...DEF_STAGE, weekStart: 1, theme: 'dark', accent: '#8B5CF6', anim: true, fx: 'none', decor: 'auto', radius: 'm', font: 'sans', stageSet: false, h24: true, haptic: true, lastBackup: '', nagAt: '' },
  days: {}, journal: {}, archives: [], ach: {}, tried: [] };
const fresh = () => JSON.parse(JSON.stringify(DEF));

function cleanDays(src) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) throw 'les journées sont introuvables';
  const days = {};
  for (const [k, d] of Object.entries(src)) {
    if (!okDate(k) || !d || typeof d !== 'object') throw 'entrée invalide (' + k + ')';
    const x = {}; for (const f of ['a', 'bs', 'be', 'e']) x[f] = tm(d[f]) !== null ? d[f] : '';
    if (d.type === 'rec') { x.type = 'rec'; x.bs = ''; x.be = ''; }
    const bad = check(x); if (bad) throw `journée ${k} incohérente : ${bad}`;
    x.adj = Math.trunc(+d.adj) || 0; x.note = String(d.note || '').slice(0, 500); days[k] = x;
  }
  return days;
}
function cleanJournal(src) {
  const out = {}; if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const [k, j] of Object.entries(src)) {
    if (!okDate(k) || !j || typeof j !== 'object') continue;
    const e = { mood: Math.max(0, Math.min(5, Math.trunc(+j.mood) || 0)), tasks: String(j.tasks || '').slice(0, 5000), learn: String(j.learn || '').slice(0, 5000), note: String(j.note || '').slice(0, 5000) };
    if (e.mood || e.tasks.trim() || e.learn.trim() || e.note.trim()) out[k] = e;
  }
  return out;
}
function cleanSched(sc) { const s = { ...DEF_STAGE.sched, ...(sc && typeof sc === 'object' ? sc : {}) }; return check(s) || Object.values(s).some(x => tm(x) === null) ? { ...DEF_STAGE.sched } : s; }
function cleanStage(st) {
  st = st && typeof st === 'object' ? st : {};
  return { company: String(st.company || '').slice(0, 120), tutor: String(st.tutor || '').slice(0, 120), start: okDate(st.start) ? st.start : '', end: okDate(st.end) ? st.end : '',
    daily: st.daily > 0 ? Math.round(st.daily) : 420, weekly: st.weekly > 0 ? Math.round(st.weekly) : 2100, sched: cleanSched(st.sched) };
}
/* Remet n'importe quelle sauvegarde (v1 ou v2) au format actuel. strict : refuse les données incohérentes (import). */
function migrate(r, strict) {
  const s = { ...DEF.settings, ...(r.settings || {}) }, had = r.settings && r.settings.sched;
  if (!had) { if (s.daily === 450) s.daily = 420; if (s.weekly === 2250) s.weekly = 2100; } /* migration vers la convention */
  Object.assign(s, cleanStage(s)); if (s.end && s.start && s.end < s.start) s.end = '';
  if (!/^#[0-9a-f]{6}$/i.test(s.accent)) s.accent = DEF.settings.accent;
  ['lastBackup', 'nagAt'].forEach(k => { if (!okDate(s[k])) s[k] = ''; });
  const days = strict ? cleanDays(r.days) : (r.days && typeof r.days === 'object' ? r.days : {});
  const journal = cleanJournal(r.journal);
  s.stageSet = !!(s.stageSet || Object.keys(days).length || Object.keys(journal).length || s.company);
  const archives = (Array.isArray(r.archives) ? r.archives : []).filter(a => a && typeof a === 'object').map(a => ({
    id: String(a.id || rid()).slice(0, 40), archivedAt: okDate(a.archivedAt) ? a.archivedAt : todayISO(), settings: cleanStage(a.settings),
    days: strict ? cleanDays(a.days || {}) : (a.days && typeof a.days === 'object' ? a.days : {}), journal: cleanJournal(a.journal) }));
  const ach = {}; if (r.ach && typeof r.ach === 'object' && !Array.isArray(r.ach)) for (const [k, v] of Object.entries(r.ach)) if (okDate(v)) ach[k] = v;
  const tried = Array.isArray(r.tried) ? [...new Set(r.tried.filter(x => typeof x === 'string'))].slice(0, 60) : [];
  return { v: 2, settings: s, days, journal, archives, ach, tried };
}
let S = load();
function load() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && r.days && typeof r.days === 'object') return migrate(r, false); } catch (e) { console.warn('StageTrack : lecture des données impossible', e); }
  return fresh();
}
let tI; function ind(t) { $('#savedTxt').textContent = t || 'Enregistré'; $('#saved').classList.add('show'); clearTimeout(tI); tI = setTimeout(() => $('#saved').classList.remove('show'), 1400); }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { toast('Sauvegarde impossible : le stockage est plein ou bloqué.', 'err'); return false; } }
function save(quiet) { if (!persist()) return false; if (!quiet) ind(); checkAch(); return true; }
function toast(m, t, act) {
  const box = $('#toasts'), e = document.createElement('div'); e.className = 'toast ' + (t || ''); const sp = document.createElement('span'); sp.textContent = m; e.append(sp);
  if (act) { const b = document.createElement('button'); b.className = 'tact'; b.textContent = act.label; b.onclick = () => { e.remove(); act.fn(); }; e.append(b); e.classList.add('has-act'); }
  while (box.children.length >= 3) box.firstChild.remove();
  box.append(e); setTimeout(() => e.remove(), act ? 5200 : 3200);
}
/* Boîte de confirmation : une seule à la fois (un double appui ne fait plus planter showModal) */
let askRes = null;
function ask(msg, yes = 'Confirmer', danger = true) {
  return new Promise(res => {
    const d = $('#dlg'), y = $('#dlgYes'); if (askRes) askRes(false); if (d.open) d.close(); askRes = res;
    $('#dlgMsg').textContent = msg; y.textContent = yes; y.className = 'btn ' + (danger ? 'danger' : 'main');
    const done = v => { if (askRes !== res) return; askRes = null; if (d.open) d.close(); res(v); };
    y.onclick = () => done(true); $('#dlgNo').onclick = () => done(false); d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal();
  });
}

/* ───────── Statistiques ───────── */
const cur = () => ({ settings: S.settings, days: S.days, journal: S.journal });
function weekR(ref = new Date()) {
  const dow = (ref.getDay() - S.settings.weekStart + 7) % 7, s = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - dow);
  return [iso(s), iso(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6))];
}
function stats(ctx = cur()) {
  const st = ctx.settings, rows = Object.keys(ctx.days).sort().map(k => ({ k, d: ctx.days[k], c: calc(ctx.days[k], st) })), ok = rows.filter(r => r.c.ok);
  const sum = (a, f) => a.reduce((t, r) => t + f(r), 0), n = ok.length, worked = sum(ok, r => r.c.worked), goal = n * st.daily, adj = sum(ok, r => r.c.adj);
  return { rows, ok, n, worked, goal, adj, bal: worked - goal + adj, avg: n ? Math.round(worked / n) : 0,
    over: sum(ok.filter(r => !r.c.rec), r => Math.max(r.c.bal, 0)), rec: sum(ok.filter(r => r.c.rec), r => Math.max(-r.c.bal, 0)),
    range: (a, b) => ok.filter(r => r.k >= a && r.k <= b) };
}
function weeksData(ctx = cur()) {
  const m = {}; stats(ctx).ok.forEach(r => { const w = weekR(pd(r.k))[0]; (m[w] ??= { w, wk: 0, bal: 0, n: 0 }); m[w].wk += r.c.worked; m[w].bal += r.c.bal; m[w].n++; });
  return Object.values(m).sort((a, b) => a.w < b.w ? 1 : -1);
}
/* Séries : jours ouvrés consécutifs avec une journée complète (le week-end ne casse pas la série) */
function streaks(ctx = cur()) {
  const set = new Set(stats(ctx).ok.map(r => r.k).filter(k => !isWE(k)));
  let best = 0, run = 0, prev = null;
  [...set].sort().forEach(k => { run = prev && prevWD(k) === prev ? run + 1 : 1; best = Math.max(best, run); prev = k; });
  let c = 0, k = todayISO(); if (!set.has(k)) k = prevWD(k);
  while (set.has(k)) { c++; k = prevWD(k); }
  return { cur: c, best };
}
function workdays(a, b) { let n = 0; for (let k = a, i = 0; k <= b && i < 2000; k = addD(k, 1), i++) if (!isWE(k)) n++; return n; }

/* ───────── Thèmes, décors, effets ───────── */
const CATS = [
  ['glass', 'Verre & Lumière', 'Translucides, reflets et lumière : le Liquid Glass à l’honneur.'],
  ['mood', 'Ambiance & Esthétique', 'Des univers marqués pour changer d’humeur.'],
  ['season', 'Saisons & Événements', 'Chaque saison avec son décor ou son effet animé.'],
  ['classic', 'Classiques', 'Sobres et efficaces, pour tous les jours.']];
/* n : nom, e : emoji, d : description, bg/ac/g2 : fond, accent, couleur secondaire, light : thème clair,
   fx : effet de fond par défaut, decor : décor par défaut (« Selon le thème »), ex : exclusif */
const THEMES = {
  mint: { cat: 'glass', n: 'Glace Menthe', e: '🧊', d: 'Verre givré vert d’eau et blanc polaire, idéal le matin.', bg: '#e8f6f1', ac: '#0d9488', g2: '#38bdf8', light: 1 },
  auroraglass: { cat: 'glass', n: 'Aurora Glass', e: '🔮', d: 'Dégradés violets, verts et cyan qui ondulent derrière le verre.', bg: '#05060f', ac: '#a78bfa', g2: '#22d3ee' },
  amber: { cat: 'glass', n: 'Doré Couchant', e: '🌇', d: 'Verre ambré, cuivré et orangé : ambiance fin de journée.', bg: '#170d06', ac: '#f59e0b', g2: '#ea580c' },
  rose: { cat: 'glass', n: 'Verre Rosé', e: '💗', d: 'Rose poudré, magenta doux et reflets nacrés.', bg: '#fbeef4', ac: '#db2777', g2: '#a78bfa', light: 1 },
  holo: { cat: 'glass', n: 'Prisme Holo', e: '💎', d: 'Bordures irisées façon prisme sur verre sombre.', bg: '#0b0b14', ac: '#818cf8', g2: '#f472b6' },
  neon: { cat: 'mood', n: 'Néon Nocturne', e: '⚡', d: 'Noir carbone, cyan électrique et rose néon qui brillent.', bg: '#05050c', ac: '#22d3ee', g2: '#f0abfc', decor: 'city' },
  synth: { cat: 'mood', n: 'Synthwave', e: '🕹️', d: 'Violet profond, soleil rétro et grille à l’horizon.', bg: '#12061f', ac: '#e879f9', g2: '#22d3ee', fx: 'stars' },
  paper: { cat: 'mood', n: 'Papier Crème', e: '📜', d: 'Fond lin chaud, doux pour les yeux et lisible en plein jour.', bg: '#f4eee2', ac: '#b45309', g2: '#a8a29e', light: 1 },
  forest: { cat: 'mood', n: 'Forêt & Mousse', e: '🌲', d: 'Verts profonds et mousse : calme et naturel.', bg: '#07130d', ac: '#10b981', g2: '#84cc16', decor: 'forest', fx: 'fireflies' },
  gold: { cat: 'mood', n: 'Obsidienne & Or', e: '👑', d: 'Noir mat très profond et or brossé champagne.', bg: '#0a0907', ac: '#d4af37', g2: '#8a6d1f' },
  sakura: { cat: 'season', n: 'Sakura', e: '🌸', d: 'Rose tendre et vert clair, cerisiers en fleurs et pétales.', bg: '#160c14', ac: '#f472b6', g2: '#86efac', fx: 'petals', decor: 'sakura' },
  autumn: { cat: 'season', n: 'Automne', e: '🍂', d: 'Rouille, ocre, brun chaud et feuilles qui virevoltent.', bg: '#170d07', ac: '#ea580c', g2: '#b45309', fx: 'leaves', decor: 'forest' },
  summer: { cat: 'season', n: 'Côte Atlantique', e: '🏖️', d: 'Bleu océan, turquoise, sable clair et reflets du soleil.', bg: '#f7f0e2', ac: '#0891b2', g2: '#f59e0b', light: 1, decor: 'beach', fx: 'bubbles' },
  halloween: { cat: 'season', n: 'Nuit d’Octobre', e: '🎃', d: 'Violet sombre, citrouille et brume légère.', bg: '#120a1c', ac: '#f97316', g2: '#7c3aed', fx: 'fog', decor: 'october' },
  aurora: { cat: 'season', n: 'Aurore boréale', e: '✨', d: 'Ciel étoilé et aurore au-dessus des montagnes.', bg: '#06101a', ac: '#34d399', g2: '#a78bfa', fx: 'stars', decor: 'aurora' },
  noel: { cat: 'season', n: 'Noël', e: '🎄', d: 'Village enneigé, sapin illuminé, père Noël et traîneau.', bg: '#0a1410', ac: '#ef4444', g2: '#16a34a', fx: 'snow', ex: 1 },
  dark: { cat: 'classic', n: 'Midnight', e: '🌌', d: 'Le thème d’origine : nuit violette et verre.', bg: '#080810', ac: '#8B5CF6', g2: '#6366f1' },
  amoled: { cat: 'classic', n: 'Noir pur', e: '⚫', d: 'Noir absolu, parfait pour les écrans OLED.', bg: '#000000', ac: '#8B5CF6', g2: '#333355' },
  ocean: { cat: 'classic', n: 'Océan', e: '🌊', d: 'Bleu nuit profond et cyan.', bg: '#06121c', ac: '#06b6d4', g2: '#3b82f6' },
  sunset: { cat: 'classic', n: 'Sunset', e: '🌅', d: 'Corail et orangé sur fond prune.', bg: '#150b10', ac: '#fb7185', g2: '#f59e0b' },
  light: { cat: 'classic', n: 'Clair', e: '☀️', d: 'Clair et lumineux, accent violet.', bg: '#f3f1fb', ac: '#8B5CF6', g2: '#6366f1', light: 1 }
};
const FX = { none: ['Aucun', '⭕', 'Fond calme, sans particules'], snow: ['Neige', '❄️', 'Flocons sur plusieurs profondeurs'], stars: ['Étoiles', '✨', 'Scintillement et étoiles filantes'],
  petals: ['Pétales', '🌸', 'Pétales de cerisier au vent'], leaves: ['Feuilles mortes', '🍂', 'Feuilles d’automne qui virevoltent'], rain: ['Pluie fine', '🌧️', 'Discrète, pour travailler au calme'],
  fog: ['Brume', '🌫️', 'Nappes de brouillard légères'], fireflies: ['Lucioles', '🌟', 'Particules dorées qui flottent'], bubbles: ['Bulles', '🫧', 'Reflets aquatiques qui remontent'],
  embers: ['Cendres', '🔥', 'Cendres et braises, discret sur fond sombre'], confetti: ['Confettis', '🎉', 'Pour fêter la fin du stage'] };
const DECORS = { sakura: ['Jardin sakura', '🌸', 'Cerisiers en fleurs et torii'], aurora: ['Ciel d’aurore', '🌌', 'Aurore boréale, montagnes et lac'],
  forest: ['Forêt aux lucioles', '🌲', 'Sapins, champignons et lucioles'], beach: ['Côte Atlantique', '🌊', 'Phare, vagues et sable chaud'],
  october: ['Nuit d’octobre', '🎃', 'Citrouilles, chauves-souris et maison hantée'], city: ['Ville néon', '🏙️', 'Gratte-ciels et fenêtres allumées'], summit: ['Sommet', '🏔️', 'Le drapeau planté tout en haut'] };
const FONTS = { sans: '"SF Pro Display",-apple-system,"Inter","Segoe UI",system-ui,sans-serif', serif: '"New York",Georgia,"Times New Roman",serif', mono: 'ui-monospace,"SF Mono",Menlo,Consolas,monospace', round: 'ui-rounded,"SF Pro Rounded",system-ui,sans-serif' };

/* ───────── Succès ───────── */
const ACH = [
  { id: 'first', e: '👣', n: 'Premier pas', d: 'Enregistrer une première journée complète.', g: c => [c.n, 1], rw: { fx: 'fireflies' } },
  { id: 'streak3', e: '🔥', n: 'Sur la lancée', d: '3 jours de stage d’affilée.', g: c => [c.best, 3], rw: { decor: 'forest' } },
  { id: 'streak5', e: '⚡', n: 'Semaine sans faute', d: '5 jours de stage d’affilée.', g: c => [c.best, 5] },
  { id: 'week', e: '🏅', n: 'Semaine complète', d: 'Atteindre l’objectif hebdomadaire.', g: c => [c.week, 100, '%'], rw: { decor: 'beach' } },
  { id: 'streak10', e: '🚀', n: 'Inarrêtable', d: '10 jours de stage d’affilée.', g: c => [c.best, 10], rw: { decor: 'city' } },
  { id: 'early', e: '🌅', n: 'Lève-tôt', d: 'Arriver avant 8 h 00.', g: c => [c.early, 1] },
  { id: 'punctual', e: '⏰', n: 'Ponctuel', d: '10 arrivées à l’heure prévue ou avant.', g: c => [c.punct, 10] },
  { id: 'half', e: '🏔️', n: 'Mi-parcours', d: 'Atteindre la moitié du stage.', g: c => [c.prog, 50, '%'], rw: { decor: 'summit' } },
  { id: 'h100', e: '💯', n: 'Centurion', d: '100 heures travaillées.', g: c => [c.worked, 6000, 'h'], rw: { fx: 'embers' } },
  { id: 'end', e: '🎓', n: 'Mission accomplie', d: 'Aller jusqu’au dernier jour d’un stage.', g: c => [c.prog, 100, '%'], rw: { fx: 'confetti' } },
  { id: 'journal1', e: '✏️', n: 'Première page', d: 'Écrire une entrée dans le journal.', g: c => [c.jn, 1] },
  { id: 'journal5', e: '📖', n: 'Plume assidue', d: '5 entrées dans le journal.', g: c => [c.jn, 5], rw: { decor: 'october' } },
  { id: 'journal20', e: '📚', n: 'Mémoires de stage', d: '20 entrées dans le journal.', g: c => [c.jn, 20] },
  { id: 'style', e: '🎨', n: 'Styliste', d: 'Essayer 5 thèmes différents.', g: c => [c.tried, 5], rw: { fx: 'bubbles' } }];
function achCtx() {
  const ctxs = [{ ...cur(), ref: todayISO() }, ...S.archives.map(a => ({ ...a, ref: a.archivedAt }))];
  const c = { n: 0, worked: 0, best: 0, week: 0, early: 0, punct: 0, jn: 0, prog: 0, tried: new Set([...S.tried, S.settings.theme]).size };
  ctxs.forEach(x => {
    const st = stats(x), s = x.settings; c.n += st.n; c.worked += st.worked; c.best = Math.max(c.best, streaks(x).best);
    weeksData(x).forEach(w => c.week = Math.max(c.week, Math.min(100, Math.floor(w.wk * 100 / (s.weekly || 2100)))));
    st.ok.forEach(r => { const a = tm(r.d.a); if (a !== null && a < 480) c.early = 1; if (!r.c.rec && a !== null && a <= tm(s.sched.a)) c.punct++; });
    c.jn += Object.keys(x.journal || {}).length;
    if (st.n && s.start && s.end && s.end > s.start) c.prog = Math.max(c.prog, Math.max(0, Math.min(100, Math.floor(dayDiff(s.start, x.ref) * 100 / dayDiff(s.start, s.end)))));
  });
  return c;
}
function achList() {
  const c = achCtx();
  return ACH.map(a => { const [v, goal, u] = a.g(c), got = !!S.ach[a.id]; return { ...a, v: Math.min(v, goal), goal, u, got, done: got || v >= goal, p: got ? 1 : Math.max(0, Math.min(1, v / goal)) }; });
}
const progTxt = a => a.u === 'h' ? `${Math.floor(a.v / 60)} h sur ${a.goal / 60} h` : a.u === '%' ? `${a.v} % sur ${a.goal} %` : `${a.v} sur ${a.goal}`;
const rewardName = rw => rw.fx ? 'Effet « ' + FX[rw.fx][0] + ' »' : 'Décor « ' + DECORS[rw.decor][0] + ' »';
const lockOf = (kind, id) => ACH.find(a => a.rw && a.rw[kind] === id);
const unlocked = (kind, id) => { const a = lockOf(kind, id); return !a || !!S.ach[a.id]; };
let achReady = false;
/* Code secret « win » : débloque tous les succès (et donc tous les décors et effets) */
function unlockAll() {
  const neu = ACH.filter(a => !S.ach[a.id]); if (!neu.length) return toast('Tous les succès sont déjà débloqués.', 'gold');
  neu.forEach(a => S.ach[a.id] = todayISO()); persist(); applyTheme(); haptic('success');
  toast('🏆 Code « win » : ' + neu.length + (neu.length > 1 ? ' succès débloqués !' : ' succès débloqué !'), 'gold', page === 'ach' ? null : { label: 'Voir', fn: () => go('ach') }); render();
}
function tryCode(v) { if (String(v || '').trim().toLowerCase() === 'win') { unlockAll(); return true; } toast('Code inconnu.', 'err'); return false; }
function checkAch(silent) {
  if (!achReady) return;
  const neu = achList().filter(a => a.done && !S.ach[a.id]); if (!neu.length) return;
  neu.forEach(a => S.ach[a.id] = todayISO()); persist(); applyTheme();
  if (silent) return toast('🏆 ' + neu.length + (neu.length > 1 ? ' succès débloqués' : ' succès débloqué') + ' !', 'gold', { label: 'Voir', fn: () => go('ach') });
  neu.slice(0, 3).forEach((a, i) => setTimeout(() => { haptic('success'); toast('🏆 ' + a.n + (a.rw ? ' · ' + rewardName(a.rw) + ' débloqué' : ''), 'gold', { label: 'Voir', fn: () => go('ach') }); }, 350 + i * 800));
  if (neu.length > 3) setTimeout(() => toast('… et ' + (neu.length - 3) + ' autre(s) succès.', 'gold'), 350 + 3 * 800);
}

/* ───────── Vues ───────── */
let page = S.settings.stageSet ? 'home' : 'wizard', sub = 'list', calM = new Date(), selDay = null, editDate = null, q = '', per = 'all', kind = 'all', asc = false, openId = null;
let wizMode = S.settings.stageSet ? 'edit' : 'new', shopCat = 'all', jDate = todayISO(), jq = '';
const statusLbl = c => c.ok ? [c.rec ? 'Récupération' : 'Journée terminée', ''] : c.state === 'run' ? ['Journée en cours', ''] : ['Non renseignée', 'neu'];
const MOODS = [['😫', 'Difficile'], ['😕', 'Bof'], ['😐', 'Correct'], ['🙂', 'Bien'], ['🤩', 'Super']];
const moodE = m => m ? MOODS[m - 1][0] : '';
const excerpt = (s, n = 110) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function row(r) {
  const c = r.c, j = S.journal[r.k];
  return `<div class="swp" data-sw="${r.k}"><div class="swb l"><i data-lucide="pencil"></i>Modifier</div><div class="swb r">Supprimer<i data-lucide="trash-2"></i></div>
  <div class="item" data-open="${r.k}"><div><b>${dl(r.k, { weekday: 'short', day: 'numeric', month: 'short' })}</b>${r.d.type === 'rec' ? ' <span class="badge">Récup</span>' : ''}${j && j.mood ? ' <span class="jm" title="Humeur">' + moodE(j.mood) + '</span>' : ''}
  <span class="m">${c.ok ? fd(c.worked) + ' travaillées, ' : 'Incomplète, '}${ft(r.d.a)} → ${ft(r.d.e)}</span></div>
  ${c.ok ? `<span class="r ${bc(c.bal)}">${fd(c.bal, 1)}</span>` : `<span class="badge neu">${c.state === 'run' ? 'En cours' : 'Vide'}</span>`}</div></div>`;
}
function detail(k) {
  const d = S.days[k], c = calc(d), j = S.journal[k];
  return `<div class="detail"><b style="text-transform:capitalize">${dl(k)}</b><br>
  Arrivée ${ft(d.a)} · Pause ${ft(d.bs)} → ${ft(d.be)} · Départ ${ft(d.e)}<br>
  ${c.ok ? `Matin ${fd(c.am)} · Après-midi ${fd(c.pmn)}<br>Travaillé <b>${fd(c.worked)}</b> · Pause ${fd(c.pause)}<br>Objectif ${fd(S.settings.daily)} · Ajustement validé ${fd(c.adj, 1)}<br>
  Solde <b class="${bc(c.bal)}">${fd(c.bal, 1)}</b>` : `<span class="neu">Horaires incomplets : aucun solde calculé.</span>`}
  ${d.note ? `<br><i>« ${esc(d.note)} »</i>` : ''}
  ${j ? `<div class="jsnip">${moodE(j.mood)} ${esc(excerpt(j.tasks || j.learn || j.note, 160))}</div>` : ''}
  <div class="row"><button class="btn sm" data-act="edit" data-k="${k}"><i data-lucide="pencil"></i>Modifier</button><button class="btn sm" data-act="jopen" data-k="${k}"><i data-lucide="notebook-pen"></i>Journal</button><button class="btn sm danger" data-act="delday" data-k="${k}"><i data-lucide="trash-2"></i>Supprimer</button></div></div>`;
}
const empty = (t, s, ic = 'inbox') => `<div class="empty"><i data-lucide="${ic}"></i><b>${t}</b>${s}</div>`;

const PH = { pre: ['Ton stage démarre dans {n} jour(s) : prépare-toi, ça va être top !'],
  a: ['Bon début ! Chaque journée te fait progresser.', 'Tu prends tes marques, continue comme ça !', 'Premiers pas réussis, la suite sera encore mieux.'],
  b: ['Premier quart passé, belle régularité !', 'Tu apprends vite, et ça se voit !', 'Cap sur la moitié, bravo pour ton sérieux.'],
  c: ['Plus de la moitié faite : le plus dur est derrière toi !', 'Plus que {n} jour(s), tu gères !', 'Tu as pris de l’assurance, continue !'],
  d: ['Plus que {n} jour(s), tu es presque au bout !', 'La ligne d’arrivée approche, garde le rythme !', 'Encore {n} jour(s) et ce stage sera une belle réussite.'],
  e: ['Dernière ligne droite : {n} jour(s) !', 'T’es presque à la fin, finis en beauté !', 'Plus que {n} jour(s), donne tout !'],
  end: ['Stage terminé : bravo pour tout le chemin parcouru !'] };
function motiv() {
  const s = S.settings; if (!s.start || !s.end) return null;
  const t = todayISO(), tot = Math.max(1, dayDiff(s.start, s.end)), el = dayDiff(s.start, t), left = dayDiff(t, s.end), r = el / tot;
  const k = t < s.start ? 'pre' : t > s.end ? 'end' : r < .25 ? 'a' : r < .5 ? 'b' : r < .75 ? 'c' : r < .9 ? 'd' : 'e', n = k === 'pre' ? dayDiff(t, s.start) : left, L = PH[k];
  return { pc: Math.max(0, Math.min(100, Math.round(r * 100))), txt: L[Math.floor(pd(t) / 864e5) % L.length].replace('{n}', n).replace(/\(s\)/g, n > 1 ? 's' : ''), sub: 'Fin le ' + dl(s.end, { day: 'numeric', month: 'long' }) + (k === 'end' ? '' : ', J-' + Math.max(0, left)) };
}
/* ───────── Pointage : enregistrer l'heure actuelle ───────── */
const SLOTS = [['a', 'Arrivée', 'log-in'], ['bs', 'Départ en pause', 'coffee'], ['be', 'Retour de pause', 'play'], ['e', 'Départ du stage', 'log-out']];
const nowHM = () => { const n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()); };
/* Prochain pointage = le créneau qui suit le dernier renseigné (null si la journée est finie ou en récupération) */
function nextSlot(d) {
  if (d.type === 'rec') return null;
  let last = -1; SLOTS.forEach(([k], i) => { if (d[k]) last = i; });
  return SLOTS[last + 1] || null;
}
function punch() {
  const t = todayISO(), d = { a: '', bs: '', be: '', e: '', adj: 0, note: '', ...(S.days[t] || {}) }, sl = nextSlot(d); if (!sl) return;
  const h = nowHM(), nd = { ...d, [sl[0]]: h }, err = check(nd); if (err) return toast(err, 'err');
  S.days[t] = nd; if (save()) { haptic('success'); toast(sl[1] + ' enregistré à ' + ft(h) + '.'); render(); }
}
function unpunch() {
  const t = todayISO(), d = S.days[t]; if (!d) return; let last = -1; SLOTS.forEach(([k], i) => { if (d[k]) last = i; }); if (last < 0) return;
  d[SLOTS[last][0]] = ''; if (!d.a && !d.bs && !d.be && !d.e && !d.adj && !d.note) delete S.days[t];
  save(); haptic(); toast('Dernier pointage annulé.'); render();
}
function punchCard(d) {
  const sl = nextSlot(d), any = SLOTS.some(([k]) => d[k]); if (!sl && !any) return '';
  return (sl ? `<button class="punch" data-act="punch"><span class="pi"><i data-lucide="${sl[2]}"></i></span><span class="pt"><b>Pointer : ${sl[1].toLowerCase()}</b><small>Enregistrer maintenant, <span id="punchT">${ft(nowHM())}</span></small></span></button>` : '')
    + (any && d.type !== 'rec' ? `<button class="btn ghost sm full" data-act="unpunch" style="margin-top:8px"><i data-lucide="undo-2"></i>Annuler le dernier pointage</button>` : '');
}
/* Compteur en direct : temps travaillé jusqu'à maintenant + départ prévu pour atteindre l'objectif */
function liveParts(d) {
  if (!d || d.type === 'rec') return null; const a = tm(d.a), bs = tm(d.bs), be = tm(d.be), e = tm(d.e); if (a === null || e !== null) return null;
  const n = new Date(), ns = n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds(), sc = S.settings.sched, pl = Math.max(0, tm(sc.be) - tm(sc.bs)), D = S.settings.daily;
  let w, paused = false, pauseS = 0, end;
  if (bs === null) { w = ns - a * 60; end = a + pl + D; }
  else if (be === null) { w = (bs - a) * 60; paused = true; pauseS = Math.max(0, ns - bs * 60); end = bs + pl + D - (bs - a); }
  else { w = (bs - a) * 60 + ns - be * 60; end = be + D - (bs - a); }
  w = Math.max(0, w);
  const big = pad(Math.floor(w / 3600)) + ':' + pad(Math.floor(w / 60) % 60) + `<span class="sec">:${pad(w % 60)}</span>`;
  const goal = w >= D * 60 ? 'Objectif atteint, bravo !' : end < 1440 ? 'Départ prévu à ' + ft(fdIn(end)) + ' pour atteindre ' + fd(D) : '';
  return { paused, big, sub: (paused ? 'En pause depuis ' + fd(Math.floor(pauseS / 60)) + (goal ? ' · ' : '') : '') + goal };
}
setInterval(() => {
  const l = $('#live'); if (l) { const p = liveParts(S.days[todayISO()]); if (p) { l.innerHTML = p.big; const u = $('#liveSub'); if (u) u.textContent = p.sub; } }
  const pt = $('#punchT'); if (pt) pt.textContent = ft(nowHM());
}, 1000);

/* Texte de la carte illustrée du décor (accueil) */
function bannerInfo() {
  const s = S.settings, t = todayISO(), sk = streaks().cur; let big, small = '';
  if (s.start && t >= s.start && (!s.end || t <= s.end)) { big = 'Jour ' + workdays(s.start, t); if (s.end) small = 'sur ' + workdays(s.start, s.end) + ' jours ouvrés'; }
  else { big = dl(t, { weekday: 'long' }); small = dl(t, { day: 'numeric', month: 'long' }); }
  if (sk >= 2) small += (small ? ' · ' : '') + '🔥 ' + sk + ' jours d’affilée';
  return { big: big.charAt(0).toUpperCase() + big.slice(1), small };
}
function streakCard() {
  const sk = streaks(), L = achList(), n = L.filter(a => a.done).length, nx = L.filter(a => !a.done).sort((a, b) => b.p - a.p)[0];
  return `<div class="card streak" data-go="ach" role="button" tabindex="0"><div class="between"><span class="lbl">Série et succès</span><span class="badge">🏆 ${n}/${L.length}</span></div>
  <div class="sk"><span class="fl ${sk.cur ? '' : 'off'}">🔥</span><b>${sk.cur}</b><span>${sk.cur > 1 ? 'jours' : 'jour'} d’affilée<br><small>Record : ${plural(sk.best, 'jour')}</small></span></div>
  ${nx ? `<div class="set">Prochain : ${nx.e} ${esc(nx.n)} · ${progTxt(nx)}</div><div class="bar sm"><i style="width:${Math.round(nx.p * 100)}%"></i></div>` : '<div class="set">Tous les succès sont débloqués, bravo !</div>'}</div>`;
}
function journalCard(t) {
  const j = S.journal[t];
  return `<button class="card jtoday" data-act="jopen" data-k="${t}"><span class="between"><span class="lbl">Journal du jour</span>${j && j.mood ? `<span class="jmood">${moodE(j.mood)}</span>` : '<i data-lucide="notebook-pen"></i>'}</span>
  <span class="jp">${j ? esc(excerpt(j.tasks || j.learn || j.note || 'Humeur notée.', 120)) : 'Note ce que tu as fait et appris aujourd’hui : ton rapport de stage te remerciera.'}</span>
  <span class="lnk">${j ? 'Compléter' : 'Écrire'} <i data-lucide="arrow-right"></i></span></button>`;
}
function vHome() {
  const st = stats(), t = todayISO(), d = S.days[t] || {}, c = calc(d), [lbl0, cl0] = statusLbl(c), lv = liveParts(d), lbl = lv && lv.paused ? 'En pause' : lbl0, cl = lv && !lv.paused ? 'live' : cl0, w = weekR(),
    wm = st.range(w[0], w[1]).reduce((a, r) => a + r.c.worked, 0), goal = S.settings.weekly, pc = goal ? Math.round(wm * 100 / goal) : 0, dc = decorOf();
  const rec = st.rows.slice().reverse().slice(0, 5);
  return `<div class="page"><h1>Bonjour</h1><p class="sub">${S.settings.company ? esc(S.settings.company) + ', ' : ''}${dl(t)}</p>
  <div class="cols"><div class="col">${S.settings.theme === 'noel' && window.Noel ? Noel.banner() : ''}<div id="dbanner">${dc && window.Decor ? Decor.banner(dc, bannerInfo()) : ''}</div>
  <div class="card hero"><div class="between"><span class="lbl">Aujourd’hui</span><span class="badge ${cl}">${lbl}</span></div>
  <div class="big" ${c.ok ? `data-n="${c.worked}"` : lv ? 'id="live"' : ''}>${c.ok ? fd(c.worked) : lv ? lv.big : '— h —'}</div>${lv && !c.ok ? `<div class="set" id="liveSub">${lv.sub}</div>` : ''}
  <div class="kv"><div><div class="lbl">Début</div><div class="val">${ft(d.a)}</div></div><div><div class="lbl">Fin</div><div class="val">${ft(d.e)}</div></div>
  <div><div class="lbl">Pause</div><div class="val">${c.ok ? fd(c.pause) : '—'}</div></div><div><div class="lbl">Solde</div><div class="val ${c.ok ? bc(c.bal) : 'neu'}">${c.ok ? fd(c.bal, 1) : '—'}</div></div></div></div>
${punchCard(d)}
${new Date().getMonth() === 11 && S.settings.theme !== 'noel' ? '<button class="btn full" data-act="theme" data-k="noel" style="margin-top:12px">🎄 Essayer le thème Noël exclusif</button>' : ''}
  ${(m => m ? `<div class="card" style="margin-top:12px"><div class="between"><span class="lbl">Ton stage</span><span class="badge">${m.pc} %</span></div><p style="margin:8px 0 0;font-weight:600;line-height:1.4">${m.txt}</p><div class="bar"><i style="width:${m.pc}%"></i></div><span class="set">${m.sub}</span></div>` : '')(motiv())}
  <h2>Cette semaine</h2><div class="card"><div class="between"><b>${fd(wm)} <span class="neu">/ ${fd(goal)}</span></b><span class="badge">${pc} %</span></div>
  <div class="bar"><i style="width:${Math.min(100, pc)}%"></i></div></div>
  <h2>Journal de bord</h2>${journalCard(t)}
  </div><div class="col"><h2 class="first">Motivation</h2>${streakCard()}<h2>Statistiques</h2><div class="grid">
  <div class="card"><div class="lbl">Heures travaillées</div><div class="val">${fd(st.worked)}</div></div>
  <div class="card"><div class="lbl">Moyenne par jour</div><div class="val">${fd(st.avg)}</div></div>
  <div class="card"><div class="lbl">Heures supplémentaires</div><div class="val pos">${fd(st.over)}</div></div>
  <div class="card"><div class="lbl">À récupérer (disponible)</div><div class="val ${bc(st.bal)}">${fd(st.bal, 1)}</div></div>
  <div class="card"><div class="lbl">Déjà récupérées</div><div class="val">${fd(st.rec)}</div></div>
  <div class="card"><div class="lbl">Journées enregistrées</div><div class="val">${st.n}</div></div></div>
  <h2>Dernières journées</h2>${rec.length ? rec.map(row).join('') : `<div class="card">${empty('Aucune journée', 'Pointe ton arrivée ou ajoute une journée depuis l’onglet Saisie.')}</div>`}</div></div></div>`;
}

function vEntry() {
  const k = editDate || todayISO(), d = S.days[k] || { ...S.settings.sched }, adj = parseInt(d.adj) || 0, T = (id, l, v, c = '') => `<label class="f ${c}">${l}<input type="text" autocomplete="off" data-t id="f-${id}" placeholder="09:30" value="${esc(v || '')}"></label>`;
  return `<div class="page"><h1>Saisie</h1><p class="sub">${S.days[k] ? 'Modification d’une journée' : 'Nouvelle journée (pré-remplie avec la journée type)'}</p>
  <div class="cols"><div class="col"><div class="card ${d.type === 'rec' ? 'isrec' : ''}" id="ecard"><label class="f">Date<input type="date" id="f-date" value="${k}"></label>
  <label class="f">Type de journée<select id="f-type"><option value="">Journée normale</option><option value="rec" ${d.type === 'rec' ? 'selected' : ''}>Récupération (heures déduites du solde)</option></select></label>
  <button class="btn sm full" type="button" data-act="tpl" style="margin-bottom:14px"><i data-lucide="sparkles"></i>Appliquer la journée type</button>
  <div class="two">${T('a', 'Arrivée', d.a)}${T('bs', 'Départ en pause', d.bs, 'pf')}${T('be', 'Retour de pause', d.be, 'pf')}${T('e', 'Départ du stage', d.e)}</div>
  <div class="sep"></div><p class="set" style="margin:0 0 10px">Ajustement validé : un crédit ou un débit accordé, jamais compté comme temps travaillé.</p>
  <div class="two"><label class="f">Type<select id="f-sign"><option value="1">Crédit (+)</option><option value="-1" ${adj < 0 ? 'selected' : ''}>Débit (−)</option></select></label>
  <label class="f">Minutes<input type="number" id="f-adj" min="0" step="1" inputmode="numeric" placeholder="0" value="${adj ? Math.abs(adj) : ''}"></label></div>
  <label class="f">Commentaire<textarea id="f-note" rows="2" maxlength="500">${esc(d.note)}</textarea></label></div>
  </div><div class="col"><h2 class="first">Calcul instantané</h2><div class="card" id="prev"></div>
  <div class="row" style="margin-top:14px"><button class="btn main" data-act="save"><i data-lucide="check"></i>Enregistrer</button>${S.days[k] ? '<button class="btn danger" data-act="delday" data-k="' + k + '"><i data-lucide="trash-2"></i>Supprimer</button>' : ''}</div>
  <button class="btn ghost full" data-act="jopen" data-k="${k}" style="margin-top:10px"><i data-lucide="notebook-pen"></i>${S.journal[k] ? 'Voir le journal de ce jour' : 'Écrire le journal de ce jour'}</button></div></div></div>`;
}
const readForm = () => { const g = i => $('#f-' + i).value, tg = i => g(i).trim() ? (norm(g(i)) ?? 'xx') : ''; return { type: g('type'), date: g('date'), a: tg('a'), bs: g('type') === 'rec' ? '' : tg('bs'), be: g('type') === 'rec' ? '' : tg('be'), e: tg('e'), adj: (+g('sign')) * Math.max(0, parseInt(g('adj')) || 0), note: g('note').trim() }; };
function updatePrev() {
  const f = readForm(), bad = [f.a, f.bs, f.be, f.e].includes('xx'), err = bad ? null : check(f), c = bad ? { ok: false } : calc(f), /* heure en cours de frappe : pas d'erreur avant la validation du champ */ old = S.days[f.date] && calc(S.days[f.date]),
    after = c.ok ? stats().bal - (old && old.ok ? old.bal : 0) + c.bal : 0;
  $('#prev').innerHTML = err ? `<span class="neg">${err}</span>` : !c.ok ? `<span class="neu">${f.type === 'rec' ? 'Indiquez l’arrivée et le départ : la pause prévue est déduite automatiquement.' : 'Renseignez les quatre horaires pour calculer la journée.'}</span>` :
    `<div class="between"><span class="lbl">Total travaillé</span><b style="font-size:26px">${fd(c.worked)}</b></div><div class="sep"></div>
    <div class="between"><span class="lbl">Avant la pause</span><b>${fd(c.am)}</b></div><div class="between" style="margin-top:8px"><span class="lbl">Après la pause</span><b>${fd(c.pmn)}</b></div>
    <div class="between" style="margin-top:8px"><span class="lbl">Pause</span><b>${fd(c.pause)}</b></div><div class="between" style="margin-top:8px"><span class="lbl">Ajustement validé</span><b>${fd(c.adj, 1)}</b></div>
    <div class="sep"></div><div class="between"><span class="lbl">${c.rec ? 'Retiré de vos heures à récupérer' : 'Solde'} (objectif ${fd(S.settings.daily)})</span><b class="${bc(c.bal)}" style="font-size:22px">${fd(c.bal, 1)}</b></div>
    ${c.rec ? `<div class="between" style="margin-top:8px"><span class="lbl">À récupérer après</span><b class="${bc(after)}">${fd(after, 1)}</b></div>${after < 0 ? '<p class="set neg">Pas assez d’heures à récupérer pour cette journée.</p>' : ''}` : ''}`;
}
function saveDay() {
  const f = readForm();
  if (!f.date) return toast('Choisissez une date.', 'err');
  if ([f.a, f.bs, f.be, f.e].includes('xx')) return toast('Heure invalide (ex. 9, 930 ou 9h30).', 'err');
  if (!f.a && !f.bs && !f.be && !f.e) return toast('Renseignez au moins une heure.', 'err');
  if (f.type === 'rec' && (!f.a || !f.e)) return toast('Récupération : indiquez l’arrivée et l’heure de départ.', 'err');
  const err = check(f); if (err) return toast(err, 'err');
  S.days[f.date] = { a: f.a, bs: f.bs, be: f.be, e: f.e, adj: f.adj, note: f.note, ...(f.type === 'rec' ? { type: 'rec' } : {}) };
  if (save()) { editDate = null; toast('Journée enregistrée.'); go('home'); }
}

/* Filtres rapides de l'Historique : [clé, libellé, test sur une ligne { k, d, c }] */
const KINDS = [['all', 'Toutes', () => true], ['inc', 'Incomplètes', x => !x.c.ok], ['pos', 'Solde +', x => x.c.ok && x.c.bal > 0], ['neg', 'Solde −', x => x.c.ok && x.c.bal < 0],
  ['rec', 'Récup', x => x.d.type === 'rec'], ['jour', 'Avec journal', x => !!S.journal[x.k]]];
function filtered() {
  let r = stats().rows;
  if (per === 'week') { const w = weekR(); r = r.filter(x => x.k >= w[0] && x.k <= w[1]); } else if (per !== 'all') r = r.filter(x => x.k.startsWith(per));
  const K = KINDS.find(x => x[0] === kind); if (K) r = r.filter(K[2]);
  if (q.trim()) { const s = q.trim().toLowerCase(); r = r.filter(x => x.k.includes(s) || dl(x.k, { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase().includes(s) || dl(x.k, { day: '2-digit', month: '2-digit', year: 'numeric' }).includes(s)); }
  return r.slice().sort((a, b) => (a.k < b.k ? -1 : 1) * (asc ? 1 : -1));
}
function listHtml() {
  const r = filtered(); if (!r.length) return empty('Aucune journée', Object.keys(S.days).length ? 'Aucun résultat pour ce filtre.' : 'Tes journées apparaîtront ici.');
  return lsum(r) + r.map(x => row(x) + (openId === x.k ? detail(x.k) : '')).join('');
}
/* Résumé de la sélection : affiché seulement quand un filtre est actif */
function lsum(r) {
  if (per === 'all' && kind === 'all' && !q.trim()) return '';
  const ok = r.filter(x => x.c.ok), w = ok.reduce((t, x) => t + x.c.worked, 0), b = ok.reduce((t, x) => t + x.c.bal, 0);
  return `<div class="lsum" role="status"><span><b>${plural(r.length, 'journée')}</b>${ok.length < r.length ? ` · ${r.length - ok.length} incomplète${r.length - ok.length > 1 ? 's' : ''}` : ''}</span>${ok.length ? `<span><b>${fd(w)}</b> travaillées · solde <span class="${bc(b)}">${fd(b, 1)}</span></span>` : ''}</div>`;
}
function vList() {
  const months = [...new Set(Object.keys(S.days).map(k => k.slice(0, 7)))].sort().reverse();
  if (per !== 'all' && per !== 'week' && !months.includes(per)) per = 'all'; /* le mois filtré n'existe plus (journées supprimées) */
  const chips = KINDS.map(([k, l]) => `<button class="chip ${kind === k ? 'on' : ''}" data-act="kind" data-k="${k}" aria-pressed="${kind === k}">${l}</button>`).join('');
  return `<div class="filters"><input type="search" id="q" placeholder="Rechercher une date (03/12, décembre…)" value="${esc(q)}" enterkeyhint="search"><button class="btn" data-act="sort" aria-label="Inverser le tri"><i data-lucide="arrow-up-down"></i></button></div>
  <select id="per" style="margin:0 0 12px"><option value="all">Toutes les journées</option><option value="week" ${per === 'week' ? 'selected' : ''}>Cette semaine</option>
  ${months.map(m => `<option value="${m}" ${per === m ? 'selected' : ''}>${dl(m + '-01', { month: 'long', year: 'numeric' })}</option>`).join('')}</select><div class="chips hchips" aria-label="Filtres rapides">${chips}</div><div id="list">${listHtml()}</div>`;
}
function vCal() {
  const y = calM.getFullYear(), m = calM.getMonth(), off = (new Date(y, m, 1).getDay() - S.settings.weekStart + 7) % 7, n = new Date(y, m + 1, 0).getDate(), t = todayISO();
  let cells = ''; for (let i = 0; i < off; i++) cells += '<span></span>';
  for (let i = 1; i <= n; i++) {
    const k = `${y}-${pad(m + 1)}-${pad(i)}`, d = S.days[k], c = d && calc(d), wd = pd(k).getDay();
    const past = k < t && wd > 0 && wd < 6 && (!S.settings.start || k >= S.settings.start) && (!S.settings.end || k <= S.settings.end);
    const dot = c ? (c.ok ? `<i class="${c.bal > 0 ? 'p' : c.bal < 0 ? 'n' : ''}"></i>` : '<i class="m"></i>') : past ? '<i class="m"></i>' : '';
    cells += `<button data-act="calday" data-k="${k}" class="${k === selDay ? 'sel' : ''} ${k === t ? 'today' : ''} ${S.journal[k] ? 'hasj' : ''}">${i}${dot}</button>`;
  }
  const hd = [0, 1, 2, 3, 4, 5, 6].map(i => `<span class="h">${'DLMMJVS'[(S.settings.weekStart + i) % 7]}</span>`).join('');
  const sel = selDay ? (S.days[selDay] ? detail(selDay) : `<div class="detail neu">${dl(selDay)} : aucune donnée.<div class="row"><button class="btn sm" data-act="edit" data-k="${selDay}"><i data-lucide="plus"></i>Saisir cette journée</button><button class="btn sm" data-act="jopen" data-k="${selDay}"><i data-lucide="notebook-pen"></i>Journal</button></div></div>`) : '';
  return `<div class="card"><div class="between" style="margin-bottom:10px"><button class="btn sm ghost" data-act="pm" aria-label="Mois précédent"><i data-lucide="chevron-left"></i></button>
  <b style="text-transform:capitalize">${dl(`${y}-${pad(m + 1)}-01`, { month: 'long', year: 'numeric' })}</b><button class="btn sm ghost" data-act="nm" aria-label="Mois suivant"><i data-lucide="chevron-right"></i></button></div>
  <div class="cal">${hd}${cells}</div><div class="legend"><span class="pos">● Positive</span><span class="neg">● Négative</span><span style="color:var(--ac)">● Équilibrée</span><span>○ Incomplète ou vide</span><span>▔ Journal écrit</span></div></div>${sel}`;
}
function vWeeks() {
  const L = weeksData(), mx = S.settings.weekly;
  return L.length ? L.map(x => { const pc = mx ? Math.round(x.wk * 100 / mx) : 0;
    return `<div class="card" style="margin-bottom:10px"><div class="between"><b>Semaine du ${dl(x.w, { day: 'numeric', month: 'short' })}</b><b class="${bc(x.bal)}">${fd(x.bal, 1)}</b></div><div class="bar"><i style="width:${Math.min(100, pc)}%"></i></div><span class="set">${fd(x.wk)} sur ${fd(mx)} max, ${plural(x.n, 'jour')}, ${pc} %</span></div>`; }).join('')
    : empty('Aucune semaine', 'Une semaine apparaît dès qu’une journée est complète.');
}

/* ───────── Graphiques (SVG, couleurs du thème, info-bulles au survol / au toucher) ───────── */
const CW = 320;
const shortD = k => dl(k, { day: '2-digit', month: '2-digit' });
function barPath(x, base, w, h, r = 4) { r = Math.max(0, Math.min(r, w / 2, h)); return `M${x.toFixed(1)} ${base}V${(base - h + r).toFixed(1)}Q${x.toFixed(1)} ${(base - h).toFixed(1)} ${(x + r).toFixed(1)} ${(base - h).toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${(base - h).toFixed(1)} ${(x + w).toFixed(1)} ${(base - h + r).toFixed(1)}V${base}Z`; }
const chartCard = (title, hint, svg, foot = '') => `<div class="card chart"><div class="between"><b>${title}</b><span class="set" style="margin:0">${hint}</span></div>${svg}${foot}</div>`;
function chartWeeks(ctx) {
  const L = weeksData(ctx).reverse().slice(-12); if (!L.length) return '';
  const goal = ctx.settings.weekly, H = 170, top = 20, base = H - 22, l = 6, r = 6, max = Math.max(goal, ...L.map(w => w.wk)) * 1.1, y = m => base - (base - top) * m / max;
  const step = (CW - l - r) / L.length, bw = Math.min(34, step * .66), every = Math.ceil(L.length / 6);
  const bars = L.map((w, i) => { const x = l + i * step + (step - bw) / 2, h = Math.max(2, base - y(w.wk)), last = i === L.length - 1;
    return `<g class="hit" data-tip="Semaine du ${dl(w.w, { day: 'numeric', month: 'short' })} : ${fdS(w.wk)} (${plural(w.n, 'jour')}, ${Math.round(w.wk * 100 / goal)} %)"><rect class="hz" x="${(l + i * step).toFixed(1)}" y="${top - 14}" width="${step.toFixed(1)}" height="${H - top + 14}"/>
      <path class="bm" d="${barPath(x, base, bw, h)}" style="opacity:${w.wk >= goal ? 1 : .62}"/>${last ? `<text class="dv" x="${(x + bw / 2).toFixed(1)}" y="${(base - h - 5).toFixed(1)}" text-anchor="middle">${fdS(w.wk)}</text>` : ''}
      ${i % every === 0 || last ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${shortD(w.w)}</text>` : ''}</g>`; }).join('');
  return chartCard('Heures par semaine', '┄ objectif ' + fdS(goal), `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Heures travaillées par semaine">
    <line class="ax" x1="${l}" x2="${CW - r}" y1="${base}" y2="${base}"/><line class="goal" x1="${l}" x2="${CW - r}" y1="${y(goal).toFixed(1)}" y2="${y(goal).toFixed(1)}"/>${bars}</svg>`,
    `<p class="set">${L.length > 1 ? 'Les ' + L.length + ' dernières semaines' : 'Cette semaine'}. Barres pleines : objectif atteint.</p>`);
}
function chartBal(ctx) {
  const ok = stats(ctx).ok; if (ok.length < 2) return '';
  let cum = 0; const P = ok.map(r => ({ k: r.k, b: r.c.bal, c: cum += r.c.bal }));
  const H = 170, top = 18, base = H - 22, l = 6, r = 46, lo = Math.min(0, ...P.map(p => p.c)), hi = Math.max(0, ...P.map(p => p.c)), span = Math.max(60, hi - lo) * 1.12, mid = (hi + lo) / 2;
  const y = v => top + (base - top) * (1 - ((v - mid) / span + .5)), x = i => l + i * (CW - l - r) / (P.length - 1), z = y(0).toFixed(1);
  const line = P.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.c).toFixed(1)).join(''), last = P[P.length - 1], sw = (CW - l - r) / (P.length - 1);
  const hits = P.map((p, i) => `<g class="hit" data-tip="${dl(p.k, { weekday: 'short', day: 'numeric', month: 'short' })} : solde cumulé ${fd(p.c, 1)} (jour ${fd(p.b, 1)})"><rect class="hz" x="${(x(i) - sw / 2).toFixed(1)}" y="${top}" width="${Math.max(2, sw).toFixed(1)}" height="${base - top}"/><circle class="hd" cx="${x(i).toFixed(1)}" cy="${y(p.c).toFixed(1)}" r="4.5"/></g>`).join('');
  return chartCard('Évolution du solde', '── ligne du zéro', `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Évolution du solde cumulé"><defs><linearGradient id="gBal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--ac);stop-opacity:.35"/><stop offset="1" style="stop-color:var(--ac);stop-opacity:0"/></linearGradient></defs>
    <path d="${line}L${x(P.length - 1).toFixed(1)} ${z}L${x(0).toFixed(1)} ${z}Z" fill="url(#gBal)"/><line class="ax" x1="${l}" x2="${CW - r}" y1="${z}" y2="${z}"/>
    <path class="ln" d="${line}"/><circle class="end ${bc(last.c)}" cx="${x(P.length - 1).toFixed(1)}" cy="${y(last.c).toFixed(1)}" r="4.5"/>
    <text class="dv" x="${CW - r + 9}" y="${(y(last.c) + 3.5).toFixed(1)}">${fdS(last.c).replace(/^(?!−)/, last.c > 0 ? '+' : '')}</text>
    <text x="${l}" y="${H - 6}">${shortD(P[0].k)}</text><text x="${CW - r}" y="${H - 6}" text-anchor="end">${shortD(last.k)}</text>${hits}</svg>`);
}
function chartLong(ctx) {
  const T = stats(ctx).ok.filter(r => !r.c.rec).sort((a, b) => b.c.worked - a.c.worked || (a.k < b.k ? -1 : 1)).slice(0, 5); if (!T.length) return '';
  const rh = 26, H = T.length * rh + 4, lx = 92, rx = CW - 48, mx = T[0].c.worked;
  const rows = T.map((r, i) => { const w = Math.max(4, (rx - lx) * r.c.worked / mx), yy = 4 + i * rh;
    return `<g class="hit" data-tip="${dl(r.k)} : ${fdS(r.c.worked)} (${ft(r.d.a)} → ${ft(r.d.e)})"><rect class="hz" x="0" y="${yy}" width="${CW}" height="${rh}"/><text x="0" y="${yy + 15}">${dl(r.k, { weekday: 'short', day: 'numeric', month: 'short' })}</text>
      <rect class="bm" x="${lx}" y="${yy + 5}" width="${w.toFixed(1)}" height="12" rx="4"/><text class="dv" x="${(lx + w + 6).toFixed(1)}" y="${yy + 15}">${fdS(r.c.worked)}</text></g>`; }).join('');
  return chartCard('Jours les plus longs', 'top ' + T.length, `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Journées les plus longues">${rows}</svg>`);
}
function chartDow(ctx) {
  const g = {}; stats(ctx).ok.filter(r => !r.c.rec).forEach(r => { const w = pd(r.k).getDay(); (g[w] ??= { s: 0, n: 0 }); g[w].s += r.c.worked; g[w].n++; });
  const order = [0, 1, 2, 3, 4, 5, 6].map(i => (S.settings.weekStart + i) % 7).filter(w => g[w]); if (order.length < 2) return '';
  const names = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'], H = 160, top = 20, base = H - 22, l = 6, r = 6, daily = ctx.settings.daily;
  const avg = w => Math.round(g[w].s / g[w].n), max = Math.max(daily, ...order.map(avg)) * 1.12, y = m => base - (base - top) * m / max, step = (CW - l - r) / order.length, bw = Math.min(36, step * .6);
  const bars = order.map((w, i) => { const x = l + i * step + (step - bw) / 2, h = Math.max(2, base - y(avg(w)));
    return `<g class="hit" data-tip="${names[w]} : ${fdS(avg(w))} en moyenne (${plural(g[w].n, 'jour')})"><rect class="hz" x="${(l + i * step).toFixed(1)}" y="${top - 14}" width="${step.toFixed(1)}" height="${H - top + 14}"/><path class="bm" d="${barPath(x, base, bw, h)}"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${names[w]}</text></g>`; }).join('');
  return chartCard('Moyenne par jour', '┄ objectif ' + fdS(daily), `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Temps moyen par jour de la semaine"><line class="ax" x1="${l}" x2="${CW - r}" y1="${base}" y2="${base}"/>
    <line class="goal" x1="${l}" x2="${CW - r}" y1="${y(daily).toFixed(1)}" y2="${y(daily).toFixed(1)}"/>${bars}</svg>`, '<p class="set">Journées normales, hors récupération.</p>');
}
function chartMood(ctx) {
  const L = Object.values(ctx.journal || {}).filter(j => j.mood); if (L.length < 2) return '';
  const cnt = [1, 2, 3, 4, 5].map(m => L.filter(j => j.mood === m).length), mx = Math.max(...cnt), rh = 26, H = 5 * rh + 4, lx = 108, rx = CW - 40;
  const rows = [5, 4, 3, 2, 1].map((m, i) => { const n = cnt[m - 1], w = n ? Math.max(4, (rx - lx) * n / mx) : 0, yy = 4 + i * rh;
    return `<g class="hit" data-tip="${MOODS[m - 1][1]} : ${plural(n, 'jour')}"><rect class="hz" x="0" y="${yy}" width="${CW}" height="${rh}"/><text x="0" y="${yy + 15}">${MOODS[m - 1][0]} ${MOODS[m - 1][1]}</text>
      ${n ? `<rect class="bm" x="${lx}" y="${yy + 5}" width="${w.toFixed(1)}" height="12" rx="4"/>` : ''}<text class="dv" x="${(lx + w + 6).toFixed(1)}" y="${yy + 15}">${n}</text></g>`; }).join('');
  const avg = L.reduce((t, j) => t + j.mood, 0) / L.length;
  return chartCard('Humeur du journal', 'moyenne ' + MOODS[Math.round(avg) - 1][0], `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Répartition des humeurs">${rows}</svg>`);
}
function vStats() {
  const st = stats(), w = weekR(), mo = todayISO().slice(0, 7), B = a => a.reduce((t, r) => t + r.c.bal, 0), wk = B(st.range(w[0], w[1])), mn = B(st.range(mo + '-01', mo + '-31')), ctx = cur();
  const line = (l, v, s) => `<div class="between" style="padding:9px 0"><span class="lbl">${l}</span><b class="${s ? bc(v) : ''}">${fd(v, s)}</b></div>`;
  const charts = [chartWeeks(ctx), chartBal(ctx), chartLong(ctx), chartDow(ctx), chartMood(ctx)].filter(Boolean).join('');
  return `<div class="card hero"><span class="lbl">Solde global</span><div class="big ${bc(st.bal)}" data-n="${st.bal}" data-s="1">${fd(st.bal, 1)}</div><span class="lbl">Travaillé + ajustements − objectifs</span></div>
  <h2>Graphiques <span class="neu" style="font-weight:500">· touche une barre pour le détail</span></h2>${st.n >= 1 ? `<div class="charts">${charts}</div>` : `<div class="card">${empty('Pas encore de graphiques', 'Ils apparaissent dès ta première journée complète.', 'bar-chart-3')}</div>`}
  <h2>Détail</h2><div class="card">${line('Total travaillé', st.worked)}${line('Total des objectifs', st.goal)}${line('Heures supplémentaires', st.over)}${line('Déjà récupérées', st.rec)}${line('Ajustements validés', st.adj, 1)}<div class="sep" style="margin:4px 0"></div>${line('Solde de la semaine', wk, 1)}${line('Solde du mois', mn, 1)}</div>
  <p class="set" style="margin-top:12px">Une pause raccourcie n’est jamais comptée comme heure supplémentaire.</p>`;
}
function vHist() {
  const tabs = [['list', 'Journées'], ['cal', 'Calendrier'], ['weeks', 'Semaines'], ['stats', 'Stats']].map(([k, l]) => `<button data-act="seg" data-k="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('');
  return `<div class="page"><h1>Historique</h1><div class="seg">${tabs}</div>${sub === 'list' ? vList() : sub === 'cal' ? vCal() : sub === 'weeks' ? vWeeks() : vStats()}</div>`;
}

/* ───────── Journal de bord ───────── */
let jT = null;
function writeJ(patch, date = jDate) {
  const e = { mood: 0, tasks: '', learn: '', note: '', ...(S.journal[date] || {}), ...patch };
  ['tasks', 'learn', 'note'].forEach(f => e[f] = String(e[f]).slice(0, 5000));
  if (!e.mood && !e.tasks.trim() && !e.learn.trim() && !e.note.trim()) delete S.journal[date]; else S.journal[date] = e;
  save();
  const l = $('#jlist'); if (l) { l.innerHTML = jListHtml(); const s = $('#jsum'); if (s) s.innerHTML = jSumHtml(); const st = $('#jstate'); if (st) st.textContent = 'Enregistré automatiquement ✓'; if (window.lucide) lucide.createIcons(); }
}
function flushJournal() {
  if (!jT) return; clearTimeout(jT); jT = null; const t = $('#j-tasks'); if (!t) return;
  writeJ({ tasks: t.value, learn: $('#j-learn').value, note: $('#j-note').value }, t.dataset.k);
}
function jListHtml() {
  let L = Object.keys(S.journal).sort().reverse();
  if (jq.trim()) { const s = jq.trim().toLowerCase(); L = L.filter(k => { const j = S.journal[k]; return (j.tasks + ' ' + j.learn + ' ' + j.note).toLowerCase().includes(s) || dl(k, { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase().includes(s) || k.includes(s); }); }
  if (!L.length) return `<div class="card">${empty(Object.keys(S.journal).length ? 'Aucun résultat' : 'Journal vide', Object.keys(S.journal).length ? 'Essaie un autre mot.' : 'Ta première entrée apparaîtra ici.', 'notebook-pen')}</div>`;
  return L.map(k => { const j = S.journal[k]; return `<button class="jitem ${k === jDate ? 'on' : ''}" data-act="jopen" data-k="${k}"><span class="between"><b>${dl(k, { weekday: 'short', day: 'numeric', month: 'short', year: k.slice(0, 4) === todayISO().slice(0, 4) ? undefined : 'numeric' })}</b><span class="jm">${moodE(j.mood)}</span></span><span class="m">${esc(excerpt(j.tasks || j.learn || j.note || 'Humeur seulement.', 140))}</span></button>`; }).join('');
}
function jSumHtml() {
  const L = Object.values(S.journal), md = L.filter(j => j.mood), avg = md.length ? md.reduce((t, j) => t + j.mood, 0) / md.length : 0;
  return `<div class="between"><span><b style="font-size:22px">${L.length}</b> <span class="neu">${L.length > 1 ? 'entrées' : 'entrée'}</span></span>${avg ? `<span class="badge">Humeur moyenne ${MOODS[Math.round(avg) - 1][0]}</span>` : ''}</div>`;
}
function vJournal() {
  const k = jDate, j = S.journal[k] || { mood: 0, tasks: '', learn: '', note: '' }, d = S.days[k], c = d && calc(d);
  return `<div class="page"><h1>Journal</h1><p class="sub">Une note par jour : ce que tu as fait, appris et ressenti. La matière idéale pour ton rapport de stage.</p>
  <div class="cols"><div class="col"><div class="card jedit">
    <div class="jnav"><button class="btn sm ghost" data-act="jprev" aria-label="Jour précédent"><i data-lucide="chevron-left"></i></button><input type="date" id="j-date" value="${k}" aria-label="Date de l’entrée"><button class="btn sm ghost" data-act="jnext" aria-label="Jour suivant"><i data-lucide="chevron-right"></i></button></div>
    <p class="set jday">${dl(k)}${k === todayISO() ? ' · aujourd’hui' : ''}${c && c.ok ? ` · ${fd(c.worked)} travaillées (${ft(d.a)} → ${ft(d.e)})` : d ? ' · journée incomplète' : ''}</p>
    <div class="lbl" style="margin-top:12px">Humeur de la journée</div><div class="moods">${MOODS.map(([e, l], i) => `<button class="mood ${j.mood === i + 1 ? 'on' : ''}" data-act="mood" data-k="${i + 1}" aria-pressed="${j.mood === i + 1}"><span>${e}</span>${l}</button>`).join('')}</div>
    <label class="f">Tâches réalisées<textarea id="j-tasks" data-k="${k}" rows="4" maxlength="5000" placeholder="Ex. : mise à jour du site, réunion d’équipe, tests de l’appli…">${esc(j.tasks)}</textarea></label>
    <label class="f">Ce que j’ai appris<textarea id="j-learn" rows="3" maxlength="5000" placeholder="Un outil, une méthode, un conseil de ton tuteur…">${esc(j.learn)}</textarea></label>
    <label class="f">Remarques <span class="neu">(facultatif)</span><textarea id="j-note" rows="2" maxlength="5000" placeholder="Difficultés, questions à poser, idées…">${esc(j.note)}</textarea></label>
    <div class="between"><span class="set" id="jstate" style="margin:0">${S.journal[k] ? 'Enregistré automatiquement ✓' : 'Enregistrement automatique pendant que tu écris'}</span>${S.journal[k] ? `<button class="btn sm ghost" data-act="jdel" aria-label="Supprimer l’entrée"><i data-lucide="trash-2"></i></button>` : ''}</div>
  </div></div><div class="col">
    <h2 class="first">Exporter pour ton rapport</h2><div class="card"><div id="jsum">${jSumHtml()}</div>
      <div class="row" style="margin-top:12px"><button class="btn sm main" data-act="jx" data-k="pdf"><i data-lucide="file-text"></i>PDF</button><button class="btn sm" data-act="jx" data-k="txt"><i data-lucide="download"></i>Texte</button></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-act="jx" data-k="md"><i data-lucide="download"></i>Markdown</button><button class="btn sm" data-act="jx" data-k="copy"><i data-lucide="copy"></i>Copier</button></div>
      <p class="set" style="margin-top:10px">Chaque entrée reprend la date, l’humeur, les heures du jour et tes notes.</p></div>
    <h2>Toutes les entrées</h2><input type="search" id="jq" placeholder="Rechercher un mot, une date…" value="${esc(jq)}" style="margin:0 0 10px"><div id="jlist">${jListHtml()}</div>
  </div></div></div>`;
}
function journalEntries(ctx) { return Object.keys(ctx.journal || {}).sort().map(k => ({ k, j: ctx.journal[k], d: ctx.days[k], c: ctx.days[k] && calc(ctx.days[k], ctx.settings) })); }
const period = s => (s.start ? 'du ' + dl(s.start, { day: 'numeric', month: 'long', year: 'numeric' }) : '') + (s.end ? ' au ' + dl(s.end, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
function journalText(ctx, md) {
  const s = ctx.settings, L = journalEntries(ctx), H = md ? '# ' : '', h = md ? '## ' : '', b = t => md ? '**' + t + '**' : t;
  const head = [H + 'Journal de bord' + (s.company ? ' — ' + s.company : ''), [s.tutor ? 'Tuteur : ' + s.tutor : '', period(s) ? 'Stage ' + period(s) : ''].filter(Boolean).join(' · '), md ? '' : '='.repeat(40), ''];
  const body = L.map(({ k, j, c }) => {
    const t = dl(k, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), meta = [j.mood ? 'Humeur : ' + MOODS[j.mood - 1][0] + ' ' + MOODS[j.mood - 1][1] : '', c && c.ok ? 'Temps travaillé : ' + fd(c.worked) : ''].filter(Boolean).join(' · ');
    return [h + t.charAt(0).toUpperCase() + t.slice(1), meta, '', ...(j.tasks.trim() ? [b('Tâches réalisées :'), j.tasks.trim(), ''] : []), ...(j.learn.trim() ? [b('Ce que j’ai appris :'), j.learn.trim(), ''] : []), ...(j.note.trim() ? [b('Remarques :'), j.note.trim(), ''] : []), md ? '' : '-'.repeat(40)].join('\n');
  });
  return head.join('\n') + '\n' + body.join('\n\n') + '\n';
}
const slug = s => (s || 'stage').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stage';
function exportJournal(fmt, ctx = cur()) {
  flushJournal(); const L = journalEntries(ctx); if (!L.length) return toast('Le journal est vide pour l’instant.', 'err');
  const s = ctx.settings, name = 'journal-de-bord-' + slug(s.company) + '-' + todayISO();
  if (fmt === 'txt') { download(name + '.txt', '﻿' + journalText(ctx, false), 'text/plain;charset=utf-8'); return toast('Journal exporté en texte.'); }
  if (fmt === 'md') { download(name + '.md', journalText(ctx, true), 'text/markdown;charset=utf-8'); return toast('Journal exporté en Markdown.'); }
  if (fmt === 'copy') { const t = journalText(ctx, false); return (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Journal copié : colle-le dans ton rapport.'), () => toast('Copie impossible ici : utilise l’export Texte.', 'err')); }
  const md = L.filter(x => x.j.mood), worked = L.reduce((t, x) => t + (x.c && x.c.ok ? x.c.worked : 0), 0), P = t => esc(t.trim()).replace(/\n/g, '<br>');
  $('#report').innerHTML = `<h1>Journal de bord</h1><p>${esc(s.company)}${s.tutor ? ', tuteur : ' + esc(s.tutor) : ''}${period(s) ? ', ' + period(s) : ''}</p>
  <p><b>Entrées :</b> ${L.length} &nbsp; <b>Temps travaillé ces jours-là :</b> ${fd(worked)}${md.length ? ` &nbsp; <b>Humeur moyenne :</b> ${MOODS[Math.round(md.reduce((t, x) => t + x.j.mood, 0) / md.length) - 1][1]}` : ''}</p>
  ${L.map(({ k, j, d, c }) => `<div class="je"><h4 style="text-transform:capitalize">${dl(k, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ${j.mood ? MOODS[j.mood - 1][0] : ''}</h4>
  <div class="jm">${c && c.ok ? `${ft(d.a)} → ${ft(d.e)}, ${fd(c.worked)} travaillées` : ''}${j.mood ? (c && c.ok ? ' · ' : '') + 'Humeur : ' + MOODS[j.mood - 1][1] : ''}</div>
  ${j.tasks.trim() ? `<h5>Tâches réalisées</h5><p>${P(j.tasks)}</p>` : ''}${j.learn.trim() ? `<h5>Ce que j’ai appris</h5><p>${P(j.learn)}</p>` : ''}${j.note.trim() ? `<h5>Remarques</h5><p>${P(j.note)}</p>` : ''}</div>`).join('')}`;
  setTimeout(() => window.print(), 150);
}

/* ───────── Assistant de stage, plusieurs stages ───────── */
function vWizard() {
  const nw = wizMode === 'new', s = S.settings, p = s.sched, W = (id, l, v, t = 'text', x = '') => `<label class="f">${l}<input type="${t}" id="w-${id}" value="${esc(v)}" ${x}></label>`;
  const first = !s.stageSet;
  return `<div class="page"><h1>${first ? 'Créer un stage' : nw ? 'Nouveau stage' : 'Modifier le stage'}</h1><p class="sub">${first ? 'Bienvenue ! Configure ton stage, tout reste modifiable ensuite.' : nw ? 'Le stage actuel sera archivé dans « Mes stages » avec ses journées et son journal : rien n’est perdu.' : 'Tes journées déjà saisies sont conservées.'}</p>
  <div class="card">${W('company', 'Entreprise', nw ? '' : s.company, 'text', 'maxlength="120"')}${W('tutor', 'Tuteur de stage', nw ? '' : s.tutor, 'text', 'maxlength="120"')}<div class="two">${W('start', 'Début du stage', nw ? '' : s.start, 'date')}${W('end', 'Fin du stage', nw ? '' : s.end, 'date')}</div></div>
  <h2>Horaires de la convention</h2><div class="card"><div class="two">${W('a', 'Arrivée', p.a)}${W('bs', 'Début de pause', p.bs)}${W('be', 'Fin de pause', p.be)}${W('e', 'Départ', p.e)}</div>
  <div class="two">${W('daily', 'Heures par jour', fdIn(s.daily))}${W('weekly', 'Heures par semaine (max)', fdIn(s.weekly))}</div></div>
  <div class="row" style="margin-top:14px"><button class="btn main" data-act="wiz"><i data-lucide="rocket"></i>${first ? 'Créer mon stage' : nw ? 'Archiver et démarrer' : 'Enregistrer le stage'}</button>${first ? '' : `<button class="btn" data-go="${nw ? 'stages' : 'settings'}">Annuler</button>`}</div></div>`;
}
const hasContent = ctx => Object.keys(ctx.days).length || Object.keys(ctx.journal || {}).length || ctx.settings.company;
function archiveCurrent() {
  const c = cur(); let done = false;
  if (S.settings.stageSet && hasContent(c)) { const st = {}; STAGE_KEYS.forEach(k => st[k] = JSON.parse(JSON.stringify(S.settings[k]))); S.archives.unshift({ id: rid(), archivedAt: todayISO(), settings: st, days: S.days, journal: S.journal }); done = true; }
  S.days = {}; S.journal = {}; Object.assign(S.settings, { company: '', tutor: '', start: '', end: '', stageSet: false });
  openId = selDay = editDate = null; per = kind = 'all'; jDate = todayISO(); return done;
}
function stageSummary(ctx) {
  const st = stats(ctx), s = ctx.settings, jn = Object.keys(ctx.journal || {}).length;
  return `<div class="smeta"><div><div class="lbl">Journées</div><b>${st.n}</b></div><div><div class="lbl">Travaillé</div><b>${fdS(st.worked)}</b></div><div><div class="lbl">Solde</div><b class="${bc(st.bal)}">${fd(st.bal, 1)}</b></div><div><div class="lbl">Journal</div><b>${jn}</b></div></div>
  ${period(s) ? `<span class="set">Stage ${period(s)}${s.tutor ? ' · ' + esc(s.tutor) : ''}</span>` : ''}`;
}
function vStages() {
  const A = S.archives;
  return `<div class="page"><h1>Mes stages</h1><p class="sub">Archive un stage terminé et démarre le suivant : l’historique, le journal et les exports restent disponibles.</p>
  <h2>Stage en cours</h2><div class="card stage"><div class="between"><b class="sname"><i data-lucide="briefcase"></i>${esc(S.settings.company) || 'Stage sans nom'}</b><span class="badge pos">En cours</span></div>${stageSummary(cur())}
  <div class="row" style="margin-top:12px"><button class="btn sm" data-act="wizedit"><i data-lucide="pencil"></i>Modifier</button><button class="btn sm main" data-act="newstage"><i data-lucide="archive"></i>Archiver et démarrer un nouveau</button></div></div>
  <h2>Stages archivés (${A.length})</h2>${A.length ? A.map(a => `<div class="card stage" style="margin-bottom:10px"><div class="between"><b class="sname"><i data-lucide="archive"></i>${esc(a.settings.company) || 'Stage sans nom'}</b><span class="badge neu">Archivé le ${dl(a.archivedAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>${stageSummary(a)}
    <div class="row" style="margin-top:12px"><button class="btn sm" data-act="axpdf" data-k="${a.id}"><i data-lucide="file-text"></i>Rapport PDF</button><button class="btn sm" data-act="axjournal" data-k="${a.id}"><i data-lucide="notebook-pen"></i>Journal PDF</button><button class="btn sm" data-act="axcsv" data-k="${a.id}"><i data-lucide="file-spreadsheet"></i>CSV</button></div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-act="resume" data-k="${a.id}"><i data-lucide="rotate-ccw"></i>Reprendre ce stage</button><button class="btn sm danger" data-act="delstage" data-k="${a.id}"><i data-lucide="trash-2"></i>Supprimer</button></div></div>`).join('')
    : `<div class="card">${empty('Aucun stage archivé', 'Quand ton stage sera fini, archive-le ici pour en commencer un autre.', 'archive')}</div>`}</div>`;
}
async function resumeStage(id) {
  const i = S.archives.findIndex(a => a.id === id); if (i < 0) return; const a = S.archives[i];
  if (!(await ask(`Reprendre « ${a.settings.company || 'Stage sans nom'} » comme stage en cours ? Le stage actuel sera archivé (rien n’est perdu).`, 'Reprendre', false))) return;
  S.archives.splice(i, 1); archiveCurrent(); Object.assign(S.settings, a.settings, { stageSet: true }); S.days = a.days; S.journal = a.journal || {};
  wizMode = 'edit'; save(); toast('Stage repris.'); go('home');
}

/* ───────── Succès ───────── */
function vAch() {
  const L = achList(), n = L.filter(a => a.done).length, sk = streaks();
  return `<div class="page"><h1>Succès</h1><p class="sub">${n} sur ${L.length} débloqués. Les succès 🎁 débloquent des décors et des effets dans la boutique.</p>
  <div class="card hero"><div class="between"><span class="lbl">Série en cours</span><span class="badge">Record : ${plural(sk.best, 'jour')}</span></div><div class="sk big2"><span class="fl ${sk.cur ? '' : 'off'}">🔥</span><b>${sk.cur}</b><span>${sk.cur > 1 ? 'jours' : 'jour'} d’affilée<br><small>Les week-ends ne cassent pas la série.</small></span></div>
  <div class="bar"><i style="width:${Math.round(n * 100 / L.length)}%"></i></div><span class="set">${n}/${L.length} succès</span></div>
  <div class="achs">${L.map(a => `<div class="ach ${a.done ? 'on' : 'off'}"><span class="ae">${a.e}</span><b>${a.n}</b><small>${a.d}</small>
    ${a.done ? `<span class="set">${S.ach[a.id] ? 'Débloqué le ' + dl(S.ach[a.id], { day: 'numeric', month: 'short' }) : 'Débloqué'}</span>` : `<div class="bar sm"><i style="width:${Math.round(a.p * 100)}%"></i></div><span class="set">${progTxt(a)}</span>`}
    ${a.rw ? `<button class="rw" data-act="${a.done ? 'userw' : 'go'}" data-k="${a.done ? a.id : 'shop'}">🎁 ${rewardName(a.rw)}${a.done ? ' · Utiliser' : ''}</button>` : ''}</div>`).join('')}</div>
  <h2>Code secret</h2><div class="card code"><input type="text" id="code" placeholder="Entre un code" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Code secret"><button class="btn sm main" data-act="code">Valider</button></div></div>`;
}

/* ───────── Boutique ───────── */
const OPTS = (k, opts, curv) => `<div class="seg mini" role="group">${opts.map(([v, l, st]) => `<button data-act="pref" data-k="${k}:${v}" class="${String(curv) === String(v) ? 'on' : ''}" ${st ? `style="${st}"` : ''}>${l}</button>`).join('')}</div>`;
const pvStyle = t => `--tb:${t.bg};--ta:${t.ac};--tg:${t.g2};--tf:${t.light ? '#1b1830' : '#ffffff'};--tc:${t.light ? 'rgba(255,255,255,.78)' : 'rgba(255,255,255,.1)'}`;
const pv = (t, cls = '') => `<span class="pv ${cls}" style="${pvStyle(t)}" aria-hidden="true"><i class="c"></i><i class="b"></i><i class="n"></i></span>`;
function themeCard(id, t, s) {
  const tags = [t.light ? '☀️ Clair' : '🌙 Sombre'];
  if (id === 'noel') tags.push('🎄 Décor animé'); else if (t.decor) tags.push(DECORS[t.decor][1] + ' Décor' + (unlocked('decor', t.decor) ? '' : ' 🔒'));
  if (t.fx) tags.push(FX[t.fx][1] + ' ' + FX[t.fx][0] + (unlocked('fx', t.fx) ? '' : ' 🔒'));
  if (t.ex) tags.push('⭐ Exclusif');
  return `<button class="theme ${s.theme === id ? 'on' : ''}" data-act="theme" data-k="${id}" aria-pressed="${s.theme === id}">${pv(t)}
  <b>${t.e} ${t.n}</b><span class="td">${t.d}</span><span class="tags">${tags.map(x => `<span class="tag">${x}</span>`).join('')}</span>${s.theme === id ? '<em>✓ Appliqué</em>' : ''}</button>`;
}
function optCard(kind, id, [name, e, desc], on, extra = '') {
  const a = lockOf(kind, id), lk = a && !S.ach[a.id], L = lk ? achList().find(x => x.id === a.id) : null;
  return `<button class="opt ${on ? 'on' : ''} ${lk ? 'lock' : ''}" data-act="${kind}" data-k="${id}" ${extra}><span class="oe">${e}</span><b>${name}</b><small>${lk ? `🔒 Succès « ${a.n} » : ${a.d.toLowerCase().replace(/\.$/, '')}` : desc}</small>
  ${lk ? `<span class="bar sm"><i style="width:${Math.round(L.p * 100)}%"></i></span><small>${progTxt(L)}</small>` : ''}${on ? '<em>✓</em>' : ''}</button>`;
}
function vShop() {
  const s = S.settings, t = THEMES[s.theme] || THEMES.dark, dc = decorOf(), fxv = fxOf(), noel = s.theme === 'noel', td = t.decor;
  const chips = [['all', 'Tous'], ...CATS.map(c => [c[0], c[1]])].map(([k, l]) => `<button class="chip ${shopCat === k ? 'on' : ''}" data-act="cat" data-k="${k}">${l}</button>`).join('');
  const groups = CATS.filter(c => shopCat === 'all' || shopCat === c[0]).map(([id, n, d]) => `<h2>${n}</h2><p class="set gdesc">${d}</p><div class="shop">${Object.entries(THEMES).filter(([, x]) => x.cat === id).map(([k, x]) => themeCard(k, x, s)).join('')}</div>`).join('');
  const autoDesc = noel ? 'Noël garde son propre décor' : td ? 'Ici : ' + DECORS[td][0] + (unlocked('decor', td) ? '' : ' (🔒)') : 'Ce thème n’a pas de décor';
  const decorOpts = optCard('decor', 'auto', ['Selon le thème', '🪄', autoDesc], s.decor === 'auto') + optCard('decor', 'none', ['Aucun', '⭕', 'Pas de paysage'], s.decor === 'none')
    + Object.keys(DECORS).map(k => optCard('decor', k, DECORS[k], s.decor === k)).join('');
  const fxOpts = Object.keys(FX).map(k => optCard('fx', k, FX[k], fxv === k)).join('');
  const accents = [...new Set([t.ac, '#8B5CF6', '#3B82F6', '#06b6d4', '#10B981', '#F59E0B', '#EC4899', '#EF4444'].map(c => c.toLowerCase()))];
  return `<div class="page"><h1>Boutique</h1><p class="sub">Tout est gratuit. Touche un thème pour l’appliquer : tu pourras annuler juste après.</p>
  <div class="card now">${pv(t, 'big')}<div class="nowi"><span class="lbl">Ton style actuel</span><b class="nm">${t.e} ${t.n}</b><span class="set">${t.d}</span>
    <span class="tags"><span class="tag">🏞️ Décor : ${noel ? 'Noël' : dc ? DECORS[dc][0] : 'aucun'}</span><span class="tag">${FX[fxv][1]} Effet : ${FX[fxv][0]}</span></span></div></div>
  <div class="howto"><div><b>1</b><span><strong>Thème</strong> les couleurs de l’appli</span></div><div><b>2</b><span><strong>Décor</strong> un paysage animé en bas</span></div><div><b>3</b><span><strong>Effet</strong> des particules en fond</span></div></div>
  <h2 class="step"><span>1</span>Thèmes</h2><div class="chips" role="tablist">${chips}</div>${groups}
  <h2 class="step" id="decors"><span>2</span>Décors animés</h2><p class="set gdesc">Un paysage en bas de l’écran et une carte illustrée sur l’accueil. Certains se débloquent avec les succès.</p>
  ${noel ? '<p class="set gdesc">🎄 Le thème Noël a son propre décor : choisis un autre thème pour utiliser ceux-ci.</p>' : ''}<div class="opts ${noel ? 'dim' : ''}">${decorOpts}</div>
  <h2 class="step"><span>3</span>Effets de fond</h2><p class="set gdesc">Des particules légères derrière les cartes. Elles s’arrêtent si les animations sont réduites.</p><div class="opts">${fxOpts}</div>
  <h2>Personnaliser</h2><div class="card">
    <div class="lbl">Couleur d’accent</div><div class="sw">${accents.map(c => `<button class="dot ${s.accent.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-act="accent" data-k="${c}" aria-label="Accent ${c}${c === t.ac.toLowerCase() ? ' (couleur du thème)' : ''}"></button>`).join('')}<input type="color" data-set="accent" value="${s.accent}" aria-label="Couleur personnalisée"></div>
    <div class="lbl">Arrondi des cartes</div>${OPTS('radius', [['s', 'Discret'], ['m', 'Standard'], ['l', 'Très arrondi']], s.radius)}
    <div class="lbl">Police</div>${OPTS('font', Object.entries({ sans: 'Moderne', round: 'Arrondie', serif: 'Élégante', mono: 'Technique' }).map(([k, l]) => [k, l, 'font-family:' + FONTS[k].replace(/"/g, "'")]), s.font)}
    <div class="lbl">Animations</div>${OPTS('anim', [['1', 'Activées'], ['0', 'Réduites']], s.anim ? 1 : 0)}
    <button class="btn sm ghost full" data-act="themereset" style="margin-top:4px"><i data-lucide="rotate-ccw"></i>Revenir aux réglages du thème</button></div></div>`;
}
function vSet() {
  const s = S.settings, I = (k, l, t, v, x = '') => `<label class="f">${l}<input type="${t}" data-set="${k}" value="${esc(v)}" ${x}></label>`;
  const O = (k, l, opts, curv) => `<label class="f">${l}<select data-set="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(curv) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  return `<div class="page"><h1>Réglages</h1><p class="sub">Tout est enregistré automatiquement.</p>
  <div class="tiles"><button class="tile" data-go="shop"><i data-lucide="palette"></i><b>Boutique</b><small>Thèmes, décors, effets</small></button><button class="tile" data-go="stages"><i data-lucide="briefcase"></i><b>Mes stages</b><small>${S.archives.length ? plural(S.archives.length, 'archive') : 'Nouveau, archives'}</small></button><button class="tile" data-go="ach"><i data-lucide="trophy"></i><b>Succès</b><small>${achList().filter(a => a.done).length}/${ACH.length} débloqués</small></button></div>
  <h2>Stage en cours</h2><div class="card">${I('company', 'Entreprise', 'text', s.company, 'maxlength="120"')}${I('tutor', 'Tuteur de stage', 'text', s.tutor, 'maxlength="120"')}
  <div class="two">${I('start', 'Début du stage', 'date', s.start)}${I('end', 'Fin du stage', 'date', s.end)}</div>
  <div class="two">${I('sched.a', 'Arrivée', 'text', s.sched.a)}${I('sched.bs', 'Début de pause', 'text', s.sched.bs)}${I('sched.be', 'Fin de pause', 'text', s.sched.be)}${I('sched.e', 'Départ', 'text', s.sched.e)}</div>
  <div class="two">${I('daily', 'Objectif journalier (HH:MM)', 'text', fdIn(s.daily), 'placeholder="07:00"')}${I('weekly', 'Objectif hebdo (HH:MM)', 'text', fdIn(s.weekly), 'placeholder="35:00"')}</div></div>
  <h2>Code secret</h2><div class="card code"><input type="text" id="code" placeholder="Entre un code (ex. win)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Code secret"><button class="btn sm main" data-act="code">Valider</button></div>
  <h2>Préférences</h2><div class="card"><div class="two">${O('weekStart', 'Premier jour de la semaine', [[1, 'Lundi'], [0, 'Dimanche'], [6, 'Samedi']], s.weekStart)}${O('h24', 'Format d’heure', [['1', '24 h'], ['0', '12 h']], s.h24 ? 1 : 0)}</div>
  <div class="two">${O('haptic', 'Retours haptiques', [['1', 'Activés'], ['0', 'Désactivés']], s.haptic ? 1 : 0)}${O('anim', 'Animations', [['1', 'Activées'], ['0', 'Réduites']], s.anim ? 1 : 0)}</div></div>
  <h2>Données</h2><div class="card"><div class="row"><button class="btn main" data-act="pdf"><i data-lucide="file-text"></i>Rapport d’heures PDF</button><button class="btn" data-act="jx" data-k="pdf"><i data-lucide="notebook-pen"></i>Journal PDF</button></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="csv"><i data-lucide="file-spreadsheet"></i>Export CSV</button><button class="btn" data-act="json"><i data-lucide="download"></i>Sauvegarde JSON</button></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="imp"><i data-lucide="upload"></i>Restaurer un JSON</button><button class="btn danger" data-act="reset"><i data-lucide="trash-2"></i>Tout effacer</button></div>
  <p class="set" style="margin-top:12px">Dernière sauvegarde JSON : <b class="${backupAge() === null || backupAge() >= 14 ? 'neg' : 'pos'}">${backupLbl()}</b><span id="persist"></span></p>
  <p class="set" style="margin-top:6px">Les données restent sur cet appareil. La sauvegarde JSON contient tout : stages archivés, journal et succès. Pensez à l’exporter régulièrement.</p></div></div>`;
}

/* ───────── Application du thème ───────── */
const fxOf = () => FX[S.settings.fx] && unlocked('fx', S.settings.fx) ? S.settings.fx : 'none';
function decorOf() {
  const s = S.settings; if (s.theme === 'noel') return null;
  const d = s.decor === 'auto' ? (THEMES[s.theme] || {}).decor : s.decor;
  return d && DECORS[d] && unlocked('decor', d) ? d : null;
}
/* Le décor (decor.js / decor.css) n'est chargé que lorsqu'un décor est affiché */
let decorP = null;
function needDecor() {
  if (window.Decor) return Promise.resolve();
  return decorP ||= new Promise((res, rej) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'decor.css'; document.head.append(l);
    const sc = document.createElement('script'); sc.src = 'decor.js'; sc.onload = res; sc.onerror = () => { decorP = null; rej(); }; document.head.append(sc);
  });
}
function fillBanner() { const b = $('#dbanner'), dc = decorOf(); if (b && window.Decor) b.innerHTML = dc ? Decor.banner(dc, bannerInfo()) : ''; }
function applyTheme() {
  const s = S.settings, t = THEMES[s.theme] || THEMES.dark, r = document.documentElement, v = (k, x) => r.style.setProperty(k, x);
  r.dataset.theme = t.light ? 'light' : 'dark'; r.dataset.th = THEMES[s.theme] ? s.theme : 'dark'; r.dataset.anim = s.anim ? '1' : '0'; v('--bg', t.bg); v('--ac', s.accent); v('--g2', t.g2);
  v('--rad', { s: '14px', m: '26px', l: '36px' }[s.radius] || '26px'); v('--font', FONTS[s.font] || FONTS.sans);
  document.querySelector('meta[name=theme-color]').content = t.bg; fx(fxOf()); if (window.Noel) Noel.sync(s.theme === 'noel');
  const dc = decorOf();
  if (dc) needDecor().then(() => { if (decorOf() === dc) { Decor.sync(dc); fillBanner(); } }).catch(() => { });
  else if (window.Decor) { Decor.sync(null); fillBanner(); }
}
function setTheme(k) {
  const t = THEMES[k]; if (!t) return; const s = S.settings, prev = { theme: s.theme, accent: s.accent, fx: s.fx, decor: s.decor };
  Object.assign(s, { theme: k, accent: t.ac, fx: t.fx || 'none', decor: 'auto' }); if (!S.tried.includes(k)) S.tried.push(k);
  save(true); applyTheme(); render();
  const locked = [t.fx && !unlocked('fx', t.fx) ? 'l’effet ' + FX[t.fx][0] : '', t.decor && !unlocked('decor', t.decor) && k !== 'noel' ? 'le décor ' + DECORS[t.decor][0] : ''].filter(Boolean);
  toast(t.e + ' ' + t.n + ' appliqué' + (locked.length ? ' (' + locked.join(' et ') + ' à débloquer)' : ''), '', prev.theme !== k ? { label: 'Annuler', fn: () => { Object.assign(S.settings, prev); save(true); applyTheme(); render(); } } : null);
}

/* ───────── Effets de fond (canvas) ─────────
   neige à plusieurs profondeurs, étoiles filantes, pétales, feuilles, pluie, brume, lucioles, bulles, cendres, confettis */
let fxT, fxKind = null; const spr = {};
function sprite(rgb) { /* petite particule douce, dessinée une seule fois puis recopiée (léger pour le téléphone) */
  if (spr[rgb]) return spr[rgb]; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.4, `rgba(${rgb},.8)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return spr[rgb] = c;
}
function fx(kind) {
  const c = $('#fx'), x = c.getContext('2d'); cancelAnimationFrame(fxT); fxKind = kind; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
  if (!kind || kind === 'none' || !S.settings.anim || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = c.clientWidth || innerWidth, H = c.clientHeight || innerHeight;
  c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const lt = (THEMES[S.settings.theme] || {}).light, R = Math.random;
  const N0 = { stars: 80, snow: 95, rain: 110, fog: 8, fireflies: 34, bubbles: 28, embers: 60, confetti: 70, leaves: 34 }[kind] || 55, N = Math.round(N0 * (W < 700 ? .45 : 1)); /* moins de particules sur téléphone */
  const flake = sprite(lt ? '120,140,200' : '255,255,255'), gold = sprite('255,214,120'), ash = sprite(lt ? '120,110,110' : '190,185,195'), ember = sprite('255,140,60'), fogS = sprite(lt ? '255,255,255' : '200,185,230');
  const CONF = ['#f472b6', '#facc15', '#34d399', '#60a5fa', '#a78bfa', '#fb923c'], LEAF = ['#c2410c', '#ea580c', '#b45309', '#d97706', '#92400e', '#a16207'];
  const P = Array.from({ length: N }, (_, i) => ({ x: R() * W, y: R() * H, z: .25 + R() * .75, s: R() * 6.3, r: R() * 3 + 1, vx: R() - .5, vy: R() - .5, c: i, up: R() < .3 }));
  let last = 0, shoot = null, nextShoot = 3000 + R() * 5000;
  const wrapY = p => { if (p.y > H + 20) { p.y = -20; p.x = R() * W; } }, wrapX = p => { if (p.x > W + 20) p.x = -20; if (p.x < -20) p.x = W + 20; };
  const loop = t => {
    const dt = Math.min(40, t - last || 16) / 16.67; last = t; x.clearRect(0, 0, W, H);
    const wind = Math.sin(t / 4500) * .5 + .15;
    for (const p of P) {
      p.s += .02 * dt;
      switch (kind) {
        case 'stars': x.globalAlpha = (.25 + .75 * Math.abs(Math.sin(p.s * .6 + p.r))) * p.z; x.fillStyle = lt ? '#6d5bd0' : '#fff'; x.beginPath(); x.arc(p.x, p.y, p.r * .5 * p.z + .3, 0, 7); x.fill(); break;
        case 'snow': { p.y += (.35 + p.z * 1.5) * dt; p.x += (Math.sin(p.s) * .35 + wind) * p.z * dt * 1.4; const sz = 5 + p.z * 15; x.globalAlpha = .3 + p.z * .6; x.drawImage(flake, p.x - sz / 2, p.y - sz / 2, sz, sz); wrapY(p); wrapX(p); break; }
        case 'petals': p.y += .9 * p.z * dt + .3; p.x += (Math.sin(p.s) * 1.1 + wind * 1.5) * dt; wrapY(p); wrapX(p);
          x.globalAlpha = .55 + .35 * p.z; x.fillStyle = p.r > 2.2 ? '#f9a8d4' : '#f472b6'; x.beginPath(); x.ellipse(p.x, p.y, p.r * 2.4 * p.z + 1, p.r * 1.2 * p.z + .6, p.s, 0, 7); x.fill(); break;
        case 'leaves': { p.y += (.5 + p.z * .9) * dt; p.x += (Math.sin(p.s * .8) * 1.4 + wind) * dt; wrapY(p); wrapX(p); const sz = 4 + p.z * 7;
          x.save(); x.translate(p.x, p.y); x.rotate(p.s * 1.3); x.scale(1, Math.cos(p.s * 1.7) * .9 + .1); x.globalAlpha = .5 + .4 * p.z; x.fillStyle = LEAF[p.c % LEAF.length];
          x.beginPath(); x.moveTo(-sz, 0); x.quadraticCurveTo(0, -sz * .8, sz, 0); x.quadraticCurveTo(0, sz * .8, -sz, 0); x.fill(); x.restore(); break; }
        case 'rain': { p.y += (9 + p.z * 8) * dt; p.x += 1.6 * dt * p.z; if (p.y > H + 20) { p.y = -20 - R() * 60; p.x = R() * W; } wrapX(p); const l = 8 + p.z * 14;
          x.globalAlpha = .12 + .3 * p.z; x.strokeStyle = lt ? '#4b6a9b' : '#b9cdf5'; x.lineWidth = .6 + p.z * .7; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + l * .12, p.y + l); x.stroke(); break; }
        case 'fog': { p.x += (.12 + p.z * .25) * dt; if (p.x > W + 300) { p.x = -300; p.y = H * (.25 + R() * .75); } const sz = 320 + p.z * 380; x.globalAlpha = .05 + .07 * p.z * (.7 + .3 * Math.sin(p.s * .3)); x.drawImage(fogS, p.x - sz / 2, p.y - sz / 4, sz, sz / 2); break; }
        case 'fireflies': { p.vx += (R() - .5) * .06 * dt; p.vy += (R() - .5) * .06 * dt; p.vx *= .98; p.vy *= .98; p.x += p.vx * dt; p.y += (p.vy - .05) * dt; wrapX(p); if (p.y < -20) p.y = H + 20; if (p.y > H + 20) p.y = -20;
          const a = Math.max(0, Math.sin(p.s * 1.3 + p.r * 2)), sz = 10 + p.z * 14; x.globalAlpha = a * (.4 + .6 * p.z); x.drawImage(gold, p.x - sz / 2, p.y - sz / 2, sz, sz); x.fillStyle = '#fff6c9'; x.beginPath(); x.arc(p.x, p.y, .9 + p.z * .8, 0, 7); x.fill(); break; }
        case 'bubbles': { p.y -= (.3 + p.z * .9) * dt; p.x += Math.sin(p.s * 1.4) * .4 * dt; if (p.y < -30) { p.y = H + 30; p.x = R() * W; } const rr = 3 + p.z * 11;
          x.globalAlpha = .25 + .35 * p.z; x.strokeStyle = lt ? 'rgba(14,116,144,.7)' : 'rgba(200,235,255,.8)'; x.lineWidth = 1; x.beginPath(); x.arc(p.x, p.y, rr, 0, 7); x.stroke();
          x.globalAlpha *= .8; x.beginPath(); x.arc(p.x - rr * .35, p.y - rr * .35, rr * .28, 0, 7); x.fillStyle = lt ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.7)'; x.fill(); break; }
        case 'embers': { if (p.up) { p.y -= (.4 + p.z * .8) * dt; p.x += Math.sin(p.s * 2) * .5 * dt; if (p.y < -20) { p.y = H + 20; p.x = R() * W; } }
          else { p.y += (.25 + p.z * .5) * dt; p.x += (Math.sin(p.s) * .4 + wind * .5) * dt; wrapY(p); } wrapX(p);
          const sz = (p.up ? 5 : 4) + p.z * 7; x.globalAlpha = p.up ? (.4 + .6 * Math.abs(Math.sin(p.s * 3))) * p.z : .35 * p.z + .15; x.drawImage(p.up ? ember : ash, p.x - sz / 2, p.y - sz / 2, sz, sz); break; }
        case 'confetti': { p.y += (1 + p.z * 1.6) * dt; p.x += (Math.sin(p.s * 1.5) * .8 + wind * .6) * dt; wrapY(p); wrapX(p);
          x.save(); x.translate(p.x, p.y); x.rotate(p.s * 2); x.scale(1, Math.cos(p.s * 3)); x.globalAlpha = .55 + .4 * p.z; x.fillStyle = CONF[p.c % CONF.length]; x.fillRect(-3 - p.z * 2, -2, 6 + p.z * 4, 4); x.restore(); break; }
      }
    }
    if (kind === 'stars') { nextShoot -= 16.67 * dt; if (!shoot && nextShoot < 0) { shoot = { x: W * (.4 + R() * .6), y: R() * H * .35, l: 0 }; nextShoot = 5000 + R() * 7000; }
      if (shoot) { shoot.l += 7 * dt; shoot.x -= 7 * dt * .9; shoot.y += 7 * dt * .45; const a = Math.max(0, 1 - shoot.l / 160), g = x.createLinearGradient(shoot.x, shoot.y, shoot.x + shoot.l * .9, shoot.y - shoot.l * .45);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.globalAlpha = 1; x.strokeStyle = g; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(shoot.x, shoot.y); x.lineTo(shoot.x + shoot.l * .9, shoot.y - shoot.l * .45); x.stroke(); if (a <= 0) shoot = null; } }
    x.globalAlpha = 1; fxT = requestAnimationFrame(loop);
  };
  fxT = requestAnimationFrame(loop);
}
/* L'animation s'arrête quand l'appli est en arrière-plan (batterie) */
document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(fxT); flushJournal(); } else fx(fxOf()); });
addEventListener('pagehide', flushJournal);

/* ───────── Réglages, import / export ───────── */
function setSetting(el) {
  const k = el.dataset.set, v = el.value, s = S.settings;
  if (k.startsWith('sched.')) { const nv = norm(v), n = { ...s.sched, [k.slice(6)]: nv }; if (nv === null || check(n)) { toast(check(n) || 'Heure invalide.', 'err'); return render(); } s.sched = n; save(); return render(); }
  if (k === 'daily' || k === 'weekly') { const m = pm(v); if (m === null || m === 0) { toast('Format attendu : HH:MM (ex. 07:30).', 'err'); return render(); } s[k] = m; }
  else if (k === 'weekStart') s[k] = +v; else if (k === 'h24' || k === 'haptic' || k === 'anim') s[k] = v === '1';
  else if (k === 'accent') { if (!/^#[0-9a-f]{6}$/i.test(v)) return; s[k] = v; }
  else s[k] = String(v).slice(0, 120);
  if (s.start && s.end && s.end < s.start) { toast('La date de fin précède la date de début.', 'err'); s.end = ''; }
  save(); applyTheme(); render();
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function exportCSV(ctx = cur()) {
  const L = ['Date;Type;Arrivée;Départ pause;Retour pause;Départ;Travaillé (min);Pause (min);Objectif (min);Ajustement (min);Solde (min);Commentaire'], st = ctx.settings;
  if (!Object.keys(ctx.days).length) return toast('Aucune journée à exporter.', 'err');
  Object.keys(ctx.days).sort().forEach(k => { const d = ctx.days[k], c = calc(d, st); L.push([k, d.type === 'rec' ? 'Récupération' : 'Normale', d.a, d.bs, d.be, d.e, c.ok ? c.worked : '', c.ok ? c.pause : '', c.ok ? st.daily : '', d.adj || 0, c.ok ? c.bal : '', '"' + String(d.note || '').replace(/"/g, '""') + '"'].join(';')); });
  download('stagetrack-' + slug(st.company) + '-' + todayISO() + '.csv', '﻿' + L.join('\n'), 'text/csv;charset=utf-8'); toast('Export CSV prêt.');
}
/* Export PDF : le rapport est imprimé via la boîte d'impression (Enregistrer en PDF) */
function exportPDF(ctx = cur()) {
  const st = stats(ctx), s = ctx.settings; if (!st.rows.length) return toast('Aucune journée à exporter.', 'err');
  const day = r => `<tr><td>${dl(r.k, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>${ft(r.d.a)}</td><td>${ft(r.d.bs)}</td><td>${ft(r.d.be)}</td><td>${ft(r.d.e)}</td><td>${r.c.ok ? fd(r.c.worked) : '—'}</td><td class="${r.c.ok ? bc(r.c.bal) : ''}">${r.c.ok ? fd(r.c.bal, 1) : '—'}</td><td>${r.d.type === 'rec' ? 'Récupération ' : ''}${esc(r.d.note)}</td></tr>`;
  const wk = weeksData(ctx).reverse().map(x => `<tr><td>Semaine du ${dl(x.w, { day: '2-digit', month: '2-digit' })}</td><td>${fd(x.wk)} / ${fd(s.weekly)}</td><td class="${bc(x.bal)}">${fd(x.bal, 1)}</td></tr>`).join('');
  $('#report').innerHTML = `<h1>Suivi de stage</h1><p>${esc(s.company)}${s.tutor ? ', tuteur : ' + esc(s.tutor) : ''}${period(s) ? ', ' + period(s) : ''}</p>
  <p><b>Travaillé :</b> ${fd(st.worked)} &nbsp; <b>Objectifs :</b> ${fd(st.goal)} &nbsp; <b>Ajustements :</b> ${fd(st.adj, 1)} &nbsp; <b>Solde à récupérer :</b> ${fd(st.bal, 1)} &nbsp; <b>Récupérées :</b> ${fd(st.rec)}</p>
  <h3>Par semaine</h3><table><tr><th>Semaine</th><th>Travaillé</th><th>Solde</th></tr>${wk}</table>
  <h3>Détail des journées</h3><table><tr><th>Date</th><th>Arrivée</th><th>Pause</th><th>Retour</th><th>Départ</th><th>Travaillé</th><th>Solde</th><th>Note</th></tr>${st.rows.map(day).join('')}</table>`;
  setTimeout(() => window.print(), 150);
}
function exportJSON() { S.settings.lastBackup = todayISO(); persist(); download('stagetrack-sauvegarde-' + todayISO() + '.json', JSON.stringify(S, null, 2), 'application/json'); toast('Sauvegarde JSON prête.'); if (page === 'settings') render(); }
/* Âge de la dernière sauvegarde JSON, en jours (null si jamais) */
const backupAge = () => S.settings.lastBackup ? Math.round((pd(todayISO()) - pd(S.settings.lastBackup)) / 864e5) : null;
function backupLbl() { const a = backupAge(); return a === null ? 'jamais' : a === 0 ? 'aujourd’hui' : a === 1 ? 'hier' : 'il y a ' + a + ' jours'; }
/* Rappel : au plus une fois par semaine, dès qu'il y a quelque chose à perdre et que la dernière sauvegarde date de plus de 14 jours */
function backupNag() {
  const s = S.settings, n = Object.keys(S.days).length + Object.keys(S.journal).length, a = backupAge();
  if (n < 5 || (a !== null && a < 14) || (s.nagAt && (pd(todayISO()) - pd(s.nagAt)) / 864e5 < 7)) return;
  s.nagAt = todayISO(); persist();
  toast(a === null ? 'Tes données ne sont que sur cet appareil : fais une première sauvegarde.' : 'Dernière sauvegarde ' + backupLbl() + '.', '', { label: 'Sauvegarder', fn: exportJSON });
}
function importJSON(txt) {
  let o; try { o = JSON.parse(txt); } catch (e) { return toast('Fichier illisible : ce n’est pas un JSON valide.', 'err'); }
  if (!o || typeof o !== 'object') return toast('Sauvegarde invalide.', 'err');
  let n; try { n = migrate(o, true); } catch (msg) { return toast('Sauvegarde invalide : ' + msg + '.', 'err'); }
  const nd = Object.keys(n.days).length, nj = Object.keys(n.journal).length, na = n.archives.length;
  ask(`Remplacer vos données actuelles par cette sauvegarde (${plural(nd, 'journée')}, ${plural(nj, 'entrée')} de journal${na ? ', ' + na + (na > 1 ? ' stages archivés' : ' stage archivé') : ''}) ?`, 'Restaurer').then(ok => {
    if (!ok) return; S = n; page = S.settings.stageSet ? 'home' : 'wizard'; wizMode = S.settings.stageSet ? 'edit' : 'new'; openId = selDay = editDate = null; per = kind = 'all'; jDate = todayISO();
    save(); applyTheme(); render(); toast('Sauvegarde restaurée.');
  });
}

/* ───────── Navigation et événements ───────── */
const V = { wizard: vWizard, shop: vShop, home: vHome, entry: vEntry, journal: vJournal, history: vHist, settings: vSet, stages: vStages, ach: vAch };
let lastPage = null;
function render() {
  if (!V[page]) page = 'home';
  document.querySelectorAll('#nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === tabOf(page)));
  const still = lastPage === page && !pendDir; lastPage = page;
  $('#view').innerHTML = V[page](); const pg = $('#view > .page'); if (pg) { pg.classList.toggle('wide', page === 'home' || page === 'entry' || page === 'journal'); pg.classList.toggle('still', still); }
  if (pendDir) { if (pg && S.settings.anim) pg.classList.add('slide-' + pendDir); pendDir = null; }
  if (window.lucide) lucide.createIcons(); if (page === 'entry') updatePrev(); if (page === 'settings') showPersist(); syncLens();
  if (!still) document.querySelectorAll('[data-n]').forEach(el => { if (!S.settings.anim) return; const n = +el.dataset.n, sg = !!el.dataset.s, t0 = performance.now();
    const f = t => { const p = Math.min(1, (t - t0) / 700); el.textContent = fd(Math.round(n * (1 - Math.pow(1 - p, 3))), sg); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); });
}
/* Navigation : la page glisse dans le sens de l'onglet choisi ; la bulle de verre suit */
const ORDER = ['home', 'entry', 'journal', 'history', 'settings'], tabOf = p => ['wizard', 'shop', 'stages', 'ach'].includes(p) ? 'settings' : p; let pendDir = null;
function go(p) { flushJournal(); if (!V[p]) p = 'home'; const f = ORDER.indexOf(tabOf(page)), t = ORDER.indexOf(tabOf(p)); pendDir = t > f ? 'f' : t < f ? 'b' : null; if (p !== page) lastPage = null; page = p; render(); scrollTo(0, 0); }
/* Bulle « Liquid Glass » sous l'onglet actif */
function placeLens(btn, instant) {
  const l = $('#lens'); if (!btn || !l) return; const nav = $('#nav'); if (!nav.offsetWidth) return;
  if (instant) l.classList.add('nt'); const m = 2;
  l.style.left = btn.offsetLeft + m + 'px'; l.style.top = btn.offsetTop + m + 'px'; l.style.width = btn.offsetWidth - 2 * m + 'px'; l.style.height = btn.offsetHeight - 2 * m + 'px';
  if (instant) { void l.offsetWidth; l.classList.remove('nt'); } l.classList.add('ready');
}
let lensAt = null;
function syncLens(instant) {
  const b = document.querySelector('#nav [data-go].on'); if (!b) return; const first = lensAt === null; placeLens(b, instant || first);
  if (!first && lensAt !== b && !instant) { const l = $('#lens'); l.classList.remove('go'); void l.offsetWidth; l.classList.add('go'); } lensAt = b;
}
function renderList() { $('#list').innerHTML = listHtml(); if (window.lucide) lucide.createIcons(); }

let swBlock = 0;
async function delDay(k) {
  if (!(await ask('Supprimer définitivement cette journée ? Le journal de ce jour est conservé.'))) return false;
  const old = S.days[k], D = S.days; delete S.days[k]; openId = null; if (selDay === k) selDay = null; editDate = null; save(); haptic('success');
  toast('Journée supprimée.', '', { label: 'Annuler', fn: () => { if (S.days !== D || S.days[k]) return toast('Impossible d’annuler : les données ont changé.', 'err'); S.days[k] = old; save(); render(); toast('Journée restaurée.'); } });
  page === 'entry' ? go('history') : render(); return true;
}
const findArch = id => S.archives.find(a => a.id === id);
document.addEventListener('click', async e => {
  if (Date.now() < swBlock) return; /* clic fantôme juste après un balayage */
  if (e.target.closest('[data-go],[data-act],[data-open],.dot,.theme')) haptic();
  const nav = e.target.closest('[data-go]'); if (nav) { if (nav.dataset.go === 'entry') editDate = null; if (nav.dataset.go === 'wizard') wizMode = 'edit'; return go(nav.dataset.go); }
  const op = e.target.closest('[data-open]'); if (op) { openId = openId === op.dataset.open ? null : op.dataset.open; return renderList(); }
  const b = e.target.closest('[data-act]'); if (!b) return; const k = b.dataset.k, s = S.settings;
  switch (b.dataset.act) {
    case 'save': saveDay(); break;
    case 'edit': editDate = k; go('entry'); break;
    case 'delday': await delDay(k); break;
    case 'punch': punch(); break;
    case 'unpunch': unpunch(); break;
    case 'seg': sub = k; render(); settleViewport(); break;
    case 'sort': asc = !asc; renderList(); break;
    case 'kind': kind = k; openId = null; document.querySelectorAll('[data-act=kind]').forEach(x => { x.classList.toggle('on', x.dataset.k === k); x.setAttribute('aria-pressed', x.dataset.k === k); }); renderList(); break;
    case 'calday': selDay = k; render(); break;
    case 'pm': calM = new Date(calM.getFullYear(), calM.getMonth() - 1, 1); selDay = null; render(); break;
    case 'nm': calM = new Date(calM.getFullYear(), calM.getMonth() + 1, 1); selDay = null; render(); break;
    case 'tpl': { const p = s.sched; ['a', 'bs', 'be', 'e'].forEach(i => $('#f-' + i).value = p[i]); updatePrev(); toast('Journée type appliquée.'); break; }
    case 'go': go(k); break;
    case 'code': { const c = $('#code'); if (c && tryCode(c.value)) c.value = ''; break; }
    /* Boutique */
    case 'theme': setTheme(k); break;
    case 'cat': shopCat = k; render(); break;
    case 'accent': s.accent = k; save(true); applyTheme(); render(); break;
    case 'pref': { const [key, val] = k.split(':'); s[key] = key === 'anim' ? val === '1' : val; save(true); applyTheme(); render(); break; }
    case 'themereset': { const t = THEMES[s.theme] || THEMES.dark; Object.assign(s, { accent: t.ac, fx: t.fx || 'none', decor: 'auto' }); save(true); applyTheme(); render(); toast('Réglages du thème rétablis.'); break; }
    case 'fx': case 'decor': {
      const kind = b.dataset.act, a = lockOf(kind, k);
      if (a && !S.ach[a.id]) { toast('🔒 À débloquer avec le succès « ' + a.n + ' » : ' + a.d.toLowerCase(), '', { label: 'Succès', fn: () => go('ach') }); break; }
      if (kind === 'decor' && s.theme === 'noel') { toast('🎄 Le thème Noël garde son propre décor.'); break; }
      s[kind] = k; save(true); applyTheme(); render(); break; }
    case 'userw': { const a = ACH.find(x => x.id === k); if (!a || !a.rw) break; if (a.rw.fx) s.fx = a.rw.fx; else s.decor = a.rw.decor; save(true); applyTheme();
      toast(rewardName(a.rw) + ' activé' + (a.rw.decor && s.theme === 'noel' ? ' (visible avec un autre thème que Noël)' : '') + '.'); render(); break; }
    /* Journal */
    case 'jopen': flushJournal(); jDate = okDate(k) ? k : todayISO(); go('journal'); break;
    case 'jprev': case 'jnext': flushJournal(); jDate = addD(jDate, b.dataset.act === 'jprev' ? -1 : 1); render(); break;
    case 'mood': { flushJournal(); const m = +k, curm = (S.journal[jDate] || {}).mood; writeJ({ mood: curm === m ? 0 : m }); const nm = (S.journal[jDate] || {}).mood || 0;
      document.querySelectorAll('.mood').forEach(x => { x.classList.toggle('on', +x.dataset.k === nm); x.setAttribute('aria-pressed', +x.dataset.k === nm); }); break; }
    case 'jdel': if (await ask('Supprimer l’entrée du journal de ce jour ?')) { clearTimeout(jT); jT = null; delete S.journal[jDate]; save(); render(); toast('Entrée supprimée.'); } break;
    case 'jx': exportJournal(k); break;
    /* Stages */
    case 'wiz': { const g = i => $('#w-' + i).value.trim(), n = ['a', 'bs', 'be', 'e'].map(i => norm(g(i))), sc = { a: n[0], bs: n[1], be: n[2], e: n[3] }, d = pm(g('daily')), w = pm(g('weekly'));
      if (n.includes(null) || check(sc)) return toast(check(sc) || 'Horaires invalides (ex. 9h30).', 'err');
      if (!d || !w) return toast('Durées invalides (ex. 07:00 et 35:00).', 'err');
      if (!g('start') || !g('end') || g('end') < g('start')) return toast('Vérifie les dates de début et de fin.', 'err');
      const arch = wizMode === 'new' && archiveCurrent();
      Object.assign(s, { company: g('company').slice(0, 120), tutor: g('tutor').slice(0, 120), start: g('start'), end: g('end'), sched: sc, daily: d, weekly: w, stageSet: true });
      wizMode = 'edit'; save(); toast(arch ? 'Nouveau stage créé : l’ancien est dans « Mes stages » 🚀' : 'Stage enregistré 🚀'); go('home'); break; }
    case 'wizedit': wizMode = 'edit'; go('wizard'); break;
    case 'newstage': wizMode = 'new'; go('wizard'); break;
    case 'resume': await resumeStage(k); break;
    case 'delstage': { const a = findArch(k); if (!a) break;
      if (await ask(`Supprimer définitivement « ${a.settings.company || 'Stage sans nom'} » (${plural(Object.keys(a.days).length, 'journée')}, journal compris) ?`) && await ask('Dernière confirmation : cette suppression est irréversible.')) {
        S.archives = S.archives.filter(x => x.id !== k); save(); render(); toast('Stage supprimé.'); } break; }
    case 'axpdf': { const a = findArch(k); if (a) exportPDF(a); break; }
    case 'axjournal': { const a = findArch(k); if (a) exportJournal('pdf', a); break; }
    case 'axcsv': { const a = findArch(k); if (a) exportCSV(a); break; }
    /* Données */
    case 'pdf': exportPDF(); break;
    case 'csv': exportCSV(); break;
    case 'json': exportJSON(); break;
    case 'imp': $('#file').value = ''; $('#file').click(); break;
    case 'reset': if (await ask('Effacer toutes les données (stage, journal, stages archivés, succès) et réinitialiser les réglages ? Cette action est irréversible.') && await ask('Dernière confirmation : tout supprimer ?')) {
      clearTimeout(jT); jT = null; S = fresh(); page = 'wizard'; wizMode = 'new'; openId = selDay = editDate = null; per = kind = 'all'; jDate = todayISO(); persist(); applyTheme(); render(); toast('Données effacées.'); } break;
  }
});
document.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'f-type') $('#ecard').classList.toggle('isrec', e.target.value === 'rec');
  if (page === 'entry' && id && id.startsWith('f-') && id !== 'f-date') updatePrev();
  if (id === 'q') { q = e.target.value; renderList(); }
  if (id === 'jq') { jq = e.target.value; $('#jlist').innerHTML = jListHtml(); if (window.lucide) lucide.createIcons(); }
  if (id === 'j-tasks' || id === 'j-learn' || id === 'j-note') { clearTimeout(jT); jT = setTimeout(flushJournal, 700); const st = $('#jstate'); if (st) st.textContent = 'Enregistrement…'; }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.set) setSetting(el);
  else if (el.id === 'per') { per = el.value; renderList(); }
  else if (el.dataset.t) { const n = el.value.trim() ? norm(el.value) : ''; if (n === null) { toast('Heure invalide (ex. 9, 930 ou 9h30).', 'err'); el.value = ''; } else el.value = n; updatePrev(); }
  else if (el.id === 'f-date') { editDate = el.value || null; render(); }
  else if (el.id === 'j-date') { flushJournal(); jDate = okDate(el.value) ? el.value : todayISO(); render(); }
  else if (el.id === 'file' && el.files[0]) { const r = new FileReader(); r.onload = () => importJSON(r.result); r.onerror = () => toast('Lecture du fichier impossible.', 'err'); r.readAsText(el.files[0]); }
});

/* Info-bulles des graphiques : au survol (souris) ou au toucher */
let tipEl = null;
function tipAt(e) {
  const h = e.target && e.target.closest ? e.target.closest('[data-tip]') : null, t = $('#tip');
  if (tipEl && tipEl !== h) tipEl.classList.remove('act');
  if (!h) { tipEl = null; return t.classList.remove('show'); }
  tipEl = h; h.classList.add('act'); t.textContent = h.dataset.tip; const b = h.getBoundingClientRect();
  t.style.left = Math.max(110, Math.min(innerWidth - 110, e.clientX)) + 'px'; t.style.top = Math.max(48, b.top) + 'px'; t.classList.add('show');
}
document.addEventListener('pointermove', tipAt); document.addEventListener('pointerdown', tipAt);
addEventListener('scroll', () => { $('#tip').classList.remove('show'); if (tipEl) tipEl.classList.remove('act'); tipEl = null; }, { passive: true });

/* ───────── Tests de calcul ───────── */
function StageTrackTests() {
  const D = (a, bs, be, e, adj = 0) => ({ a, bs, be, e, adj }), cases = [
    ['Exemple du cahier des charges', calc(D('09:00', '12:00', '14:00', '18:30'), 450), { worked: 450, pause: 120, bal: 0 }],
    ['Pause courte, +15 min', calc(D('08:30', '12:15', '13:00', '17:00'), 450), { worked: 465, pause: 45, bal: 15 }],
    ['Débit validé −30 min', calc(D('09:00', '12:00', '14:00', '18:30', -30), 450), { worked: 450, bal: -30 }],
    ['Journée courte', calc(D('09:00', '12:00', '13:00', '16:00'), 450), { worked: 360, bal: -90 }],
    ['Minute exacte', calc(D('08:59', '12:01', '13:00', '16:58'), 450), { worked: 182 + 238, bal: -30 }],
    ['Convention 7 h (09:00-18:30, pause 2 h 30)', calc(D('09:00', '12:00', '14:30', '18:30'), 420), { worked: 420, pause: 150, bal: 0 }],
    ['Récupération : départ à 12:00 = −4 h', calc({ type: 'rec', a: '09:00', bs: '', be: '', e: '12:00', adj: 0 }, 420), { worked: 180, bal: -240, rec: true }],
    ['Récupération avec réglages d’un autre stage', calc({ type: 'rec', a: '08:00', bs: '', be: '', e: '13:00', adj: 0 }, { daily: 420, sched: { a: '08:00', bs: '12:00', be: '13:00', e: '16:00' } }), { worked: 240, bal: -180 }],
    ['Incomplète', calc(D('09:00', '', '', ''), 450), { ok: false }],
    ['Durée « 7,5 » = 7 h 30', { v: pm('7,5') }, { v: 450 }],
    ['Durée « 35h » = 35 h', { v: pm('35h') }, { v: 2100 }],
  ];
  let fail = 0; cases.forEach(([n, r, exp]) => { const good = Object.entries(exp).every(([k, v]) => r[k] === v); if (!good) fail++; console.log(good ? '✔' : '✘', n, r); });
  const inc = check(D('09:00', '08:00', '', '')) !== null && check(D('09:00', '12:00', '11:00', '')) !== null; if (!inc) fail++;
  console.log(inc ? '✔' : '✘', 'Horaires incohérents refusés');
  let imp = false; try { imp = migrate({ days: { '2025-01-06': { type: 'rec', a: '09:00', e: '12:00' } } }, true).days['2025-01-06'].type === 'rec'; } catch (e) { }
  if (!imp) fail++; console.log(imp ? '✔' : '✘', 'Import : la récupération est conservée');
  toast(fail ? fail + ' test(s) en échec, voir la console.' : 'Tests de calcul : tout est correct.', fail ? 'err' : ''); return !fail;
}
window.StageTrackTests = StageTrackTests;

/* ───────── Gestes : balayer une journée (← supprimer, → modifier) ───────── */
let sw = null; const SWT = 86, rb = d => { const a = Math.abs(d); return Math.sign(d) * (a > 100 ? 100 + (a - 100) * .25 : a); };
document.addEventListener('touchstart', e => {
  const it = e.target.closest('.swp .item'); if (!it || e.touches.length > 1) return; const t = e.touches[0];
  sw = { it, w: it.parentElement, x: t.clientX, y: t.clientY, dx: 0, lock: null, arm: false }; it.classList.remove('snap');
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return; const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  if (!sw.lock) { if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return; sw.lock = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y'; }
  if (sw.lock !== 'x') return; sw.dx = rb(dx); sw.it.style.transform = `translateX(${sw.dx}px)`; sw.w.dataset.dir = sw.dx < 0 ? 'l' : 'r';
  const arm = Math.abs(sw.dx) >= SWT; if (arm !== sw.arm) { sw.arm = arm; sw.w.classList.toggle('arm', arm); haptic(); }
}, { passive: true });
const swEnd = async () => {
  if (!sw) return; const { it, w, dx, lock, arm } = sw, k = w.dataset.sw; sw = null; if (lock !== 'x') return;
  swBlock = Date.now() + 450; it.classList.add('snap'); it.style.transform = ''; w.classList.remove('arm');
  if (arm) { if (dx > 0) { haptic(); editDate = k; go('entry'); } else await delDay(k); }
  setTimeout(() => { delete w.dataset.dir; it.classList.remove('snap'); }, 460);
};
document.addEventListener('touchend', swEnd); document.addEventListener('touchcancel', swEnd);

/* ───────── Barre Liquid Glass : on peut faire glisser le doigt d'un onglet à l'autre ───────── */
(() => {
  const nav = $('#nav'); let nd = null;
  nav.addEventListener('touchstart', e => { nav.classList.add('press'); nd = { moved: false, btn: e.target.closest('[data-go]') }; }, { passive: true });
  nav.addEventListener('touchmove', e => { if (!nd) return; const t = e.touches[0], el = document.elementFromPoint(t.clientX, t.clientY), b = el && el.closest('#nav [data-go]');
    if (b && b !== nd.btn) { nd.btn = b; nd.moved = true; placeLens(b); haptic(); } }, { passive: true });
  nav.addEventListener('touchend', e => { nav.classList.remove('press'); if (!nd) return; const m = nd.moved, b = nd.btn; nd = null;
    if (m && b) { e.preventDefault(); swBlock = Date.now() + 400; if (b.dataset.go === 'entry') editDate = null; haptic(); go(b.dataset.go); } else syncLens(); }, { passive: false });
  nav.addEventListener('touchcancel', () => { nav.classList.remove('press'); nd = null; syncLens(); });
})();

/* ───────── Raccourcis clavier (ordinateur) : 1 à 5 = onglets, P = pointer, « win » = code secret ───────── */
let codeBuf = '';
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches && e.target.matches('[role=button][data-go]')) return go(e.target.dataset.go);
  if (e.key === 'Enter' && e.target.id === 'code') { e.preventDefault(); if (tryCode(e.target.value)) e.target.value = ''; return; }
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('#dlg').open) return;
  if (e.key.length === 1) { codeBuf = (codeBuf + e.key.toLowerCase()).slice(-3); if (codeBuf === 'win') { codeBuf = ''; return unlockAll(); } } /* taper « win » n'importe où (hors champ de saisie) */
  const i = '12345'.indexOf(e.key); if (i >= 0) { if (ORDER[i] === 'entry') editDate = null; return go(ORDER[i]); }
  if ((e.key === 'p' || e.key === 'P') && page === 'home') punch();
});

/* ───────── Application installable et hors ligne ───────── */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const had = !!navigator.serviceWorker.controller;
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Mise à jour installée : relance l’appli pour en profiter.'); });
}

if (!S.tried.includes(S.settings.theme)) S.tried.push(S.settings.theme);
applyTheme(); render();
achReady = true; checkAch(true);
if (location.hash === '#tests') StageTrackTests();
/* Sur iPhone, « resize » se déclenche quand la barre d'adresse se replie : on ne relance les effets que si la largeur change */
let lastW = innerWidth;
addEventListener('resize', () => { syncLens(true); if (Math.abs(innerWidth - lastW) > 30) { lastW = innerWidth; fx(fxOf()); if (window.Noel) Noel.sync(S.settings.theme === 'noel'); settleViewport(); } });

/* ───────── iOS Safari : barre fixe et clavier virtuel ─────────
   Sur iPhone, le clavier ne redimensionne pas la page : Safari fait défiler la fenêtre de mise en page sous
   l'écran visible. Si la page raccourcit pendant la saisie (recherche ou filtre de l'Historique), WebKit garde
   ce décalage devenu impossible et la barre fixe reste dessinée trop haut après la fermeture du clavier.
   Pendant la saisie, la barre glisse hors de l'écran (classe .kb) ; à la fermeture, on recale le défilement. */
function settleViewport() {
  const max = Math.max(0, document.documentElement.scrollHeight - innerHeight), y = Math.min(Math.max(0, Math.round(scrollY)), max);
  scrollTo(0, y > 0 ? y - 1 : y + 1); requestAnimationFrame(() => scrollTo(0, y)); /* micro-défilement : WebKit recalcule les éléments fixes */
}
(() => {
  if (!matchMedia('(pointer:coarse)').matches) return; /* ordinateur : pas de clavier virtuel */
  const vv = window.visualViewport, root = document.documentElement;
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a.tagName === 'INPUT' && !/^(checkbox|radio|range|color|file|button|submit|reset)$/.test(a.type))); };
  let full = vv ? vv.height : innerHeight, w = innerWidth, kb = false, t = null;
  const set = on => { if (on === kb) return; kb = on; root.classList.toggle('kb', on); clearTimeout(t); if (!on) t = setTimeout(settleViewport, 80); };
  const check = () => {
    if (!vv) return set(typing());
    if (innerWidth !== w) { w = innerWidth; if (!typing()) full = vv.height; } /* rotation */
    if (!typing()) { if (vv.scale <= 1.01) full = vv.height; return set(false); }
    set(full - vv.height > 120); /* le clavier (ou le sélecteur) occupe le bas de l'écran */
  };
  if (vv) vv.addEventListener('resize', check);
  document.addEventListener('focusin', () => setTimeout(check, 50));
  document.addEventListener('focusout', () => setTimeout(check, 50));
  /* retour dans l'appli (PWA reprise en arrière-plan) ou page restaurée depuis le cache : on recale aussi */
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(settleViewport, 120); });
  addEventListener('pageshow', e => { if (e.persisted) settleViewport(); });
})();

/* ───────── Liquid Glass : le reflet suit le doigt ou la souris ; l'élément choisi « tombe » en place comme une goutte ───────── */
(() => {
  const SEL = '.btn,.chip,.mood,.tile,.theme,.opt,.jitem,.item,.ach,.lsum,.detail,.seg,.toast,.card';
  let el = null, x = 0, y = 0, raf = 0;
  const paint = () => { raf = 0; if (!el || !el.isConnected) return; const b = el.getBoundingClientRect(); el.style.setProperty('--mx', Math.round(x - b.left) + 'px'); el.style.setProperty('--my', Math.round(y - b.top) + 'px'); };
  const track = e => { const t = e.target.closest && e.target.closest(SEL); if (!t) return; el = t; x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(paint); };
  document.addEventListener('pointermove', track, { passive: true }); document.addEventListener('pointerdown', track, { passive: true });
  /* écouteur posé après celui des actions : l'écran est déjà redessiné, on retrouve le nouvel élément actif */
  const POP = ['seg', 'kind', 'mood', 'calday', 'cat'];
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || !POP.includes(b.dataset.act) || !S.settings.anim) return;
    const n = document.querySelector(`[data-act="${b.dataset.act}"][data-k="${CSS.escape(b.dataset.k || '')}"]`); if (!n) return;
    n.classList.remove('lg-pop'); void n.offsetWidth; n.classList.add('lg-pop'); n.addEventListener('animationend', () => n.classList.remove('lg-pop'), { once: true });
  });
})();

/* ───────── Stockage persistant : demande au navigateur de ne pas effacer les données de lui-même ───────── */
let persisted = null;
if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || (S.settings.stageSet ? navigator.storage.persist() : false)).then(p => { persisted = !!p; if (page === 'settings') showPersist(); }).catch(() => { });
function showPersist() { const el = $('#persist'); if (el && persisted !== null) el.textContent = persisted ? ' · stockage protégé par le navigateur' : ' · stockage non garanti par le navigateur'; }
setTimeout(backupNag, 2500);
addEventListener('load', () => syncLens(true));
setTimeout(() => $('#intro')?.remove?.(), S.settings.anim && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 1700 : 50);
