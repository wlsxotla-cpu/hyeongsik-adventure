// 3D 풍경: 지면·산·도로·건물·가로수·신호등·랜드마크 (그림은 전부 코드)
(function (g) {
  const T = g.THREE, { rand, wrap, inPoly } = g.Engine, OKJ = g.OKJ;
  const CHUNK = 400, RADIUS = 2;

  // ───── 도형 모으기 ─────
  class Mesher {
    constructor(uv) { this.p = []; this.c = []; this.u = uv ? [] : null; }
    tri(a, b, c, col, ua, ub, uc) {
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
    disc(x, y, z, r, n, col) { for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; this.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], col); } }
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
        ground: lam({}), water: lam({}), road: lam({}), walk: lam({}), mark: new T.MeshBasicMaterial({ vertexColors: true }),
        solid: lam({ side: T.DoubleSide }),
        glow: new T.MeshBasicMaterial({ vertexColors: true }),
        sign: new T.MeshBasicMaterial({ map: signAtlas(), vertexColors: true }),
        mount: new T.MeshLambertMaterial({ vertexColors: true, fog: false }),
        lampA: new T.MeshBasicMaterial({ color: '#ff4a3d' }), lampB: new T.MeshBasicMaterial({ color: '#35e07a' }),
        wall: [0, 1, 2, 3].map(k => lam({ map: windows(k, false), emissiveMap: windows(k, true), emissive: '#ffffff', side: T.DoubleSide })),
      };
      const off = (m, f) => { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = f; };
      off(this.mat.water, -1); off(this.mat.walk, -2); off(this.mat.road, -3); off(this.mat.mark, -6);
      // 구역 인덱스
      this.idx = new Map();
      const put = (x, z, k, v) => { const key = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK); let o = this.idx.get(key); if (!o) this.idx.set(key, o = { segs: [], bld: [], sig: [], cross: [], cam: [], areas: [] }); o[k].push(v); };
      for (const s of world.segs) put((s.ax + s.bx) / 2, (s.az + s.bz) / 2, 'segs', s);
      for (const b of world.buildings) put(b.cx, b.cz, 'bld', b);
      for (const p of world.map.signals) put(p[0], p[1], 'sig', p);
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
      for (const [k, gr] of this.chunks) if (!want.has(k)) { this.scene.remove(gr); gr.traverse(o => { if (o.geometry && !o.isSprite) o.geometry.dispose(); }); this.chunks.delete(k); }
      const miss = [...want].filter(k => !this.chunks.has(k)).map(k => { const [i, j] = k.split(',').map(Number); return [k, Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z)]; }).sort((a, b) => a[1] - b[1]);
      for (const [k] of miss.slice(0, budget)) { const gr = this.build(k); this.chunks.set(k, gr); this.scene.add(gr); }
      const phase = Math.floor(performance.now() / 6000) % 2;
      this.mat.lampA.color.set(phase ? '#35e07a' : '#ff4a3d'); this.mat.lampB.color.set(phase ? '#ff4a3d' : '#35e07a');
    }
    build(key) {
      const W = this.W, gr = new T.Group(), o = this.idx.get(key); if (!o) return gr;
      const road = new Mesher(), walk = new Mesher(), mark = new Mesher(), solid = new Mesher(), glow = new Mesher(), sign = new Mesher(true);
      const walls = [0, 1, 2, 3].map(() => new Mesher(true));
      const [ci, cj] = key.split(',').map(Number);
      const asphalt = C('#43464d'), alley = C('#6a6863'), side = C('#9c978c'), yellow = C('#d9a932'), white = C('#c9ccd0');
      const flatRoad = s => s.ha < 0.25 && s.hb < 0.25;
      const near = (x, z, pad) => { const n = W.nearest(x, z, 24); return n && n.d < n.seg.r.w / 2 + pad; };
      const inBld = (x, z) => { for (const e of W.bgrid.near(x, z, 7)) if (e.b && Math.hypot(e.b.cx - x, e.b.cz - z) < 9) return true; return false; };
      const clearPlace = (x, z) => !inPoly(OKJ.boundary, x, z) && !W.places.some(p => p.spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 20));
      for (const s of o.segs) {
        const r = s.r, w = r.w, col = r.c === 8 || r.c === 7 ? alley : asphalt, y = 0.02 + (9 - r.c) * 0.001;
        const dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len, nx = -dz, nz = dx;
        const raised = s.ha > 0.25 || s.hb > 0.25, hAt = d => s.ha + (s.hb - s.ha) * d / s.len;
        const town = ((r.c >= 2 && r.c <= 4) || r.main) && !(r.flag & 3) && !raised;
        if (town) { this.strip(walk, s.ax, s.az, s.bx, s.bz, w + 5, 0, side); walk.disc(s.ax, 0, s.az, w / 2 + 2.5, 8, side); }
        this.strip(road, s.ax, s.az, s.bx, s.bz, w, y, col, 0, s.ha, s.hb);
        road.disc(s.ax, y + s.ha, s.az, w / 2, 10, col); road.disc(s.bx, y + s.hb, s.bz, w / 2, 10, col);
        if (raised) this.deck(solid, s);
        if ((r.c <= 5 || r.main) && s.len > 3) {
          const cut = s.len > 14 ? 3 : 0, a = cut, b = s.len - cut, line = (from, to, shift, wd, c) => this.strip(mark, s.ax + dx * from, s.az + dz * from, s.ax + dx * to, s.az + dz * to, wd, 0.05, c, shift, hAt(from), hAt(to));
          if (!r.one) { line(a, b, r.c <= 3 ? 0.17 : 0, 0.15, yellow); if (r.c <= 3) line(a, b, -0.17, 0.15, yellow); }
          if (r.c <= 4 || r.main) { line(0, s.len, w / 2 - 0.35, 0.13, white); line(0, s.len, -w / 2 + 0.35, 0.13, white); }
          const per = r.one ? Math.round(w / 3.3) : Math.round(w / 6.6);
          if (per >= 2) for (let k = 1; k < per; k++) {
            const sh = r.one ? [-w / 2 + k * w / per] : [k * w / 2 / per, -k * w / 2 / per];
            if (s.len > 10.5) { for (let d = 2; d + 3 < s.len; d += 8) for (const q of sh) line(d, d + 3, q, 0.13, white); }
            else if (Math.floor((s.ax + s.az) / 8) % 2 === 0) for (const q of sh) line(1, Math.min(s.len - 1, 4), q, 0.13, white);
          }
        }
        // 다리 난간
        if ((r.flag & 1) && !raised) for (const q of [w / 2 + 0.3, -w / 2 - 0.3]) solid.box((s.ax + s.bx) / 2 + nx * q, 0, (s.az + s.bz) / 2 + nz * q, 0.35, 1, s.len, C('#a9adb3'), Math.atan2(dx, dz));
        // 가로등·가로수
        if (r.c <= 7 && !(r.flag & 3) && !raised) for (let d = s.len > 9 ? 8 : (Math.floor((s.ax + s.az) / 10) % 3 ? 1e9 : s.len / 2); d < s.len; d += r.c <= 4 ? 34 : 26) {
          const flip = rand(s.ax + d, s.az, 5) > 0.5 ? 1 : -1, q = (w / 2 + 1.6) * flip;
          const x = s.ax + dx * d + nx * q, z = s.az + dz * d + nz * q;
          if (near(x, z, 0.8) || inBld(x, z) || !clearPlace(x, z)) continue;
          if (r.c <= 4) {
            solid.box(x, 0, z, 0.22, 7, 0.22, C('#6d737b'));
            const ix = x - nx * flip * 1.3, iz = z - nz * flip * 1.3;
            solid.box((x + ix) / 2, 6.9, (z + iz) / 2, 0.14, 0.14, 1.4, C('#6d737b'), Math.atan2(nx, nz));
            glow.box(ix, 6.7, iz, 0.7, 0.22, 0.5, C('#ffe2a8'), Math.atan2(dx, dz));
            if (this.themeName !== 'day') glow.disc(ix, 0.045, iz, 1.1, 10, C('#8a7a52'));
          } else if (rand(x, z, 1) > 0.45) this.tree(solid, x, z);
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
      for (const b of o.bld) this.building(b, walls, solid, sign);
      for (const [x, z] of o.cross) {
        const n = W.nearest(x, z, 15, flatRoad); if (!n) continue;
        const s = n.seg, dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len, w = s.r.w;
        for (let q = -w / 2 + 0.9; q < w / 2 - 0.5; q += 1.2) this.strip(mark, n.x - dx * 1.8 - dz * q, n.z - dz * 1.8 + dx * q, n.x + dx * 1.8 - dz * q, n.z + dz * 1.8 + dx * q, 0.55, 0.055, white);
      }
      for (const [x, z] of o.sig) {
        const n = W.nearest(x, z, 15, flatRoad); if (!n) continue;
        const s = n.seg, dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len, q = s.r.w / 2 + 1.2;
        for (const f of [1, -1]) {
          const px = n.x - dz * q * f, pz = n.z + dx * q * f, ry = Math.atan2(dx, dz), arm = s.r.w * 0.38;
          solid.box(px, 0, pz, 0.28, 6, 0.28, C('#596068'));
          const ex = px + dz * arm * f, ez = pz - dx * arm * f;
          solid.box((px + ex) / 2, 5.8, (pz + ez) / 2, 0.16, 0.16, arm, C('#596068'), Math.atan2(dz, -dx));
          solid.box(ex, 5.3, ez, 1.5, 0.6, 0.4, C('#20252b'), ry);
          const lamp = new T.Mesh(new T.BoxGeometry(0.36, 0.36, 0.5), f > 0 ? this.mat.lampA : this.mat.lampB);
          lamp.position.set(ex, 5.6, ez); lamp.rotation.y = ry; gr.add(lamp);
        }
      }
      for (const [x, z] of o.cam) { const n = W.nearest(x, z, 20, flatRoad); if (!n) continue; solid.box(n.x + n.seg.r.w / 2 + 1, 0, n.z, 0.3, 6, 0.3, C('#777')); solid.box(n.x + n.seg.r.w / 2, 6, n.z, 1.6, 0.7, 0.7, C('#e8e8e0')); }
      for (const [m, mat] of [[walk, this.mat.walk], [road, this.mat.road], [mark, this.mat.mark], [solid, this.mat.solid], [glow, this.mat.glow], [sign, this.mat.sign], ...walls.map((w, i) => [w, this.mat.wall[i]])]) { const me = m.mesh(mat); if (me) gr.add(me); }
      return gr;
    }
    tree(m, x, z) {
      const h = 3 + rand(x, z, 2) * 3, col = C(['#4e7a45', '#5d8a4a', '#3f6b48', '#6b8b45'][Math.floor(rand(x, z, 4) * 4)]);
      m.box(x, 0, z, 0.35, h * 0.4, 0.35, C('#6a4f3a'));
      m.cone(x, h * 0.3, z, h * 0.38, h * 0.55, 6, col); m.cone(x, h * 0.62, z, h * 0.28, h * 0.5, 6, col);
    }
    building(b, walls, solid, sign) {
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
      let signed = false;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], L = Math.hypot(bx - ax, bz - az);
        const u = L / 12.8, v = h / 12;
        walls[tex].quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], col, [[0, 0], [u, 0], [u, v], [0, v]]);
        if (shop && !signed && L > 6) {
          let ox = (bz - az) / L, oz = -(bx - ax) / L; if (!ccw) { ox = -ox; oz = -oz; }
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (ox * (shop.x - mx) + oz * (shop.z - mz) < 0) continue;
          const k = Math.floor(rand(b.cx, b.cz, 11) * 16), u0 = (k % 2) / 2, v1 = 1 - Math.floor(k / 2) / 8, v0 = v1 - 1 / 8;
          const w = Math.min(L - 1, 6.4) / 2, tx = (bx - ax) / L, tz = (bz - az) / L;
          const P = (s, y) => [mx + tx * s + ox * 0.18, y, mz + tz * s + oz * 0.18];
          // 바깥에서 볼 때 글자가 뒤집히지 않게
          const f = (tx * oz - tz * ox) > 0 ? 1 : -1;
          sign.quad(P(-w * f, 2.7), P(w * f, 2.7), P(w * f, 4.3), P(-w * f, 4.3), C('#ffffff'), [[u0, v0], [u0 + .5, v0], [u0 + .5, v1], [u0, v1]]);
          signed = true;
        }
      }
      const roof = kind === 5 || (kind === 0 && area < 150) ? C(['#7a4a40', '#4d5a6b', '#58665a'][Math.floor(r * 3)]) : col.clone().multiplyScalar(0.62);
      solid.poly(p, h, roof);
      if (kind === 1) solid.box(b.cx, h, b.cz, 5, 2.6, 5, col.clone().multiplyScalar(0.8));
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
  // 손님 차 (오늘은 세단)
  function carModel(style) {
    const gr = new T.Group(), lam = c => new T.MeshLambertMaterial({ color: c });
    const box = (w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); gr.add(o); return o; };
    const body = lam(style ? style.color : '#d8dde4'), glass = lam('#1d2b3d'), dark = lam('#17191d');
    box(1.86, 0.55, 4.6, body, 0, 0.68, 0); box(1.8, 0.2, 4.4, dark, 0, 0.36, 0);
    const cab = new T.BoxGeometry(1.72, 0.58, 2.35), pos = cab.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) { pos.setZ(i, pos.getZ(i) * 0.62); pos.setX(i, pos.getX(i) * 0.9); }
    cab.computeVertexNormals(); const c = new T.Mesh(cab, glass); c.position.set(0, 1.24, 0.25); gr.add(c);
    box(1.52, 0.08, 1.42, body, 0, 1.55, 0.25);
    const wheels = [];
    for (const [x, z] of [[-0.9, -1.45], [0.9, -1.45], [-0.9, 1.45], [0.9, 1.45]]) { const w = new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.28, 16), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); gr.add(w); wheels.push(w); }
    const head = new T.MeshBasicMaterial({ color: '#fff4cf' }), tail = new T.MeshBasicMaterial({ color: '#8c1f1c' });
    for (const x of [-0.62, 0.62]) { box(0.42, 0.14, 0.06, head, x, 0.75, -2.31); box(0.46, 0.15, 0.06, tail, x, 0.78, 2.31); }
    box(0.7, 0.18, 0.05, lam('#eef0ea'), 0, 0.55, 2.31);
    const beam = canvasTex(64, 128, x => { x.translate(32, 76); x.scale(1, 1.7); const gd = x.createRadialGradient(0, 0, 2, 0, 0, 30); gd.addColorStop(0, 'rgba(255,236,190,.38)'); gd.addColorStop(1, 'rgba(255,236,190,0)'); x.fillStyle = gd; x.fillRect(-32, -45, 64, 90); });
    const bm = new T.Mesh(new T.PlaneGeometry(11, 24), new T.MeshBasicMaterial({ map: beam, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    bm.rotation.x = -Math.PI / 2; bm.position.set(0, 0.09, -14); gr.add(bm);
    if (style) gr.scale.set(style.sx, style.sy, 1);
    return { group: gr, beam: bm, tail, wheels };
  }
  g.Art = { Scenery, carModel };
})(this);
