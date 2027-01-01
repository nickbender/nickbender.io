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
  // A knot, and the same cord once somebody has worked it out
  home(x) {
    const p = pen(x, 3); p.flood('#2f5a6b'); p.strokes(12, 0, 900, ['#2a5162', '#35657a', '#2f5a6b', '#3d6f7e', '#2b5364'], 96);
    // in from the left, round and round itself, then out into a tidy coil
    const P = [[-60, 640], [40, 632]], K = [[150, 560], [330, 330], [500, 470], [330, 690], [140, 520], [250, 330], [470, 360], [520, 610], [330, 800], [120, 700], [190, 430], [420, 300], [560, 500], [420, 760], [210, 780], [110, 590], [300, 420], [500, 560], [380, 640], [240, 560], [330, 480], [470, 700], [600, 790]];
    K.forEach(([a, b]) => P.push([a + (p.rnd() - 0.5) * 50, b + (p.rnd() - 0.5) * 50])); for (let i = 0; i <= 44; i++) { const t = i / 44, a = Math.PI / 2 - t * TAU * 3.25, R = 176 - t * 118; P.push([778 + Math.cos(a) * R, 612 + Math.sin(a) * R]); }
    const path = []; for (let i = 0; i < P.length - 1; i++) { const [a, b, c, d] = [P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(P.length - 1, i + 2)]], n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 9)); for (let k = 0; k < n; k++) { const t = k / n, q = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); path.push([q(0) + p.sway(path.length * 7) * 2, q(1) + p.sway(path.length * 7, 3) * 2]); } }
    const run = (a, b, w, c, cap, dx = 0, dy = 0) => { x.beginPath(); path.slice(Math.max(0, a), b + 1).forEach(([u, v], i) => (i ? x.lineTo(u + dx, v + dy) : x.moveTo(u + dx, v + dy))); x.lineWidth = w; x.lineCap = cap; x.lineJoin = 'round'; x.strokeStyle = c; x.stroke(); };
    run(0, path.length, 34, 'rgba(18,34,46,.38)', 'round', 9, 13);
    for (let i = 0; i < path.length; i += 4) { const c = ['#e2a83f', '#dda23a', '#e6b04a'][(i / 4) % 3]; run(i, i + 4, 39, INK, 'butt'); run(i - 5, i + 4, 27, '#dda640', 'round'); run(i - 5, i + 4, 7, 'rgba(255,238,190,.55)', 'round', -5, -6); }
    const e = path.at(-1); p.shape(p.arc(e[0], e[1], 17), '#c8604a', { w: 6, marks: 0, amp: 1 });
    p.word('Good Problems', 512, 190, 150, '#f6e9c9', { weight: 800, gap: -6, max: 932, center: true });
  },
  // Wifi, and the lock on it
  uceem(x) {
    const p = pen(x, 5), C = ['#d9a441', '#2c4a63', '#c8604a', '#6fa08c', '#2c4a63'], c = [512, 796]; p.flood('#ecdfc0'); p.strokes(12, 0, 900, ['rgba(214,190,140,.35)', 'rgba(226,206,160,.4)'], 70);
    C.forEach((col, i) => { const R = 452 - i * 70, a0 = -Math.PI * 0.80, a1 = -Math.PI * 0.20; p.shape([...p.arc(c[0], c[1], R, a0, a1), ...p.arc(c[0], c[1], R - 46, a0, a1).reverse()], col, { w: 8, marks: 6, shade: 0.10, amp: 3 }); });
    // the lock the signal comes from
    p.shape([...p.arc(c[0], c[1] - 44, 42, Math.PI, TAU), [c[0] + 42, c[1]], [c[0] + 23, c[1]], ...p.arc(c[0], c[1] - 43, 23, Math.PI, TAU).reverse(), [c[0] - 23, c[1]], [c[0] - 42, c[1]]], '#ecdfc0', { w: 7, marks: 0, amp: 1.4 });
    p.shape([[c[0] - 68, c[1] - 28], [c[0] + 68, c[1] - 28], [c[0] + 65, c[1] + 74], [c[0] - 65, c[1] + 74]], '#d9a441', { w: 8, marks: 4, amp: 2 }); p.shape(p.arc(c[0], c[1] + 20, 13), INK, { w: 0, marks: 0, shade: 0 });
    p.word('Strong Signal', 512, 196, 170, '#26425f', { face: 't-uceem', gap: -4, max: 940, center: true });
  },
  // All the traffic there is, and the box that stands in front of it
  a10(x) {
    const p = pen(x, 8), V = [610, 520]; p.flood('#1c1f2b'); p.strokes(9, 0, 470, ['#191b27', '#22263a', '#2c2f45', '#43384a'], 80);
    p.shape([[-40, 500], [120, 462], [260, 486], [420, 440], [560, 492], [720, 452], [880, 484], [1064, 446], [1064, 640], [-40, 640]], '#14151d', { w: 6, shade: 0, marks: 0, ink: '#0b0a0f' });
    for (let i = 0; i < 54; i++) { const X = p.rnd() * 1024, Y = 494 + p.rnd() * 26; p.line([[X, Y], [X + 7 + p.rnd() * 8, Y]], 5, ['#d9a441', '#efe0b8', '#b9663c'][i % 3], { amp: 0 }); }
    p.shape([[V[0] - 16, V[1]], [V[0] + 16, V[1]], [1500, 1064], [-560, 1064]], '#2a2a33', { w: 0, shade: 0, marks: 9, light: 0.04 });
    const lane = (bx, w, c, t0 = 0) => { const e = [bx, 1064], at = t => [V[0] + (e[0] - V[0]) * t, V[1] + (e[1] - V[1]) * t], L = [], R = []; for (let i = 0; i <= 26; i++) { const t = t0 + (1.02 - t0) * (i / 26), [a, b] = at(t), h = w * t * (0.8 + 0.4 * p.sway(i * 40 + bx)) + 0.8; L.push([a - h, b]); R.push([a + h, b]); } x.beginPath(); [...L, ...R.reverse()].forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = c; x.fill(); };
    for (let i = 0; i < 17; i++) lane(-900 + i * 88 + p.rnd() * 50, 9 + p.rnd() * 13, ['#efe0b8', '#e2c37c', '#b99a63', '#fbf2d6'][i % 4], p.rnd() * 0.25);
    for (let i = 0; i < 13; i++) lane(700 + i * 92 + p.rnd() * 50, 8 + p.rnd() * 13, ['#b53a2c', '#d9573d', '#7f2a28', '#e8876a'][i % 4], p.rnd() * 0.25);
    // the box in the rack: ports, lights, and everything going through it
    const X0 = 176, W = 672, rack = (y, h, c) => p.shape([[X0, y], [X0 + W, y], [X0 + W, y + h], [X0, y + h]], c, { w: 8, marks: 5, shade: 0.14, light: 0.10 });
    rack(520, 168, '#4b5b78'); p.shape([[X0 - 34, 536], [X0, 536], [X0, 672], [X0 - 34, 672]], '#36425a', { w: 7, marks: 1 }); p.shape([[X0 + W, 536], [X0 + W + 34, 536], [X0 + W + 34, 672], [X0 + W, 672]], '#36425a', { w: 7, marks: 1 });
    for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) { const a = X0 + 34 + i * 60, y = 544 + j * 64; p.shape([[a, y], [a + 46, y], [a + 46, y + 44], [a, y + 44]], '#12141c', { w: 5, marks: 0, shade: 0, amp: 1 }); p.shape([[a + 7, y + 20], [a + 39, y + 20], [a + 39, y + 38], [a + 7, y + 38]], (i * 3 + j) % 5 ? '#efe0b8' : '#d9573d', { w: 0, marks: 0, shade: 0 }); }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) p.shape(p.arc(X0 + 552 + i * 36, 562 + j * 40, 11), ['#8cc07a', '#e2c37c', '#8cc07a', '#d9573d'][(i + j * 2) % 4], { w: 5, marks: 0, shade: 0, amp: 0.8 });
    p.word('HEAVY', 46, 250, 250, '#efe2c4', { face: 't-a10', gap: 2, wild: 0.7 }); p.word('TRAFFIC', 46, 474, 250, '#efe2c4', { face: 't-a10', gap: 2, wild: 0.7 });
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
  // A small person, and a feeling with a face on it
  mylife(x) {
    const p = pen(x, 14); p.flood('#b9b0cb'); p.strokes(12, 0, 760, ['#a99fc2', '#b6adca', '#c6b7c9', '#d9bfc0', '#e6cdb8'], 90);
    [[330, '#cbb2bd'], [272, '#dcab9c'], [212, '#e59a7c']].forEach(([r, c]) => p.shape(p.arc(512, 446, r), c, { w: 0, marks: 7, shade: 0.03, light: 0.14, amp: 9 })); p.shape(p.arc(512, 446, 150), '#ec8a5f', { w: 7, marks: 6, amp: 4 });
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + 0.06, r = 180 + p.rnd() * 14, l = 26 + p.rnd() * 34; p.line([[512 + Math.cos(a) * r, 446 + Math.sin(a) * r], [512 + Math.cos(a) * (r + l), 446 + Math.sin(a) * (r + l)]], 7, '#8a4a4a'); }
    const hill = (f, c, o) => { const t = []; for (let X = -40; X <= 1064; X += 24) t.push([X, f(X)]); p.shape([...t, [1080, 1080], [-60, 1080]], c, o); };
    hill(X => 664 - 46 * Math.sin(X * 0.0061 + 0.4), '#8f8bab', { w: 7, shade: 0 }); hill(X => 708 - 34 * Math.sin(X * 0.0048 + 3.2), '#e7cfae', { w: 8, shade: 0, marks: 7 });
    for (let i = 0; i < 26; i++) { const X = 20 + p.rnd() * 990, Y = 884 - p.rnd() * 20; p.line([[X, Y], [X + 5, Y - 20 - p.rnd() * 14]], 4, '#a08a72'); }
    p.line(p.arc(452, 420, 30, 0.35, Math.PI - 0.35), 9, '#6d2f38'); p.line(p.arc(572, 420, 30, 0.35, Math.PI - 0.35), 9, '#6d2f38'); p.line(p.arc(512, 462, 52, 0.5, Math.PI - 0.5), 9, '#6d2f38'); for (const X of [414, 610]) p.shape(p.arc(X, 484, 20), 'rgba(214,92,78,.5)', { w: 0, marks: 0, shade: 0 });
    const gx = 250, gy = 690; // coat, legs, head, and a long look up
    p.line([[gx + 6, gy + 34], [gx - 90, gy + 58]], 22, 'rgba(70,50,80,.35)'); p.line([[gx - 7, gy], [gx - 8, gy + 36]], 9); p.line([[gx + 9, gy], [gx + 10, gy + 36]], 9); p.shape([[gx - 12, gy - 46], [gx + 13, gy - 46], [gx + 25, gy + 10], [gx - 24, gy + 10]], '#d9a441', { w: 6, marks: 0 }); p.shape(p.arc(gx + 3, gy - 62, 18), '#e8bd98', { w: 5, marks: 0, amp: 1 }); p.shape([...p.arc(gx + 1, gy - 65, 20, 2.5, 5.9)], '#4a3040', { w: 4, marks: 0, amp: 1 });
    p.word('Big', 512, 168, 176, '#463b68', { face: 't-mylife', gap: -2, center: true }); p.word('Feelings', 512, 852, 176, '#463b68', { face: 't-mylife', gap: -9, center: true });
  },
  // Three small businesses, covered
  huckleberry(x) {
    const p = pen(x, 17), box = (X, Y, w, h) => [[X, Y], [X + w, Y], [X + w, Y + h], [X, Y + h]]; p.flood('#2b3354'); p.strokes(14, -20, 640, ['#1f2744', '#29305a', '#443a66', '#75486c', '#b0635f', '#de8f5f', '#eab273'], 72);
    for (let i = 0; i < 26; i++) { x.beginPath(); x.arc(p.rnd() * 1024, 215 + p.rnd() * 90, 2 + p.rnd() * 3, 0, TAU); x.fillStyle = '#efdfba'; x.fill(); }
    // one umbrella over the lot of them
    { const cx = 512, cy = 402, R = 500, H = 208, n = 8, at = (t, k = 1) => [cx - Math.cos(Math.PI * t) * R * k, cy - Math.sin(Math.PI * t) * H]; p.line([[cx, cy - H - 26], [cx, cy - H + 20]], 15);
      for (let i = 0; i < n; i++) { const u0 = -1 + 2 * i / n, u1 = u0 + 2 / n, rib = u => [...Array(11)].map((_, k) => { const a = k / 10 * Math.PI / 2; return [cx + u * R * Math.sin(a), cy - H * Math.cos(a)]; }), hem = [...Array(9)].map((_, k) => { const t = k / 8; return [cx + (u0 + (u1 - u0) * t) * R, cy + 2 - Math.sin(Math.PI * t) * 24]; }); p.shape([...rib(u0), ...hem, ...rib(u1).reverse()], i % 2 ? '#f0e2c0' : '#c8604a', { w: 7, marks: 3, shade: 0.08, amp: 1.6 }); } }
    const shop = (X, w, top, wall, a, b, sign) => {
      p.shape(box(X, top, w, 860 - top), wall, { w: 8, marks: 8, shade: 0.12 }); p.shape(box(X - 10, top - 26, w + 20, 32), '#5a4250', { w: 7, marks: 1 });
      for (const u of [0.2, 0.62]) { p.shape(box(X + w * u, top + 34, w * 0.2, 74), '#f3cf7d', { w: 6, marks: 2 }); p.line([[X + w * (u + 0.1), top + 36], [X + w * (u + 0.1), top + 106]], 4); }
      p.shape(box(X + 16, 556, w - 32, 50), '#f0e2c0', { w: 6, marks: 1 }); sign(X + w / 2, 581);
      p.shape(box(X + 24, 690, w * 0.52, 118), '#f6d88c', { w: 7, marks: 4 }); p.line([[X + 24 + w * 0.26, 692], [X + 24 + w * 0.26, 806]], 5); p.shape(box(X + w * 0.68, 690, w * 0.22, 168), '#4c3a44', { w: 7, marks: 2 }); p.shape(box(X + w * 0.71, 706, w * 0.16, 66), '#f3cf7d', { w: 5, marks: 1 });
      const n = 7, W = (w + 12) / n; for (let i = 0; i < n; i++) { const l = X - 6 + i * W; p.shape([[l + 5, 612], [l + W + 1, 612], [l + W + 4, 684], [l + W * 0.5, 704], [l - 2, 684]], i % 2 ? '#f3e8cc' : (a || b), { w: 6, marks: 1, shade: 0.08 }); }
    };
    const squiggle = (c, d) => (X, Y) => { p.line([[X - 74, Y], [X - 40, Y - 8], [X - 10, Y + 6], [X + 26, Y - 7], [X + 74, Y + 3]], 9, c, { amp: 4 }); p.shape(p.arc(X + 96 * d, Y, 10), c, { w: 0, marks: 0, shade: 0 }); };
    shop(30, 310, 440, '#a9584a', '#3f7f7a', '', squiggle('#a9584a', 1)); shop(366, 292, 396, '#5f7f83', '#c8604a', '', squiggle('#2f5a68', -1)); shop(684, 310, 456, '#cf9a52', '#6a4668', '', squiggle('#6a4668', 1));
    p.shape(box(-40, 858, 1104, 46), '#8d7a78', { w: 8, marks: 5 }); p.shape(box(-40, 900, 1104, 180), '#3b3448', { w: 7, marks: 8, light: 0.06 }); for (const [X, w] of [[120, 150], [470, 170], [800, 130]]) p.line([[X, 936], [X + w, 938]], 12, 'rgba(246,216,140,.45)', { amp: 3 });
    p.word('FINE PRINT', 512, 150, 124, '#f6e6c2', { face: 't-huckleberry', gap: 4, center: true, max: 944 });
  },
  // Somebody on camera, and the recording they become
  wistia(x) {
    const p = pen(x, 21); p.flood('#dda93f'); const c = [512, 578];
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + 0.1, b = a + TAU / 44; p.shape([c, [c[0] + Math.cos(a) * 1100, c[1] + Math.sin(a) * 1100], [c[0] + Math.cos(b) * 1100, c[1] + Math.sin(b) * 1100]], '#eac876', { w: 0, marks: 3, shade: 0 }); }
    const frame = (w, h, turn, r) => { const o = []; for (const [sx, sy, a] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]]) o.push(...p.arc(sx * (w - r), sy * (h - r), r, a, a + Math.PI / 2)); return o.map(([u, v]) => [c[0] + u * Math.cos(turn) - v * Math.sin(turn), c[1] + u * Math.sin(turn) + v * Math.cos(turn)]); };
    [[412, 284, -0.05, '#c9683a'], [338, 238, 0.10, '#d99a93'], [268, 192, 0.05, '#6c9fae']].forEach(([w, h, t, col], i) => { p.shape(frame(w + 8, h + 8, t, 56 - i * 6).map(([u, v]) => [u + 12, v + 14]), 'rgba(60,30,24,.28)', { w: 0, marks: 0, shade: 0 }); p.shape(frame(w, h, t, 56 - i * 6), col, { w: 8, marks: 7, amp: 3 }); });
    // the picture itself: a person talking, the red light on, and how far along they are
    { const q = (u, v) => [c[0] + u * Math.cos(T) - v * Math.sin(T), c[1] + u * Math.sin(T) + v * Math.cos(T)], T = 0.05, pts = o => o.map(([u, v]) => q(u, v));
      x.save(); x.beginPath(); frame(268, 192, T, 34).forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.clip();
      p.shape(pts([[-150, 240], [-140, 96], [-84, 52], [84, 52], [140, 96], [150, 240]]), '#dda93f', { w: 8, marks: 5 }); p.shape(pts([[-34, 10], [34, 10], [38, 74], [0, 96], [-38, 74]]), '#d99f78', { w: 7, marks: 0 }); p.shape(pts(p.arc(0, -42, 76, 0, TAU, 88)), '#e8bd98', { w: 8, marks: 2, amp: 1.6 });
      p.shape(pts([...p.arc(0, -52, 84, Math.PI * 0.96, Math.PI * 2.04, 94), [62, -62], [20, -92], [-40, -84], [-66, -50]]), '#4a2f2a', { w: 7, marks: 3, amp: 1.6 }); for (const u of [-27, 27]) p.shape(pts(p.arc(u, -36, 6.5)), INK, { w: 0, marks: 0, shade: 0, amp: 0.4 }); p.shape(pts([...p.arc(0, 2, 27, 0.05, Math.PI - 0.05, 20)]), '#8a3a34', { w: 5, marks: 0, shade: 0, amp: 0.8 }); x.restore();
      p.line(frame(268, 192, T, 34), 8, INK, { closed: true }); p.shape(pts(p.arc(-212, -136, 25)), '#c8372c', { w: 6, marks: 1, amp: 1.2 });
      p.line(pts([[-226, 150], [226, 150]]), 15, '#f3e6c6'); p.line(pts([[-226, 150], [40, 150]]), 15, '#c8372c'); p.shape(pts(p.arc(40, 150, 17)), '#f3e6c6', { w: 6, marks: 0, amp: 1 }); }
    p.word('Press Record', 28, 206, 190, '#23405c', { face: 't-wistia', gap: -3, max: 966 });
  },
};
// Across the top of every one, who it was for and when, like a label's own series
const FOR = { home: ['Nick Bender', ''], wistia: ['Wistia', '2021 to Now'], huckleberry: ['Huckleberry', '2020 to 2021'], mylife: ['MyLife', '2018 to 2020'], ibm: ['IBM', '2017 to 2018'], a10: ['A10 Networks', '2014 to 2017'], uceem: ['Uceem', '2012 to 2014'] }, BAND = 128;
export default id => {
  const c = new OffscreenCanvas(1024, 1024), x = c.getContext('2d'), p = pen(x, 31 + id.length), [who, when] = FOR[id];
  x.save(); x.translate(0, BAND); ART[id](x); x.restore();
  x.fillStyle = '#f3e8cc'; x.fillRect(0, 0, 1024, BAND); p.strokes(3, 6, BAND - 30, ['rgba(214,190,140,.28)', 'rgba(255,250,232,.5)'], 40); p.line([[-20, BAND], [1044, BAND]], 9, INK, { taper: false });
  p.word(who, 42, 95, 92, INK, { weight: 800, gap: -2, wild: 0.5, max: 560 }); x.font = `600 54px ${FONT}`; p.word(when, 984 - x.measureText(when).width, 91, 54, INK, { weight: 600, wild: 0.5 });
  return c;
};
