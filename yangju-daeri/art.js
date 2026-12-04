// 3D 풍경: 지면·산·도로·건물·가로수·신호등·랜드마크 (그림은 전부 코드)
(function (g) {
  const T = g.THREE, { rand, wrap, inPoly } = g.Engine, OKJ = g.OKJ;
  const CHUNK = 400, RADIUS = 2;

  // ───── 도형 모으기 ─────
  class Mesher {
    constructor(uv) { this.p = []; this.c = []; this.u = uv ? [] : null; }
    tri(a, b, c, col, ua, ub, uc) {
      if (this.world) { const k = this.world; ua = [a[0] / k, a[2] / k]; ub = [b[0] / k, b[2] / k]; uc = [c[0] / k, c[2] / k]; }
      this.p.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b);
      if (this.u) this.u.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0]));
    }
    quad(a, b, c, d, col, u) { this.tri(a, b, c, col, u && u[0], u && u[1], u && u[2]); this.tri(a, c, d, col, u && u[0], u && u[2], u && u[3]); }
    box(x, y, z, w, h, d, col, ry) {
      const s = Math.sin(ry || 0), c = Math.cos(ry || 0), v = (i, j, k) => [x + i * w / 2 * c + k * d / 2 * s, y + j * h, z - i * w / 2 * s + k * d / 2 * c];
      const A = v(-1, 0, 1), B = v(1, 0, 1), C = v(1, 1, 1), D = v(-1, 1, 1), E = v(-1, 0, -1), F = v(1, 0, -1), G = v(1, 1, -1), H = v(-1, 1, -1);
      this.quad(A, B, C, D, col); this.quad(F, E, H, G, col); this.quad(B, F, G, C, col); this.quad(E, A, D, H, col); this.quad(D, C, G, H, col);
    }
    cone(x, y, z, r, h, n, col) { for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; this.tri([x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], col.clone().multiplyScalar(0.85 + 0.25 * Math.abs(Math.cos(a)))); } }
    disc(x, y, z, r, n, col) { if (this.u) { const q = (a, b) => [x + a * r, y, z + b * r]; return this.quad(q(-1, -1), q(-1, 1), q(1, 1), q(1, -1), col || new T.Color('#fff'), [[0, 0], [0, 1], [1, 1], [1, 0]]); } for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; this.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], col); } }
    poly(flat, y, col) {
      const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push(new T.Vector2(flat[i], flat[i + 1]));
      let tris; try { tris = T.ShapeUtils.triangulateShape(pts, []); } catch (e) { return; }
      for (const t of tris) {
        let [a, b, c] = t.map(i => pts[i]);
        if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) [b, c] = [c, b];
        this.tri([a.x, y, a.y], [b.x, y, b.y], [c.x, y, c.y], col);
      }
    }
    mesh(mat) {
      if (!this.p.length) return null;
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
      if (this.u) geo.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      geo.computeVertexNormals();
      return new T.Mesh(geo, mat);
    }
  }
  const C = h => new T.Color(h);

  // ───── 텍스처 ─────
  function canvasTex(w, h, draw, repeat) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    const t = new T.CanvasTexture(cv); if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.colorSpace = T.SRGBColorSpace; return t;
  }
  function grain() {
    return canvasTex(128, 128, x => {
      x.fillStyle = '#e9e9e9'; x.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1500; i++) { const v = 205 + Math.floor(rand(i, 1, 51) * 50); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(rand(i, 2, 52) * 128, rand(i, 3, 53) * 128, 1.6, 1.6); }
    }, true);
  }
  function pavers() {
    return canvasTex(128, 128, x => {
      x.fillStyle = '#c9c9c9'; x.fillRect(0, 0, 128, 128);
      for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const v = 222 + Math.floor(rand(i, j, 54) * 32); x.fillStyle = `rgb(${v},${v - 3},${v - 7})`; x.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14); }
    }, true);
  }
  // 창문 한 칸 (3.2m x 3m) 을 4x4 칸 묶음으로
  function windows(kind, lit) {
    return canvasTex(256, 256, (x) => {
      x.fillStyle = lit ? '#000' : '#fff'; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const px = i * 64, py = j * 64, on = rand(i, j, kind) > 0.58;
        if (kind === 2) { if (!lit) { x.fillStyle = '#d7dade'; for (let k = 0; k < 64; k += 8) x.fillRect(px + k, py, 3, 64); } if (j === 2) { x.fillStyle = lit ? (on ? '#8d7a4c' : '#000') : '#6d7d8c'; x.fillRect(px + 12, py + 16, 40, 18); } continue; }
        const w = kind === 1 ? [6, 14, 52, 34] : kind === 3 ? [3, 10, 58, 40] : [16, 16, 32, 30];
        x.fillStyle = lit ? (on ? (rand(j, i, 9) > 0.5 ? '#e8c27a' : '#cdd8e6') : '#000') : (kind === 3 ? '#7891a8' : '#69798b');
        x.fillRect(px + w[0], py + w[1], w[2], w[3]);
        if (!lit) { x.fillStyle = '#c3cbd3'; x.fillRect(px + w[0] + w[2] / 2 - 1, py + w[1], 2, w[3]); if (kind === 1) { x.fillStyle = '#a9adb2'; x.fillRect(px, py + 52, 64, 4); } }
      }
    }, true);
  }
  const SHOPS = ['양주국밥', '옥정치킨', '별빛호프', '덕정분식', '회천약국', '천보마트', '불곡커피', '호수곱창', '감악갈비', '달빛노래방', '섬유백화', '새벽해장국', '행복빵집', '온누리안경', '송추면옥', '밤길편의점'];
  const SHOPBG = ['#8e3b32', '#2f5d8a', '#2f6b52', '#6a4a86', '#9a6a22', '#374151', '#7a3350', '#1f6f74'];
  function signAtlas() {
    return canvasTex(512, 512, x => {
      SHOPS.forEach((s, i) => {
        const px = (i % 2) * 256, py = Math.floor(i / 2) * 64;
        x.fillStyle = SHOPBG[i % 8]; x.fillRect(px, py, 256, 64);
        x.fillStyle = '#f6efe0'; x.font = 'bold 38px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, px + 128, py + 34);
      });
    });
  }
  function label(text, sub, bg) {
    const tex = canvasTex(512, 160, x => {
      x.fillStyle = bg || 'rgba(20,32,48,.82)'; x.beginPath(); x.roundRect(6, 6, 500, 148, 28); x.fill();
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      let s = 52; do { x.font = `bold ${s}px sans-serif`; s -= 2; } while (x.measureText(text).width > 470);
      x.fillText(text, 256, sub ? 62 : 82);
      if (sub) { x.font = '30px sans-serif'; x.fillStyle = '#c9d6e6'; x.fillText(sub, 256, 116); }
    });
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthWrite: false }));
    sp.scale.set(16, 5, 1); return sp;
  }

  const THEMES = {
    day: { sky: ['#7fa9d6', '#d5e3ee'], fog: '#cbdae6', amb: 0.95, sun: 1.5, sunc: '#fff2dd', lit: 0, ground: '#8f9c7c' },
    dusk: { sky: ['#35406b', '#e0a37c'], fog: '#a48684', amb: 0.75, sun: 0.9, sunc: '#ffb27a', lit: 0.55, ground: '#7a755f' },
    night: { sky: ['#0b1226', '#2c3a5e'], fog: '#222d4c', amb: 0.7, sun: 0.35, sunc: '#9db4e8', lit: 0.95, ground: '#59604f' },
  };

  class Scenery {
    constructor(world, scene) {
      this.W = world; this.scene = scene; this.chunks = new Map(); this.queue = [];
      const lam = o => new T.MeshLambertMaterial(Object.assign({ vertexColors: true }, o));
      this.mat = {
        flat: lam({ side: T.DoubleSide }),
        ground: lam({}), water: lam({}), road: lam({ map: grain() }), walk: lam({ map: pavers() }), paint: new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 70, specular: '#555a66' }), mark: new T.MeshBasicMaterial({ vertexColors: true }),
        solid: lam({ side: T.DoubleSide }),
        glow: new T.MeshBasicMaterial({ vertexColors: true }),
        sign: new T.MeshBasicMaterial({ map: signAtlas(), vertexColors: true }),
        mount: new T.MeshLambertMaterial({ vertexColors: true, fog: false }),
        off: new T.MeshBasicMaterial({ color: '#2a2f33' }), r: new T.MeshBasicMaterial({ color: '#ff4a3d' }), y: new T.MeshBasicMaterial({ color: '#ffc43d' }), g: new T.MeshBasicMaterial({ color: '#35e07a' }),
        pool: new T.MeshBasicMaterial({ map: canvasTex(64, 64, x => { const gd = x.createRadialGradient(32, 32, 2, 32, 32, 31); gd.addColorStop(0, 'rgba(255,255,255,.9)'); gd.addColorStop(0.5, 'rgba(255,255,255,.35)'); gd.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gd; x.fillRect(0, 0, 64, 64); }), vertexColors: true, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
        wall: [0, 1, 2, 3].map(k => lam({ map: windows(k, false), emissiveMap: windows(k, true), emissive: '#ffffff', side: T.DoubleSide })),
      };
      this.lampGeo = new T.CircleGeometry(0.17, 10); this.boardGeo = new T.PlaneGeometry(6.2, 2.7); this.signs = new Map(); this.signMats = new Map();
      const off = (m, f) => { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = f; };
      off(this.mat.water, -1); off(this.mat.walk, -2); off(this.mat.road, -3); off(this.mat.mark, -6);
      // 구역 인덱스
      this.idx = new Map();
      const put = (x, z, k, v) => { const key = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK); let o = this.idx.get(key); if (!o) this.idx.set(key, o = { segs: [], bld: [], cross: [], cam: [], areas: [], zeb: [], stop: [] }); o[k].push(v); };
      for (const s of world.segs) put((s.ax + s.bx) / 2, (s.az + s.bz) / 2, 'segs', s);
      for (const b of world.buildings) put(b.cx, b.cz, 'bld', b);
      for (const q of world.zebras) put(q.x, q.z, 'zeb', q);
      for (const p of world.stops) put(p.x, p.z, 'stop', p);
      this.jgrid = new Map();
      for (const i of world.junctions) { const n = world.nodes[i], k = Math.floor(n.x / 40) * 100000 + Math.floor(n.z / 40); let a = this.jgrid.get(k); if (!a) this.jgrid.set(k, a = []); a.push(n); }
      for (const p of world.map.crossings) put(p[0], p[1], 'cross', p);
      for (const p of world.map.cams) put(p[0], p[1], 'cam', p);
      for (const a of world.map.areas) if (a[0] === 2 || a[0] === 1) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const p = a[1];
        for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
        for (let i = Math.floor(x0 / CHUNK); i <= Math.floor(x1 / CHUNK); i++) for (let j = Math.floor(z0 / CHUNK); j <= Math.floor(z1 / CHUNK); j++) put(i * CHUNK + 1, j * CHUNK + 1, 'areas', a);
      }
      this.hemi = new T.HemisphereLight('#dfeaff', '#5d5a4a', 1); scene.add(this.hemi);
      this.sun = new T.DirectionalLight('#fff', 1); this.sun.position.set(0.5, 1, 0.3); scene.add(this.sun);
      this.base(); this.mountains(); this.landmarks();
      this.theme('night');
    }
    theme(name) {
      const t = THEMES[name]; this.themeName = name;
      this.scene.background = canvasTex(4, 256, x => { const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, t.sky[0]); gr.addColorStop(0.62, t.sky[1]); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); });
      this.scene.fog = new T.Fog(t.fog, 180, 820);
      this.hemi.intensity = t.amb * 1.6; this.sun.intensity = t.sun; this.sun.color.set(t.sunc);
      for (const m of this.mat.wall) m.emissiveIntensity = t.lit;
      this.groundMesh.material.color.set(t.ground).multiplyScalar(1.15);
      const fog = C(t.fog), deep = C(name === 'night' ? '#16233a' : name === 'dusk' ? '#4d4660' : '#5d7a6a');
      this.mountMesh.material.color.set('#ffffff');
      const col = this.mountMesh.geometry.attributes.color, hs = this.mountShade;
      for (let i = 0; i < hs.length; i++) { const c = deep.clone().lerp(fog, 0.42 - hs[i] * 0.3); col.setXYZ(i, c.r, c.g, c.b); }
      col.needsUpdate = true;
      this.mat.glow.color.set(name === 'day' ? '#8d8f90' : '#ffffff');
    }
    base() {
      const gm = new T.Mesh(new T.PlaneGeometry(60000, 60000), new T.MeshLambertMaterial());
      gm.rotation.x = -Math.PI / 2; gm.position.y = -0.25; this.scene.add(gm); this.groundMesh = gm;
      const flat = new Mesher(), water = new Mesher();
      const cols = ['#4f7d9e', '#6f9c5a', '#4f6e47', null, '#8d8a86', '#a39689', '#a5a294'];
      for (const [k, p] of this.W.map.areas) {
        const col = k === 3 ? C(['#a2a86a', '#8c9d5e', '#b2a574', '#7f9a68'][Math.floor(rand(p[0], p[1]) * 4)]) : C(cols[k]);
        (k === 0 ? water : flat).poly(p, k === 0 ? -0.05 : k === 6 ? -0.2 : k === 3 ? -0.16 : -0.12, col);
      }
      for (const [k, p] of this.W.map.lines) {
        const w = k ? 3.4 : 7, col = C(k ? '#5b524c' : '#4f7d9e');
        for (let i = 0; i + 3 < p.length; i += 2) this.strip(k ? flat : water, p[i], p[i + 1], p[i + 2], p[i + 3], w, k ? -0.06 : -0.08, col);
      }
      const a = flat.mesh(this.mat.flat), b = water.mesh(this.mat.flat); if (a) this.scene.add(a); if (b) this.scene.add(b);
    }
    strip(m, ax, az, bx, bz, w, y, col, shift, ha, hb) {
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L, s = shift || 0, h = w / 2, ya = y + (ha || 0), yb = y + (hb || 0);
      m.quad([ax + nx * (s - h), ya, az + nz * (s - h)], [ax + nx * (s + h), ya, az + nz * (s + h)], [bx + nx * (s + h), yb, bz + nz * (s + h)], [bx + nx * (s - h), yb, bz + nz * (s - h)], col);
    }
    // 높은 길의 몸체: 상판 옆면·난간, 다리는 기둥, 흙길 경사는 옹벽
    deck(m, s) {
      const dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len, nx = -dz, nz = dx, half = s.r.w / 2 + 0.6, bridge = s.r.flag & 1;
      const side = C('#a7a9a8'), dark = C('#76787a'), railc = C('#c3c6c8');
      const P = (e, q, y) => [(e ? s.bx : s.ax) + nx * q, (e ? s.hb : s.ha) + y, (e ? s.bz : s.az) + nz * q];
      const base = (e, q) => bridge ? P(e, q, -1.1) : [(e ? s.bx : s.ax) + nx * q, -0.3, (e ? s.bz : s.az) + nz * q];
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2, my = (s.ha + s.hb) / 2;
      for (const f of [1, -1]) {
        m.quad(base(0, half * f), base(1, half * f), P(1, half * f, 0), P(0, half * f, 0), side);
        // 다른 길이 합류하는 곳은 난간을 비운다
        const px = mx + nx * half * f, pz = mz + nz * half * f;
        let open = false; for (const o of this.W.grid.near(px, pz, 14)) { if (o === s || o.a === s.a && o.b === s.b) continue; const q = g.Engine.segDist(px, pz, o.ax, o.az, o.bx, o.bz); if (q.d < o.r.w / 2 - 0.3 && Math.abs(o.ha + (o.hb - o.ha) * q.t - my) < 1.2) { open = true; break; } }
        if (open || my < 0.8) continue;
        m.quad(P(0, half * f, 0), P(1, half * f, 0), P(1, half * f, 0.95), P(0, half * f, 0.95), railc);
        m.quad(P(0, (half - 0.25) * f, 0), P(1, (half - 0.25) * f, 0), P(1, (half - 0.25) * f, 0.95), P(0, (half - 0.25) * f, 0.95), dark);
        m.quad(P(0, half * f, 0.95), P(1, half * f, 0.95), P(1, (half - 0.25) * f, 0.95), P(0, (half - 0.25) * f, 0.95), railc);
      }
      m.quad(P(0, -half, -0.06), P(1, -half, -0.06), P(1, half, -0.06), P(0, half, -0.06), dark);
      if (!bridge) return;
      m.quad(P(0, -half, -1.1), P(1, -half, -1.1), P(1, half, -1.1), P(0, half, -1.1), dark);
      if (my > 2.5 && Math.floor((s.ax + s.az) / 11) % 2 === 0) {
        let blocked = false; for (const o of this.W.grid.near(mx, mz, 20)) { const q = g.Engine.segDist(mx, mz, o.ax, o.az, o.bx, o.bz); if (q.d < o.r.w / 2 + 1.4 && o.ha + (o.hb - o.ha) * q.t < my - 2) { blocked = true; break; } }
        if (!blocked) { const ry = Math.atan2(dx, dz); m.box(mx, -0.3, mz, Math.min(4, s.r.w * 0.4), my - 1.3, 1.3, side, ry); m.box(mx, my - 1.9, mz, s.r.w, 0.8, 1.6, side, ry); }
      }
    }
    // 실제 봉우리 위치·높이로 만든 산 (길 주변은 평평하게)
    mountains() {
      const peaks = this.W.map.peaks, step = 90;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [x, z] of peaks) { x0 = Math.min(x0, x - 2000); x1 = Math.max(x1, x + 2000); z0 = Math.min(z0, z - 2000); z1 = Math.max(z1, z + 2000); }
      const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, H = new Float32Array(nx * nz);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = x0 + i * step, z = z0 + j * step; let h = 0;
        for (const [px, pz, ele] of peaks) { const top = ele - 70, R = top * 3.4, d = Math.hypot(x - px, z - pz); if (d < R) h = Math.max(h, top * Math.pow(1 - d / R, 1.35)); }
        if (h > 0) {
          const n = this.W.nearest(x, z, 260, s => s.r.c !== 8 && !(s.r.flag & 2));
          const m = n ? Math.max(0, Math.min(1, (n.d - 95) / 165)) : 1;
          h *= m * (0.88 + 0.24 * rand(i, j, 3));
        }
        H[i * nz + j] = h;
      }
      const me = new Mesher(), shade = [], col = C('#fff');
      const v = (i, j) => [x0 + i * step, H[i * nz + j] - 0.6, z0 + j * step];
      for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nz - 1; j++) {
        const q = [v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j)];
        if (q.every(p => p[1] < 0)) continue;
        for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
          me.tri(t[0], t[1], t[2], col);
          const tone = rand(i, j, t[1][0]) * 0.35;
          for (const p of t) shade.push(Math.min(1, p[1] / 500) * 0.7 + tone);
        }
      }
      this.mountShade = shade; this.mountMesh = me.mesh(this.mat.mount); this.scene.add(this.mountMesh);
    }
    update(x, z, budget) {
      const ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), want = new Set();
      for (let i = -RADIUS; i <= RADIUS; i++) for (let j = -RADIUS; j <= RADIUS; j++) want.add((ci + i) + ',' + (cj + j));
      for (const [k, gr] of this.chunks) if (!want.has(k)) { this.scene.remove(gr); gr.traverse(o => { if (o.geometry && !o.isSprite && o.geometry !== this.lampGeo && o.geometry !== this.boardGeo) o.geometry.dispose(); }); this.chunks.delete(k); }
      const miss = [...want].filter(k => !this.chunks.has(k)).map(k => { const [i, j] = k.split(',').map(Number); return [k, Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z)]; }).sort((a, b) => a[1] - b[1]);
      for (const [k] of miss.slice(0, budget)) { const gr = this.build(k); this.chunks.set(k, gr); this.scene.add(gr); }
      for (const [, gr] of this.chunks) for (const l of gr.userData.lights) {
        const st = this.W.light(l.p); if (st === l.state) continue; l.state = st;
        for (const [k, m] of l.lamps) m.material = k === st ? this.mat[k] : this.mat.off;
      }
    }
    build(key) {
      const W = this.W, gr = new T.Group(), o = this.idx.get(key); gr.userData.lights = []; if (!o) return gr;
      const pool = new Mesher(true), paint = new Mesher();
      const road = new Mesher(true), walk = new Mesher(true), mark = new Mesher(), solid = new Mesher(), glow = new Mesher(), sign = new Mesher(true);
      road.world = 5; walk.world = 3.2;
      const walls = [0, 1, 2, 3].map(() => new Mesher(true));
      const [ci, cj] = key.split(',').map(Number);
      const asphalt = C('#43464d'), alley = C('#5d5c59'), side = C('#9c978c'), curb = C('#b9bab6'), yellow = C('#d9a932'), white = C('#c9ccd0');
      const flatRoad = s => s.ha < 0.25 && s.hb < 0.25;
      const near = (x, z, pad) => { const n = W.nearest(x, z, 24); return n && n.d < n.seg.r.w / 2 + pad; };
      const inBld = (x, z) => { for (const e of W.bgrid.near(x, z, 7)) if (e.b && Math.hypot(e.b.cx - x, e.b.cz - z) < 9) return true; return false; };
      const clearPlace = (x, z) => !inPoly(OKJ.boundary, x, z) && !W.places.some(p => p.spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 20));
      for (const s of o.segs) {
        const r = s.r, w = r.w, col = r.c === 8 || r.c === 7 ? alley : asphalt, y = 0.02 + (9 - r.c) * 0.001;
        const dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len, nx = -dz, nz = dx;
        const raised = s.ha > 0.25 || s.hb > 0.25, hAt = d => s.ha + (s.hb - s.ha) * d / s.len;
        const side_ = !raised && !(r.flag & 3) ? r.side : 0;
        // 인도와 연석: 다른 길이 가로지르는 곳은 비운다
        if (side_) {
          walk.disc(s.ax, 0, s.az, w / 2 + side_, 8, side);
          this.strip(walk, s.ax, s.az, s.bx, s.bz, w + side_ * 2, 0, side);
          const n = Math.max(1, Math.round(s.len / 6));
          for (let k = 0; k < n; k++) {
            const d0 = s.len * k / n, d1 = s.len * (k + 1) / n, dm = (d0 + d1) / 2;
            for (const f of [1, -1]) {
              const q = (w / 2 + 0.14) * f, mx = s.ax + dx * dm + nx * q, mz = s.az + dz * dm + nz * q;
              if (this.covered(mx, mz, s, 0.2)) continue;
              solid.box(mx, 0, mz, 0.24, 0.17, d1 - d0, curb, Math.atan2(dx, dz));
            }
          }
        }
        this.strip(road, s.ax, s.az, s.bx, s.bz, w, y, col, 0, s.ha, s.hb);
        road.disc(s.ax, y + s.ha, s.az, w / 2, 12, col); road.disc(s.bx, y + s.hb, s.bz, w / 2, 12, col);
        if (raised) this.deck(solid, s);
        if (r.w >= 6.5 && r.c !== 8 && r.c !== 9 && s.len > 0.5) {
          // 교차로 안쪽은 차선을 지운다
          const ca = Math.min(s.len, W.nodes[s.a].R || 0), cb = Math.min(s.len, W.nodes[s.b].R || 0), from = ca, to = s.len - cb;
          const clear = d => !this.inJunction(s.ax + dx * d, s.az + dz * d, s.ha);
          const line = (a0, a1, shift, wd, c) => { if (a1 - a0 < 0.3 || !clear((a0 + a1) / 2)) return; this.strip(mark, s.ax + dx * a0, s.az + dz * a0, s.ax + dx * a1, s.az + dz * a1, wd, 0.05, c, shift, hAt(a0), hAt(a1)); };
          const parts = (shift, wd, c) => { const n = Math.max(1, Math.ceil((to - from) / 7)); for (let k = 0; k < n; k++) line(from + (to - from) * k / n, from + (to - from) * (k + 1) / n, shift, wd, c); };
          const dashes = (shift, wd, c) => { if (s.len > 9) { for (let d = Math.max(from, 1.5); d + 1 < to; d += 8) line(d, Math.min(to, d + 3), shift, wd, c); } else if (Math.floor((s.ax + s.az) / 8) % 2 === 0) line(Math.max(from, 0.5), Math.min(to, 3.5), shift, wd, c); };
          if (r.median >= 1.8 && !raised) {
            // 화단형 중앙분리대
            for (const q of [r.median / 2, -r.median / 2]) parts(q, 0.15, yellow);
            if (to - from > 2 && clear((from + to) / 2) && !(r.flag & 3)) {
              const m = (from + to) / 2, x = s.ax + dx * m, z = s.az + dz * m, ry = Math.atan2(dx, dz);
              solid.box(x, 0, z, r.median - 0.65, 0.3, to - from, curb, ry);
              solid.box(x, 0.3, z, r.median - 0.95, 0.16, to - from - 0.2, C('#496a3e'), ry);
              if (rand(x, z, 31) > 0.72) this.bush(solid, x, z);
            }
          } else if (r.median) {
            for (const q of [r.median / 2, -r.median / 2]) parts(q, 0.15, yellow);
            if (to - from > 2 && clear((from + to) / 2)) { const m = (from + to) / 2; solid.box(s.ax + dx * m, hAt(m), s.az + dz * m, 0.18, 0.75, to - from, C('#aeb3ba'), Math.atan2(dx, dz)); }
          } else if (!r.one) { if (r.lanes >= 2) { parts(0.14, 0.13, yellow); parts(-0.14, 0.13, yellow); } }
          const n = r.one ? r.lanes : Math.floor(r.lanes / 2);
          for (let k = 1; k < n; k++) {
            if (r.one) dashes((r.lanes / 2 - k) * r.lw, 0.14, white);
            else for (const f of [1, -1]) dashes(f * (r.median / 2 + k * r.lw), 0.14, white);
          }
          if (r.c <= 4 || r.main || r.lanes >= 4) { const e = r.one ? r.lanes * r.lw / 2 : r.median / 2 + n * r.lw; for (const f of [1, -1]) parts(f * Math.min(w / 2 - 0.25, e), 0.14, r.one && f < 0 ? yellow : white); }
          // 맨홀
          if (rand(s.ax, s.az, 33) > 0.93 && s.len > 5) road.disc(s.ax + dx * s.len / 2 + nx * r.lw * 0.5, y + 0.012 + hAt(s.len / 2), s.az + dz * s.len / 2 + nz * r.lw * 0.5, 0.42, 9, C('#2f3136'));
        }
        // 다리 난간
        if ((r.flag & 1) && !raised) for (const q of [w / 2 + 0.3, -w / 2 - 0.3]) solid.box((s.ax + s.bx) / 2 + nx * q, 0, (s.az + s.bz) / 2 + nz * q, 0.35, 1, s.len, C('#a9adb3'), Math.atan2(dx, dz));
        // 가로등·가로수·길가 시설
        if (r.c <= 7 && !(r.flag & 3) && !raised) {
          const big = r.w >= 10, gap = big ? 36 : 28;
          for (let d = s.len > 9 ? 8 : (Math.floor((s.ax + s.az) / 10) % 3 ? 1e9 : s.len / 2); d < s.len; d += gap) {
            const flip = rand(s.ax + d, s.az, 5) > 0.5 ? 1 : -1, q = (w / 2 + 0.75) * flip;
            const x = s.ax + dx * d + nx * q, z = s.az + dz * d + nz * q;
            if (!(this.covered(x, z, s, 0.8) || inBld(x, z) || !clearPlace(x, z))) {
              if (big || r.side) {
                const H = big ? 8.5 : 6.5;
                solid.box(x, 0, z, 0.2, H, 0.2, C('#767d86'));
                const ix = x - nx * flip * 1.7, iz = z - nz * flip * 1.7;
                solid.box((x + ix) / 2, H - 0.1, (z + iz) / 2, 0.12, 0.12, 1.8, C('#767d86'), Math.atan2(nx, nz));
                glow.box(ix, H - 0.3, iz, 0.4, 0.18, 0.8, C('#ffe8bd'), Math.atan2(dx, dz));
                if (this.themeName !== 'day') { pool.disc(ix - nx * flip, 0.075, iz - nz * flip, big ? 7 : 5.5, 4, C('#ffca78')); }
              } else if (rand(x, z, 1) > 0.45) this.tree(solid, x, z);
            }
            // 주택가 길가 주차: 길 가장자리 바깥에 걸쳐 세운다
            if (!r.side && r.c >= 5 && r.w >= 6 && r.urban && rand(s.ax + d, s.bz, 41) > 0.5) {
              const f = rand(s.az, d, 42) > 0.5 ? 1 : -1, qq = (w / 2 + 0.75) * f, cx = s.ax + dx * (d + 9) + nx * qq, cz = s.az + dz * (d + 9) + nz * qq;
              if (!this.covered(cx, cz, s, 2) && !inBld(cx, cz) && clearPlace(cx, cz)) this.parked(paint, cx, cz, dx * f, dz * f);
            }
            // 인도 위 가로수·버스 정류장·전봇대
            if (r.side >= 2.4) {
              for (const f of [1, -1]) {
                const dd = d + 14, qq = (w / 2 + r.side - 0.7) * f, tx = s.ax + dx * dd + nx * qq, tz = s.az + dz * dd + nz * qq;
                if (dd >= s.len + 10 || this.covered(tx, tz, s, 1) || inBld(tx, tz) || !clearPlace(tx, tz)) continue;
                const v = rand(tx, tz, 35);
                if (v > 0.96 && big) this.busStop(solid, glow, tx, tz, Math.atan2(dx, dz), f);
                else if (v > 0.25) this.tree(solid, tx, tz, 0.75);
              }
            } else if (!r.side && r.c >= 5 && rand(x, z, 36) > 0.6) {
              const px = s.ax + dx * d - nx * q, pz = s.az + dz * d - nz * q;
              if (!this.covered(px, pz, s, 0.5) && !inBld(px, pz) && clearPlace(px, pz)) { solid.box(px, 0, pz, 0.26, 9, 0.26, C('#8a857b')); solid.box(px, 8.4, pz, 1.7, 0.12, 0.12, C('#5c5953'), Math.atan2(dx, dz)); }
            }
          }
        }
      }
      for (const a of o.areas) {
        const p = a[1];
        for (let x = ci * CHUNK + 8; x < (ci + 1) * CHUNK; x += 19) for (let z = cj * CHUNK + 8; z < (cj + 1) * CHUNK; z += 19) {
          const px = x + (rand(x, z) - .5) * 12, pz = z + (rand(z, x) - .5) * 12;
          if (!inside(p, px, pz) || near(px, pz, 5) || inBld(px, pz) || !clearPlace(px, pz)) continue;
          this.tree(solid, px, pz);
        }
      }
      for (const b of o.bld) this.building(b, walls, solid, sign, glow);
      for (const [x, z] of o.cross) {
        const n = W.nearest(x, z, 15, flatRoad); if (!n || this.inJunction(n.x, n.z, 0) || o.zeb.some(q => Math.hypot(q.x - n.x, q.z - n.z) < 18)) continue;
        const s = n.seg; this.zebra(mark, n.x, n.z, (s.bx - s.ax) / s.len, (s.bz - s.az) / s.len, s.r.w, 0, white);
      }
      for (const q of o.zeb) this.zebra(mark, q.x, q.z, q.ux, q.uz, q.w, q.y || 0, white);
      for (const p of o.stop) {
        // 정지선: 교차로로 들어오는 차로에만
        const rx = -p.dz, rz = p.dx, y = p.y || 0;
        const a0 = p.one ? -p.w / 2 + 0.3 : 0.3, a1 = p.w / 2 - 0.3;
        this.strip(mark, p.x + rx * a0, p.z + rz * a0, p.x + rx * a1, p.z + rz * a1, 0.5, 0.058, white, 0, y, y);
        // 신호등: 교차로 건너편 오른쪽 기둥에서 차로 위로 팔을 뻗는다
        const far = Math.min(34, p.ctl.span || 18), px = p.x + p.dx * far + rx * (p.w / 2 + 1.1), pz = p.z + p.dz * far + rz * (p.w / 2 + 1.1);
        if (p.w >= 11) this.guide(solid, gr, p);
        if (this.covered(px, pz, null, 0.2)) continue;
        const arm = p.one ? p.w * 0.75 : p.w * 0.38 + 1.1, ex = px - rx * arm, ez = pz - rz * arm, ry = Math.atan2(p.dx, p.dz);
        solid.box(px, y, pz, 0.3, 6.2, 0.3, C('#5b626b'));
        solid.box((px + ex) / 2, y + 5.95, (pz + ez) / 2, arm, 0.17, 0.17, C('#5b626b'), ry);
        solid.box(ex, y + 5.35, ez, 1.55, 0.62, 0.34, C('#1b1f24'), ry);
        const lamps = [['r', -0.48], ['y', 0], ['g', 0.48]].map(([k, off]) => {
          const m = new T.Mesh(this.lampGeo, this.mat.off); m.position.set(ex + rx * off - p.dx * 0.19, y + 5.66, ez + rz * off - p.dz * 0.19); m.rotation.y = ry + Math.PI; gr.add(m); return [k, m];
        });
        gr.userData.lights.push({ p, lamps, state: '' });
      }
      for (const [x, z] of o.cam) { const n = W.nearest(x, z, 20, flatRoad); if (!n) continue; solid.box(n.x + n.seg.r.w / 2 + 1, 0, n.z, 0.3, 6, 0.3, C('#777')); solid.box(n.x + n.seg.r.w / 2, 6, n.z, 1.6, 0.7, 0.7, C('#e8e8e0')); }
      for (const [m, mat] of [[walk, this.mat.walk], [road, this.mat.road], [mark, this.mat.mark], [solid, this.mat.solid], [glow, this.mat.glow], [sign, this.mat.sign], [pool, this.mat.pool], [paint, this.mat.paint], ...walls.map((w, i) => [w, this.mat.wall[i]])]) { const me = m.mesh(mat); if (me) gr.add(me); }
      return gr;
    }
    parked(m, x, z, fx, fz) {
      const k = ['sedan', 'sedan', 'suv', 'compact', 'truck'][Math.floor(rand(x, z, 43) * 5)], col = ['#e4e5e8', '#303237', '#9aa0a8', '#2f4a78', '#7d2f31', '#e4e5e8'][Math.floor(rand(z, x, 44) * 6)];
      carShape(m, k, col, (a, y, c) => [x - fx * c - fz * a, y, z - fz * c + fx * a]);
    }
    // 큰길 교차로 앞 방향 표지판: 실제 장소가 그 방향에 있을 때만 이름을 적는다
    guide(solid, gr, p) {
      const W = this.W, y = p.y || 0; if (y > 0.5) return;
      const x = p.x - p.dx * 48, z = p.z - p.dz * 48, near = W.nearest(x, z, 12, q => q.r.w >= 11);
      if (!near || near.d > near.seg.r.w / 2) return;
      const towns = ['deokjeong', 'deokgye', 'yangju', 'cityhall', 'lake', 'koteri', 'jang', 'songchu', 'gisan', 'hoeam', 'gwanaji'].map(id => W.places.find(q => q.id === id)).filter(Boolean);
      const pick = (vx, vz) => { let best = null, bs = 1e9; for (const q of towns) { const ex = q.x - p.ctl.x, ez = q.z - p.ctl.z, d = Math.hypot(ex, ez); if (d < 500 || d > 9000 || (ex * vx + ez * vz) / d < 0.78) continue; if (d < bs) { bs = d; best = q; } } return best ? best.name.replace('옥정호수공원', '호수공원').replace('한국섬유소재연구원', '섬유연구원') : ''; };
      const ahead = pick(p.dx, p.dz), right = pick(-p.dz, p.dx), left = pick(p.dz, -p.dx);
      if ([ahead, left, right].filter(Boolean).length < 2) return;
      const key = [ahead, left, right, near.seg.r.name].join('|'); let tex = this.signs.get(key);
      if (!tex) {
        tex = canvasTex(512, 224, c => {
          c.fillStyle = '#1f5a46'; c.fillRect(0, 0, 512, 224); c.strokeStyle = '#e9efe9'; c.lineWidth = 7; c.strokeRect(8, 8, 496, 208);
          c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.lineWidth = 11;
          c.beginPath(); c.moveTo(256, 190); c.lineTo(256, 78); c.moveTo(166, 128); c.lineTo(346, 128); c.stroke();
          const tip = (a, b, u, v) => { c.beginPath(); c.moveTo(a + u * 22, b + v * 22); c.lineTo(a - v * 17, b + u * 17); c.lineTo(a + v * 17, b - u * 17); c.fill(); };
          if (ahead) tip(256, 78, 0, -1); if (left) tip(166, 128, -1, 0); if (right) tip(346, 128, 1, 0);
          const text = (t, a, b, al) => { c.textAlign = al; let n = 38; do { c.font = `bold ${n}px sans-serif`; n -= 2; } while (c.measureText(t).width > (al === 'center' ? 300 : 136)); c.fillText(t, a, b); };
          if (ahead) text(ahead, 256, 40, 'center'); if (left) text(left, 24, 128, 'left'); if (right) text(right, 488, 128, 'right');
          c.fillStyle = '#d5e6dd'; if (near.seg.r.name) text(near.seg.r.name, 384, 188, 'center');
        });
        this.signs.set(key, tex);
      }
      let mat = this.signMats.get(key); if (!mat) { mat = new T.MeshBasicMaterial({ map: tex, color: '#d6d6d6' }); this.signMats.set(key, mat); }
      const rx = -p.dz, rz = p.dx, w = near.seg.r.w, qx = near.x + rx * (w / 2 + 1.2), qz = near.z + rz * (w / 2 + 1.2), arm = Math.min(7, w * 0.42) + 1.2, ex = qx - rx * arm, ez = qz - rz * arm, ry = Math.atan2(-p.dx, -p.dz);
      if (this.covered(qx, qz, null, 0)) return;
      solid.box(qx, 0, qz, 0.34, 8.4, 0.34, C('#6b727a'));
      solid.box((qx + ex) / 2, 7.9, (qz + ez) / 2, arm, 0.22, 0.22, C('#6b727a'), ry);
      const board = new T.Mesh(this.boardGeo, mat); board.position.set(ex - p.dx * 0.2, 6.9, ez - p.dz * 0.2); board.rotation.y = ry; gr.add(board);
    }
    // 다른 길 위인지 (s: 지금 그리는 조각)
    covered(x, z, s, pad) {
      for (const o of this.W.grid.near(x, z, 20)) { if (o === s || (s && o.r === s.r)) continue; const q = g.Engine.segDist(x, z, o.ax, o.az, o.bx, o.bz); if (q.d < o.r.w / 2 + pad && o.ha + (o.hb - o.ha) * q.t < 1) return true; }
      return false;
    }
    inJunction(x, z, y) {
      const i = Math.floor(x / 40), j = Math.floor(z / 40);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.jgrid.get((i + a) * 100000 + j + b); if (l) for (const n of l) if (Math.hypot(n.x - x, n.z - z) < n.R && Math.abs((n.h || 0) - y) < 1.5) return true; }
      return false;
    }
    zebra(m, x, z, ux, uz, w, y, col) {
      for (let q = -w / 2 + 0.8; q < w / 2 - 0.4; q += 1.15) this.strip(m, x - ux * 1.7 - uz * q, z - uz * 1.7 + ux * q, x + ux * 1.7 - uz * q, z + uz * 1.7 + ux * q, 0.55, 0.062, col, 0, y, y);
    }
    bush(m, x, z) { const h = 0.7 + rand(x, z, 32) * 0.5, c = C(['#4d7442', '#5b7f45', '#44663f'][Math.floor(rand(x, z, 34) * 3)]); m.cone(x, 0.4, z, h * 0.6, h, 7, c); }
    busStop(m, glow, x, z, ry, f) {
      const c = Math.cos(ry), s = Math.sin(ry), at = (a, b) => [x + a * c + b * s, z - a * s + b * c];
      for (const k of [-1.5, 1.5]) { const [px, pz] = at(0.4 * f, k); m.box(px, 0, pz, 0.12, 2.5, 0.12, C('#5f6873'), ry); }
      let [px, pz] = at(0, 0); m.box(px, 2.5, pz, 1.7, 0.14, 3.6, C('#2f6f8f'), ry);
      [px, pz] = at(0.55 * f, 0); m.box(px, 0.5, pz, 0.07, 1.8, 3, C('#8aa4b4'), ry); glow.box(px - 0.06 * f * c, 1.0, pz + 0.06 * f * s, 0.05, 1.0, 0.8, C('#cfe4d8'), ry);
      [px, pz] = at(0.2 * f, 0); m.box(px, 0.42, pz, 0.42, 0.1, 2.2, C('#8d7458'), ry);
    }
    tree(m, x, z, k) {
      const h = (3 + rand(x, z, 2) * 3) * (k || 1), col = C(['#4e7a45', '#5d8a4a', '#3f6b48', '#6b8b45'][Math.floor(rand(x, z, 4) * 4)]);
      m.box(x, 0, z, 0.35, h * 0.4, 0.35, C('#6a4f3a'));
      m.cone(x, h * 0.3, z, h * 0.38, h * 0.55, 6, col); m.cone(x, h * 0.62, z, h * 0.28, h * 0.5, 6, col);
    }
    building(b, walls, solid, sign, glow) {
      const p = b.p, n = p.length / 2, r = rand(b.cx, b.cz, 7);
      let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; }
      const ccw = area > 0; area = Math.abs(area / 2);
      let kind = b.kind;
      let h = b.hgt ? b.hgt : b.levels ? b.levels * 3 : kind === 1 ? 42 + Math.floor(r * 8) * 3 : kind === 5 ? 6 + Math.floor(r * 2) * 3 : kind === 2 ? 6 + r * 3 : kind === 3 ? 9 + Math.floor(r * 4) * 3 : kind === 4 ? 12 : kind === 6 ? 3 : area < 150 ? 3.5 + r * 3.5 : area < 600 ? 6 + Math.floor(r * 3) * 3 : 7 + r * 3;
      if (!kind && area > 700) kind = 2;
      const tex = kind === 1 ? 1 : kind === 2 || kind === 6 ? 2 : kind === 3 ? 3 : 0;
      const pal = kind === 1 ? ['#e6e0d3', '#d8dde2', '#e3d5c6', '#d4d9cf'] : kind === 2 ? ['#aab6c2', '#c3bcae', '#9fb0a6', '#b9a79d'] : kind === 6 ? ['#dfe8e4'] : ['#c9b29b', '#b7867a', '#d8cfc0', '#a9b3bb', '#cdbd8f', '#9d8f86'];
      const col = C(pal[Math.floor(rand(b.cz, b.cx, 8) * pal.length)]);
      const shop = (kind === 3 || (kind === 0 && area > 70 && area < 700 && h >= 6)) ? this.W.nearest(b.cx, b.cz, 40, s => s.r.c >= 2 && s.r.c <= 6) : null;
      let signed = 0; const maxSign = kind === 3 ? 4 : kind === 2 ? 0 : 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], L = Math.hypot(bx - ax, bz - az);
        const u = L / 12.8, v = h / 12;
        walls[tex].quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], col, [[0, 0], [u, 0], [u, v], [0, v]]);
        if (shop && signed < maxSign && L > 6) {
          let ox = (bz - az) / L, oz = -(bx - ax) / L; if (!ccw) { ox = -ox; oz = -oz; }
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (ox * (shop.x - mx) + oz * (shop.z - mz) < 0) continue;
          const tx = (bx - ax) / L, tz = (bz - az) / L, f = (tx * oz - tz * ox) > 0 ? 1 : -1;
          const P = (a, y, out) => [mx + tx * a + ox * out, y, mz + tz * a + oz * out];
          // 1층 가게 유리와 차양
          const half = L / 2 - 0.4, lit = this.themeName === 'day' ? '#6f8595' : rand(mx, mz, 46) > 0.35 ? '#d9b878' : '#3c4654';
          glow.quad(P(-half, 0.35, 0.07), P(half, 0.35, 0.07), P(half, 2.35, 0.07), P(-half, 2.35, 0.07), C(lit));
          for (let a = -half; a <= half + 0.01; a += half * 2 / Math.max(1, Math.round(half * 2 / 2.2))) solid.quad(P(a - 0.05, 0.3, 0.09), P(a + 0.05, 0.3, 0.09), P(a + 0.05, 2.4, 0.09), P(a - 0.05, 2.4, 0.09), C('#2e3238'));
          solid.quad(P(-half, 2.62, 0.05), P(half, 2.62, 0.05), P(half, 2.4, 0.75), P(-half, 2.4, 0.75), C(['#8e4a3d', '#3d5f78', '#3f6a54', '#6b6660'][Math.floor(rand(mz, mx, 47) * 4)]));
          // 간판: 층마다, 넓은 면은 두 개씩
          const per = L > 15 ? 2 : 1;
          for (let floor = 0; floor < (kind === 3 ? 3 : 1) && signed < maxSign && 2.7 + floor * 3.2 + 1.2 < h; floor++) for (let q = 0; q < per && signed < maxSign; q++) {
            const k = (Math.floor(rand(b.cx, b.cz, 11) * 16) + floor * 5 + q * 3 + signed * 2) % 16, u0 = (k % 2) / 2, v1 = 1 - Math.floor(k / 2) / 8, v0 = v1 - 1 / 8;
            const w = Math.min(L / per - 1, 6) / 2, c = (q - (per - 1) / 2) * L / per, y = 2.75 + floor * 3.2;
            sign.quad(P(c - w * f, y, 0.18), P(c + w * f, y, 0.18), P(c + w * f, y + w * 0.5, 0.18), P(c - w * f, y + w * 0.5, 0.18), C(this.themeName === 'day' ? '#ffffff' : '#dcdcdc'), [[u0, v0], [u0 + .5, v0], [u0 + .5, v1], [u0, v1]]);
            signed++;
          }
        }
      }
      const roof = kind === 5 || (kind === 0 && area < 150) ? C(['#7a4a40', '#4d5a6b', '#58665a'][Math.floor(r * 3)]) : (kind === 0 || kind === 3) && rand(b.cz, b.cx, 48) > 0.45 ? C('#4f7d62') : col.clone().multiplyScalar(0.62);
      solid.poly(p, h, roof);
      // 옥상 난간, 아파트 꼭대기 띠, 저층 옥탑·물탱크
      if (h > 4 && !(kind === 5 && h < 7)) {
        const band = kind === 1 ? C(['#a4603f', '#4f6f8f', '#6b8a6b', '#8a7a66'][Math.floor(rand(Math.round(b.cx / 220), Math.round(b.cz / 220), 49) * 4)]) : col.clone().multiplyScalar(0.8), th = kind === 1 ? 1.5 : 0.65;
        for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1]; solid.quad([ax, h - (kind === 1 ? 0.5 : 0), az], [bx, h - (kind === 1 ? 0.5 : 0), bz], [bx, h + th, bz], [ax, h + th, az], band); }
      }
      if (kind === 1) solid.box(b.cx, h, b.cz, 5, 3.4, 5, col.clone().multiplyScalar(0.8));
      else if ((kind === 0 || kind === 3) && area > 80 && area < 900 && h > 5) { solid.box(b.cx + 1.5, h, b.cz, 2.8, 2.2, 2.4, col.clone().multiplyScalar(0.9)); solid.box(b.cx - 1.8, h, b.cz + 0.8, 1.2, 1.4, 1.2, C('#d8c25a')); }
    }
    // 옥정25단지: 동 위치·층수는 okj.js (LH 배치도), 겉모습은 추정
    okj25() {
      const m = new Mesher(), ground = new Mesher(), walls = new Mesher(true);
      const white = C('#ebe7de'), base = C('#6b625b'), brown = C('#a4603f'), gray = C('#8f9091');
      const center = p => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / (p.length / 2), z / (p.length / 2)]; };
      // 사각형의 방향·크기
      const frame = p => { const [x, z] = center(p), ux = p[2] - p[0], uz = p[3] - p[1], w = Math.hypot(ux, uz), d = Math.hypot(p[4] - p[2], p[5] - p[3]); return { x, z, w, d, ry: Math.atan2(-uz, ux), tx: ux / w, tz: uz / w }; };
      const sides = (me, p, y0, y1, col, uv) => { for (let i = 0; i < 8; i += 2) { const j = (i + 2) % 8, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]), q = [[p[i], y0, p[i + 1]], [p[j], y0, p[j + 1]], [p[j], y1, p[j + 1]], [p[i], y1, p[i + 1]]]; me.quad(q[0], q[1], q[2], q[3], col, uv ? [[0, y0 / 11.6], [L / 12.8, y0 / 11.6], [L / 12.8, y1 / 11.6], [0, y1 / 11.6]] : undefined); } };
      ground.poly(OKJ.boundary, 0.01, C('#a9a398'));
      for (const g2 of OKJ.garden) ground.poly(g2.p, 0.07, C(g2.col));
      for (const p of OKJ.parking) {
        ground.poly(p, 0.1, C('#55585e'));
        const f = frame(p);
        for (let k = -f.w / 2 + 2.6; k < f.w / 2 - 1; k += 2.6) for (const q of [-f.d / 4, f.d / 4]) m.box(f.x + f.tx * k - f.tz * q, 0.11, f.z + f.tz * k + f.tx * q, 0.12, 0.02, 4.6, C('#c9ccd0'), f.ry);
      }
      for (const p of OKJ.paths) ground.poly(p, 0.13, C('#6d6f74'));
      const cars = new Mesher();
      for (const p of OKJ.parking) { const f = frame(p); for (let k = -f.w / 2 + 3.9; k < f.w / 2 - 2; k += 2.6) for (const q of [-f.d / 4, f.d / 4]) { const x = f.x + f.tx * k - f.tz * q, z = f.z + f.tz * k + f.tx * q; if (rand(x, z, 45) > 0.45 && !OKJ.paths.some(a => inPoly(a, x, z))) this.parked(cars, x, z, -f.tz * Math.sign(q), f.tx * Math.sign(q)); } }
      const cm = cars.mesh(this.mat.paint); if (cm) this.scene.add(cm);
      for (const b of OKJ.blocks) {
        const f = frame(b.p);
        sides(m, b.p, 0, 8.7, base);
        sides(walls, b.p, 8.7, b.h, white, true);
        m.poly(b.p, b.h, gray);
        m.box(f.x, b.h, f.z, f.w + 0.5, 1.1, f.d + 0.5, brown, f.ry);
        m.box(f.x, b.h + 1.1, f.z, Math.min(6, f.w * 0.5), 2.6, Math.min(5, f.d * 0.6), white, f.ry);
        // 세로 갈색 띠: 긴 면 양쪽 한 줄
        const long = f.w >= f.d, off = (long ? f.w : f.d) * 0.28;
        m.box(f.x + (long ? f.tx : -f.tz) * off, 8.7, f.z + (long ? f.tz : f.tx) * off, long ? 2.4 : f.w + 0.3, b.h - 8.7, long ? f.d + 0.3 : 2.4, brown, f.ry);
        m.box(f.x, 8.7, f.z, f.w + 0.35, 0.5, f.d + 0.35, C('#d6d0c4'), f.ry);
      }
      for (const b of OKJ.low) {
        const f = frame(b.p);
        sides(m, b.p, 0, b.h, C('#8d8279')); m.poly(b.p, b.h, C('#6f8f55'));
        m.box(f.x, 0.4, f.z, f.w + 0.2, Math.min(2.4, b.h - 1), f.d + 0.2, C('#4a5a68'), f.ry);
        if (b.name) { const sp = label(b.name, null, 'rgba(60,60,64,.9)'); sp.scale.set(6.4, 2, 1); sp.position.set(f.x, b.h + 1.8, f.z); this.scene.add(sp); }
      }
      // 동 번호: 동마다 가장 높은 부분에
      for (let d = 2501; d <= 2508; d++) {
        const part = OKJ.blocks.filter(b => b.dong === d).sort((a, b) => b.h - a.h)[0], [x, z] = center(part.p);
        const sp = label(`${d}동`, null, 'rgba(120,70,50,.9)'); sp.scale.set(8, 2.5, 1); sp.position.set(x, part.h + 6, z); this.scene.add(sp);
      }
      // 울타리 화단과 나무 (정문은 비움)
      const B = OKJ.boundary, [ex, ez] = OKJ.entrance;
      for (let i = 0; i < B.length; i += 2) {
        const j = (i + 2) % B.length, dx = B[j] - B[i], dz = B[j + 1] - B[i + 1], L = Math.hypot(dx, dz);
        for (let t = 2; t < L; t += 4) {
          const x = B[i] + dx * t / L, z = B[i + 1] + dz * t / L; if (Math.hypot(x - ex, z - ez) < 11) continue;
          m.box(x, 0, z, 4, 0.7, 0.8, C('#55764a'), Math.atan2(-dz, dx));
          if (Math.floor(t / 4) % 3 === 0) this.tree(m, x, z);
        }
      }
      // 정문
      const f = frame(OKJ.paths[0]);
      for (const q of [-7, 7]) m.box(ex + f.tx * q, 0, ez + f.tz * q, 1.4, 5, 1.4, C('#7a6a5e'), f.ry);
      m.box(ex, 5, ez, 16, 1.2, 1.6, brown, f.ry);
      const sp = label('옥정25단지 정문', null, 'rgba(30,60,50,.92)'); sp.scale.set(9, 2.8, 1); sp.position.set(ex, 8.2, ez); this.scene.add(sp);
      this.scene.add(ground.mesh(this.mat.flat), m.mesh(this.mat.solid), walls.mesh(this.mat.wall[1]));
    }
    landmarks() {
      this.labels = [];
      for (const q of this.W.places) {
        const m = new Mesher(), gm = new Mesher(), [x, z] = q.spots[0], road = q.gate;
        const face = road ? Math.atan2(road.x - x, road.z - z) : 0;
        const s = Math.sin(face), c = Math.cos(face);
        const B = (lx, y, lz, w, h, d, col, mm) => (mm || m).box(x + lx * c + lz * s, y, z - lx * s + lz * c, w, h, d, C(col), face);
        const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
        const cone = (lx, y, lz, r, h, n, col) => { const [px, pz] = at(lx, lz); m.cone(px, y, pz, r, h, n, C(col)); };
        const disc = (lx, y, lz, r, col) => { const [px, pz] = at(lx, lz); m.disc(px, y, pz, r, 20, C(col)); };
        const hanok = (lx, lz, w, d, h) => { B(lx, 0, lz, w + 1.5, 0.8, d + 1.5, '#9a948a'); for (let i = -w / 2 + 0.6; i <= w / 2; i += (w - 1.2) / 4) B(lx + i, 0.8, lz + d / 2 - 0.4, 0.45, h, 0.45, '#8c3b2e'); B(lx, 0.8, lz - 0.4, w - 1, h, d - 1.6, '#e8ddc6'); B(lx, h + 0.8, lz, w + 2.4, 0.6, d + 2.4, '#33403a'); B(lx, h + 1.4, lz, w + 0.6, 0.7, d * 0.65, '#3d4a44'); B(lx, h + 2.1, lz, w - 1.4, 0.6, d * 0.3, '#46544d'); B(lx, h + 2.7, lz, w - 1, 0.35, 0.6, '#d8d2c2'); };
        let top = 16;
        const sign = (text) => { const [px, pz] = at(0, 12); const sp = label(text, null, 'rgba(30,60,50,.92)'); sp.scale.set(9, 2.8, 1); sp.position.set(px, 3, pz); this.scene.add(sp); };
        switch (q.id) {
          case 'okj25': this.okj25(); top = 84; break;
          case 'koteri':
            B(0, 0, 0, 22, 14, 10, '#d9dee4'); B(-7, 0, 1, 7, 17, 11, '#2e5f8f'); for (let y = 3; y < 13; y += 3.4) B(3.5, y, 5.1, 14, 1.8, 0.15, '#5f7f9c'); B(3.5, 0, 6, 6, 3.2, 2.4, '#8f9aa6');
            ['#c4574e', '#d9a441', '#4f9a72', '#4a73b5', '#8a5fa8'].forEach((col, i) => B(-1 + i * 2.6, 14, 5, 2.2, 1.1, 0.4, col));
            for (let i = 0; i < 3; i++) { const [px, pz] = at(-9 + i * 1.8, 8.5); m.box(px, 0, pz, 0.15, 7, 0.15, C('#ccc')); } sign('한국섬유소재연구원'); top = 23; break;
          case 'deokjeong': case 'deokgye': case 'yangju':
            B(0, 0, 0, 24, 6, 9, '#cfd4d9'); B(0, 6, 0, 26, 0.8, 11, '#25508c'); B(0, 6.8, -2, 16, 3, 4, '#8fb4d8'); B(0, 0, 4.6, 18, 3.4, 0.2, '#41566e'); B(-8, 6.8, 4, 3, 3, 0.4, '#1d62b8', gm); sign('🚇 1호선 ' + q.name); break;
          case 'cityhall':
            B(0, 0, 0, 24, 16, 9, '#d6cfc2'); B(0, 0, 3, 8, 21, 6, '#c2b8a8'); for (let y = 3; y < 15; y += 3.5) { B(-8, y, 4.6, 7, 1.7, .15, '#58728a'); B(8, y, 4.6, 7, 1.7, .15, '#58728a'); } B(0, 18, 6.1, 4, 2, .2, '#2d6a4f'); for (let i = -1; i <= 1; i++) { B(i * 4, 0, 10, .2, 9, .2, '#ddd'); B(i * 4 + 1, 7.6, 10, 1.8, 1.2, .1, ['#fff', '#2d6a4f', '#e8e8e8'][i + 1]); } sign('양주시청'); top = 28; break;
          case 'gwanaji': hanok(0, -2, 16, 8, 4); hanok(-9, 6, 5, 4, 2.6); B(9, 0, 7, .5, 6, .5, '#9c3128'); B(5, 0, 7, .5, 6, .5, '#9c3128'); B(7, 5, 7, 5, .4, .4, '#9c3128'); sign('양주관아지'); break;
          case 'byeol': hanok(0, -3, 15, 8, 4); B(0, 0, 5, 14, .9, 6, '#a8825a'); for (const [i, col] of [[-4, '#c94f3d'], [0, '#e8d6b0'], [4, '#3d3d46']]) { B(i, 1, 6, 2, 2.6, .5, col); B(i - .45, 2.5, 6.3, .35, .35, .1, '#111'); B(i + .45, 2.5, 6.3, .35, .35, .1, '#111'); B(i, 1.6, 6.3, 1, .25, .1, '#111'); } sign('양주별산대놀이'); break;
          case 'hoeam': for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { B(i * 4.4, 0, j * 4.4, 3, .5, 3, '#a59f93'); B(i * 4.4, .5, j * 4.4, 1.1, .5, 1.1, '#8c867b'); } for (let k = 0; k < 4; k++) B(-9, k * 1.9, -8, 4 - k * .7, 1.9, 4 - k * .7, k % 2 ? '#b8b2a5' : '#a29c90'); cone(-9, 7.6, -8, 1, 3, 8, '#8f897e'); hanok(8, -9, 8, 5, 3); sign('회암사지'); break;
          case 'lake': disc(0, .03, -4, 20, '#4d86ad'); disc(7, .05, -9, 4, '#5d8f55'); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; cone(Math.cos(a) * 22, 0, -4 + Math.sin(a) * 22, 1.6, 4.5, 7, '#4f8050'); } hanok(7, -9, 4, 4, 2.4); for (let i = 0; i < 3; i++) { B(-8 + i * 4, .1, i * 2 - 6, 1.4, .8, .9, '#f2efe6'); B(-7.4 + i * 4, .9, i * 2 - 6, .5, .5, .5, '#f2efe6'); } sign('옥정호수공원'); break;
          case 'nari': for (let i = -14; i <= 14; i += 2) for (let j = -12; j <= 6; j += 2) { const [px, pz] = at(i, j); if (rand(px, pz) > .12) m.cone(px, 0, pz, 1.05, .9 + rand(pz, px) * .5, 5, C(['#c2447f', '#d96aa0', '#9c3f8f', '#e3a1c4'][Math.floor((j + 12) / 5) % 4])); } sign('나리농원 천일홍'); top = 9; break;
          case 'jang': B(-6, 0, 0, 9, 6, 8, '#f1efe8'); cone(-6, 6, 0, 6.4, 4, 4, '#f6f4ee'); B(4, 0, -2, 10, 8, 7, '#eceae2'); B(10, 0, 3, 6, 4.5, 6, '#f4f2ea'); B(4, 2, 1.6, 4, 3, .15, '#40576b'); B(-6, 0, 4.1, 2.4, 3.4, .15, '#6b4a34'); sign('장욱진미술관'); break;
          case 'songam': B(0, 0, 0, 16, 8, 10, '#c5ccd6'); B(0, 8, 0, 8, 2, 8, '#8c96a5'); { const [px, pz] = at(0, 0); const dome = new T.Mesh(new T.SphereGeometry(5, 20, 10, 0, 6.283, 0, 1.571), new T.MeshLambertMaterial({ color: '#dfe6ee' })); dome.position.set(px, 10, pz); this.scene.add(dome); } B(0, 12, 2.4, 1.2, 4.6, 1, '#27344d'); B(9, 0, 5, 1.4, 11, 1.4, '#e8e8ec'); cone(9, 11, 5, 1.1, 3, 8, '#c9503f'); sign('송암스페이스센터'); top = 22; break;
          case 'gwonyul': { const [px, pz] = at(0, -4); const mound = new T.Mesh(new T.SphereGeometry(6, 18, 8, 0, 6.283, 0, 1.571), new T.MeshLambertMaterial({ color: '#6f8f4c' })); mound.scale.y = .6; mound.position.set(px, 0, pz); this.scene.add(mound); } B(0, 0, 4, 3, 1, 1.6, '#aaa49a'); B(-7, 0, 1, 1.4, 4, .6, '#8e887d'); for (const i of [-5, 5]) { B(i, 0, 5, 1, 2.6, 1, '#b2ac9f'); B(i, 2.6, 5, 1.3, 1, 1.3, '#b2ac9f'); } sign('권율장군묘'); top = 12; break;
          case 'gana': [['#c8564b', -8, 0, 7, 6], ['#d9a53c', -1, -3, 6, 9], ['#3f7fb0', 6, 1, 7, 5], ['#4f9468', 1, 5, 5, 3.4], ['#8f66ad', 10, -4, 4, 8]].forEach(([col, a, b2, w, h]) => B(a, 0, b2, w, h, w * .8, col)); cone(-1, 9, -3, 3.5, 4, 4, '#e8e2d2'); sign('가나아트파크'); break;
          case 'duri': { const [px, pz] = at(0, -3); const wheel = new T.Group(); const mat = new T.MeshLambertMaterial({ color: '#e6e8ee' }); wheel.add(new T.Mesh(new T.TorusGeometry(10, .35, 8, 36), mat)); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, sp = new T.Mesh(new T.BoxGeometry(.18, 20, .18), mat); sp.rotation.z = a; wheel.add(sp); const car2 = new T.Mesh(new T.BoxGeometry(1.8, 1.8, 1.8), new T.MeshLambertMaterial({ color: ['#c8564b', '#d9a53c', '#3f7fb0', '#4f9468'][i % 4] })); car2.position.set(Math.cos(a) * 10, Math.sin(a) * 10, 0); wheel.add(car2); } wheel.position.set(px, 13, pz); wheel.rotation.y = face; this.scene.add(wheel); this.wheel = wheel; } B(-4, 0, -3, .8, 13, .8, '#7b8aa0'); B(4, 0, -3, .8, 13, .8, '#7b8aa0'); cone(11, 0, 3, 4, 6, 10, '#c8564b'); sign('두리랜드'); top = 28; break;
          case 'cheongam': for (const [a, b2, w] of [[-6, 0, 8], [6, -3, 7]]) { B(a, 0, b2, w, 3, 6, '#cbb18c'); cone(a, 3, b2, w * .72, 3.2, 9, '#b4934f'); B(a, 0, b2 + 3.05, 1.5, 2.2, .1, '#5a3f28'); } for (let i = 0; i < 6; i++) { B(-3 + i * 1.5, 0, 6, 1, 1.2, 1, '#6d4630'); B(-3 + i * 1.5, 1.2, 6, .7, .25, .7, '#55372a'); } sign('청암민속박물관'); break;
          case 'lamp': B(0, 0, -3, 18, 6, 9, '#4a4f5c'); for (let i = -7; i <= 7; i += 3.5) B(i, 2, 1.6, 2, 2.4, .2, '#ffd98a', gm); B(10, 0, 4, .8, 14, .8, '#8a909c'); B(10, 14, 4, 3.4, 3.4, 3.4, '#ffe6a6', gm); ['#ff9d8a', '#ffd27a', '#a8e6a0', '#9cc7ff'].forEach((col, i) => { B(-8 + i * 4, 0, 6, .2, 3, .2, '#777'); B(-8 + i * 4, 3, 6, 1, 1, 1, col, gm); }); sign('조명박물관'); top = 21; break;
          case 'gisan': disc(0, .03, -3, 22, '#40739a'); B(0, 0, 18, 10, .8, 4, '#8f6e4c'); for (const i of [-4, 4]) { B(i, .8, 17, .8, 1.4, .8, '#c8564b'); B(i, 2.2, 17, .6, .6, .6, '#e6c9a4'); } sign('기산저수지'); break;
          case 'songchu': for (let i = 0; i < 24; i++) { const a = rand(i, 1) * 36 - 18, b2 = rand(i, 2) * 22 - 14, r = 1 + rand(i, 3) * 2.4; cone(a, 0, b2, r, r * 1.1, 6, i % 3 ? '#9d9c98' : '#7f827f'); } for (let i = -18; i < 18; i += 3) B(i, .05, Math.sin(i / 5) * 4, 3.4, .1, 4, '#5f9fc0'); sign('송추계곡'); top = 12; break;
          default: top = 60;
        }
        const me = m.mesh(this.mat.solid), ge = gm.mesh(this.mat.glow); if (me) this.scene.add(me); if (ge) this.scene.add(ge);
        const mountain = ['cheonbo', 'bulgok', 'gamak'].includes(q.id);
        const lb = label(`${q.emoji} ${q.name}`, q.desc.length < 26 ? q.desc : null);
        const lx = mountain && road ? road.x : x, lz = mountain && road ? road.z : z;
        lb.position.set(lx, mountain ? 30 : top + 5, lz); this.scene.add(lb); this.labels.push(lb);
      }
    }
  }
  function inside(p, x, z) {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  }
  // ───── 차 모양: 옆모습을 폭만큼 밀어낸다. 앞이 -z ─────
  function extrude(m, tx, pts, w0, w1, col) { // w0: 아래 폭, w1: 가장 높은 곳 폭
    let lo = 1e9, hi = -1e9; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    const half = y => (w0 + (w1 - w0) * (hi > lo ? (y - lo) / (hi - lo) : 0)) / 2;
    const P = (p, f) => tx(half(p[1]) * f, p[1], p[0]);
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; m.quad(P(a, -1), P(a, 1), P(b, 1), P(b, -1), col); }
    for (const f of [-1, 1]) for (let i = 1; i + 1 < pts.length; i++) m.tri(P(pts[0], f), P(pts[i], f), P(pts[i + 1], f), col);
  }
  function wheel(m, tx, x, z, r, tire, rim) {
    const f = Math.sign(x), n = 12, P = (rr, a, xx) => tx(xx, r + Math.sin(a) * rr, z + Math.cos(a) * rr);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283, b = (i + 1) / n * 6.283;
      m.quad(P(r, a, x - 0.13 * f), P(r, b, x - 0.13 * f), P(r, b, x + 0.13 * f), P(r, a, x + 0.13 * f), tire);
      m.quad(P(r * 0.62, a, x + 0.135 * f), P(r, a, x + 0.135 * f), P(r, b, x + 0.135 * f), P(r * 0.62, b, x + 0.135 * f), tire);
      m.tri(tx(x + 0.15 * f, r, z), P(r * 0.62, a, x + 0.14 * f), P(r * 0.62, b, x + 0.14 * f), i % 3 ? rim : tire);
    }
  }
  // m: 차체, lm: 켜진 등, bm: 브레이크등 (lm·bm 은 없어도 됨)
  function carShape(m, kind, color, tx, lm, bm) {
    const body = C(color), glass = C('#26384c'), dark = C('#1b1d21'), rim = C('#b9bec6'), chrome = C('#8d939c');
    const box = (w, h, d, x, y, z, col, mm) => extrude(mm || m, (a, b, c) => tx(a + x, b, c), [[z - d / 2, y - h / 2], [z - d / 2, y + h / 2], [z + d / 2, y + h / 2], [z + d / 2, y - h / 2]], w, w, col);
    let L = 4.6, W = 1.84, R = 0.35, axle = 1.42, fy = 0.72, ry = 0.82;
    if (kind === 'bus') {
      L = 10.8; W = 2.45; R = 0.5; axle = 3.5; fy = 0.85; ry = 0.9;
      extrude(m, tx, [[-5.4, 0.5], [-5.4, 1.35], [5.4, 1.35], [5.4, 0.5]], W, W, body);
      extrude(m, tx, [[-5.4, 1.35], [-5.3, 2.5], [5.35, 2.5], [5.4, 1.35]], W - 0.04, W - 0.08, glass);
      extrude(m, tx, [[-5.32, 2.5], [-5.15, 3.05], [5.2, 3.05], [5.36, 2.5]], W, W - 0.2, body);
      for (let z = -4.1; z < 5; z += 1.5) box(W - 0.01, 1.15, 0.1, 0, 1.93, z, body);
      box(W + 0.02, 0.12, 10.6, 0, 0.9, 0, C('#e8e8e4')); box(1.6, 0.34, 3, 0, 3.2, 0.5, C('#d9dcdf'));
      if (lm) box(1.5, 0.28, 0.05, 0, 2.74, -5.33, C('#ffb13d'), lm);
    } else if (kind === 'truck') {
      L = 5.2; W = 1.76; R = 0.33; axle = 1.7; fy = 0.8; ry = 0.62;
      extrude(m, tx, [[-2.6, 0.45], [-2.6, 1.15], [-2.45, 1.25], [-1.05, 1.25], [-1.05, 0.45]], W, W, body);
      extrude(m, tx, [[-2.46, 1.25], [-2.2, 1.98], [-1.08, 1.98], [-1.08, 1.25]], W - 0.05, W - 0.2, glass);
      box(W - 0.14, 0.1, 1.2, 0, 2.03, -1.65, body);
      box(W - 0.1, 0.16, 3.5, 0, 0.72, 0.8, C('#3a3d43'));
      for (const x of [-0.84, 0.84]) box(0.08, 0.42, 3.5, x, 1.0, 0.8, body);
      box(W - 0.1, 0.42, 0.08, 0, 1.0, 2.55, body); box(W - 0.1, 0.8, 0.1, 0, 1.2, -0.9, body);
      box(1.2, 0.5, 1.1, 0.1, 1.05, 0.5, C('#9a8567')); box(1.0, 0.35, 0.9, -0.15, 0.98, 1.7, C('#7f8a92'));
    } else {
      const suv = kind === 'suv', small = kind === 'compact', k = small ? 0.78 : 1;
      if (small) { L = 3.6; W = 1.62; R = 0.31; axle = 1.15; }
      if (suv) { W = 1.93; R = 0.39; fy = 0.85; ry = 1.02; }
      const up = suv ? 0.14 : small ? 0.03 : 0;
      extrude(m, tx, [[-2.28 * k, 0.34], [-2.33 * k, 0.62 + up], [-2.18 * k, 0.8 + up], [-1.12 * k, 0.96 + up], [1.5 * k, 1.0 + up], [2.2 * k, 0.97 + up], [2.32 * k, 0.8 + up], [2.28 * k, 0.34]], W, W - 0.06, body);
      const roof = suv ? 1.7 : small ? 1.58 : 1.47, back = suv || small;
      extrude(m, tx, [[-1.1 * k, 0.95 + up], [-0.42 * k, roof], [(back ? 1.95 : 1.02) * k, roof], [(back ? 2.22 : 1.82) * k, 0.98 + up]], W - 0.12, W - 0.42, glass);
      extrude(m, tx, [[-0.46 * k, roof - 0.01], [-0.3 * k, roof + 0.07], [(back ? 1.82 : 0.9) * k, roof + 0.07], [(back ? 1.99 : 1.08) * k, roof - 0.01]], W - 0.42, W - 0.5, body);
      for (const z of back ? [0.35, 1.35] : [0.32]) extrude(m, tx, [[(z - 0.06) * k, 0.97 + up], [(z - 0.06) * k, roof], [(z + 0.06) * k, roof], [(z + 0.06) * k, 0.97 + up]], W - 0.1, W - 0.4, body);
      for (const x of [-1, 1]) { box(0.2, 0.13, 0.22, x * (W / 2 + 0.07), 1.08 + up, -0.92 * k, body); box(0.015, 0.02, 3.1 * k, x * (W / 2 - 0.005), 0.78 + up, 0.1, chrome); }
      box(W * 0.52, 0.2, 0.05, 0, 0.55 + up, -2.33 * k, dark); box(W - 0.02, 0.16, 0.1, 0, 0.4, -2.28 * k, dark); box(W - 0.02, 0.16, 0.1, 0, 0.4, 2.28 * k, dark);
      box(0.62, 0.16, 0.04, 0, 0.52, -2.37 * k, C('#e9ebe4')); box(0.62, 0.16, 0.04, 0, 0.62, 2.34 * k, C('#e9ebe4'));
      if (kind === 'taxi') { box(0.62, 0.2, 0.34, 0, roof + 0.18, 0.2, C('#f4f1de')); if (lm) box(0.5, 0.1, 0.36, 0, roof + 0.18, 0.2, C('#ffd873'), lm); }
      L *= 1;
    }
    for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) for (const z of [-axle, axle]) wheel(m, tx, x, z, R, dark, rim);
    const zf = -L / 2 - 0.015, zr = L / 2 + 0.015, off = W / 2 - 0.34;
    for (const x of [-off, off]) {
      if (lm) { box(0.42, 0.13, 0.05, x, fy, zf, C('#fff3cc'), lm); box(0.44, 0.12, 0.05, x, ry, zr, C('#8e211c'), lm); }
      if (bm) box(0.46, 0.15, 0.06, x, ry, zr + 0.01, C('#ff3b30'), bm);
    }
    return { L, W, R, axle, fy, ry };
  }
  function beamTex() { return canvasTex(64, 128, x => { x.translate(32, 76); x.scale(1, 1.7); const gd = x.createRadialGradient(0, 0, 2, 0, 0, 30); gd.addColorStop(0, 'rgba(255,236,190,.34)'); gd.addColorStop(1, 'rgba(255,236,190,0)'); x.fillStyle = gd; x.fillRect(-32, -45, 64, 90); }); }

  // 다른 차들을 화면에 옮긴다 (같은 종류·색은 모양을 함께 쓴다)
  class TrafficView {
    constructor(scene, sc) {
      this.scene = scene; this.sc = sc; this.live = new Map(); this.proto = new Map();
      this.lm = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
      this.beamGeo = new T.PlaneGeometry(8, 15); this.beamMat = new T.MeshBasicMaterial({ map: beamTex(), transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false });
    }
    make(kind, color) {
      const key = kind + color; let p = this.proto.get(key); if (p) return p;
      const m = new Mesher(), l = new Mesher(), b = new Mesher(), info = carShape(m, kind, color, (x, y, z) => [x, y, z], l, b);
      p = new T.Group();
      const body = m.mesh(this.sc.mat.paint), lamps = l.mesh(this.lm), brake = b.mesh(this.lm); brake.name = 'brake';
      const beam = new T.Mesh(this.beamGeo, this.beamMat); beam.name = 'beam'; beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.1, -info.L / 2 - 7);
      p.add(body, lamps, brake, beam); this.proto.set(key, p); return p;
    }
    sync(cars, night) {
      const seen = new Set();
      for (const c of cars) {
        seen.add(c.id); let o = this.live.get(c.id);
        if (!o) { o = this.make(c.kind, c.color).clone(); this.live.set(c.id, o); this.scene.add(o); }
        o.position.set(c.x, c.y, c.z); o.rotation.set(c.pitch || 0, -c.h, 0, 'YXZ');
        o.children[2].visible = c.brake; o.children[3].visible = night;
      }
      for (const [id, o] of this.live) if (!seen.has(id)) { this.scene.remove(o); this.live.delete(id); }
    }
  }
  // 손님 차 (오늘은 세단)
  function carModel(style) {
    const gr = new T.Group(), m = new Mesher(), l = new Mesher();
    const kind = style ? (style.sy > 1.1 ? 'suv' : style.sx < 0.95 ? 'compact' : 'sedan') : 'sedan';
    const info = carShape(m, kind, style ? style.color : '#d8dde4', (x, y, z) => [x, y, z]);
    gr.add(m.mesh(new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 80, specular: '#666c78' })));
    const box = (w, h, d, mt, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), mt); o.position.set(x, y, z); gr.add(o); return o; };
    const head = new T.MeshBasicMaterial({ color: '#fff4cf' }), tail = new T.MeshBasicMaterial({ color: '#8c1f1c' }), off = info.W / 2 - 0.34;
    for (const x of [-off, off]) { box(0.42, 0.13, 0.06, head, x, info.fy, -info.L / 2 - 0.03); box(0.46, 0.15, 0.06, tail, x, info.ry, info.L / 2 + 0.03); }
    const bm = new T.Mesh(new T.PlaneGeometry(11, 24), new T.MeshBasicMaterial({ map: beamTex(), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    bm.rotation.x = -Math.PI / 2; bm.position.set(0, 0.09, -14); gr.add(bm);
    return { group: gr, beam: bm, tail, wheels: [] };
  }
  g.Art = { Scenery, carModel, TrafficView };
})(this);
