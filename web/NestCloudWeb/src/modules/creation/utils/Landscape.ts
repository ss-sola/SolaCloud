// 主页插画与互动作品共用确定性山形。时间变化只改变光照、天空和倒影。
type Ctx = CanvasRenderingContext2D;
type RandomSource = () => number;
function seed(n: number) {
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}
function interp(a: number, b: number, k: number) {
  return a + (b - a) * k;
}
function clamp(x: number, a = 0, b = 1) {
  return Math.max(a, Math.min(b, x));
}
function colorMix(a: string, b: string, t: number) {
  const from = parseInt(a.replace('#', ''), 16),
    to = parseInt(b.replace('#', ''), 16);
  return (
    '#' +
    [16, 8, 0]
      .map((s) =>
        Math.round(interp((from >> s) & 255, (to >> s) & 255, t))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
function path(ctx: Ctx, pts: number[], fill: string) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function disc(c: Ctx, x: number, y: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function grad(c: Ctx, y: number, z: number, colors: string[]) {
  const g = c.createLinearGradient(0, y, 0, z);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function haze(c: Ctx, x: number, y: number, r: number, col: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, col.slice(0, 7) + '00');
  disc(c, x, y, r, g);
}
function pine(c: Ctx, x: number, y: number, h: number, color: string, rand: RandomSource) {
  const w = h * (0.128 + rand() * 0.07),
    bend = rand() * h * 0.055;
  c.fillStyle = color;
  c.fillRect(x - 0.009 * h, y - 0.72 * h, 0.018 * h, 0.73 * h);
  const pts: number[] = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let p = 0; p < 8; p++) {
      const k = side < 0 ? p : 7 - p,
        t = k / 8;
      const b = side * w * (0.17 + 0.94 * t) * (0.78 + 0.34 * rand());
      let a = x + b * 0.4 + bend * (1 - t),
        v = y - h * (1 - 0.9 * t);
      const yy = v + h * (0.116 + rand() * 0.06);
      if (side === -1) pts.push(a, v, a + b * 0.43, yy - h * 0.053, a + b * 0.24, yy - h * 0.053);
      pts.push(x + b + bend * (1 - t), yy);
      if (side === 1) pts.push(a + b * 0.24, yy - h * 0.053, a + b * 0.4, yy - h * 0.053, a, v);
    }
  }
  path(c, pts, color);
}
function ridge(
  c: Ctx,
  w: number,
  h: number,
  points: number[],
  rough: number,
  rand: RandomSource,
  col: string,
  trees = 0,
) {
  const dst: number[] = [];
  function sub(x: number, y: number, xx: number, yy: number, d: number) {
    if (xx - x < 2.6) {
      dst.push(x, y);
      return;
    }
    const mx = (x + xx) * 0.5,
      my = (y + yy) * 0.5 + d * (rand() - 0.5);
    sub(x, y, mx, my, d * 0.66);
    sub(mx, my, xx, yy, d * 0.66);
  }
  for (let i = 2; i < points.length; i += 2)
    sub(points[i - 2] * w, points[i - 1] * h, points[i] * w, points[i + 1] * h, h * rough);
  dst.push(points.at(-2)! * w, points.at(-1)! * h);
  if (trees > 0)
    for (let i = 0; i < dst.length; i += 2) {
      if (rand() > 0.66) continue;
      let th = h * trees * (0.12 + rand() * 0.88);
      if (th > 7) pine(c, dst[i], dst[i + 1] + th * 0.075, th, col, rand);
      else {
        c.fillStyle = col;
        c.fillRect(dst[i], dst[i + 1] - th, 2.2, th + 2);
      }
    }
  path(c, [...dst, points.at(-2)! * w, h, points[0] * w, h], col);
}
function birds(c: Ctx, x: number, y: number, w: number, col: string) {
  c.strokeStyle = col;
  c.lineWidth = Math.max(0.9, w / 16);
  c.lineCap = 'round';
  for (const [dx, dy, s] of [
    [0, 0, 1],
    [1.39, -0.56, 0.67],
    [-0.69, -0.68, 0.48],
    [2.68, -0.38, 0.42],
  ]) {
    const a = x + dx * w,
      b = y + dy * w,
      r = w * s * 0.55;
    c.beginPath();
    c.moveTo(a - r, b - r * 0.33);
    c.quadraticCurveTo(a - r * 0.3, b - r * 0.41, a, b + r * 0.1);
    c.quadraticCurveTo(a + r * 0.23, b - r * 0.42, a + r, b - r * 0.57);
    c.stroke();
  }
}
function surface(canvas: HTMLCanvasElement, w: number, h: number) {
  const c = canvas.getContext('2d')!;
  const scale = Math.max(
    1,
    Math.min(2.6, ((Math.max(1, window.devicePixelRatio || 1) * canvas.clientWidth) / w) * 1.9),
  );
  const W = Math.round(w * scale),
    H = Math.round(h * scale);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  } else c.clearRect(0, 0, W, H);
  c.setTransform(W / w, 0, 0, H / h, 0, 0);
  return c;
}
function sketch(canvas: HTMLCanvasElement) {
  const w = 560,
    h = 185,
    c = surface(canvas, w, h),
    rand = seed(25);
  const dark = canvas.closest('[data-bs-theme="dark"]') !== null;
  c.save();
  disc(c, 337, 59, 26, '#edb46f');
  c.fillStyle = '#fffcee8c';
  for (let i = 0; i < 10; i++)
    c.fillRect(278 + rand() * 88, 60 + rand() * 18, 28 + rand() * 32, 1.35);
  ridge(
    c,
    w,
    h,
    [
      0, 0.73, 0.16, 0.46, 0.21, 0.52, 0.36, 0.33, 0.43, 0.43, 0.485, 0.37, 0.64, 0.58, 0.81, 0.28,
      0.9, 0.39, 1, 0.31,
    ],
    0.06,
    rand,
    '#dfeae1',
  );
  ridge(
    c,
    w,
    h,
    [
      0, 0.45, 0.25, 0.7, 0.35, 0.6, 0.49, 0.46, 0.58, 0.56, 0.7, 0.45, 0.77, 0.37, 0.95, 0.58, 1,
      0.5,
    ],
    0.04,
    rand,
    '#bfd9cd',
    0.017,
  );
  ridge(
    c,
    w,
    h,
    [0, 0.6, 0.22, 0.49, 0.3, 0.58, 0.4, 0.65, 0.54, 0.53, 0.62, 0.63, 0.91, 0.5, 1, 0.45],
    0.057,
    rand,
    '#97bfb1',
    0.02,
  );
  c.fillStyle = grad(c, 99, 138, ['#eff6ee00', '#f0f6ebd9']);
  c.fillRect(0, 93, w, 50);
  ridge(
    c,
    w,
    h,
    [
      0, 0.8, 0.29, 0.76, 0.39, 0.65, 0.53, 0.75, 0.64, 0.67, 0.7, 0.59, 0.8, 0.52, 0.89, 0.58, 1,
      0.67,
    ],
    0.035,
    rand,
    '#7fa998',
    0.05,
  );
  ridge(
    c,
    w,
    h,
    [
      0, 0.71, 0.17, 0.71, 0.22, 0.74, 0.365, 0.68, 0.47, 0.71, 0.55, 0.76, 0.66, 0.8, 0.95, 0.66,
      1, 0.72,
    ],
    0.025,
    rand,
    '#558974',
    0.059,
  );
  c.fillStyle = grad(c, 146, 183, ['#dce9dd', '#fafaf3']);
  c.fillRect(0, 146, 560, 41);
  for (let i = 0; i < 100; i++) {
    c.fillStyle = i % 2 ? '#669a883d' : '#fffceb';
    c.fillRect(130 + rand() * 370, 145 + rand() * 33, 2 + rand() * 36, rand() * 1.4);
  }
  ridge(
    c,
    w,
    h,
    [0, 0.8, 0.18, 0.9, 0.31, 0.79, 0.39, 0.85, 0.47, 0.88, 0.53, 0.92, 0.61, 1],
    0.024,
    rand,
    '#6c9882',
    0.105,
  );
  ridge(
    c,
    w,
    h,
    [0.49, 1, 0.61, 0.93, 0.68, 0.85, 0.76, 0.77, 0.88, 0.71, 1, 0.56],
    0.006,
    rand,
    '#407a64',
    0.085,
  );
  for (let i = 0; i < 21; i++)
    pine(
      c,
      428 + rand() * 97,
      144 + rand() * 12,
      27 + rand() * 71,
      i % 2 ? '#306d58' : '#417d68',
      rand,
    );
  for (let i = 0; i < 8; i++)
    pine(c, 98 + rand() * 105, 159 + rand() * 9, 23 + rand() * 30, '#49826c', rand);
  birds(c, 240, 44, 13, '#517969');
  c.save();
  c.translate(355, 153);
  path(c, [-11, -3, 12, -3, 7, 0, -5, 0], '#4e6455');
  c.strokeStyle = '#4e6455';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-1, -3);
  c.lineTo(6, -10);
  c.stroke();
  c.restore();
  if (dark) {
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = '#052b3485';
    c.fillRect(0, 0, w, h);
  }
  c.globalCompositeOperation = 'destination-in';
  const mask = c.createLinearGradient(0, 0, w, 0);
  [
    [0, 0],
    [0.17, 0.22],
    [0.37, 0.84],
    [0.64, 1],
    [0.83, 0.91],
    [0.94, 0.34],
    [1, 0],
  ].forEach(([x, a]) => mask.addColorStop(x, 'rgba(0,0,0,' + a + ')'));
  c.fillStyle = mask;
  c.fillRect(0, 0, w, h);
  c.fillStyle = grad(c, 127, 181, ['#000', '#000f', '#0000']);
  c.fillRect(0, 0, w, h);
  c.restore();
}
const skyFrames: Array<[number, ...string[]]> = [
  [
    0,
    '101936',
    '273b64',
    '667da1',
    'f4f3dc',
    '384d72',
    '253d60',
    '182e4e',
    '101f3a',
    '071528',
    '244060',
  ],
  [
    4,
    '142242',
    '364565',
    '75809b',
    'ffefd2',
    '465371',
    '2b4461',
    '243754',
    '14263c',
    '0a1a2d',
    '32405a',
  ],
  [
    6,
    '627fa6',
    'f5b3a1',
    'ffdb97',
    'fff0c5',
    'c78f87',
    '97777c',
    '5c6472',
    '364f5b',
    '253d42',
    'd19984',
  ],
  [
    8,
    '72b8cd',
    'c0e5d9',
    'fff1bf',
    'fff6d3',
    '90bbab',
    '75a79d',
    '51877e',
    '356960',
    '17463f',
    '76b4a9',
  ],
  [
    13,
    '59aaca',
    'a4d7df',
    'f9f4d7',
    'fffce0',
    '88b2b7',
    '659d9f',
    '437e7d',
    '246459',
    '13483c',
    '57a6aa',
  ],
  [
    16,
    '85abc1',
    'fad6a7',
    'ffe3a8',
    'fffcdd',
    'dfb18d',
    'ad9686',
    '6f8378',
    '426457',
    '163e38',
    'a6bbac',
  ],
  [
    17.75,
    '8c87ae',
    'ffae80',
    'ffdf95',
    'fff7ca',
    'e99674',
    'bd7268',
    '846574',
    '414f61',
    '193740',
    'e1946b',
  ],
  [
    18.65,
    '52597e',
    'e18881',
    'ffb67e',
    'ffe4ae',
    'bd6c6b',
    '855573',
    '5a536d',
    '2b4259',
    '132e40',
    '9b6979',
  ],
  [
    20,
    '1c254b',
    '614e7b',
    'cd7f85',
    'ffedce',
    '6d5175',
    '53486b',
    '383f61',
    '243756',
    '142740',
    '514f72',
  ],
  [
    22,
    '121e3b',
    '324970',
    '627b9a',
    'ffffee',
    '3c5273',
    '30486a',
    '203755',
    '122c43',
    '091c2e',
    '274463',
  ],
  [
    24,
    '101936',
    '273b64',
    '667da1',
    'f4f3dc',
    '384d72',
    '253d60',
    '182e4e',
    '101f3a',
    '071528',
    '244060',
  ],
];
function skyPalette(hour: number) {
  const i = skyFrames.findIndex((k) => k[0] >= hour) || 1;
  const from = skyFrames[i - 1],
    to = skyFrames[i];
  return to
    .slice(1)
    .map((a, j) => colorMix(String(from[j + 1]), String(a), (hour - from[0]) / (to[0] - from[0])));
}
function landscape(canvas: HTMLCanvasElement, time: number, aspect?: number) {
  const w = 1120,
    h = Math.round(
      w * (aspect || clamp(canvas.clientHeight / Math.max(1, canvas.clientWidth), 0.34, 1.48)),
    ),
    c = surface(canvas, w, h);
  const rand = seed(81),
    t = time / 60;
  const [top, sky, low, sun, far, mid, hill, forest, front, water] = skyPalette(t);
  const night = clamp(Math.max((t - 18.4) / 2, (6.3 - t) / 1.3)),
    waterY = h * 0.667;
  const daytime = t > 5.5 && t < 18.95,
    phase = daytime ? (t - 5.5) / 13.45 : ((t + 5.05) % 24) / 10.55;
  const sx = w * (0.26 + 0.446 * phase),
    sy = h * (0.395 - 0.218 * Math.sin(phase * Math.PI)),
    r = Math.min(h * 0.078, w * 0.068);
  c.fillStyle = grad(c, 0, waterY, [top, sky, low]);
  c.fillRect(0, 0, w, h);
  c.save();
  c.globalAlpha = night;
  for (let i = 0; i < 166; i++)
    disc(
      c,
      w * rand(),
      h * rand() * 0.53,
      rand() * 1.65 + 0.48,
      '#fff8dd' + (rand() > 0.5 ? 'd7' : '80'),
    );
  c.restore();
  haze(c, sx, sy, r * 4, sun + '59');
  disc(c, sx, sy, r, sun);
  if (!daytime)
    disc(c, sx - r * 0.35, sy - r * 0.24, r * 0.89, colorMix(top, sky, clamp(sy / (waterY * 0.5))));
  for (let i = 0; i < 34; i++) {
    c.fillStyle = low + '43';
    let x = rand() * w,
      y = (0.09 + rand() * 0.31) * h,
      len = rand() * w * 0.18;
    path(
      c,
      [
        x,
        y,
        x + len * 0.21,
        y - h * 0.0036,
        x + len * 0.58,
        y - h * 0.0021,
        x + len,
        y + h * 0.0008,
        x + len * 0.34,
        y + h * 0.0026,
      ],
      low + '43',
    );
  }
  ridge(
    c,
    w,
    h,
    [
      0, 0.29, 0.06, 0.32, 0.145, 0.25, 0.24, 0.38, 0.295, 0.325, 0.4, 0.402, 0.462, 0.35, 0.554,
      0.439, 0.67, 0.465, 0.743, 0.36, 0.78, 0.38, 0.87, 0.31, 1, 0.384,
    ],
    0.076,
    rand,
    far,
  );
  ridge(
    c,
    w,
    h,
    [
      0, 0.44, 0.103, 0.378, 0.16, 0.425, 0.27, 0.41, 0.41, 0.51, 0.495, 0.477, 0.59, 0.514, 0.655,
      0.49, 0.75, 0.425, 0.79, 0.455, 0.93, 0.358, 1, 0.394,
    ],
    0.046,
    rand,
    mid,
  );
  c.fillStyle = grad(c, h * 0.42, h * 0.57, [low + '00', low + '5a']);
  c.fillRect(0, h * 0.42, w, h * 0.21);
  ridge(
    c,
    w,
    h,
    [
      0, 0.381, 0.14, 0.446, 0.24, 0.542, 0.375, 0.582, 0.52, 0.545, 0.612, 0.6, 0.69, 0.56, 0.78,
      0.55, 0.878, 0.45, 1, 0.396,
    ],
    0.044,
    rand,
    hill,
    0.014,
  );
  ridge(
    c,
    w,
    h,
    [
      0, 0.526, 0.072, 0.504, 0.17, 0.526, 0.31, 0.614, 0.42, 0.654, 0.552, 0.621, 0.69, 0.635,
      0.77, 0.593, 0.86, 0.56, 1, 0.533,
    ],
    0.023,
    rand,
    forest,
    0.034,
  );
  c.fillStyle = grad(c, h * 0.56, waterY, [low + '00', mid + 'b0']);
  c.fillRect(0, h * 0.56, w, waterY - h * 0.56 + 1);
  c.fillStyle = grad(c, waterY, h, [
    colorMix(low, water, 0.13),
    water,
    colorMix(water, forest, 0.62),
  ]);
  c.fillRect(0, waterY, w, h - waterY);
  c.save();
  c.globalAlpha = 0.23;
  c.translate(0, 2 * waterY);
  c.scale(1, -1);
  c.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);
  c.restore();
  for (let i = 0; i < 850; i++) {
    const a = rand(),
      y = waterY + a * (h - waterY),
      x = rand() * w;
    c.fillStyle = rand() > 0.5 ? sky + '52' : forest + '36';
    c.fillRect(x, y, 2 + rand() * 54 * (0.25 + a), 0.45 + rand() * 1.1);
  }
  const glow = seed(263);
  c.save();
  c.globalAlpha = daytime ? 0.92 : 0.62;
  for (let i = 0; i < 196; i++) {
    const d = glow(),
      y = waterY + d * (h - waterY),
      x = sx + (glow() - 0.5) * r * (0.9 + 2.4 * d);
    c.fillStyle = sun + (glow() > 0.4 ? 'bd' : '75');
    c.fillRect(x - 14, y, 2 + glow() * r * (0.53 + d * 0.48), 1.5 + glow() * 1.68);
  }
  c.restore();
  if (night < 0.68) birds(c, w * 0.45, h * 0.252, 19, forest);
  // A near headland, thin island, lit cabin and wind-swept shore.
  const island = [
    0, 0.603, 0.154, 0.623, 0.23, 0.652, 0.357, 0.698, 0.469, 0.741, 0.421, 0.756, 0.25, 0.774, 0,
    0.79,
  ];
  path(
    c,
    island.map((a, j) => a * (j % 2 ? h : w)),
    front,
  );
  for (let i = 0; i < 159; i++) {
    const x = rand() * 0.427,
      y = (0.64 + x * 0.25) * h;
    if (x > 0.268 && x < 0.33) continue;
    pine(c, x * w, y, Math.min(232, h * (0.022 + (0.43 - x) * 0.51 * rand())), front, rand);
  }
  const scale = Math.min(1.38, h / 520);
  c.save();
  c.translate(w * 0.298, h * 0.72);
  c.scale(scale, scale);
  path(c, [-32, 0, -32, -26, -19, -40, 30, -40, 33, -5, 16, 1], forest);
  path(c, [-37, -24, -19, -45, 22, -45, 39, -23, -2, -23, -19, -38, -31, -23], front);
  c.fillStyle = front;
  c.fillRect(8, -54, 5, 12);
  const lamps = clamp(Math.max((t - 16.5) / 1.2, (7.2 - t) / 0.9));
  c.fillStyle = colorMix(forest, 'ffce7e', lamps);
  c.fillRect(-23, -21, 8, 11);
  c.fillRect(7, -16, 6, 9);
  c.fillRect(18, -16, 6, 9);
  if (lamps > 0)
    haze(
      c,
      -17,
      -15,
      38,
      '#ffc16e' +
        Math.round((night > 0.3 ? 156 : 76) * lamps)
          .toString(16)
          .padStart(2, '0'),
    );
  c.restore();
  for (let i = 0; i < 65; i++) {
    const x = rand() * 0.46 * w,
      y = h * (0.786 - (x * 0.088) / w);
    c.fillStyle = front + '57';
    c.fillRect(x - 11, y + rand() * h * 0.067, rand() * 42, rand() * 2.2);
  }
  path(
    c,
    [w * 0.756, h * 0.696, w * 0.88, h * 0.632, w, h * 0.548, w, h * 0.73, w * 0.926, h * 0.718],
    forest,
  );
  for (let i = 0; i < 66; i++) {
    const x = rand() * 0.208 + 0.792;
    pine(c, x * w, h * 0.695, h * (0.034 + rand() * (x - 0.766) * 0.66), forest, rand);
  }
  ridge(
    c,
    w,
    h,
    [
      0, 0.784, 0.092, 0.853, 0.145, 0.88, 0.245, 0.92, 0.4, 1, 0.6, 1.1, 0.726, 0.944, 0.88, 0.883,
      1, 0.75,
    ],
    0.026,
    rand,
    front,
  );
  for (let i = 0; i < 27; i++) {
    const x = rand() > 0.49 ? rand() * 0.21 : 1 - rand() * 0.16;
    pine(
      c,
      x * w,
      h * 0.94,
      Math.min(0.59 * h, h * (0.12 + rand() * 0.5) * (1 - Math.min(x, 1 - x) * 3.8)),
      front,
      rand,
    );
  }
  for (let i = 0; i < 15; i++) {
    const x = 0.76 + rand() * 0.14;
    pine(c, x * w, h * 0.983, h * (0.048 + rand() * 0.19), front, rand);
  }
  if (night > 0)
    for (let i = 0; i < 37; i++) {
      const x = (rand() > 0.54 ? rand() * 0.27 : 1 - rand() * 0.2) * w,
        y = (0.71 + rand() * 0.27) * h;
      c.globalAlpha = night * rand();
      haze(c, x, y, 10, '#ffdf6a77');
      disc(c, x, y, 1.65, '#ffd67c');
    }
  c.globalAlpha = 1;
}

export class Landscape {
  static sketch = sketch;
  static paint = landscape;
}
