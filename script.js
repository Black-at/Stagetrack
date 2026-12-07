'use strict';
/* StageTrack — script.js
   Tous les calculs se font en minutes entières. Données : localStorage (clé « stagetrack.v1 »).
   Structure : { v:1, settings:{…}, days:{ "AAAA-MM-JJ": {a,bs,be,e,adj,note} } }
   Tests de calcul : ouvrir la page avec #tests ou lancer StageTrackTests() dans la console. */

/* ───────── Utilitaires ───────── */
const KEY = 'stagetrack.v1', $ = s => document.querySelector(s), pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const dl = (k, o) => pd(k).toLocaleDateString('fr-FR', o || { weekday: 'long', day: 'numeric', month: 'long' });
const bc = b => b > 0 ? 'pos' : b < 0 ? 'neg' : 'neu';

/* ───────── Retours haptiques ─────────
   iPhone : un <input switch> invisible déclenche le petit « tic » de Safari (iOS 17.4+).
   Android : navigator.vibrate. Désactivable dans Réglages. */
let hpL;
function haptic(kind) {
  if (S && S.settings && !S.settings.haptic) return;
  try {
    if (navigator.vibrate && !/iPhone|iPad/.test(navigator.userAgent)) return navigator.vibrate(kind === 'success' ? [12, 40, 18] : 9);
    if (!hpL) { const w = document.createElement('div'); w.className = 'hp'; w.innerHTML = '<input type="checkbox" switch id="hp" tabindex="-1"><label for="hp"></label>'; document.body.append(w); hpL = w.querySelector('label'); }
    hpL.click(); hpL.control && hpL.control.blur(); if (kind === 'success') setTimeout(() => hpL.click(), 75);
  } catch (e) { }
}

/* ───────── Calculs horaires ───────── */
const tm = s => { const m = /^(\d{2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };        // "09:30" → 570
const pm = s => { s = (s || '').trim().replace(/h/i, ':'); if (/^\d{1,3}:?$/.test(s)) s = s.replace(':', '') + ':00'; const m = /^(\d{1,3}):([0-5]\d)$/.exec(s); return m ? +m[1] * 60 + +m[2] : null; }; // "37:30" → 2250
/* Saisie souple : 9, 930, 9h30, 9:30 → "09:30" ; null si invalide */
const norm = s => { s = (s || '').trim().toLowerCase().replace(/[h.\s]/g, ':'); let m = /^(\d{1,2}):?(\d{0,2})$/.exec(s); if (/^\d{3,4}$/.test(s)) m = [0, s.slice(0, -2), s.slice(-2)];
  if (!m) return null; const h = +m[1], n = +(m[2] || 0); return h < 24 && n < 60 ? pad(h) + ':' + pad(n) : null; };
const fd = (m, signed) => (m < 0 ? '−' : signed && m > 0 ? '+' : '') + pad(Math.floor(Math.abs(m) / 60)) + ' h ' + pad(Math.abs(m) % 60);
const fdIn = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const ft = s => { const m = tm(s); if (m === null) return '—'; if (S.settings.h24) return s; const h = Math.floor(m / 60); return ((h + 11) % 12 + 1) + ':' + pad(m % 60) + (h < 12 ? ' AM' : ' PM'); };

/* Retourne un message d'erreur si les horaires saisis sont incohérents, sinon null */
function check(d) {
  const [a, bs, be, e] = [d.a, d.bs, d.be, d.e].map(tm);
  const seq = [[a, bs, 1, "La pause doit commencer après l’arrivée."], [bs, be, 0, "Le retour de pause ne peut pas précéder le départ en pause."],
    [be, e, 1, "Le départ doit être après le retour de pause."], [a, e, 1, "Le départ doit être après l’arrivée."]];
  for (const [x, y, strict, msg] of seq) if (x !== null && y !== null && (strict ? y <= x : y < x)) return msg;
  return null;
}
/* Temps travaillé = (bs − a) + (e − be) ; solde = travaillé − objectif + ajustement validé */
function calc(d, daily = S.settings.daily) {
  const [a, bs, be, e] = [d.a, d.bs, d.be, d.e].map(tm);
  if (d.type === 'rec' && a !== null && e !== null && !check(d)) { /* récupération : arrivée + départ, la pause prévue est déduite */
    const ps = bs ?? tm(S.settings.sched.bs), pe = be ?? tm(S.settings.sched.be), ov = Math.max(0, Math.min(e, pe) - Math.max(a, ps)), worked = e - a - ov, adj = parseInt(d.adj) || 0;
    return { ok: true, rec: true, state: 'done', am: Math.max(0, Math.min(e, ps) - a), pmn: Math.max(0, e - Math.max(a, pe)), worked, pause: ov, adj, bal: worked - daily + adj };
  }
  if ([a, bs, be, e].some(x => x === null) || check(d)) return { ok: false, state: a !== null ? 'run' : 'none' };
  const worked = (bs - a) + (e - be), adj = parseInt(d.adj) || 0;
  return { ok: true, state: 'done', am: bs - a, pmn: e - be, worked, pause: be - bs, adj, bal: worked - daily + adj };
}

/* ───────── Données et sauvegarde ───────── */
const DEF = { v: 1, settings: { company: '', tutor: '', start: '', end: '', daily: 420, weekly: 2100, sched: { a: '09:00', bs: '12:00', be: '14:30', e: '18:30' }, weekStart: 1, theme: 'dark', accent: '#8B5CF6', anim: true, fx: 'none', radius: 'm', font: 'sans', stageSet: false, h24: true, haptic: true }, days: {} };
let S = load();
function load() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && r.days) { const s = { ...DEF.settings, ...r.settings }, had = r.settings && r.settings.sched; s.sched = { ...DEF.settings.sched, ...(had || {}) };
      if (!had) { if (s.daily === 450) s.daily = 420; if (s.weekly === 2250) s.weekly = 2100; } /* migration vers la convention */
      s.stageSet = !!(s.stageSet || Object.keys(r.days).length || s.company); return { v: 1, settings: s, days: r.days }; } } catch (e) { }
  return JSON.parse(JSON.stringify(DEF));
}
let tI; function ind(t) { $('#savedTxt').textContent = t || 'Enregistré'; $('#saved').classList.add('show'); clearTimeout(tI); tI = setTimeout(() => $('#saved').classList.remove('show'), 1400); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); ind(); return true; } catch (e) { toast('Sauvegarde impossible : le stockage est plein ou bloqué.', 'err'); return false; } }
function toast(m, t) { const e = document.createElement('div'); e.className = 'toast ' + (t || ''); e.textContent = m; $('#toasts').append(e); setTimeout(() => e.remove(), 3200); }
function ask(msg) {
  return new Promise(res => { const d = $('#dlg'); $('#dlgMsg').textContent = msg; const done = v => { d.close(); res(v); };
    $('#dlgYes').onclick = () => done(true); $('#dlgNo').onclick = () => done(false); d.oncancel = () => res(false); d.showModal(); });
}

/* ───────── Statistiques ───────── */
function weekR(ref = new Date()) {
  const dow = (ref.getDay() - S.settings.weekStart + 7) % 7, s = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - dow);
  return [iso(s), iso(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6))];
}
function stats() {
  const rows = Object.keys(S.days).sort().map(k => ({ k, d: S.days[k], c: calc(S.days[k]) })), ok = rows.filter(r => r.c.ok);
  const sum = (a, f) => a.reduce((t, r) => t + f(r), 0), n = ok.length, worked = sum(ok, r => r.c.worked), goal = n * S.settings.daily, adj = sum(ok, r => r.c.adj);
  return { rows, ok, n, worked, goal, adj, bal: worked - goal + adj, avg: n ? Math.round(worked / n) : 0,
    over: sum(ok.filter(r => !r.c.rec), r => Math.max(r.c.bal, 0)), rec: sum(ok.filter(r => r.c.rec), r => Math.max(-r.c.bal, 0)),
    range: (a, b) => ok.filter(r => r.k >= a && r.k <= b) };
}

/* ───────── Vues ───────── */
let page = S.settings.stageSet ? 'home' : 'wizard', sub = 'list', calM = new Date(), selDay = null, editDate = null, q = '', per = 'all', asc = false, openId = null;
const statusLbl = c => c.ok ? [c.rec ? 'Récupération' : 'Journée terminée', ''] : c.state === 'run' ? ['Journée en cours', ''] : ['Non renseignée', 'neu'];

function row(r) {
  const c = r.c;
  return `<div class="swp" data-sw="${r.k}"><div class="swb l"><i data-lucide="pencil"></i>Modifier</div><div class="swb r">Supprimer<i data-lucide="trash-2"></i></div>
  <div class="item" data-open="${r.k}"><div><b>${dl(r.k, { weekday: 'short', day: 'numeric', month: 'short' })}</b>${r.d.type === 'rec' ? ' <span class="badge">Récup</span>' : ''}
  <span class="m">${c.ok ? fd(c.worked) + ' travaillées, ' : 'Incomplète, '}${ft(r.d.a)} → ${ft(r.d.e)}</span></div>
  ${c.ok ? `<span class="r ${bc(c.bal)}">${fd(c.bal, 1)}</span>` : `<span class="badge neu">${c.state === 'run' ? 'En cours' : 'Vide'}</span>`}</div></div>`;
}
function detail(k) {
  const d = S.days[k], c = calc(d);
  return `<div class="detail"><b style="text-transform:capitalize">${dl(k)}</b><br>
  Arrivée ${ft(d.a)} · Pause ${ft(d.bs)} → ${ft(d.be)} · Départ ${ft(d.e)}<br>
  ${c.ok ? `Matin ${fd(c.am)} · Après-midi ${fd(c.pmn)}<br>Travaillé <b>${fd(c.worked)}</b> · Pause ${fd(c.pause)}<br>Objectif ${fd(S.settings.daily)} · Ajustement validé ${fd(c.adj, 1)}<br>
  Solde <b class="${bc(c.bal)}">${fd(c.bal, 1)}</b>` : `<span class="neu">Horaires incomplets : aucun solde calculé.</span>`}
  ${d.note ? `<br><i>« ${esc(d.note)} »</i>` : ''}
  <div class="row"><button class="btn sm" data-act="edit" data-k="${k}"><i data-lucide="pencil"></i>Modifier</button><button class="btn sm danger" data-act="delday" data-k="${k}"><i data-lucide="trash-2"></i>Supprimer</button></div></div>`;
}
const empty = (t, s) => `<div class="empty"><i data-lucide="inbox"></i><b>${t}</b>${s}</div>`;

const PH = { pre: ['Ton stage démarre dans {n} jour(s) : prépare-toi, ça va être top !'],
  a: ['Bon début ! Chaque journée te fait progresser.', 'Tu prends tes marques, continue comme ça !', 'Premiers pas réussis, la suite sera encore mieux.'],
  b: ['Premier quart passé, belle régularité !', 'Tu apprends vite, et ça se voit !', 'Cap sur la moitié, bravo pour ton sérieux.'],
  c: ['Plus de la moitié faite : le plus dur est derrière toi !', 'Plus que {n} jour(s), tu gères !', 'Tu as pris de l’assurance, continue !'],
  d: ['Plus que {n} jour(s), tu es presque au bout !', 'La ligne d’arrivée approche, garde le rythme !', 'Encore {n} jour(s) et ce stage sera une belle réussite.'],
  e: ['Dernière ligne droite : {n} jour(s) !', 'T’es presque à la fin, finis en beauté !', 'Plus que {n} jour(s), donne tout !'],
  end: ['Stage terminé : bravo pour tout le chemin parcouru !'] };
function motiv() {
  const s = S.settings; if (!s.start || !s.end) return null;
  const t = todayISO(), D = (a, b) => Math.round((pd(b) - pd(a)) / 864e5), tot = Math.max(1, D(s.start, s.end)), el = D(s.start, t), left = D(t, s.end), r = el / tot;
  const k = t < s.start ? 'pre' : t > s.end ? 'end' : r < .25 ? 'a' : r < .5 ? 'b' : r < .75 ? 'c' : r < .9 ? 'd' : 'e', n = k === 'pre' ? D(t, s.start) : left, L = PH[k];
  return { pc: Math.max(0, Math.min(100, Math.round(r * 100))), txt: L[Math.floor(pd(t) / 864e5) % L.length].replace('{n}', n).replace(/\(s\)/g, n > 1 ? 's' : ''), sub: k === 'end' ? 'Fin le ' + dl(s.end, { day: 'numeric', month: 'long' }) : 'Fin le ' + dl(s.end, { day: 'numeric', month: 'long' }) + ', J-' + Math.max(0, left) };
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
  const h = nowHM(), nd = { ...d, [sl[0]]: h}, err = check(nd); if (err) return toast(err, 'err');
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

function vHome() {
  const st = stats(), t = todayISO(), d = S.days[t] || {}, c = calc(d), [lbl0, cl0] = statusLbl(c), lv = liveParts(d), lbl = lv && lv.paused ? 'En pause' : lbl0, cl = lv && !lv.paused ? 'live' : cl0, w = weekR(),
    wm = st.range(w[0], w[1]).reduce((a, r) => a + r.c.worked, 0), goal = S.settings.weekly, pc = goal ? Math.round(wm * 100 / goal) : 0;
  const rec = st.rows.slice().reverse().slice(0, 5);
  return `<div class="page"><h1>Bonjour</h1><p class="sub">${S.settings.company ? esc(S.settings.company) + ', ' : ''}${dl(t)}</p>
  <div class="cols"><div class="col">${S.settings.theme === 'noel' && window.Noel ? Noel.banner() : ''}
  <div class="card hero"><div class="between"><span class="lbl">Aujourd’hui</span><span class="badge ${cl}">${lbl}</span></div>
  <div class="big" ${c.ok ? `data-n="${c.worked}"` : lv ? 'id="live"' : ''}>${c.ok ? fd(c.worked) : lv ? lv.big : '— h —'}</div>${lv && !c.ok ? `<div class="set" id="liveSub">${lv.sub}</div>` : ''}
  <div class="kv"><div><div class="lbl">Début</div><div class="val">${ft(d.a)}</div></div><div><div class="lbl">Fin</div><div class="val">${ft(d.e)}</div></div>
  <div><div class="lbl">Pause</div><div class="val">${c.ok ? fd(c.pause) : '—'}</div></div><div><div class="lbl">Solde</div><div class="val ${c.ok ? bc(c.bal) : 'neu'}">${c.ok ? fd(c.bal, 1) : '—'}</div></div></div></div>
${punchCard(d)}
${new Date().getMonth() === 11 && S.settings.theme !== 'noel' ? '<button class="btn full" data-go="shop" style="margin-top:12px">🎄 Thème Noël exclusif dans la boutique</button>' : ''}
  ${(m => m ? `<div class="card" style="margin-top:12px"><div class="between"><span class="lbl">Ton stage</span><span class="badge">${m.pc} %</span></div><p style="margin:8px 0 0;font-weight:600;line-height:1.4">${m.txt}</p><div class="bar"><i style="width:${m.pc}%"></i></div><span class="set">${m.sub}</span></div>` : '')(motiv())}
  <h2>Cette semaine</h2><div class="card"><div class="between"><b>${fd(wm)} <span class="neu">/ ${fd(goal)}</span></b><span class="badge">${pc} %</span></div>
  <div class="bar"><i style="width:${Math.min(100, pc)}%"></i></div></div>
  </div><div class="col"><h2 class="first">Statistiques</h2><div class="grid">
  <div class="card"><div class="lbl">Heures travaillées</div><div class="val">${fd(st.worked)}</div></div>
  <div class="card"><div class="lbl">Moyenne par jour</div><div class="val">${fd(st.avg)}</div></div>
  <div class="card"><div class="lbl">Heures supplémentaires</div><div class="val pos">${fd(st.over)}</div></div>
  <div class="card"><div class="lbl">À récupérer (disponible)</div><div class="val ${bc(st.bal)}">${fd(st.bal, 1)}</div></div>
  <div class="card"><div class="lbl">Déjà récupérées</div><div class="val">${fd(st.rec)}</div></div>
  <div class="card"><div class="lbl">Journées enregistrées</div><div class="val">${st.n}</div></div></div>
  <h2>Dernières journées</h2>${rec.length ? rec.map(row).join('') : `<div class="card">${empty('Aucune journée', 'Ajoutez votre première journée depuis l’onglet Saisie.')}</div>`}</div></div></div>`;
}

function vEntry() {
  const k = editDate || todayISO(), d = S.days[k] || { ...S.settings.sched }, adj = parseInt(d.adj) || 0, T = (id, l, v, c = '') => `<label class="f ${c}">${l}<input type="text" autocomplete="off" data-t id="f-${id}" placeholder="09:30" value="${v || ''}"></label>`;
  return `<div class="page"><h1>Saisie</h1><p class="sub">${S.days[k] ? 'Modification d’une journée' : 'Nouvelle journée'}</p>
  <div class="cols"><div class="col"><div class="card ${d.type === 'rec' ? 'isrec' : ''}" id="ecard"><label class="f">Date<input type="date" id="f-date" value="${k}"></label>
  <label class="f">Type de journée<select id="f-type"><option value="">Journée normale</option><option value="rec" ${d.type === 'rec' ? 'selected' : ''}>Récupération (heures déduites du solde)</option></select></label>
  <button class="btn sm full" type="button" data-act="tpl" style="margin-bottom:14px"><i data-lucide="sparkles"></i>Appliquer la journée type</button>
  <div class="two">${T('a', 'Arrivée', d.a)}${T('bs', 'Départ en pause', d.bs, 'pf')}${T('be', 'Retour de pause', d.be, 'pf')}${T('e', 'Départ du stage', d.e)}</div>
  <div class="sep"></div><p class="set" style="margin:0 0 10px">Ajustement validé : un crédit ou un débit accordé, jamais compté comme temps travaillé.</p>
  <div class="two"><label class="f">Type<select id="f-sign"><option value="1">Crédit (+)</option><option value="-1" ${adj < 0 ? 'selected' : ''}>Débit (−)</option></select></label>
  <label class="f">Minutes<input type="number" id="f-adj" min="0" step="1" inputmode="numeric" placeholder="0" value="${adj ? Math.abs(adj) : ''}"></label></div>
  <label class="f">Commentaire<textarea id="f-note" rows="2">${esc(d.note)}</textarea></label></div>
  </div><div class="col"><h2 class="first">Calcul instantané</h2><div class="card" id="prev"></div>
  <div class="row" style="margin-top:14px"><button class="btn main" data-act="save"><i data-lucide="check"></i>Enregistrer</button>${S.days[k] ? '<button class="btn danger" data-act="delday" data-k="' + k + '"><i data-lucide="trash-2"></i>Supprimer</button>' : ''}</div></div></div></div>`;
}
const readForm = () => { const g = i => $('#f-' + i).value, tg = i => g(i).trim() ? (norm(g(i)) ?? 'xx') : ''; return { type: g('type'), date: g('date'), a: tg('a'), bs: g('type') === 'rec' ? '' : tg('bs'), be: g('type') === 'rec' ? '' : tg('be'), e: tg('e'), adj: (+g('sign')) * Math.max(0, parseInt(g('adj')) || 0), note: g('note').trim() }; };
function updatePrev() {
  const f = readForm(), err = check(f), c = calc(f), old = S.days[f.date] && calc(S.days[f.date]),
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

function filtered() {
  let r = stats().rows;
  if (per === 'week') { const w = weekR(); r = r.filter(x => x.k >= w[0] && x.k <= w[1]); } else if (per !== 'all') r = r.filter(x => x.k.startsWith(per));
  if (q.trim()) { const s = q.trim().toLowerCase(); r = r.filter(x => x.k.includes(s) || dl(x.k, { day: 'numeric', month: 'long', year: 'numeric' }).toLowerCase().includes(s) || dl(x.k, { day: '2-digit', month: '2-digit', year: 'numeric' }).includes(s)); }
  return r.slice().sort((a, b) => (a.k < b.k ? -1 : 1) * (asc ? 1 : -1));
}
function listHtml() {
  const r = filtered(); if (!r.length) return empty('Aucune journée', 'Aucun résultat pour ce filtre.');
  return r.map(x => row(x) + (openId === x.k ? detail(x.k) : '')).join('');
}
function vList() {
  const months = [...new Set(Object.keys(S.days).map(k => k.slice(0, 7)))].sort().reverse();
  return `<div class="filters"><input type="search" id="q" placeholder="Rechercher une date (03/12, décembre…)" value="${esc(q)}"><button class="btn" data-act="sort" aria-label="Inverser le tri"><i data-lucide="arrow-up-down"></i></button></div>
  <select id="per" style="margin:0 0 12px"><option value="all">Toutes les journées</option><option value="week" ${per === 'week' ? 'selected' : ''}>Cette semaine</option>
  ${months.map(m => `<option value="${m}" ${per === m ? 'selected' : ''}>${dl(m + '-01', { month: 'long', year: 'numeric' })}</option>`).join('')}</select><div id="list">${listHtml()}</div>`;
}
function vCal() {
  const y = calM.getFullYear(), m = calM.getMonth(), off = (new Date(y, m, 1).getDay() - S.settings.weekStart + 7) % 7, n = new Date(y, m + 1, 0).getDate(), t = todayISO();
  let cells = ''; for (let i = 0; i < off; i++) cells += '<span></span>';
  for (let i = 1; i <= n; i++) {
    const k = `${y}-${pad(m + 1)}-${pad(i)}`, d = S.days[k], c = d && calc(d), wd = pd(k).getDay();
    const past = k < t && wd > 0 && wd < 6 && (!S.settings.start || k >= S.settings.start) && (!S.settings.end || k <= S.settings.end);
    const dot = c ? (c.ok ? `<i class="${c.bal > 0 ? 'p' : c.bal < 0 ? 'n' : ''}"></i>` : '<i class="m"></i>') : past ? '<i class="m"></i>' : '';
    cells += `<button data-act="calday" data-k="${k}" class="${k === selDay ? 'sel' : ''} ${k === t ? 'today' : ''}">${i}${dot}</button>`;
  }
  const hd = [0, 1, 2, 3, 4, 5, 6].map(i => `<span class="h">${'DLMMJVS'[(S.settings.weekStart + i) % 7]}</span>`).join('');
  const sel = selDay ? (S.days[selDay] ? detail(selDay) : `<div class="detail neu">${dl(selDay)} : aucune donnée.<div class="row"><button class="btn sm" data-act="edit" data-k="${selDay}"><i data-lucide="plus"></i>Saisir cette journée</button></div></div>`) : '';
  return `<div class="card"><div class="between" style="margin-bottom:10px"><button class="btn sm ghost" data-act="pm" aria-label="Mois précédent"><i data-lucide="chevron-left"></i></button>
  <b style="text-transform:capitalize">${dl(`${y}-${pad(m + 1)}-01`, { month: 'long', year: 'numeric' })}</b><button class="btn sm ghost" data-act="nm" aria-label="Mois suivant"><i data-lucide="chevron-right"></i></button></div>
  <div class="cal">${hd}${cells}</div><div class="legend"><span class="pos">● Positive</span><span class="neg">● Négative</span><span style="color:var(--ac2)">● Équilibrée</span><span>○ Incomplète ou vide</span></div></div>${sel}`;
}
function weeksData() {
  const m = {}; stats().ok.forEach(r => { const w = weekR(pd(r.k))[0]; (m[w] ??= { w, wk: 0, bal: 0, n: 0 }); m[w].wk += r.c.worked; m[w].bal += r.c.bal; m[w].n++; });
  return Object.values(m).sort((a, b) => a.w < b.w ? 1 : -1);
}
/* Export PDF : le rapport est imprimé via la boîte d'impression (Enregistrer en PDF) */
function exportPDF() {
  const st = stats(), s = S.settings; if (!st.rows.length) return toast('Aucune journée à exporter.', 'err');
  const day = r => `<tr><td>${dl(r.k, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>${ft(r.d.a)}</td><td>${ft(r.d.bs)}</td><td>${ft(r.d.be)}</td><td>${ft(r.d.e)}</td><td>${r.c.ok ? fd(r.c.worked) : '—'}</td><td class="${r.c.ok ? bc(r.c.bal) : ''}">${r.c.ok ? fd(r.c.bal, 1) : '—'}</td><td>${r.d.type === 'rec' ? 'Récupération ' : ''}${esc(r.d.note)}</td></tr>`;
  const wk = weeksData().reverse().map(x => `<tr><td>Semaine du ${dl(x.w, { day: '2-digit', month: '2-digit' })}</td><td>${fd(x.wk)} / ${fd(s.weekly)}</td><td class="${bc(x.bal)}">${fd(x.bal, 1)}</td></tr>`).join('');
  $('#report').innerHTML = `<h1>Suivi de stage</h1><p>${esc(s.company)}${s.tutor ? ', tuteur : ' + esc(s.tutor) : ''}${s.start ? ', du ' + dl(s.start, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}${s.end ? ' au ' + dl(s.end, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</p>
  <p><b>Travaillé :</b> ${fd(st.worked)} &nbsp; <b>Objectifs :</b> ${fd(st.goal)} &nbsp; <b>Ajustements :</b> ${fd(st.adj, 1)} &nbsp; <b>Solde à récupérer :</b> ${fd(st.bal, 1)} &nbsp; <b>Récupérées :</b> ${fd(st.rec)}</p>
  <h3>Par semaine</h3><table><tr><th>Semaine</th><th>Travaillé</th><th>Solde</th></tr>${wk}</table>
  <h3>Détail des journées</h3><table><tr><th>Date</th><th>Arrivée</th><th>Pause</th><th>Retour</th><th>Départ</th><th>Travaillé</th><th>Solde</th><th>Note</th></tr>${st.rows.map(day).join('')}</table>`;
  setTimeout(() => window.print(), 150);
}
function vWeeks() {
  const L = weeksData(), mx = S.settings.weekly;
  return L.length ? L.map(x => { const pc = mx ? Math.round(x.wk * 100 / mx) : 0;
    return `<div class="card" style="margin-bottom:10px"><div class="between"><b>Semaine du ${dl(x.w, { day: 'numeric', month: 'short' })}</b><b class="${bc(x.bal)}">${fd(x.bal, 1)}</b></div><div class="bar"><i style="width:${Math.min(100, pc)}%"></i></div><span class="set">${fd(x.wk)} sur ${fd(mx)} max, ${x.n} jour${x.n > 1 ? 's' : ''}, ${pc} %</span></div>`; }).join('')
    : empty('Aucune semaine', 'Une semaine apparaît dès qu’une journée est complète.');
}
function vBal() {
  const st = stats(), w = weekR(), mo = todayISO().slice(0, 7), B = a => a.reduce((t, r) => t + r.c.bal, 0), wk = B(st.range(w[0], w[1])), mn = B(st.range(mo + '-01', mo + '-31'));
  const last = st.ok.slice(-14), mx = Math.max(30, ...last.map(r => Math.abs(r.c.bal)));
  const bars = last.map(r => `<div style="flex:1;position:relative;height:90px"><div style="position:absolute;left:15%;right:15%;border-radius:4px;background:var(${r.c.bal >= 0 ? '--pos' : '--neg'});height:${Math.max(2, Math.abs(r.c.bal) / mx * 44)}px;${r.c.bal >= 0 ? 'bottom:50%' : 'top:50%'}"></div></div>`).join('');
  const line = (l, v, s) => `<div class="between" style="padding:9px 0"><span class="lbl">${l}</span><b class="${s ? bc(v) : ''}">${fd(v, s)}</b></div>`;
  return `<div class="card hero"><span class="lbl">Solde global</span><div class="big ${bc(st.bal)}" data-n="${st.bal}" data-s="1">${fd(st.bal, 1)}</div><span class="lbl">Travaillé + ajustements − objectifs</span>
  ${last.length ? `<div style="display:flex;gap:3px;margin-top:14px;border-top:1px solid var(--bd);border-bottom:1px solid var(--bd)">${bars}</div><span class="set">Soldes des ${last.length} dernières journées</span>` : ''}</div>
  <h2>Détail</h2><div class="card">${line('Total travaillé', st.worked)}${line('Total des objectifs', st.goal)}${line('Heures supplémentaires', st.over)}${line('Déjà récupérées', st.rec)}${line('Ajustements validés', st.adj, 1)}<div class="sep" style="margin:4px 0"></div>${line('Solde de la semaine', wk, 1)}${line('Solde du mois', mn, 1)}</div>
  <p class="set" style="margin-top:12px">Une pause raccourcie n’est jamais comptée comme heure supplémentaire.</p>`;
}
function vHist() {
  const tabs = [['list', 'Journées'], ['cal', 'Calendrier'], ['weeks', 'Semaines'], ['bal', 'Solde']].map(([k, l]) => `<button data-act="seg" data-k="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('');
  return `<div class="page"><h1>Historique</h1><div class="seg">${tabs}</div>${sub === 'list' ? vList() : sub === 'cal' ? vCal() : sub === 'weeks' ? vWeeks() : vBal()}</div>`;
}
function vWizard() {
  const s = S.settings, p = s.sched, W = (id, l, v, t = 'text', x = '') => `<label class="f">${l}<input type="${t}" id="w-${id}" value="${esc(v)}" ${x}></label>`;
  return `<div class="page"><h1>Créer un stage</h1><p class="sub">${s.stageSet ? 'Tes journées déjà saisies sont conservées.' : 'Bienvenue ! Configure ton stage, tout reste modifiable ensuite.'}</p>
  <div class="card">${W('company', 'Entreprise', s.company)}${W('tutor', 'Tuteur de stage', s.tutor)}<div class="two">${W('start', 'Début du stage', s.start, 'date')}${W('end', 'Fin du stage', s.end, 'date')}</div></div>
  <h2>Horaires de la convention</h2><div class="card"><div class="two">${W('a', 'Arrivée', p.a)}${W('bs', 'Début de pause', p.bs)}${W('be', 'Fin de pause', p.be)}${W('e', 'Départ', p.e)}</div>
  <div class="two">${W('daily', 'Heures par jour', fdIn(s.daily))}${W('weekly', 'Heures par semaine (max)', fdIn(s.weekly))}</div></div>
  <div class="row" style="margin-top:14px"><button class="btn main" data-act="wiz"><i data-lucide="rocket"></i>${s.stageSet ? 'Enregistrer le stage' : 'Créer mon stage'}</button>${s.stageSet ? '<button class="btn" data-go="settings">Annuler</button>' : ''}</div></div>`;
}
const OPT = (k, l, opts, cur) => `<label class="f">${l}<select data-set="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
function vShop() {
  const s = S.settings, cards = Object.entries(THEMES).map(([id, t]) => `<button class="theme ${s.theme === id ? 'on' : ''}" data-act="theme" data-k="${id}" style="--tb:${t.bg};--ta:${t.ac};--tg:${t.g2}"><div class="pv"></div><b>${t.e} ${t.n}</b><span class="badge ${t.ex ? '' : 'neu'}">${t.ex ? 'Exclusif · Gratuit' : 'Gratuit'}</span>${s.theme === id ? '<em>Appliqué</em>' : ''}</button>`).join('');
  return `<div class="page"><h1>Boutique</h1><p class="sub">Tous les thèmes sont gratuits. Personnalise ensuite à ton goût.</p><div class="shop">${cards}</div>
  <h2>Personnaliser</h2><div class="card"><div class="lbl" style="margin-bottom:8px">Couleur d’accent</div><div class="sw">${['#8B5CF6', '#3B82F6', '#06b6d4', '#10B981', '#F59E0B', '#EC4899', '#EF4444'].map(c => `<button class="dot ${s.accent.toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="background:${c}" data-act="accent" data-k="${c}" aria-label="Accent ${c}"></button>`).join('')}<input type="color" data-set="accent" value="${s.accent}" aria-label="Couleur personnalisée"></div>
  ${OPT('fx', 'Effet de fond', [['none', 'Aucun'], ['snow', 'Neige'], ['stars', 'Étoiles'], ['petals', 'Pétales']], s.fx)}${OPT('radius', 'Arrondi des cartes', [['s', 'Discret'], ['m', 'Standard'], ['l', 'Très arrondi']], s.radius)}
  ${OPT('font', 'Police', [['sans', 'Moderne'], ['round', 'Arrondie'], ['serif', 'Élégante'], ['mono', 'Technique']], s.font)}${OPT('anim', 'Animations', [['1', 'Activées'], ['0', 'Réduites']], s.anim ? 1 : 0)}</div></div>`;
}
function vSet() {
  const s = S.settings, I = (k, l, t, v, x = '') => `<label class="f">${l}<input type="${t}" data-set="${k}" value="${esc(v)}" ${x}></label>`;
  const O = (k, l, opts, cur) => `<label class="f">${l}<select data-set="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  return `<div class="page"><h1>Réglages</h1><p class="sub">Tout est enregistré automatiquement.</p>
  <div class="row" style="margin-bottom:14px"><button class="btn main" data-go="shop"><i data-lucide="palette"></i>Boutique de thèmes</button><button class="btn" data-go="wizard"><i data-lucide="rocket"></i>Nouveau stage</button></div>
  <div class="card">${I('company', 'Entreprise', 'text', s.company)}${I('tutor', 'Tuteur de stage', 'text', s.tutor)}
  <div class="two">${I('start', 'Début du stage', 'date', s.start)}${I('end', 'Fin du stage', 'date', s.end)}</div>
  <div class="two">${I('sched.a', 'Arrivée', 'text', s.sched.a)}${I('sched.bs', 'Début de pause', 'text', s.sched.bs)}${I('sched.be', 'Fin de pause', 'text', s.sched.be)}${I('sched.e', 'Départ', 'text', s.sched.e)}</div>
  <div class="two">${I('daily', 'Objectif journalier (HH:MM)', 'text', fdIn(s.daily), 'placeholder="07:00"')}${I('weekly', 'Objectif hebdo (HH:MM)', 'text', fdIn(s.weekly), 'placeholder="35:00"')}</div>
  <div class="two">${O('weekStart', 'Premier jour de la semaine', [[1, 'Lundi'], [0, 'Dimanche'], [6, 'Samedi']], s.weekStart)}${O('h24', 'Format d’heure', [['1', '24 h'], ['0', '12 h']], s.h24 ? 1 : 0)}</div>
  <div class="two">${O('haptic', 'Retours haptiques', [['1', 'Activés'], ['0', 'Désactivés']], s.haptic ? 1 : 0)}</div>
  </div>
  <h2>Données</h2><div class="card"><div class="row"><button class="btn" data-act="csv"><i data-lucide="file-spreadsheet"></i>Export CSV</button><button class="btn" data-act="json"><i data-lucide="download"></i>Sauvegarde JSON</button></div>
  <div class="row" style="margin-top:10px"><button class="btn main" data-act="pdf"><i data-lucide="file-text"></i>Export PDF</button></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="imp"><i data-lucide="upload"></i>Restaurer un JSON</button><button class="btn danger" data-act="reset"><i data-lucide="trash-2"></i>Tout effacer</button></div>
  <p class="set" style="margin-top:12px">Les données restent sur cet appareil. Pensez à exporter une sauvegarde régulièrement.</p></div></div>`;
}

/* ───────── Réglages, import / export ───────── */
/* Boutique : tous les thèmes sont gratuits */
const THEMES = {
  dark: { n: 'Midnight', e: '🌌', bg: '#080810', ac: '#8B5CF6', g2: '#6366f1' }, amoled: { n: 'Noir pur', e: '⚫', bg: '#000000', ac: '#8B5CF6', g2: '#333355' },
  ocean: { n: 'Océan', e: '🌊', bg: '#06121c', ac: '#06b6d4', g2: '#3b82f6' }, forest: { n: 'Forêt', e: '🌲', bg: '#07130d', ac: '#10b981', g2: '#84cc16' },
  sunset: { n: 'Sunset', e: '🌅', bg: '#150b10', ac: '#fb7185', g2: '#f59e0b' }, neon: { n: 'Cyber néon', e: '⚡', bg: '#05050f', ac: '#22d3ee', g2: '#e879f9' },
  sakura: { n: 'Sakura', e: '🌸', bg: '#160c14', ac: '#f472b6', g2: '#c084fc', fx: 'petals' }, aurora: { n: 'Aurore', e: '✨', bg: '#06101a', ac: '#34d399', g2: '#a78bfa', fx: 'stars' },
  noel: { n: 'Noël', e: '🎄', bg: '#0a1410', ac: '#ef4444', g2: '#16a34a', fx: 'snow', ex: 1 }, light: { n: 'Clair', e: '☀️', bg: '#f3f1fb', ac: '#8B5CF6', g2: '#6366f1', light: 1 }
};
const FONTS = { sans: '"SF Pro Display",-apple-system,"Inter","Segoe UI",system-ui,sans-serif', serif: '"New York",Georgia,"Times New Roman",serif', mono: 'ui-monospace,"SF Mono",Menlo,Consolas,monospace', round: 'ui-rounded,"SF Pro Rounded",system-ui,sans-serif' };
function applyTheme() {
  const s = S.settings, t = THEMES[s.theme] || THEMES.dark, r = document.documentElement, v = (k, x) => r.style.setProperty(k, x);
  r.dataset.theme = t.light ? 'light' : 'dark'; r.dataset.th = s.theme; r.dataset.anim = s.anim ? '1' : '0'; v('--bg', t.bg); v('--ac', s.accent); v('--g2', t.g2);
  v('--rad', { s: '14px', m: '26px', l: '36px' }[s.radius] || '26px'); v('--font', FONTS[s.font] || FONTS.sans);
  document.querySelector('meta[name=theme-color]').content = t.bg; fx(s.fx); if (window.Noel) Noel.sync(s.theme === 'noel');
}
/* Effets de fond : neige à plusieurs profondeurs (vent, scintillement), étoiles filantes, pétales */
let fxT; const spr = {};
function sprite(rgb) { /* petit flocon doux, dessiné une seule fois puis recopié (léger pour le téléphone) */
  if (spr[rgb]) return spr[rgb]; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.4, `rgba(${rgb},.8)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return spr[rgb] = c;
}
function fx(kind) {
  const c = $('#fx'), x = c.getContext('2d'); cancelAnimationFrame(fxT); x.clearRect(0, 0, c.width, c.height);
  if (!kind || kind === 'none' || !S.settings.anim || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  c.width = innerWidth; c.height = innerHeight; const lt = (THEMES[S.settings.theme] || {}).light, R = Math.random, W = c.width, H = c.height;
  const N = kind === 'stars' ? 80 : kind === 'snow' ? 95 : 55, flake = sprite(lt ? '120,140,200' : '255,255,255');
  const P = Array.from({ length: N }, () => ({ x: R() * W, y: R() * H, z: .25 + R() * .75, s: R() * 6.3, r: R() * 3 + 1 }));
  let last = 0, shoot = null, nextShoot = 3000 + R() * 5000;
  const loop = t => { const dt = Math.min(40, t - last || 16) / 16.67; last = t; x.clearRect(0, 0, W, H);
    const wind = Math.sin(t / 4500) * .5 + .15;
    for (const p of P) { p.s += .02 * dt;
      if (kind === 'stars') { x.globalAlpha = (.25 + .75 * Math.abs(Math.sin(p.s * .6 + p.r))) * p.z; x.fillStyle = lt ? '#6d5bd0' : '#fff'; x.beginPath(); x.arc(p.x, p.y, p.r * .5 * p.z + .3, 0, 7); x.fill(); continue; }
      if (kind === 'snow') { p.y += (.35 + p.z * 1.5) * dt; p.x += (Math.sin(p.s) * .35 + wind) * p.z * dt * 1.4; const sz = 5 + p.z * 15; x.globalAlpha = .3 + p.z * .6; x.drawImage(flake, p.x - sz / 2, p.y - sz / 2, sz, sz);
        if (p.y > H + 10) { p.y = -10; p.x = R() * W; } if (p.x > W + 10) p.x = -10; if (p.x < -10) p.x = W + 10; continue; }
      p.y += .9 * p.z * dt + .3; p.x += (Math.sin(p.s) * 1.1 + wind * 1.5) * dt; if (p.y > H + 10) { p.y = -10; p.x = R() * W; }
      x.globalAlpha = .55 + .35 * p.z; x.fillStyle = p.r > 2.2 ? '#f9a8d4' : '#f472b6'; x.beginPath(); x.ellipse(p.x, p.y, p.r * 2.4 * p.z + 1, p.r * 1.2 * p.z + .6, p.s, 0, 7); x.fill(); }
    if (kind === 'stars') { nextShoot -= 16.67 * dt; if (!shoot && nextShoot < 0) { shoot = { x: W * (.4 + R() * .6), y: R() * H * .35, l: 0 }; nextShoot = 5000 + R() * 7000; }
      if (shoot) { shoot.l += 7 * dt; shoot.x -= 7 * dt * .9; shoot.y += 7 * dt * .45; const a = Math.max(0, 1 - shoot.l / 160), g = x.createLinearGradient(shoot.x, shoot.y, shoot.x + shoot.l * .9, shoot.y - shoot.l * .45);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.globalAlpha = 1; x.strokeStyle = g; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(shoot.x, shoot.y); x.lineTo(shoot.x + shoot.l * .9, shoot.y - shoot.l * .45); x.stroke(); if (a <= 0) shoot = null; } }
    fxT = requestAnimationFrame(loop); };
  fxT = requestAnimationFrame(loop);
}
function setSetting(el) {
  const k = el.dataset.set, v = el.value, s = S.settings;
  if (k.startsWith('sched.')) { const nv = norm(v), n = { ...s.sched, [k.slice(6)]: nv }; if (nv === null || check(n)) { toast(check(n) || 'Heure invalide.', 'err'); return render(); } s.sched = n; save(); return render(); }
  if (k === 'daily' || k === 'weekly') { const m = pm(v); if (m === null || m === 0) { toast('Format attendu : HH:MM (ex. 07:30).', 'err'); return render(); } s[k] = m; }
  else if (k === 'weekStart') s[k] = +v; else if (k === 'h24' || k === 'haptic') s[k] = v === '1'; else if (k === 'anim') s[k] = v === '1'; else s[k] = v;
  if (s.start && s.end && s.end < s.start) { toast('La date de fin précède la date de début.', 'err'); s.end = ''; }
  save(); applyTheme(); render();
}
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function exportCSV() {
  const L = ['Date;Arrivée;Départ pause;Retour pause;Départ;Travaillé (min);Pause (min);Objectif (min);Ajustement (min);Solde (min);Commentaire'];
  Object.keys(S.days).sort().forEach(k => { const d = S.days[k], c = calc(d); L.push([k, d.a, d.bs, d.be, d.e, c.ok ? c.worked : '', c.ok ? c.pause : '', c.ok ? S.settings.daily : '', d.adj || 0, c.ok ? c.bal : '', '"' + String(d.note || '').replace(/"/g, '""') + '"'].join(';')); });
  download('stagetrack-' + todayISO() + '.csv', '\ufeff' + L.join('\n'), 'text/csv;charset=utf-8'); toast('Export CSV prêt.');
}
function exportJSON() { download('stagetrack-sauvegarde-' + todayISO() + '.json', JSON.stringify(S, null, 2), 'application/json'); toast('Sauvegarde JSON prête.'); }
function importJSON(txt) {
  let o; try { o = JSON.parse(txt); } catch (e) { return toast('Fichier illisible : ce n’est pas un JSON valide.', 'err'); }
  if (!o || typeof o.days !== 'object' || Array.isArray(o.days) || !o.days) return toast('Sauvegarde invalide : les journées sont introuvables.', 'err');
  const days = {};
  for (const [k, d] of Object.entries(o.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') return toast('Entrée invalide dans la sauvegarde : ' + k, 'err');
    const x = {}; for (const f of ['a', 'bs', 'be', 'e']) x[f] = tm(d[f]) !== null ? d[f] : '';
    const bad = check(x); if (bad) return toast(`Journée ${k} incohérente : ${bad}`, 'err');
    x.adj = Math.trunc(+d.adj) || 0; x.note = String(d.note || '').slice(0, 500); days[k] = x;
  }
  const st = { ...DEF.settings, ...(o.settings || {}) }; st.sched = { ...DEF.settings.sched, ...st.sched }; if (check(st.sched) || Object.values(st.sched).some(x => tm(x) === null)) st.sched = { ...DEF.settings.sched }; if (!(st.daily > 0)) st.daily = 450; if (!(st.weekly > 0)) st.weekly = 2250;
  ask(`Remplacer vos données actuelles par cette sauvegarde (${Object.keys(days).length} journées) ?`).then(ok => { if (!ok) return; S = { v: 1, settings: st, days }; save(); applyTheme(); render(); toast('Sauvegarde restaurée.'); });
}

/* ───────── Navigation et événements ───────── */
const V = { wizard: vWizard, shop: vShop, home: vHome, entry: vEntry, history: vHist, settings: vSet };
function render() {
  document.querySelectorAll('#nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === (page === 'wizard' || page === 'shop' ? 'settings' : page)));
  $('#view').innerHTML = V[page](); const pg = $('#view > .page'); if (pg) pg.classList.toggle('wide', page === 'home' || page === 'entry');
  if (pendDir) { if (pg && S.settings.anim) pg.classList.add('slide-' + pendDir); pendDir = null; }
  if (window.lucide) lucide.createIcons(); if (page === 'entry') updatePrev(); syncLens();
  document.querySelectorAll('[data-n]').forEach(el => { if (!S.settings.anim) return; const n = +el.dataset.n, sg = !!el.dataset.s, t0 = performance.now();
    const f = t => { const p = Math.min(1, (t - t0) / 700); el.textContent = fd(Math.round(n * (1 - Math.pow(1 - p, 3))), sg); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); });
}
/* Navigation : la page glisse dans le sens de l'onglet choisi ; la bulle de verre suit */
const ORDER = ['home', 'entry', 'history', 'settings'], tabOf = p => p === 'wizard' || p === 'shop' ? 'settings' : p; let pendDir = null;
function go(p) { const f = ORDER.indexOf(tabOf(page)), t = ORDER.indexOf(tabOf(p)); pendDir = t > f ? 'f' : t < f ? 'b' : null; page = p; render(); scrollTo(0, 0); }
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
  if (!(await ask('Supprimer définitivement cette journée ?'))) return false;
  delete S.days[k]; openId = null; if (selDay === k) selDay = null; editDate = null; save(); haptic('success'); toast('Journée supprimée.'); page === 'entry' ? go('history') : render(); return true;
}
document.addEventListener('click', async e => {
  if (Date.now() < swBlock) return; /* clic fantôme juste après un balayage */
  if (e.target.closest('[data-go],[data-act],[data-open],.dot,.theme')) haptic();
  const nav = e.target.closest('[data-go]'); if (nav) { if (nav.dataset.go === 'entry') editDate = null; return go(nav.dataset.go); }
  const op = e.target.closest('[data-open]'); if (op) { openId = openId === op.dataset.open ? null : op.dataset.open; return renderList(); }
  const b = e.target.closest('[data-act]'); if (!b) return; const k = b.dataset.k;
  switch (b.dataset.act) {
    case 'save': saveDay(); break;
    case 'edit': editDate = k; go('entry'); break;
    case 'delday': await delDay(k); break;
    case 'punch': punch(); break;
    case 'unpunch': unpunch(); break;
    case 'seg': sub = k; render(); break;
    case 'sort': asc = !asc; renderList(); break;
    case 'calday': selDay = k; render(); break;
    case 'pm': calM = new Date(calM.getFullYear(), calM.getMonth() - 1, 1); selDay = null; render(); break;
    case 'nm': calM = new Date(calM.getFullYear(), calM.getMonth() + 1, 1); selDay = null; render(); break;
    case 'tpl': { const p = S.settings.sched; ['a', 'bs', 'be', 'e'].forEach(i => $('#f-' + i).value = p[i]); updatePrev(); toast('Journée type appliquée.'); break; }
    case 'accent': S.settings.accent = k; save(); applyTheme(); render(); break;
    case 'pdf': exportPDF(); break;
    case 'theme': { const t = THEMES[k]; Object.assign(S.settings, { theme: k, accent: t.ac, fx: t.fx || 'none' }); save(); applyTheme(); render(); toast(t.e + ' ' + t.n + ' appliqué'); break; }
    case 'wiz': { const g = i => $('#w-' + i).value.trim(), n = ['a', 'bs', 'be', 'e'].map(i => norm(g(i))), sc = { a: n[0], bs: n[1], be: n[2], e: n[3] }, d = pm(g('daily')), w = pm(g('weekly'));
      if (n.includes(null) || check(sc)) return toast(check(sc) || 'Horaires invalides (ex. 9h30).', 'err');
      if (!d || !w) return toast('Durées invalides (ex. 07:00 et 35:00).', 'err');
      if (!g('start') || !g('end') || g('end') < g('start')) return toast('Vérifie les dates de début et de fin.', 'err');
      Object.assign(S.settings, { company: g('company'), tutor: g('tutor'), start: g('start'), end: g('end'), sched: sc, daily: d, weekly: w, stageSet: true }); save(); toast('Stage créé 🚀'); go('home'); break; }
    case 'csv': exportCSV(); break;
    case 'json': exportJSON(); break;
    case 'imp': $('#file').value = ''; $('#file').click(); break;
    case 'reset': if (await ask('Effacer toutes les journées et réinitialiser les réglages ? Cette action est irréversible.') && await ask('Dernière confirmation : tout supprimer ?')) { S = JSON.parse(JSON.stringify(DEF)); save(); applyTheme(); render(); toast('Données effacées.'); } break;
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'f-type') $('#ecard').classList.toggle('isrec', e.target.value === 'rec');
  if (e.target.closest('#prev,#view') && page === 'entry' && e.target.id?.startsWith('f-') && e.target.id !== 'f-date') updatePrev();
  if (e.target.id === 'q') { q = e.target.value; renderList(); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.set) setSetting(el);
  else if (el.id === 'per') { per = el.value; renderList(); }
  else if (el.dataset.t) { const n = el.value.trim() ? norm(el.value) : ''; if (n === null) { toast('Heure invalide (ex. 9, 930 ou 9h30).', 'err'); el.value = ''; } else el.value = n; updatePrev(); }
  else if (el.id === 'f-date') { editDate = el.value || null; render(); }
  else if (el.id === 'file' && el.files[0]) { const r = new FileReader(); r.onload = () => importJSON(r.result); r.onerror = () => toast('Lecture du fichier impossible.', 'err'); r.readAsText(el.files[0]); }
});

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
    ['Incomplète', calc(D('09:00', '', '', ''), 450), { ok: false }],
  ];
  let fail = 0; cases.forEach(([n, r, exp]) => { const good = Object.entries(exp).every(([k, v]) => r[k] === v); if (!good) fail++; console.log(good ? '✔' : '✘', n, r); });
  const inc = check(D('09:00', '08:00', '', '')) !== null && check(D('09:00', '12:00', '11:00', '')) !== null; if (!inc) fail++;
  console.log(inc ? '✔' : '✘', 'Horaires incohérents refusés');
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

/* ───────── Raccourcis clavier (ordinateur) : 1 à 4 = onglets, P = pointer ───────── */
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('#dlg').open) return;
  const i = '1234'.indexOf(e.key); if (i >= 0) { if (ORDER[i] === 'entry') editDate = null; return go(ORDER[i]); }
  if ((e.key === 'p' || e.key === 'P') && page === 'home') punch();
});

/* ───────── Application installable et hors ligne ───────── */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const had = !!navigator.serviceWorker.controller;
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Mise à jour installée : relance l’appli pour en profiter.'); });
}

applyTheme(); render();
if (location.hash === '#tests') StageTrackTests();
if (window.addEventListener) addEventListener('resize', () => { fx(S.settings.fx); syncLens(true); if (window.Noel) Noel.sync(S.settings.theme === 'noel'); });
addEventListener('load', () => syncLens(true));
setTimeout(() => $('#intro')?.remove?.(), S.settings.anim ? 1700 : 50);
