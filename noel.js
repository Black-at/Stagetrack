'use strict';
/* StageTrack — noel.js : décor animé du thème Noël (tout est dessiné en SVG/CSS, aucune image).
   Noel.banner()  → carte de l'accueil : père Noël, sapin illuminé, aurore, compte à rebours
   Noel.sync(on)  → décor fixe : guirlande lumineuse, collines enneigées avec chalet, traîneau qui passe */
const Noel = (() => {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, C = ['c0', 'c1', 'c2', 'c3'];
  let root = null;

  /* Jours restant avant Noël (reste valable jusqu'au 31 décembre, puis vise l'année suivante) */
  function left() {
    const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    let d = Math.round((new Date(n.getFullYear(), 11, 25) - t) / 864e5);
    if (d < -6) d = Math.round((new Date(n.getFullYear() + 1, 11, 25) - t) / 864e5);
    return d;
  }
  const label = d => d > 1 ? ['J-' + d, 'avant Noël'] : d === 1 ? ['Demain', 'c’est Noël !'] : d === 0 ? ['Joyeux', 'Noël !'] : ['Joyeuses', 'fêtes !'];

  /* Sapin : 4 étages festonnés, neige sur les bords, guirlandes dorées, ampoules qui clignotent, étoile qui pulse */
  function tree(cx, y0, H, W) {
    const tiers = [[0, .4, .42], [.2, .62, .7], [.42, .82, .88], [.6, 1, 1]];
    let body = '', lights = '', swags = '', snow = '';
    tiers.forEach(([t, b, wf], i) => {
      const ty = y0 + H * t, by = y0 + H * b, hw = W * wf / 2, n = 3 + i, step = 2 * hw / n; let d = `M${cx} ${ty}L${cx + hw} ${by}`, edge = `M${cx + hw} ${by}`;
      for (let k = 0; k < n; k++) { const q = ` Q${cx + hw - step * (k + .5)} ${by + H * .05} ${cx + hw - step * (k + 1)} ${by}`; d += q; edge += q; }
      body += `<path d="${d}Z" fill="url(#nk-tree)" stroke="#0c5a34" stroke-width="2.4" stroke-linejoin="round"/>`;
      snow += `<path d="${edge}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".92"/>`;
      const y1 = ty + (by - ty) * .6; swags += `<path d="M${cx - hw * .58} ${y1}Q${cx} ${y1 + (by - ty) * .36} ${cx + hw * .58} ${y1}" fill="none" stroke="#ffd66b" stroke-width="1.4" opacity=".85"/>`;
      for (let k = 0; k < 4 + i; k++) { const y = ty + (by - ty) * (.3 + rnd() * .62), x = cx + (rnd() * 2 - 1) * hw * ((y - ty) / (by - ty)) * .8;
        lights += `<g class="tb ${C[(i + k) % 4]}" style="animation-delay:${(rnd() * 1.6).toFixed(2)}s"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" opacity=".28"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.9"/></g>`; }
    });
    const R = H * .085, star = Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? R * .45 : R; return (cx + r * Math.cos(a)).toFixed(1) + ',' + (y0 - R * .35 + r * Math.sin(a)).toFixed(1); }).join(' ');
    const bauble = (x, y, col) => `<circle cx="${x}" cy="${y}" r="${(H * .026).toFixed(1)}" fill="${col}"/><circle cx="${x - 1}" cy="${y - 1.2}" r=".9" fill="#fff" opacity=".8"/>`;
    return `<rect x="${cx - W * .07}" y="${y0 + H * .96}" width="${W * .14}" height="${H * .1}" fill="#6b3f1f"/>${body}${snow}${swags}${lights}`
      + bauble(cx - W * .13, y0 + H * .5, '#ff4d5e') + bauble(cx + W * .2, y0 + H * .7, '#ffd34d') + bauble(cx - W * .24, y0 + H * .88, '#58a6ff') + bauble(cx + W * .05, y0 + H * .3, '#f472b6')
      + `<circle class="stg" cx="${cx}" cy="${y0 - R * .2}" r="${R * 2.6}" fill="url(#nk-glow)"/><polygon class="stp" points="${star}" fill="#ffd54a" stroke="#fff2b0" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  const gift = (x, y, w, h, c, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.6" fill="${c}"/><rect x="${x + w / 2 - 1.5}" y="${y}" width="3" height="${h}" fill="${r}"/><rect x="${x}" y="${y + h * .3}" width="${w}" height="2.6" fill="${r}"/><path d="M${x + w / 2} ${y} q-5 -6 -6 -1 q2 3 6 1 q4 2 6 -1 q-1 -5 -6 1z" fill="${r}"/>`;

  /* Père Noël qui salue : svg imbriqué pour que les rotations aient une origine fiable */
  const santa = (x, y) => `<svg x="${x}" y="${y}" width="84" height="120" viewBox="-42 -24 84 120" overflow="visible"><g class="sa">
    <rect x="-17" y="60" width="14" height="26" rx="6" fill="#b3121a"/><rect x="3" y="60" width="14" height="26" rx="6" fill="#b3121a"/>
    <rect x="-20" y="79" width="18" height="13" rx="5.5" fill="#16161c"/><rect x="2" y="79" width="18" height="13" rx="5.5" fill="#16161c"/>
    <path d="M-25 64Q-31 32 -15 24H15Q31 32 25 64Q0 72 -25 64Z" fill="url(#nk-coat)"/>
    <rect x="-27" y="57" width="54" height="10" rx="5" fill="#fff"/><rect x="-4" y="26" width="8" height="34" rx="4" fill="#fff"/>
    <rect x="-26" y="44" width="52" height="8" fill="#16161c"/><rect x="-6.5" y="42.5" width="13" height="11" rx="2.5" fill="none" stroke="#ffd54a" stroke-width="2.6"/>
    <path d="M-21 30Q-35 44 -29 56" fill="none" stroke="#c4161c" stroke-width="11" stroke-linecap="round"/><circle cx="-29.5" cy="55" r="6.3" fill="#fff"/><circle cx="-29" cy="61" r="5.6" fill="#16161c"/>
    <circle cx="0" cy="11" r="11" fill="#ffd9bf"/><circle cx="-6.6" cy="14.5" r="2.7" fill="#ff9aa0" opacity=".65"/><circle cx="6.6" cy="14.5" r="2.7" fill="#ff9aa0" opacity=".65"/>
    <ellipse cx="-4.3" cy="9.5" rx="1.2" ry="1.5" fill="#222"/><ellipse cx="4.3" cy="9.5" rx="1.2" ry="1.5" fill="#222"/><circle cx="0" cy="13" r="2.3" fill="#f4a389"/>
    <path d="M-11 12Q-13 34 0 39Q13 34 11 12Q6 21 0 19.5Q-6 21 -11 12Z" fill="#fff"/><path d="M-9.5 17Q-4.5 11 0 17Q4.5 11 9.5 17Q4.5 22.5 0 19.5Q-4.5 22.5 -9.5 17Z" fill="#fff" stroke="#e3ecf2" stroke-width=".8"/>
    <path d="M-12 5C-12 -14 6 -18 14 -8C20 -4 22 0 25 8Z" fill="#d11b22"/><rect x="-14" y="1" width="29" height="8.5" rx="4.2" fill="#fff"/><circle class="pom" cx="25" cy="9" r="4.8" fill="#fff"/>
    <g class="wave"><path d="M21 31Q36 26 40 10" fill="none" stroke="#c4161c" stroke-width="11" stroke-linecap="round"/><circle cx="39.5" cy="15" r="6.3" fill="#fff"/><circle cx="40.5" cy="7.5" r="5.8" fill="#16161c"/></g>
  </g></svg>`;

  const pine = id => `<symbol id="${id}" viewBox="0 0 30 50"><rect x="13" y="44" width="4" height="6" fill="#4a2c17"/><path d="M15 0L25 17H5Z" fill="#0f4a3a"/><path d="M15 9L27 30H3Z" fill="#0f4a3a"/><path d="M15 21L30 46H0Z" fill="#0f4a3a"/><path d="M15 0L19 7Q15 9 11 7Z M15 9L21 18Q15 20.5 9 18Z M15 21L24 33Q15 36 6 33Z" fill="#e8f3f9"/></symbol>`;

  /* Carte d'accueil */
  function banner() {
    seed = 11; const [big, small] = label(left());
    const stars = Array.from({ length: 18 }, () => `<circle class="tw" cx="${(rnd() * 360).toFixed(0)}" cy="${(rnd() * 100).toFixed(0)}" r="${(.5 + rnd() * 1).toFixed(1)}" fill="#fff" style="animation-delay:${(rnd() * 3).toFixed(1)}s"/>`).join('');
    const flakes = Array.from({ length: 22 }, () => `<circle class="fl" cx="${(rnd() * 380).toFixed(0)}" cy="0" r="${(.8 + rnd() * 1.6).toFixed(1)}" fill="#fff" opacity="${(.5 + rnd() * .5).toFixed(2)}" style="animation-duration:${(5 + rnd() * 5).toFixed(1)}s;animation-delay:-${(rnd() * 9).toFixed(1)}s"/>`).join('');
    const p = (x, y, s) => `<use href="#nk-pine" x="${x}" y="${y}" width="${22 * s}" height="${37 * s}"/>`;
    seed = 5;
    return `<div class="noel-card"><svg viewBox="0 0 360 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
      <linearGradient id="nk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07162b"/><stop offset=".55" stop-color="#0f3550"/><stop offset="1" stop-color="#1c5a5c"/></linearGradient>
      <radialGradient id="nk-au1"><stop offset="0" stop-color="#4ade80" stop-opacity=".65"/><stop offset="1" stop-color="#4ade80" stop-opacity="0"/></radialGradient>
      <radialGradient id="nk-au2"><stop offset="0" stop-color="#a78bfa" stop-opacity=".55"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <radialGradient id="nk-moon"><stop offset="0" stop-color="#fff6d8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
      <radialGradient id="nk-glow"><stop offset="0" stop-color="#ffe27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffe27a" stop-opacity="0"/></radialGradient>
      <linearGradient id="nk-tree" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f9d55"/><stop offset="1" stop-color="#0d6a3b"/></linearGradient>
      <linearGradient id="nk-coat" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef2a33"/><stop offset="1" stop-color="#a80f17"/></linearGradient>
      <linearGradient id="nk-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7fbff"/><stop offset="1" stop-color="#cfe2ef"/></linearGradient>${pine('nk-pine')}</defs>
      <rect width="360" height="210" fill="url(#nk-sky)"/>
      <g transform="rotate(-9 180 55)"><ellipse class="au a1" cx="130" cy="52" rx="170" ry="30" fill="url(#nk-au1)"/><ellipse class="au a2" cx="240" cy="62" rx="150" ry="24" fill="url(#nk-au2)"/></g>
      ${stars}<circle cx="322" cy="58" r="36" fill="url(#nk-moon)"/><circle cx="322" cy="58" r="13" fill="#fff6d8"/><circle cx="317" cy="55" r="3" fill="#efe0b4" opacity=".7"/><circle cx="327" cy="62" r="2.2" fill="#efe0b4" opacity=".7"/>
      <g class="shoot"><line x1="0" y1="0" x2="26" y2="-10" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g>
      <path d="M0 138C50 118 110 132 170 122C235 112 300 128 360 112V210H0Z" fill="#86aac6" opacity=".85"/>${p(14, 106, 1)}${p(34, 112, .8)}${p(318, 90, 1.05)}${p(340, 98, .85)}${p(150, 100, .8)}
      <path d="M0 172C60 150 130 168 200 160C270 152 320 166 360 156V210H0Z" fill="url(#nk-snow)"/><path d="M0 190C80 176 160 192 250 184C300 180 340 186 360 182V210H0Z" fill="#fff" opacity=".7"/>
      ${tree(262, 54, 128, 104)}<ellipse cx="262" cy="187" rx="50" ry="8" fill="#fff"/>
      ${gift(212, 176, 17, 13, '#e11d2e', '#ffd34d')}${gift(226, 181, 13, 10, '#2563eb', '#fff')}${gift(288, 178, 16, 12, '#16a34a', '#ffd34d')}${gift(300, 183, 12, 9, '#f59e0b', '#e11d2e')}
      ${santa(40, 90)}${flakes}</svg><div class="noel-txt"><b>${big}</b><span>${small}</span></div></div>`;
  }

  /* Décor fixe : collines + chalet + traîneau + guirlande */
  const hills = () => `<svg class="noel-hills" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice"><defs>${pine('nh-pine')}
    <radialGradient id="nh-warm"><stop offset="0" stop-color="#ffcf66" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf66" stop-opacity="0"/></radialGradient></defs>
    <path d="M0 96C60 78 130 92 200 84C270 76 340 92 400 80V160H0Z" fill="#7aa2bf" opacity=".55"/>
    ${[8, 24, 120, 140, 330, 352, 376].map((x, i) => `<use href="#nh-pine" x="${x}" y="${66 + (i % 3) * 5}" width="${24 - (i % 2) * 4}" height="${40 - (i % 2) * 6}" opacity=".9"/>`).join('')}
    <path d="M0 122C70 104 150 124 230 116C300 108 360 120 400 112V160H0Z" fill="#bcd5e6" opacity=".8"/>
    <ellipse class="warm" cx="74" cy="146" rx="44" ry="9" fill="url(#nh-warm)"/>
    <rect x="86" y="92" width="7" height="14" fill="#5a3a28"/><path d="M85 93h9v-3h-9z" fill="#fff"/>
    <circle class="smk" cx="89.5" cy="88" r="3.4" fill="#e6eef5"/><circle class="smk s2" cx="89.5" cy="88" r="3.4" fill="#e6eef5"/><circle class="smk s3" cx="89.5" cy="88" r="3.4" fill="#e6eef5"/>
    <rect x="48" y="116" width="46" height="32" fill="#6b3f26"/><path d="M42 118L71 96L100 118Q71 110 42 118Z" fill="#8f1b1b"/><path d="M44 117L71 99L98 117Q71 109 44 117Z" fill="#fff"/>
    <rect class="win" x="56" y="125" width="13" height="13" rx="1.5" fill="#ffcf66"/><path d="M62.5 125v13M56 131.5h13" stroke="#6b3f26" stroke-width="1.2"/><rect x="76" y="126" width="11" height="22" rx="1.5" fill="#3b2314"/>
    <path d="M0 140C80 128 180 144 280 138C340 134 380 140 400 136V160H0Z" fill="#d6e8f3"/></svg>`;

  const deer = `<g id="nz-deer"><path d="M6 30Q20 24 34 30Q38 40 32 46L8 46Q2 40 6 30Z" fill="#9a6a45"/><path d="M32 30L40 16L50 18L48 28Q40 34 32 30Z" fill="#9a6a45"/><ellipse cx="50" cy="21" rx="6" ry="4.5" fill="#a97a54"/>
    <path d="M42 15L40 4M40 8L35 5M41 10L45 3M44 12L49 8" stroke="#d9b98a" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M10 44L6 58M16 45L18 58M28 45L33 57M32 44L40 55" stroke="#7a5236" stroke-width="3" stroke-linecap="round"/><circle cx="5" cy="31" r="2.6" fill="#fff"/><circle cx="46" cy="19" r="1" fill="#222"/></g>`;
  const sleigh = () => `<div class="sleigh"><div class="bob"><svg viewBox="-80 -8 300 80" width="220" aria-hidden="true"><defs>${deer}<linearGradient id="nz-tr" x1="0" x2="1"><stop offset="0" stop-color="#ffd66b" stop-opacity="0"/><stop offset="1" stop-color="#ffd66b" stop-opacity=".8"/></linearGradient></defs>
    <rect x="-80" y="41" width="80" height="3" rx="1.5" fill="url(#nz-tr)"/>${[[-62, 34], [-44, 49], [-28, 31], [-14, 47], [-72, 46]].map(([x, y], i) => `<circle class="tw" cx="${x}" cy="${y}" r="1.7" fill="#fff" style="animation-delay:${i * .3}s"/>`).join('')}
    <path d="M-4 60H70Q84 60 84 46" fill="none" stroke="#e0b84a" stroke-width="3" stroke-linecap="round"/><path d="M14 54V60M58 54V60" stroke="#e0b84a" stroke-width="2"/>
    <path d="M0 36H68Q82 36 86 26L90 28Q88 52 66 54H8Q-2 54 -2 44Z" fill="#c4161c"/><circle cx="14" cy="27" r="10" fill="#8d5a2b"/><path d="M10 18l4 -4 4 4z" fill="#e0b84a"/>
    <path d="M24 37Q26 22 38 22Q50 22 52 37Z" fill="#d11b22"/><circle cx="38" cy="16" r="6" fill="#ffd9bf"/><path d="M32 17Q38 31 44 17Z" fill="#fff"/><path d="M31 13Q38 -3 45 13Z" fill="#d11b22"/><rect x="31" y="11" width="14" height="3.6" rx="1.8" fill="#fff"/><circle cx="46" cy="4" r="2.6" fill="#fff"/>
    <path d="M88 33L102 36L152 36" stroke="#e0b84a" stroke-width="1.2" fill="none"/><use href="#nz-deer" x="98" y="6"/><use href="#nz-deer" x="148" y="6"/>
    <circle class="nose" cx="205" cy="27" r="7" fill="#ff3b3b" opacity=".35"/><circle class="nose" cx="205" cy="27" r="3" fill="#ff3b3b"/></svg></div></div>`;

  function garland() {
    const g = root && root.querySelector('.garland'); if (!g) return;
    const w = innerWidth, seg = Math.max(64, Math.round(w / 6)), n = Math.ceil(w / seg), sag = 14; let path = '', bulbs = '';
    for (let i = 0; i < n; i++) { const x0 = i * seg; path += `M${x0} 0Q${x0 + seg / 2} ${sag * 2} ${x0 + seg} 0`;
      for (let j = 1; j <= 3; j++) { const t = j / 4, x = x0 + seg * t, y = 4 * sag * t * (1 - t);
        bulbs += `<i class="gb ${C[(i * 3 + j) % 4]}" style="left:${(x - 4).toFixed(1)}px;top:${(y + 1).toFixed(1)}px;animation-delay:${((i * 3 + j) % 5) * .28}s"></i>`; } }
    g.innerHTML = `<svg width="${w}" height="40"><path d="${path}" fill="none" stroke="#0d2c1c" stroke-width="1.8" stroke-linecap="round"/></svg>${bulbs}`;
  }
  function sync(on) {
    if (!on) { if (root) root.remove(); root = null; return; }
    if (!root) { root = document.createElement('div'); root.id = 'noel'; root.setAttribute('aria-hidden', 'true'); root.innerHTML = hills() + sleigh() + '<div class="garland"></div>'; document.body.append(root); }
    garland();
  }
  return { banner, sync };
})();
window.Noel = Noel;
