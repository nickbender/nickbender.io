// The seven sleeves, drawn with a brush pen: colour laid down first and a little out of
// register, then a line that swells and thins and never runs quite straight.
const INK = '#2b1d18', TAU = Math.PI * 2, FONT = '"Schibsted Grotesk", sans-serif';

function pen(x, seed) {
  let s = seed * 7919 + 13; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), P = [...Array(8)].map(() => rnd() * 100);
  const sway = (t, k = 0) => 0.55 * Math.sin(t * 0.021 + P[k]) + 0.3 * Math.sin(t * 0.057 + P[k + 1]) + 0.15 * Math.sin(t * 0.13 + P[k + 2]);
  const fine = (pts, closed) => { const out = [], n = pts.length; for (let i = 0; i < n - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9)); for (let j = 0; j < m; j++) out.push([a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m]); } if (!closed) out.push(pts[n - 1]); return out; };
  const wander = (pts, amp) => { const o = rnd() * 900; return pts.map(([a, b]) => [a + sway(a * 0.7 + b + o) * amp, b + sway(b * 0.7 - a + o, 3) * amp]); };
  const trace = pts => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); };
  // one pull of the brush
  const line = (pts, w = 6, color = INK, { closed = false, amp = 2.2, taper = !closed } = {}) => {
    const p = wander(fine(pts, closed), amp); if (closed) p.push(...p.slice(0, 4)); const n = p.length, L = [], R = [], o = rnd() * 900;
    for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = i / (n - 1), e = taper || closed ? Math.min(1, 0.25 + 5 * Math.min(t, 1 - t)) : 1, h = w * 0.5 * e * (0.92 + 0.42 * sway(i * 9 + o, 2)), nx = -(b[1] - a[1]) / d * h, ny = (b[0] - a[0]) / d * h; L.push([p[i][0] + nx, p[i][1] + ny]); R.push([p[i][0] - nx, p[i][1] - ny]); }
    trace([...L, ...R.reverse()]); x.closePath(); x.fillStyle = color; x.fill();
  };
  // a filled shape: colour, brush marks inside it, shade down one side, then the line
  const shape = (pts, fill, { w = 6, amp = 2.2, shade = 0.16, light = 0.12, marks = 5, off = 3, ink = INK } = {}) => {
    const f = fine(pts, true), xs = f.map(p => p[0]), ys = f.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), dx = x1 - x0, dy = y1 - y0;
    x.save(); trace(wander(f, amp).map(([a, b]) => [a + off * (w ? 1 : 0) * 0.6, b - off * (w ? 1 : 0) * 0.4])); x.closePath(); x.fillStyle = fill; x.fill(); x.clip();
    for (let i = 0; i < marks; i++) { const y = y0 + dy * (i + rnd()) / marks, l = dx * (0.3 + rnd() * 0.6), a = x0 + rnd() * (dx - l); line([[a, y], [a + l, y - dx * 0.10 * (rnd() - 0.2)]], Math.min(46, dy / marks * (0.5 + rnd() * 0.5)), i % 2 ? `rgba(40,20,20,${shade * 0.42})` : `rgba(255,246,220,${light})`, { amp: 5 }); }
    if (shade) { trace(wander(f, amp * 2).map(([a, b]) => [a - dx * 0.09 - 5, b - dy * 0.07 - 5])); x.closePath(); x.rect(x0 - 60, y0 - 60, dx + 120, dy + 120); x.fillStyle = `rgba(43,24,34,${shade})`; x.fill('evenodd'); }
    x.restore(); if (w) line(pts, w, ink, { closed: true, amp });
  };
  const hatch = (a, b, len, n, ang = 1.05, w = 3.4, color = INK) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, X = a[0] + (b[0] - a[0]) * t + rnd() * 4, Y = a[1] + (b[1] - a[1]) * t, l = len * (0.6 + rnd() * 0.6); line([[X, Y], [X + Math.cos(ang) * l, Y + Math.sin(ang) * l]], w, color, { amp: 1 }); } };
  // lettering: each letter set down by hand
  const word = (text, X, Y, size, color, { face = null, weight = 400, gap = 0, max = 0, center = false, wild = 1 } = {}) => {
    x.font = `${weight} ${size}px ${face ? `"${face}"` : FONT}`; const at = i => x.measureText(text.slice(0, i)).width + gap * i, total = at(text.length) - gap, k = max && total > max ? max / total : 1; if (center) X -= total * k / 2;
    [...text].forEach((c, i) => { x.save(); x.translate(X + at(i) * k, Y + (rnd() - 0.5) * size * 0.035 * wild); x.rotate((rnd() - 0.5) * 0.034 * wild); const z = k * (1 + (rnd() - 0.5) * 0.035 * wild); x.scale(z, z); x.fillStyle = color; x.fillText(c, 0, 0); x.lineWidth = size * 0.012; x.lineJoin = 'round'; x.strokeStyle = color; x.strokeText(c, 0, 0); x.restore(); });
  };
  const arc = (cx, cy, r, a0 = 0, a1 = TAU, ry = r) => { const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 12)), full = Math.abs(a1 - a0) > 6.28; return [...Array(n + (full ? 0 : 1))].map((_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry]; }); };
  const flood = c => { x.fillStyle = c; x.fillRect(0, 0, 1024, 1024); };
  const strokes = (n, y0, y1, colors, w) => { for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * (i + rnd() * 0.8) / n, a = -80 + rnd() * 500; line([[a, y], [a + 420 + rnd() * 700, y + (rnd() - 0.5) * 24]], w * (0.6 + rnd() * 0.7), colors[Math.min(colors.length - 1, Math.floor(i / n * colors.length + rnd() * 0.7))], { amp: 9 }); } };
  return { rnd, sway, line, shape, hatch, word, arc, flood, strokes };
}

const ART = {
  // The foothills over Boise, waves, and for a sun an eguzkilore: the dried thistle
  // that hangs on Basque front doors.
  home(x) {
    const p = pen(x, 3); p.flood('#ecdcb6'); x.fillStyle = '#2f5a6b'; x.fillRect(0, 0, 1024, 170); for (const [X, w, y] of [[-60, 760, 176], [420, 700, 184], [-60, 430, 206], [640, 460, 214]]) p.line([[X, y], [X + w, y + 6]], 62, '#2f5a6b', { amp: 9 }); p.strokes(9, 0, 250, ['#2f5a6b', '#356475', '#4c7780'], 84); p.strokes(6, 250, 400, ['#8fa496', '#c3c1a0', '#ddd0a9'], 60);
    const petal = (a, r0, r1, w, c) => { const C = Math.sin(a), S = -Math.cos(a), at = (r, u) => [512 + C * r - S * u, 548 + S * r + C * u]; p.shape([at(r0, -w * 0.5), at((r0 + r1) * 0.48, -w), at(r1 * 0.86, -w * 0.45), at(r1, 0), at(r1 * 0.86, w * 0.45), at((r0 + r1) * 0.48, w), at(r0, w * 0.5)], c, { w: 5, marks: 0, amp: 1.6, shade: 0.12 }); };
    for (const [n, r0, r1, w, o, c] of [[30, 110, 346, 15, 0.5, '#bf6d33'], [30, 104, 296, 15, 0, '#dea748'], [34, 100, 228, 11, 0.5, '#f0dfae']]) for (let i = 0; i < n; i++) petal((i + o) / n * TAU, r0, r1 * (0.93 + p.rnd() * 0.12), w, c);
    p.shape(p.arc(512, 548, 122), '#7d3f2a', { w: 7 }); for (let i = 4; i < 210; i++) { const r = 8 * Math.sqrt(i), a = i * 2.39996; x.beginPath(); x.ellipse(512 + Math.cos(a) * r, 548 + Math.sin(a) * r, 2.6 + p.rnd() * 1.8, 2 + p.rnd() * 1.2, a, 0, TAU); x.fillStyle = r > 76 ? '#dea748' : '#b8673a'; x.fill(); }
    const ridge = (seed, base, amp) => X => base - amp * (0.55 * Math.sin(X * 0.0052 + seed) + 0.3 * Math.sin(X * 0.0127 + seed * 2.3) + 0.13 * Math.sin(X * 0.031 + seed * 4.1));
    [[1.2, 606, 62, '#c18a55', '#9a6238'], [3.6, 670, 54, '#a2583c', '#7b3d2d'], [5.4, 738, 46, '#6d4044', '#4c2b33']].forEach(([seed, base, amp, c, dark]) => {
      const f = ridge(seed, base, amp), top = []; for (let X = -40; X <= 1064; X += 20) top.push([X, f(X)]); p.shape([...top, [1080, 960], [-60, 960]], c, { w: 8, shade: 0 });
      for (let i = 0; i < 9; i++) { const X = 30 + i * 118 + p.rnd() * 40, y = f(X), d = 60 + p.rnd() * 50; p.shape([[X, y + 6], [X + 10, y + d * 0.55], [X + 40, y + d], [X + 34, y + d * 0.45], [X + 38, f(X + 38) + 8]], dark, { w: 0, marks: 0, shade: 0 }); p.hatch([X + 52, f(X + 52) + 14], [X + 96, f(X + 96) + 16], 24, 4, 1.25, 3.2, dark); }
    });
    for (let row = 0; row < 7; row++) for (let i = -1; i < 9; i++) { const X = i * 132 + (row % 2) * 66, Y = 872 + row * 38; p.shape(p.arc(X, Y, 67), '#25505f', { w: 6, marks: 0, shade: 0 }); p.line(p.arc(X, Y, 48, Math.PI, TAU), 8, '#e6dcbc'); p.line(p.arc(X, Y, 31, Math.PI, TAU), 9, '#5d8f8f'); p.line(p.arc(X, Y, 14, Math.PI, TAU), 7, '#e6dcbc'); }
    p.word('Worth Building', 512, 172, 150, '#f6e9c9', { weight: 800, gap: -6, max: 932, center: true });
  },
  // Many small pieces that happen to join up
  uceem(x) {
    const p = pen(x, 5), C = ['#d9a441', '#c8604a', '#6fa08c', '#2c4a63', '#ecdfc0']; p.flood('#ecdfc0'); p.strokes(6, 0, 330, ['rgba(214,190,140,.35)'], 60);
    const N = 5, s = 1024 / N, y0 = 340; let was = -1;
    for (let j = 0; j < 4; j++) for (let i = 0; i < N; i++) {
      const X = i * s, Y = y0 + j * (s - 6), pick = () => { let c; do c = Math.floor(p.rnd() * 5); while (c === was); was = c; return C[c]; }, q = Math.floor(p.rnd() * 4), cx = X + (q & 1 ? s - 7 : 7), cy = Y + (q & 2 ? s - 13 : 7), a0 = [0, Math.PI / 2, -Math.PI / 2, Math.PI][q];
      p.shape([[X + 6, Y + 6], [X + s - 6, Y + 6], [X + s - 6, Y + s - 12], [X + 6, Y + s - 12]], pick(), { w: 7, shade: 0.10, marks: 4 });
      for (const r of [0.88, 0.63, 0.38]) p.shape([[cx, cy], ...p.arc(cx, cy, s * r, a0, a0 + Math.PI / 2)], pick(), { w: 6, shade: 0.08, marks: 2, amp: 2.6 });
    }
    p.word('Strong', 44, 140, 160, '#26425f', { face: 't-uceem', gap: -4 }); p.word('Signal', 44, 308, 160, '#26425f', { face: 't-uceem', gap: -4 });
  },
  // The interstate from an overpass, eleven at night
  a10(x) {
    const p = pen(x, 8), V = [610, 520]; p.flood('#1c1f2b'); p.strokes(9, 0, 470, ['#191b27', '#22263a', '#2c2f45', '#43384a'], 80);
    p.shape([[-40, 500], [120, 462], [260, 486], [420, 440], [560, 492], [720, 452], [880, 484], [1064, 446], [1064, 640], [-40, 640]], '#14151d', { w: 6, shade: 0, marks: 0, ink: '#0b0a0f' });
    for (let i = 0; i < 54; i++) { const X = p.rnd() * 1024, Y = 494 + p.rnd() * 26; p.line([[X, Y], [X + 7 + p.rnd() * 8, Y]], 5, ['#d9a441', '#efe0b8', '#b9663c'][i % 3], { amp: 0 }); }
    p.shape([[V[0] - 16, V[1]], [V[0] + 16, V[1]], [1500, 1064], [-560, 1064]], '#2a2a33', { w: 0, shade: 0, marks: 9, light: 0.04 });
    const lane = (bx, w, c, t0 = 0) => { const e = [bx, 1064], at = t => [V[0] + (e[0] - V[0]) * t, V[1] + (e[1] - V[1]) * t], L = [], R = []; for (let i = 0; i <= 26; i++) { const t = t0 + (1.02 - t0) * (i / 26), [a, b] = at(t), h = w * t * (0.8 + 0.4 * p.sway(i * 40 + bx)) + 0.8; L.push([a - h, b]); R.push([a + h, b]); } x.beginPath(); [...L, ...R.reverse()].forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = c; x.fill(); };
    for (let i = 0; i < 17; i++) lane(-900 + i * 88 + p.rnd() * 50, 9 + p.rnd() * 13, ['#efe0b8', '#e2c37c', '#b99a63', '#fbf2d6'][i % 4], p.rnd() * 0.25);
    for (let i = 0; i < 13; i++) lane(700 + i * 92 + p.rnd() * 50, 8 + p.rnd() * 13, ['#b53a2c', '#d9573d', '#7f2a28', '#e8876a'][i % 4], p.rnd() * 0.25);
    lane(545, 9, '#0f0f15'); lane(620, 9, '#0f0f15'); p.shape(p.arc(V[0], V[1] + 2, 17), '#fbf2d6', { w: 0, shade: 0, marks: 0 });
    p.word('HEAVY', 46, 268, 262, '#efe2c4', { face: 't-a10', gap: 2, wild: 0.7 }); p.word('TRAFFIC', 46, 506, 262, '#efe2c4', { face: 't-a10', gap: 2, wild: 0.7 });
  },
  // The machines under the weather
  ibm(x) {
    const p = pen(x, 11), C = [['#3f8a80', '#2f6c66', '#235250'], ['#c4566b', '#9d3f55', '#772f44'], ['#4a4f82', '#373b66', '#282a4c'], ['#eadfbf', '#cbbd99', '#a39675']]; p.flood('#dfae48'); p.strokes(7, 0, 420, ['#e4b654', '#d9a43e', '#e7c06a'], 70);
    const a = 86, b = 46; let was = -1;
    for (let row = 0; row < 7; row++) for (let i = -1; i < 7; i++) {
      const X = i * a * 2 + (row % 2) * a - 20, Y = 372 + row * 112 - p.rnd() * 92; let c; do c = Math.floor(p.rnd() * 4); while (c === was); was = c; const [top, left, right] = C[c], H = 560;
      p.shape([[X, Y], [X + a, Y + b], [X + a, Y + b + H], [X, Y + H]], left, { w: 5, shade: 0, marks: 0 }); p.shape([[X + a, Y + b], [X + 2 * a, Y], [X + 2 * a, Y + H], [X + a, Y + b + H]], right, { w: 5, shade: 0, marks: 0 });
      p.shape([[X, Y], [X + a, Y - b], [X + 2 * a, Y], [X + a, Y + b]], top, { w: 6, shade: 0.05, marks: 2 });
      for (let k = 0; k < 7; k++) { const y = Y + 30 + k * 27; p.line([[X + 14, y + 6], [X + a - 14, y + 6 + (a - 28) * b / a]], 6.5, 'rgba(30,18,26,.62)', { amp: 1 }); p.line([[X + a + 14, y + b - 8 + 6], [X + 2 * a - 14, y + b - 8 + 6 - (a - 28) * b / a]], 6.5, 'rgba(30,18,26,.62)', { amp: 1 }); if (p.rnd() < 0.5) { x.beginPath(); x.arc(X + a - 19, y + 22 + p.rnd() * 3, 4, 0, TAU); x.fillStyle = '#f4d98a'; x.fill(); } }
    }
    const cloud = (cx, cy, k, c) => { const f = [[-150, 8, 52], [-84, -34, 70], [0, -62, 88], [86, -30, 72], [152, 10, 50]], o = []; for (const [i, [dx, dy, r]] of f.entries()) o.push(...p.arc(cx + dx * k, cy + dy * k, r * k, Math.PI * (i ? 1.12 : 0.62), Math.PI * (i === 4 ? 2.38 : 1.86))); p.shape(o, c, { w: 8, marks: 4, shade: 0.10, amp: 3 }); for (const [dx, dy, r] of f.slice(1, 4)) p.line(p.arc(cx + dx * k + 6, cy + dy * k + 8, r * k * 0.66, 3.5, 4.9), 5, 'rgba(70,64,96,.55)'); };
    cloud(196, 432, 1.05, '#e9e0c8'); cloud(842, 470, 1.15, '#f1e8d0'); cloud(520, 398, 1.3, '#f6eeda'); cloud(960, 700, 0.8, '#e9e0c8'); cloud(70, 742, 0.85, '#f1e8d0');
    p.word('Cloud Cover', 42, 170, 146, '#2c2a4e', { face: 't-ibm', gap: -9, max: 940 });
  },
  // A small person and a large sky
  mylife(x) {
    const p = pen(x, 14); p.flood('#b9b0cb'); p.strokes(12, 0, 760, ['#a99fc2', '#b6adca', '#c6b7c9', '#d9bfc0', '#e6cdb8'], 90);
    [[330, '#cbb2bd'], [272, '#dcab9c'], [212, '#e59a7c']].forEach(([r, c]) => p.shape(p.arc(512, 520, r), c, { w: 0, marks: 7, shade: 0.03, light: 0.14, amp: 9 })); p.shape(p.arc(512, 520, 150), '#ec8a5f', { w: 7, marks: 6, amp: 4 });
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + 0.06, r = 180 + p.rnd() * 14, l = 26 + p.rnd() * 34; p.line([[512 + Math.cos(a) * r, 520 + Math.sin(a) * r], [512 + Math.cos(a) * (r + l), 520 + Math.sin(a) * (r + l)]], 7, '#8a4a4a'); }
    const hill = (f, c, o) => { const t = []; for (let X = -40; X <= 1064; X += 24) t.push([X, f(X)]); p.shape([...t, [1080, 1080], [-60, 1080]], c, o); };
    hill(X => 742 - 46 * Math.sin(X * 0.0061 + 0.4), '#8f8bab', { w: 7, shade: 0 }); hill(X => 786 - 34 * Math.sin(X * 0.0048 + 3.2), '#e7cfae', { w: 8, shade: 0, marks: 7 });
    for (let i = 0; i < 26; i++) { const X = 20 + p.rnd() * 990, Y = 1000 - p.rnd() * 20; p.line([[X, Y], [X + 5, Y - 20 - p.rnd() * 14]], 4, '#a08a72'); }
    const gx = 300, gy = 764; // coat, legs, head, and a long look up
    p.line([[gx + 6, gy + 34], [gx - 90, gy + 58]], 22, 'rgba(70,50,80,.35)'); p.line([[gx - 7, gy], [gx - 8, gy + 36]], 9); p.line([[gx + 9, gy], [gx + 10, gy + 36]], 9); p.shape([[gx - 12, gy - 46], [gx + 13, gy - 46], [gx + 25, gy + 10], [gx - 24, gy + 10]], '#d9a441', { w: 6, marks: 0 }); p.shape(p.arc(gx + 3, gy - 62, 18), '#e8bd98', { w: 5, marks: 0, amp: 1 }); p.shape([...p.arc(gx + 1, gy - 65, 20, 2.5, 5.9)], '#4a3040', { w: 4, marks: 0, amp: 1 });
    p.word('Big', 512, 158, 176, '#463b68', { face: 't-mylife', gap: -2, center: true }); p.word('Feelings', 512, 962, 176, '#463b68', { face: 't-mylife', gap: -9, center: true });
  },
  // Three small businesses, closing up for the night
  huckleberry(x) {
    const p = pen(x, 17), box = (X, Y, w, h) => [[X, Y], [X + w, Y], [X + w, Y + h], [X, Y + h]]; p.flood('#2b3354'); p.strokes(14, -20, 640, ['#1f2744', '#29305a', '#443a66', '#75486c', '#b0635f', '#de8f5f', '#eab273'], 72);
    for (let i = 0; i < 26; i++) { x.beginPath(); x.arc(p.rnd() * 1024, 215 + p.rnd() * 90, 2 + p.rnd() * 3, 0, TAU); x.fillStyle = '#efdfba'; x.fill(); }
    p.shape(p.arc(838, 300, 46), '#f1dfb0', { w: 6, marks: 2 });
    const shop = (X, w, top, wall, a, b, sign) => {
      p.shape(box(X, top, w, 860 - top), wall, { w: 8, marks: 8, shade: 0.12 }); p.shape(box(X - 10, top - 26, w + 20, 32), '#5a4250', { w: 7, marks: 1 });
      for (const u of [0.2, 0.62]) { p.shape(box(X + w * u, top + 34, w * 0.2, 74), '#f3cf7d', { w: 6, marks: 2 }); p.line([[X + w * (u + 0.1), top + 36], [X + w * (u + 0.1), top + 106]], 4); }
      p.shape(box(X + 16, 556, w - 32, 50), '#f0e2c0', { w: 6, marks: 1 }); sign(X + w / 2, 581);
      p.shape(box(X + 24, 690, w * 0.52, 118), '#f6d88c', { w: 7, marks: 4 }); p.line([[X + 24 + w * 0.26, 692], [X + 24 + w * 0.26, 806]], 5); p.shape(box(X + w * 0.68, 690, w * 0.22, 168), '#4c3a44', { w: 7, marks: 2 }); p.shape(box(X + w * 0.71, 706, w * 0.16, 66), '#f3cf7d', { w: 5, marks: 1 });
      const n = 7, W = (w + 12) / n; for (let i = 0; i < n; i++) { const l = X - 6 + i * W; p.shape([[l + 5, 612], [l + W + 1, 612], [l + W + 4, 684], [l + W * 0.5, 704], [l - 2, 684]], i % 2 ? '#f3e8cc' : (a || b), { w: 6, marks: 1, shade: 0.08 }); }
    };
    const squiggle = (c, d) => (X, Y) => { p.line([[X - 74, Y], [X - 40, Y - 8], [X - 10, Y + 6], [X + 26, Y - 7], [X + 74, Y + 3]], 9, c, { amp: 4 }); p.shape(p.arc(X + 96 * d, Y, 10), c, { w: 0, marks: 0, shade: 0 }); };
    shop(30, 310, 420, '#a9584a', '#3f7f7a', '', squiggle('#a9584a', 1)); shop(366, 292, 352, '#5f7f83', '#c8604a', '', squiggle('#2f5a68', -1)); shop(684, 310, 444, '#cf9a52', '#6a4668', '', squiggle('#6a4668', 1));
    p.shape(box(-40, 858, 1104, 46), '#8d7a78', { w: 8, marks: 5 }); p.shape(box(-40, 900, 1104, 180), '#3b3448', { w: 7, marks: 8, light: 0.06 }); for (const [X, w] of [[120, 150], [470, 170], [800, 130]]) p.line([[X, 936], [X + w, 938]], 12, 'rgba(246,216,140,.45)', { amp: 3 });
    p.word('FINE PRINT', 512, 150, 124, '#f6e6c2', { face: 't-huckleberry', gap: 4, center: true, max: 944 });
  },
  // A frame, cut again, and again
  wistia(x) {
    const p = pen(x, 21); p.flood('#dda93f'); const c = [512, 640];
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + 0.1, b = a + TAU / 44; p.shape([c, [c[0] + Math.cos(a) * 1100, c[1] + Math.sin(a) * 1100], [c[0] + Math.cos(b) * 1100, c[1] + Math.sin(b) * 1100]], '#eac876', { w: 0, marks: 3, shade: 0 }); }
    const frame = (w, h, turn, r) => { const o = []; for (const [sx, sy, a] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]]) o.push(...p.arc(sx * (w - r), sy * (h - r), r, a, a + Math.PI / 2)); return o.map(([u, v]) => [c[0] + u * Math.cos(turn) - v * Math.sin(turn), c[1] + u * Math.sin(turn) + v * Math.cos(turn)]); };
    [[404, 304, -0.02, '#c9683a'], [336, 250, 0.09, '#d99a93'], [274, 202, 0.19, '#6c9fae'], [218, 158, 0.28, '#ecdfc0'], [164, 118, 0.36, '#b84a34'], [116, 84, 0.45, '#dda93f']].forEach(([w, h, t, col], i) => { p.shape(frame(w + 8, h + 8, t, 56 - i * 6).map(([u, v]) => [u + 12, v + 14]), 'rgba(60,30,24,.28)', { w: 0, marks: 0, shade: 0 }); p.shape(frame(w, h, t, 56 - i * 6), col, { w: 8, marks: 7, amp: 3 }); });
    p.shape(p.arc(512, 640, 50), '#f3e6c6', { w: 7, marks: 1, amp: 1.5 }); p.shape(p.arc(512, 640, 33), '#c8372c', { w: 6, marks: 2, amp: 1.2 }); p.line(p.arc(509, 636, 21, 3.4, 4.6), 5, '#f0a08c');
    p.word('Press Record', 28, 200, 190, '#23405c', { face: 't-wistia', gap: -3, max: 966 });
  },
};
export default id => { const c = new OffscreenCanvas(1024, 1024), x = c.getContext('2d'); ART[id](x); return c; };
