import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshPhongMaterial,
} from 'three';

type Point = [number, number, number];
type Paint = string | ((x: number, y: number, z: number, u: number, v: number) => Color);
const pi = Math.PI;
const { cos, sin, max, abs, exp } = Math;
const brown = '#4c241c';
const skin = '#ffb993';

// Horizontal sections from chin to crown. Each row gives height, half width,
// front depth and the center of the slice.
const skull = [
  [-1.87, 0, .74, .65], [-1.82, .39, .95, .51], [-1.66, .68, 1.08, .32],
  [-1.43, .91, 1.14, .16], [-1.14, 1.09, 1.18, .04], [-.82, 1.21, 1.21, 0],
  [-.53, 1.28, 1.24, 0], [-.26, 1.31, 1.24, 0], [.01, 1.3, 1.2, 0],
  [.24, 1.28, 1.16, 0], [.46, 1.29, 1.19, 0], [.64, 1.3, 1.24, 0],
  [.92, 1.29, 1.23, 0], [1.22, 1.24, 1.17, 0], [1.46, 1.14, 1.05, 0],
  [1.72, .96, .87, 0], [1.93, .66, .63, 0], [2.08, .32, .31, 0], [2.13, 0, 0, 0],
];

function section(y: number) {
  const i = skull.findIndex(r => r[0] >= y);
  if (i < 0) return skull[skull.length - 1];
  if (!i) return skull[0];
  const a = skull[i - 1], b = skull[i];
  return a.map((n, j) => n + (b[j] - n) * (y - a[0]) / (b[0] - a[0]));
}

function front(x: number, y: number) {
  const [, radius, depth, center] = section(y);
  return center + (depth - center) * max(0, 1 - (x / radius) ** 2) ** .38;
}

// Hand-painted color falloffs give the low-resolution mesh soft cheek and socket shading.
function complexion(x: number, y: number, z: number) {
  const spot = (cx: number, cy: number, w: number, h: number) =>
    exp(-(((abs(x) - cx) / w) ** 2 + ((y - cy) / h) ** 2));
  return new Color(skin)
    .lerp(new Color('#fa6d58'), .72 * spot(.86, -.34, .42, .38))
    .lerp(new Color('#953c2e'), .82 * spot(.56, .41, .51, .32))
    .lerp(new Color('#ae4935'), .85 * spot(0, -.59, .49, .145))
    .lerp(new Color('#c76545'), .36 * spot(.14, 1.19, .52, .15))
    .multiplyScalar(.69 + .31 * max(0, z / 1.24));
}

// Parametric surfaces share vertices so stretching and lighting stay continuous.
function surface(cols: number, rows: number, point: (u: number, v: number) => Point,
  paint: Paint, gloss = 10) {
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows;
      const p = point(u, v);
      const c = typeof paint === 'string' ? new Color(paint) : paint(...p, u, v);
      xyz.push(...p);
      rgb.push(c.r, c.g, c.b);
      const a = j * (cols + 1) + i, b = a + cols + 1;
      if (i < cols && j < rows) indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshPhongMaterial({
    vertexColors: true, specular: new Color(gloss, gloss, gloss).multiplyScalar(.003),
    shininess: 28,
  }));
}

function oval([x, y, z]: Point, [rx, ry, rz]: Point, paint: Paint, cols = 16, rows = 10) {
  return surface(cols, rows, (u, v) => {
    const a = (u - .5) * 2 * pi, b = (v - .5) * pi;
    return [x + rx * sin(a) * cos(b), y + ry * sin(b), z + rz * cos(a) * cos(b)];
  }, paint);
}

// Loft an elliptical cross section along a lock of hair, eyebrow or mustache.
// Rows run left to right and contain x, y, z, half height, half depth.
type Lock = [number, number, number, number, number];
function lock(path: Lock[], color: string, sheen = 1) {
  return surface(path.length - 1, 10, (u, v) => {
    const [x, y, z, h, d] = path[Math.round(u * (path.length - 1))];
    const a = (v - .5) * 2 * pi;
    return [x, y + h * sin(a), z + d * cos(a)];
  }, (_, __, ___, u, v) => new Color(color).multiplyScalar(
    .53 + .38 * sin(pi * u) + sheen * .52 * sin(2 * pi * (v - .5))
  ), 7);
}

function hair(head: Group) {
  // A close-cropped cap with a raised hairline at the temples.
  head.add(surface(40, 10, (u, v) => {
    const a = (u - .5) * 2 * pi;
    const line = 1.17 + .32 * sin(3 * a) ** 2 - 1.9 * (1 - cos(a)) ** 2;
    const y = max(-.58, line) * (1 - v) + 2.13 * v;
    const [, r, d] = section(y);
    const t = cos(a);
    // Turn the bottom edge into the skull to close the silhouette at the temples.
    const inset = v === 0 ? .94 : 1;
    return [(r + .067) * inset * sin(a), y, (d + .075) * inset * Math.sign(t) * abs(t) ** .76];
  }, brown));
  head.add(
    lock([[-1.28,.71,.29,.02,.01],[-1.31,1.05,.32,.32,.25],[-1.16,1.34,.37,.39,.38],
      [-.93,1.58,.39,.34,.45],[-.55,1.81,.36,.18,.47],[-.22,1.97,.35,0,0]], '#552d22'),
    lock([[-1.29,1.16,.58,0,0],[-1.1,1.39,.68,.19,.17],[-.8,1.61,.78,.22,.18],
      [-.39,1.85,.88,.21,.2],[-.08,2.16,.66,0,0]], '#643424'),
    lock([[-.93,1.72,.36,0,0],[-.65,1.94,.44,.18,.25],[-.28,2.1,.43,.24,.38],
      [.14,2.15,.43,.24,.35],[.52,2.1,.36,.18,.27],[.94,1.87,.27,0,0]], '#693624'),
    lock([[-.49,1.82,.5,0,0],[-.16,1.99,.57,.27,.38],[.32,2.02,.56,.32,.42],
      [.69,1.94,.54,.3,.4],[1.04,1.71,.45,.26,.36],[1.28,1.34,.35,.16,.21],
      [1.37,.97,.27,0,0]], '#582b20'),
    lock([[.32,1.53,.87,0,0],[.65,1.58,.78,.26,.28],[.93,1.53,.65,.28,.3],
      [1.17,1.31,.51,.33,.27],[1.32,1.01,.35,.29,.2],[1.29,.64,.23,0,0]], '#683524'),
    // The front wave sweeps up from a pronounced widow's peak.
    lock([[-.68,1.58,.97,0,0],[-.48,1.63,1.01,.25,.19],[-.2,1.71,1.02,.45,.32],
      [.13,1.68,.98,.58,.42],[.46,1.69,.93,.49,.4],[.78,1.79,.76,.27,.29],
      [1.01,1.91,.54,0,0]], '#53291d'),
    lock([[-.44,1.61,1.15,0,0],[-.22,1.51,1.18,.22,.16],[.04,1.45,1.18,.32,.27],
      [.3,1.46,1.15,.3,.28],[.62,1.57,1.03,.24,.2],[.86,1.78,.85,.14,.1],
      [.97,2.05,.75,0,0]], '#64301f'),
    lock([[-.55,1.64,.98,0,0],[-.22,1.92,1.07,.15,.21],[.09,2.06,1.09,.18,.3],
      [.41,2.15,.99,.16,.25],[.61,2.28,.77,.065,.11],[.69,2.43,.73,0,0]], '#713b28'),
  );
}

function beard(head: Group) {
  // A continuous wrap around the jaw, with a bare patch below the lower lip.
  head.add(surface(48, 10, (u, v) => {
    const a = (u - .5) * pi * 1.28;
    const t = abs(a);
    const line = -1.43 + .22 * exp(-((t / .14) ** 2)) +
      .47 * exp(-(((t - .52) / .225) ** 2)) + 2.15 * (t / 1.6) ** 3;
    const y = -1.87 + (max(-1.39, Math.min(.74, line)) + 1.87) * v;
    const [, r, d, c] = section(y);
    const fluff = .026 + .078 * sin(v * pi);
    return [(r + fluff) * sin(a), y - .1 * (1 - v),
      c + (d - c + fluff) * Math.sign(cos(a)) * abs(cos(a)) ** .76];
  }, (_, y, __, u, v) => new Color('#603123')
    .multiplyScalar((.75 + .13 * cos(u * 102) + .1 * cos(u * 204) + .14 * v) * (y > -.5 ? .8 : 1)), 4));
  for (const s of [-1, 1]) {
    const mirror = (path: Lock[]): Lock[] => s > 0 ? path : path.reverse().map(([x,y,z,h,d]) => [-x,y,z,h,d]);
    head.add(lock(mirror([[-.058,-.79,1.27,.061,.03],[.06,-.735,1.29,.117,.13],
      [.23,-.73,1.27,.15,.15],[.42,-.75,1.21,.115,.14],[.58,-.819,1.13,.086,.1],
      [.704,-.994,1,.025,.03]]), '#57291b', .73));
  }
}

function smile(head: Group) {
  // A curved smile, with a narrow highlight on the lower lip.
  function band(width: number, bottom: number, top: number, depth: number, paint: Paint) {
    return surface(20, 4, (u,v) => {
      const t = u * 2 - 1, x = t * width;
      const y = -.967 + .061 * t * t + .035 * t + (bottom + v * (top - bottom)) * (1 - t * t);
      return [x, y, front(x,y) + depth + .035 * sin(pi * v) * (1 - t * t)];
    }, paint, 2);
  }
  head.add(band(.56, -.174, .096, .026, '#e07160'),
    band(.555, -.097, .082, .063, '#591d1e'),
    band(.443, -.058, .056, .103, '#fff4dd'));
}

function nose(head: Group) {
  const profile = [
    [-.59,.04,1.25,.02],[-.55,.19,1.33,.17],[-.483,.315,1.39,.28],
    [-.36,.35,1.45,.34],[-.215,.284,1.435,.293],[-.09,.205,1.348,.24],
    [.16,.19,1.17,.26],[.37,.216,1.105,.192],[.57,.304,1.016,.24],[.73,.35,.96,.262],
  ];
  head.add(surface(16, profile.length - 1, (u,v) => {
    const [y,r,z,d] = profile[Math.round(v * (profile.length - 1))];
    const a = (u - .5) * 2 * pi;
    return [r * sin(a), y, z + d * cos(a)];
  }, (_, y) => new Color(skin).lerp(new Color('#ff906f'), max(0, -y * 1.6)).multiplyScalar(1 - .27 * exp(-(((y - .4)/.25)**2))), 18));
  for (const s of [-1,1]) {
    head.add(oval([s*.247,-.41,1.355],[.137,.117,.168],'#ffa480'),
      oval([s*.216,-.493,1.538],[.071,.033,.03],'#82382b',10,6));
  }
}

function eye(head: Group, side: number) {
  const x = side * .59, y = .215;
  const lid = new Group(), iris = new Group();
  // All layers are drawn in head space so they stretch with the surrounding skin.
  function lens(width: number, height: number, z: number, color: Paint) {
    return surface(24, 6, (u,v) => {
      const a = 2 * pi * u, dx = width * sin(a) * v;
      const dy = height * cos(a) * v * (cos(a) < 0 ? .78 : 1) * (1 - .28 * sin(a) ** 2) - side * dx * .034;
      return [x + dx, y + dy, front(x + dx,y + dy) + z + .149 * (1 - v * v)];
    }, color);
  }
  lid.add(lens(.396,.322,.021,'#b65c40'), lens(.372,.287,.049,'#4a211d'),
    lens(.36,.252,.077, (_,__,___,u,v) =>
      new Color('#fffcf5').lerp(new Color('#a9a3b6'), max(0, cos(u * 2 * pi)) * v ** 4 * .86)));
  const cx = x - side * .052, cz = front(cx, y) + .206;
  iris.add(oval([cx,y+.022,cz],[.193,.204,.058],'#251824'),
    oval([cx,y+.022,cz+.014],[.158,.177,.062], (_,__,___,_u,v) =>
      new Color('#b8672b').lerp(new Color('#321d19'), v)),
    oval([cx,y+.024,cz+.046],[.118,.147,.042],'#130f1b'),
    oval([cx-.05,y+.103,cz+.089],[.05,.056,.013],'#ffffff',10,6),
    oval([cx+.065,y-.064,cz+.088],[.021,.022,.009],'#ffe8c6',8,6));
  head.add(lid, iris);
  const brow: Lock[] = [[.186,.61,1.222,.023,.03],[.245,.668,1.223,.09,.072],
    [.405,.737,1.185,.113,.104],[.597,.778,1.119,.117,.105],
    [.744,.771,1.035,.096,.084],[.925,.708,.919,.07,.068],[1.065,.609,.787,.005,.009]];
  if (side < 0) {
    brow.reverse();
    for (const p of brow) p[0] *= -1;
  }
  if (side > 0) {
    for (const p of brow) p[1] += .085 * sin(p[0] * pi);
  }
  head.add(lock(brow, '#422119', .48));
  return { lid, iris };
}

export function createPortrait() {
  const head = new Group();
  head.add(surface(40, skull.length - 1, (u,v) => {
    const a = (u - .5) * pi * 2;
    const [y,r,d,c] = skull[Math.round(v * (skull.length - 1))];
    return [r * sin(a), y, c + (d - c) * Math.sign(cos(a)) * abs(cos(a)) ** .76];
  }, complexion));
  for (const s of [-1,1]) {
    head.add(oval([s*1.294,-.227,.03],[.273,.439,.205],'#ffa478'),
      oval([s*1.36,-.224,.171],[.145,.28,.058],'#ce624d'),
      oval([s*1.309,-.306,.214],[.099,.173,.06],'#ff986f'));
  }
  hair(head);
  beard(head);
  smile(head);
  nose(head);
  const eyes = [eye(head, -1), eye(head, 1)];
  return { head, eyes };
}
