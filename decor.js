'use strict';
/* StageTrack — decor.js : décors animés, chargés seulement quand un décor est affiché (voir needDecor dans script.js).
   Tout est dessiné en SVG/CSS, aucune image.
   Decor.banner(id, {big, small}) → carte illustrée de l'accueil (ciel + paysage + texte)
   Decor.sync(id | null)          → paysage fixe en bas de l'écran (+ calque du haut pour l'aurore)
   Les paysages sont dessinés dans un repère 400 × 160 ; la carte (360 × 210) les recadre. */
const Decor = (() => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, R = (a, b) => a + rnd() * (b - a), f = n => (+n).toFixed(1);
  let root = null, curId = null;

  /* ── éléments réutilisables ── */
  const pine = (x, y, h, c) => `<path d="M${f(x)} ${f(y - h)}L${f(x + h * .28)} ${f(y - h * .45)}L${f(x + h * .17)} ${f(y - h * .45)}L${f(x + h * .36)} ${f(y)}L${f(x - h * .36)} ${f(y)}L${f(x - h * .17)} ${f(y - h * .45)}L${f(x - h * .28)} ${f(y - h * .45)}Z" fill="${c}"/>`;
  const stars = (n, w, h, cls = 'dc-tw') => Array.from({ length: n }, () => `<circle class="${cls}" cx="${f(R(0, w))}" cy="${f(R(0, h))}" r="${f(R(.4, 1.3))}" fill="#fff" style="animation-delay:${f(R(0, 3))}s"/>`).join('');
  const glow = (id, c, o = .55) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
  const moon = (p, x, y, r, c = '#fff6d8') => `<circle cx="${x}" cy="${y}" r="${r * 2.8}" fill="url(#${p}mg)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x - r * .35}" cy="${y - r * .2}" r="${r * .22}" fill="#000" opacity=".07"/><circle cx="${x + r * .3}" cy="${y + r * .35}" r="${r * .15}" fill="#000" opacity=".07"/>`;

  /* ── Sakura : cerisiers en fleurs, torii, pétales ── */
  function blossom(cx, cy, r, n) {
    let s = ''; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = rnd() * r, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * .7;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R(r * .26, r * .48))}" fill="${['#fbcfe8', '#f9a8d4', '#f472b6', '#fce7f3', '#f9a8d4'][i % 5]}"/>`; }
    return s;
  }
  function cherry(x, y, s) {
    const S = v => f(v * s), br = `M${f(x - 1 * s)} ${f(y - 26 * s)}C${f(x - 6 * s)} ${f(y - 36 * s)} ${f(x - 10 * s)} ${f(y - 42 * s)} ${f(x - 20 * s)} ${f(y - 48 * s)}M${f(x + 1 * s)} ${f(y - 22 * s)}C${f(x + 8 * s)} ${f(y - 32 * s)} ${f(x + 14 * s)} ${f(y - 42 * s)} ${f(x + 25 * s)} ${f(y - 50 * s)}M${f(x)} ${f(y - 30 * s)}C${f(x + 1 * s)} ${f(y - 44 * s)} ${f(x + 2 * s)} ${f(y - 52 * s)} ${f(x)} ${f(y - 62 * s)}`;
    return `<path d="M${f(x - 5 * s)} ${f(y)}C${f(x - 3 * s)} ${f(y - 12 * s)} ${f(x - 4 * s)} ${f(y - 22 * s)} ${f(x - 2 * s)} ${f(y - 32 * s)}L${f(x + 2 * s)} ${f(y - 32 * s)}C${f(x + 3 * s)} ${f(y - 20 * s)} ${f(x + 3 * s)} ${f(y - 10 * s)} ${f(x + 6 * s)} ${f(y)}Z" fill="#5b3440"/>
      <path d="${br}" stroke="#5b3440" stroke-width="${S(2.6)}" fill="none" stroke-linecap="round"/>
      <g class="dc-sway" style="animation-delay:${f(-R(0, 4))}s">${blossom(x - 19 * s, y - 50 * s, 15 * s, 13)}${blossom(x + 25 * s, y - 53 * s, 15 * s, 13)}${blossom(x, y - 64 * s, 18 * s, 16)}${blossom(x + 4 * s, y - 46 * s, 13 * s, 9)}</g>`;
  }
  const torii = (x, y) => `<g><rect x="${x - 15}" y="${y - 30}" width="3.6" height="30" fill="#c2262e"/><rect x="${x + 11.4}" y="${y - 30}" width="3.6" height="30" fill="#c2262e"/><rect x="${x - 19}" y="${y - 25}" width="38" height="2.8" fill="#c2262e"/>
    <path d="M${x - 24} ${y - 34}Q${x} ${y - 30} ${x + 24} ${y - 34}L${x + 22} ${y - 29.5}Q${x} ${y - 26.5} ${x - 22} ${y - 29.5}Z" fill="#a51d24"/><rect x="${x - 1.5}" y="${y - 30}" width="3" height="5" fill="#c2262e"/></g>`;
  function sakuraLand(p) {
    seed = 3; let pet = ''; for (let i = 0; i < 26; i++) pet += `<ellipse cx="${f(R(0, 400))}" cy="${f(R(142, 158))}" rx="${f(R(1, 2.2))}" ry="${f(R(.6, 1.1))}" fill="#f9a8d4" opacity="${f(R(.5, .9))}"/>`;
    return `<path d="M0 106C60 88 120 100 190 92C260 84 330 98 400 88V160H0Z" fill="#c98bb0" opacity=".45"/>
      <path d="M0 128C80 112 170 128 250 120C320 114 370 122 400 118V160H0Z" fill="#9fd3a6"/>${torii(152, 124)}
      ${cherry(250, 128, .72)}${cherry(46, 142, 1.15)}${cherry(354, 138, 1.05)}
      <path d="M0 146C90 136 200 150 300 142C350 138 390 142 400 140V160H0Z" fill="#86c495"/>${pet}`;
  }
  function sakuraSky(p) {
    seed = 21; let fall = ''; for (let i = 0; i < 16; i++) fall += `<ellipse class="dc-pf" cx="${f(R(20, 380))}" cy="-6" rx="${f(R(1.6, 2.8))}" ry="${f(R(.9, 1.5))}" fill="${i % 2 ? '#fbcfe8' : '#f472b6'}" style="animation-duration:${f(R(6, 11))}s;animation-delay:-${f(R(0, 10))}s"/>`;
    return { defs: glow(p + 'sg', '#ffe1ec', .9), back: `<circle cx="292" cy="76" r="56" fill="url(#${p}sg)"/><circle cx="292" cy="76" r="20" fill="#ffe8f0" opacity=".92"/>
      <path d="M140 132L212 72Q220 65 228 72L306 132Z" fill="#8a5a8c" opacity=".55"/><path d="M200 82L212 72Q220 65 228 72L240 82L232 79L226 84L219 78L212 84Z" fill="#fff" opacity=".85"/>`, front: fall };
  }

  /* ── Aurore : montagnes, lac, sapins, ciel étoilé ── */
  function auroraLand(p) {
    seed = 9; let trees = ''; for (let i = 0; i < 34; i++) { const x = R(-5, 405); if (x > 150 && x < 250 && rnd() < .7) continue; trees += pine(x, 131 + R(0, 3), R(9, 22), '#06111f'); }
    return `<defs><linearGradient id="${p}lk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#164c5a"/><stop offset="1" stop-color="#071421"/></linearGradient></defs>
      <path d="M0 112L40 78L70 94L110 56L150 90L190 72L240 102L282 60L330 94L370 74L400 90V160H0Z" fill="#1d2d4d"/>
      <path d="M99 66L110 56L122 67L116 64L110 69L104 64Z M271 70L282 60L294 71L288 68L282 73L276 68Z" fill="#e8f1ff" opacity=".8"/>
      <path d="M0 124L50 102L90 117L140 98L200 121L262 106L320 123L360 110L400 119V160H0Z" fill="#132038"/>
      <rect x="0" y="130" width="400" height="30" fill="url(#${p}lk)"/><rect class="dc-shim" x="0" y="133" width="400" height="5" fill="#34d399" opacity=".18"/><rect class="dc-shim s2" x="0" y="141" width="400" height="3" fill="#a78bfa" opacity=".14"/>
      ${trees}<path d="M0 150C100 144 220 154 400 146V160H0Z" fill="#050d18"/>`;
  }
  function auroraSky(p) {
    seed = 17;
    return { defs: `<linearGradient id="${p}a1" x1="0" x2="1"><stop offset="0" stop-color="#34d399" stop-opacity="0"/><stop offset=".3" stop-color="#34d399"/><stop offset=".65" stop-color="#22d3ee"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></linearGradient>
      <linearGradient id="${p}a2" x1="0" x2="1"><stop offset="0" stop-color="#a78bfa" stop-opacity="0"/><stop offset=".4" stop-color="#a78bfa"/><stop offset=".8" stop-color="#34d399"/><stop offset="1" stop-color="#34d399" stop-opacity="0"/></linearGradient>
      <filter id="${p}bl" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>${glow(p + 'mg', '#fff6d8', .5)}`,
      back: `${stars(46, 360, 120)}${moon(p, 318, 34, 10)}
      <g filter="url(#${p}bl)"><g class="dc-ab"><path d="M-30 66C50 26 120 92 200 50S320 36 400 58" stroke="url(#${p}a1)" stroke-width="22" fill="none" opacity=".75"/></g>
      <g class="dc-ab b2"><path d="M-30 94C60 60 150 112 236 76S340 72 400 88" stroke="url(#${p}a2)" stroke-width="15" fill="none" opacity=".6"/></g></g>
      <g class="dc-shoot"><line x1="0" y1="0" x2="26" y2="-10" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></g>`, front: '' };
  }

  /* ── Forêt aux lucioles ── */
  function forestLand(p) {
    seed = 13; let back = '', front = '', ff = '';
    for (let i = 0; i < 30; i++) back += pine(R(-10, 410), 122 + R(0, 4), R(26, 52), '#133a27');
    for (const x of [8, 30, 372, 394, 120, 290]) front += pine(x + R(-4, 4), 152, R(58, 88), '#081a10');
    for (let i = 0; i < 18; i++) { const x = f(R(10, 390)), y = f(R(70, 148)); ff += `<g class="dc-ff" style="animation-delay:-${f(R(0, 6))}s;animation-duration:${f(R(5, 9))}s"><circle cx="${x}" cy="${y}" r="4.2" fill="#ffe58a" opacity=".25"/><circle class="dc-bl" cx="${x}" cy="${y}" r="1.4" fill="#fff4b8" style="animation-delay:-${f(R(0, 3))}s"/></g>`; }
    const mush = (x, y, s) => `<rect x="${f(x - 1.2 * s)}" y="${f(y - 5 * s)}" width="${f(2.4 * s)}" height="${f(5 * s)}" rx="1" fill="#f1e4cf"/><path d="M${f(x - 5 * s)} ${f(y - 4.5 * s)}Q${f(x)} ${f(y - 11 * s)} ${f(x + 5 * s)} ${f(y - 4.5 * s)}Z" fill="#dc2626"/><circle cx="${f(x - 1.5 * s)}" cy="${f(y - 7 * s)}" r="${f(.8 * s)}" fill="#fff"/><circle cx="${f(x + 2 * s)}" cy="${f(y - 6 * s)}" r="${f(.6 * s)}" fill="#fff"/>`;
    return `${back}<path d="M0 122C80 112 160 126 240 118C320 110 370 120 400 116V160H0Z" fill="#0f2e1f"/>${front}
      <path d="M0 146C100 138 200 150 300 144C350 141 390 144 400 142V160H0Z" fill="#0a2015"/>${mush(180, 148, 1.2)}${mush(192, 150, .8)}${mush(330, 146, 1)}${ff}`;
  }
  function forestSky(p) { seed = 31; return { defs: glow(p + 'mg', '#e9ffd8', .45), back: `${stars(22, 360, 90)}${moon(p, 64, 40, 11, '#f4ffe6')}`, front: '' }; }

  /* ── Côte Atlantique : mer, phare, sable ── */
  function beachLand(p) {
    seed = 5; let gl = ''; for (let i = 0; i < 14; i++) gl += `<rect class="dc-tw" x="${f(R(0, 300))}" y="${f(R(99, 120))}" width="${f(R(3, 8))}" height="1" rx=".5" fill="#fff" style="animation-delay:${f(R(0, 3))}s"/>`;
    const wave = y => { let d = `M-40 ${y}`; for (let x = -40; x < 440; x += 20) d += ` q5 -2.6 10 0 t10 0`; return d; };
    return `<defs><linearGradient id="${p}sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e7490"/><stop offset="1" stop-color="#22a6b8"/></linearGradient>
      <linearGradient id="${p}sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6e7c1"/><stop offset="1" stop-color="#e6c98f"/></linearGradient>${glow(p + 'lg', '#fff3b0', .8)}</defs>
      <rect x="0" y="96" width="400" height="40" fill="url(#${p}sea)"/>${gl}
      <g class="dc-wave"><path d="${wave(108)}" stroke="#a5f3fc" stroke-width="1.2" fill="none" opacity=".55"/></g><g class="dc-wave w2"><path d="${wave(118)}" stroke="#cffafe" stroke-width="1.2" fill="none" opacity=".45"/></g>
      <path d="M300 112Q318 92 344 96Q372 88 400 98V136H296Z" fill="#475569"/><path d="M310 112Q326 102 344 104Q366 98 386 104" stroke="#64748b" stroke-width="2" fill="none"/>
      <path d="M342 100L346 50H360L364 100Z" fill="#f8fafc"/><path d="M343.2 86L344.4 72H361.6L362.8 86Z M345.3 62L345.8 56H360.2L360.7 62Z" fill="#dc2626"/>
      <rect x="344" y="42" width="18" height="9" rx="1.5" fill="#1f2937"/><rect class="dc-lamp" x="346" y="43.5" width="14" height="6" fill="#fde68a"/><path d="M342 42L353 34L364 42Z" fill="#dc2626"/>
      <circle class="dc-lamp" cx="353" cy="46" r="16" fill="url(#${p}lg)"/><path class="dc-beam" d="M353 46L250 30L250 58Z" fill="#fff7c2" opacity=".2"/><path class="dc-beam b2" d="M353 46L400 32L400 58Z" fill="#fff7c2" opacity=".2"/>
      <path class="dc-foam" d="M0 128C70 122 150 132 230 126C290 121 340 128 400 124" stroke="#fff" stroke-width="2.4" fill="none" opacity=".75"/>
      <path d="M0 130C90 120 180 134 270 126C330 121 380 128 400 124V160H0Z" fill="url(#${p}sand)"/>
      <g transform="translate(86 128)"><rect x="-.8" y="-26" width="1.6" height="28" fill="#78350f"/><path d="M-20 -24Q0 -40 20 -24Z" fill="#f97316"/><path d="M-20 -24Q-10 -36 0 -37Q-4 -30 -6.5 -24Z M6.5 -24Q4 -30 0 -37Q10 -36 20 -24Z" fill="#fff" opacity=".9"/></g>
      <rect x="104" y="136" width="22" height="9" rx="2" fill="#38bdf8" transform="rotate(-6 115 140)"/><path d="M206 148q3 -5 6 0z M250 152q2.5 -4 5 0z" fill="#fca5a5"/>`;
  }
  function beachSky(p) {
    seed = 41; const gull = (x, y, d) => `<g class="dc-gull" style="animation-delay:-${d}s"><path d="M${x} ${y}q4 -4 8 0q4 -4 8 0" stroke="#334155" stroke-width="1.3" fill="none" stroke-linecap="round"/></g>`;
    return { defs: glow(p + 'sun', '#fff7c2', .9), back: `<circle cx="268" cy="44" r="58" fill="url(#${p}sun)"/><circle cx="268" cy="44" r="17" fill="#fff4b3"/>
      <g class="dc-cloud"><ellipse cx="180" cy="74" rx="30" ry="8" fill="#fff" opacity=".7"/><ellipse cx="196" cy="69" rx="16" ry="8" fill="#fff" opacity=".7"/></g>`, front: gull(150, 70, 2) + gull(180, 82, 7) + gull(120, 88, 12) };
  }

  /* ── Nuit d'octobre : citrouilles, arbre nu, maison, chauves-souris ── */
  function octoberLand(p) {
    seed = 23;
    const pk = (x, y, s) => `<g><ellipse cx="${x}" cy="${y}" rx="${10 * s}" ry="${8 * s}" fill="#f97316"/><ellipse cx="${x}" cy="${y}" rx="${4 * s}" ry="${8 * s}" fill="#ea580c"/><path d="M${x - 1 * s} ${y - 8 * s}q1 -4 3 -5" stroke="#365314" stroke-width="${2 * s}" fill="none"/>
      <g class="dc-pk" style="animation-delay:-${f(R(0, 2))}s"><path d="M${x - 5 * s} ${y - 2 * s}l2.5 ${-3 * s}l2.5 ${3 * s}Z M${x + 1 * s} ${y - 2 * s}l2.5 ${-3 * s}l2.5 ${3 * s}Z M${x - 5 * s} ${y + 2 * s}q5 ${4 * s} ${10 * s} 0q-2.5 ${1.2 * s} -5 ${.4 * s}q-2.5 ${.8 * s} -5 ${-.4 * s}Z" fill="#fde047"/></g></g>`;
    let fence = ''; for (let x = 196; x < 300; x += 9) fence += `<path d="M${x} 140V128l2 -3l2 3V140Z" fill="#1a0f2a"/>`;
    return `<defs>${glow(p + 'pg', '#fb923c', .5)}</defs><path d="M0 116C70 98 150 112 220 104C300 96 360 108 400 102V160H0Z" fill="#2a1442"/>
      <path d="M318 106V80L340 64L362 80V106Z" fill="#150a24"/><path d="M314 82L340 60L366 82Z" fill="#100719"/><rect x="350" y="66" width="5" height="12" fill="#150a24"/>
      <rect class="dc-win" x="326" y="86" width="7" height="8" fill="#fbbf24"/><rect class="dc-win w2" x="346" y="86" width="7" height="8" fill="#fbbf24"/><circle cx="340" cy="74" r="3" fill="#fbbf24" opacity=".8"/>
      <path d="M44 140C46 116 42 100 48 80M47 104C36 94 30 86 20 82M48 92C58 82 66 78 76 70M47 86C44 74 38 66 34 58M58 82C60 72 64 66 70 60M30 88L22 92M66 76L74 80" stroke="#140a22" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M0 134C90 124 200 138 300 130C350 126 390 130 400 128V160H0Z" fill="#1d0f30"/>${fence}
      <circle cx="140" cy="146" r="26" fill="url(#${p}pg)"/>${pk(130, 146, 1)}${pk(158, 150, .75)}${pk(252, 148, .9)}
      <g class="dc-fog"><ellipse cx="120" cy="142" rx="120" ry="8" fill="#e9d5ff" opacity=".08"/><ellipse cx="320" cy="150" rx="110" ry="7" fill="#e9d5ff" opacity=".07"/></g>`;
  }
  function octoberSky(p) {
    seed = 29; const bat = (x, y, d) => `<g class="dc-bat" style="animation-delay:-${d}s"><g class="dc-flap"><path d="M${x} ${y}q-4 -5 -9 -3q2 2 2 4q-3 -1 -5 1q5 1 8 4zM${x} ${y}q4 -5 9 -3q-2 2 -2 4q3 -1 5 1q-5 1 -8 4z" fill="#140a22"/></g></g>`;
    return { defs: glow(p + 'mg', '#ffd9a0', .55), back: `${stars(20, 360, 80)}${moon(p, 290, 54, 22, '#ffe4b5')}`, front: bat(80, 50, 0) + bat(130, 34, 5) + bat(60, 76, 9) };
  }

  /* ── Ville néon ── */
  function cityLand(p) {
    seed = 37; let back = '', front = '', x = -4;
    while (x < 404) { const w = R(16, 30), h = R(30, 70); back += `<rect x="${f(x)}" y="${f(126 - h)}" width="${f(w)}" height="${f(h + 34)}" fill="#1b1440"/>`; x += w + R(1, 4); }
    x = -6; const C = ['#22d3ee', '#f0abfc', '#fde68a'];
    while (x < 406) { const w = R(22, 42), h = R(34, 96), top = 148 - h; front += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" fill="#0d0a1f"/>`;
      for (let yy = top + 6; yy < 142; yy += 8) for (let xx = x + 4; xx < x + w - 5; xx += 7) if (rnd() < .38) front += `<rect ${rnd() < .18 ? `class="dc-win" style="animation-delay:-${f(R(0, 7))}s"` : ''} x="${f(xx)}" y="${f(yy)}" width="3" height="4" fill="${C[Math.floor(rnd() * 3)]}" opacity="${f(R(.55, .95))}"/>`;
      if (h > 80) front += `<path d="M${f(x + w / 2)} ${f(top)}V${f(top - 14)}" stroke="#2a2250" stroke-width="1.5"/><circle class="dc-blink" cx="${f(x + w / 2)}" cy="${f(top - 15)}" r="1.8" fill="#ef4444"/>`;
      x += w + R(2, 6); }
    return `${back}${front}<rect class="dc-neon" x="170" y="84" width="40" height="11" rx="3" fill="none" stroke="#f472b6" stroke-width="1.6"/><rect class="dc-neon n2" x="176" y="88" width="28" height="3" rx="1.5" fill="#22d3ee"/>
      <rect x="0" y="148" width="400" height="12" fill="#07051a"/><path d="M0 154H400" stroke="#fde68a" stroke-width="1" stroke-dasharray="10 12" opacity=".45"/>`;
  }
  function citySky(p) {
    return { defs: `<linearGradient id="${p}sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#ec4899"/></linearGradient>
      <mask id="${p}sm"><rect width="360" height="210" fill="#fff"/>${[78, 86, 93, 99, 104].map((y, i) => `<rect x="0" y="${y}" width="360" height="${1.5 + i * .7}" fill="#000"/>`).join('')}</mask>`,
      back: `${(seed = 43, stars(30, 360, 70))}<circle cx="180" cy="98" r="44" fill="url(#${p}sun)" mask="url(#${p}sm)" opacity=".9"/>`, front: '' };
  }

  /* ── Sommet : montagne, drapeau, nuages ── */
  function summitLand(p) {
    return `<path d="M0 110L50 80L90 96L140 66L170 84L200 70L260 100L320 72L360 90L400 78V160H0Z" fill="#3a4a72" opacity=".75"/>
      <path d="M50 160L220 40L390 160Z" fill="#2b3656"/><path d="M220 40L390 160H262L236 96Z" fill="#222b45"/>
      <path d="M220 40L196 57L204 60L212 55L220 62L229 55L238 60L244 57Z" fill="#eef4ff"/><path d="M220 40L244 57L238 60L229 55L226 58Z" fill="#cbd5e1"/>
      <path d="M220 40V20" stroke="#e5e7eb" stroke-width="1.4"/><path class="dc-flag" d="M220.7 20.5H236L232 25.5L236 30.5H220.7Z" fill="#ef4444"/>
      <g class="dc-cloud"><ellipse cx="120" cy="96" rx="34" ry="7" fill="#fff" opacity=".5"/><ellipse cx="138" cy="91" rx="18" ry="7" fill="#fff" opacity=".5"/></g>
      <g class="dc-cloud c2"><ellipse cx="320" cy="110" rx="30" ry="6" fill="#fff" opacity=".45"/><ellipse cx="306" cy="106" rx="14" ry="6" fill="#fff" opacity=".45"/></g>
      <path d="M0 140L60 118L110 134L170 120L230 140L290 124L350 138L400 128V160H0Z" fill="#1d2540"/>`;
  }
  function summitSky(p) { seed = 47; return { defs: glow(p + 'sun', '#ffd28a', .85), back: `${stars(14, 360, 50)}<circle cx="76" cy="118" r="60" fill="url(#${p}sun)"/><circle cx="76" cy="118" r="18" fill="#ffe1a8"/>`, front: '' }; }

  /* sky : couleurs du ciel de la carte ; ink : couleur du texte ; top : calque fixe en haut de l'écran */
  const SC = {
    sakura: { sky: ['#3b1838', '#f3a9c6'], land: sakuraLand, extra: sakuraSky, sub: '#ffe4ef' },
    aurora: { sky: ['#030a17', '#0d2b40'], land: auroraLand, extra: auroraSky, sub: '#c7f9e6', top: '<div class="dc-aur"><i></i><i></i><i></i></div>' },
    forest: { sky: ['#04110b', '#1d4632'], land: forestLand, extra: forestSky, sub: '#d9f99d' },
    beach: { sky: ['#4fb0e6', '#fde8c4'], land: beachLand, extra: beachSky, sub: '#f0f9ff' },
    october: { sky: ['#12061f', '#53206a'], land: octoberLand, extra: octoberSky, sub: '#fed7aa' },
    city: { sky: ['#090418', '#3b0a4f'], land: cityLand, extra: citySky, sub: '#f5d0fe' },
    summit: { sky: ['#1b2a52', '#f4a46f'], land: summitLand, extra: summitSky, sub: '#ffedd5' }
  };

  function banner(id, info) {
    const sc = SC[id]; if (!sc) return ''; const p = 'b' + id, ex = sc.extra(p), land = sc.land(p);
    return `<div class="dc-card dc-${id}"><svg viewBox="0 0 360 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sc.sky[0]}"/><stop offset="1" stop-color="${sc.sky[1]}"/></linearGradient>${ex.defs}</defs>
      <rect width="360" height="210" fill="url(#${p}sky)"/>${ex.back}<g transform="translate(-20 50)">${land}</g>${ex.front}</svg>
      <div class="dc-txt"><b>${info && info.big || ''}</b><span style="color:${sc.sub}">${info && info.small || ''}</span></div></div>`;
  }
  function sync(id) {
    if (id === curId && (root || !id)) return; curId = id;
    if (root) { root.remove(); root = null; }
    const sc = SC[id]; if (!sc) return;
    root = document.createElement('div'); root.id = 'decor'; root.className = 'dc-' + id; root.setAttribute('aria-hidden', 'true');
    root.innerHTML = (sc.top || '') + `<svg class="dc-land" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice">${sc.land('f' + id)}</svg>`;
    const fxc = document.getElementById('fx'); document.body.insertBefore(root, fxc || null); /* sous les particules */
  }
  return { banner, sync, ids: Object.keys(SC) };
})();
window.Decor = Decor;
