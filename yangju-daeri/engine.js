// 지도·주행·길찾기 로직 (화면 없음, node sim.js 로 검증)
(function (g) {
  const OKJ = typeof require !== 'undefined' ? require('./okj.js') : g.OKJ;
  const WIDTH = [11, 15, 14, 13, 9.5, 7, 7, 5.5, 4.5, 6.5];
  const LIMIT = [100, 80, 60, 60, 50, 50, 30, 20, 20, 40];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const rand = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 37.719) * 43758.5453; return v - Math.floor(v); };

  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    const t = L ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
    const x = ax + t * dx, z = az + t * dz;
    return { d: Math.hypot(px - x, pz - z), x, z, t };
  }
  function inPoly(p, x, z) {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  }
  class Grid {
    constructor(size) { this.s = size; this.m = new Map(); }
    add(x0, z0, x1, z1, v) {
      const s = this.s;
      for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++)
        for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) {
          const k = i * 100000 + j; let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(v);
        }
    }
    near(x, z, r) {
      const s = this.s, out = new Set();
      for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
        for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
          const a = this.m.get(i * 100000 + j); if (a) for (const v of a) out.add(v);
        }
      return out;
    }
  }

  class World {
    constructor(map, places) {
      this.map = map;
      const [lat0, lon0, kx, kz] = map.origin;
      this.proj = (lat, lon) => [(lon - lon0) * kx, -(lat - lat0) * kz];
      this.roads = map.roads.map(r => {
        const [c, n, sp, lanes, one, flag, p] = r, name = map.names[n];
        const main = (c === 5 || c === 6) && /로$/.test(name);
        return { c, main, name, limit: sp || (main ? 50 : LIMIT[c]), real: !!sp, tagged: lanes, one, flag, p };
      });
      this.sizeRoads(map);
      this.liftRoads(map);
      this.segs = []; this.grid = new Grid(100);
      this.nodes = []; const ids = new Map();
      const node = (x, z) => { const k = x + ',' + z; let i = ids.get(k); if (i === undefined) { i = this.nodes.length; ids.set(k, i); this.nodes.push({ x, z, e: [] }); } return i; };
      for (const r of this.roads) {
        const p = r.p;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const a = node(p[i], p[i + 1]), b = node(p[i + 2], p[i + 3]);
          const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (!len) continue;
          const s = { ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3], r, a, b, len, ha: 0, hb: 0, mark: r.mark[i / 2] || {} };
          this.segs.push(s); this.grid.add(s.ax, s.az, s.bx, s.bz, s);
          const cost = len / (r.limit / 3.6) * (r.c === 8 ? 2.2 : 1);
          this.nodes[a].e.push({ to: b, len, cost, s, wrong: r.one === -1 });
          this.nodes[b].e.push({ to: a, len, cost, s, wrong: r.one === 1 });
        }
      }
      this.setHeights();
      this.time = 0; this.traffic = null;
      this.makeJunctions(); this.tidyJunctions();
      // 가장 큰 연결 덩어리 (길찾기 출발·도착은 여기에 붙인다)
      const comp = new Int32Array(this.nodes.length).fill(-1); let best = 0, bestN = 0, c = 0;
      for (let i = 0; i < this.nodes.length; i++) {
        if (comp[i] >= 0) continue; let n = 0; const st = [i]; comp[i] = c;
        while (st.length) { const u = st.pop(); n++; for (const e of this.nodes[u].e) if (comp[e.to] < 0) { comp[e.to] = c; st.push(e.to); } }
        if (n > bestN) { bestN = n; best = c; } c++;
      }
      this.comp = comp; this.main = best; this.mainCount = bestN;
      // 랜드마크 배치
      this.places = places.map(q => {
        const [x, z] = this.proj(q.lat, q.lon);
        const o = Object.assign({}, q, { x, z });
        o.gate = this.mainSeg(x, z);
        if (q.fixed) o.spots = [[x, z]];
        else if (q.id === 'okj25') o.spots = [OKJ.center]; // 실제 단지 안 (건물은 okj.js)
        else if (!['cheonbo', 'bulgok', 'gamak'].includes(q.id)) o.spots = this.freeSpots(x, z, 1, 22, 1, 320);
        else o.spots = [[x, z]];
        return o;
      });
      // 건물: 랜드마크 자리와 겹치면 뺀다
      this.buildings = []; this.bgrid = new Grid(50); this.blocked = 0;
      for (const b of map.bld) {
        const [kind, levels, hgt] = b, p = [];
        for (let i = 3, px = 0, pz = 0; i < b.length; i += 2) { px += b[i]; pz += b[i + 1]; p.push(px / 2, pz / 2); }
        let cx = 0, cz = 0, n = p.length / 2;
        for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
        cx /= n; cz /= n;
        if (this.places.some(q => q.spots.some(s => Math.hypot(s[0] - cx, s[1] - cz) < (q.fixed ? 45 : 24)))) continue;
        // 두 자료의 오차로 길 한가운데에 걸친 건물은 뺀다
        if (this.onRoad(p)) { this.blocked++; continue; }
        if (inPoly(OKJ.boundary, cx, cz) || OKJ.around.some(c => inPoly(c[3], cx, cz))) continue;
        const o = { kind, levels, hgt, p, cx, cz };
        this.buildings.push(o);
        for (let i = 0; i < p.length; i += 2) {
          const j = (i + 2) % p.length, e = { ax: p[i], az: p[i + 1], bx: p[j], bz: p[j + 1], b: o };
          this.bgrid.add(e.ax, e.az, e.bx, e.bz, e);
        }
      }
      this.complex = this.fillAround();
      this.guessed = this.fillNewTown();
      for (const b of OKJ.blocks.concat(OKJ.low)) this.solid(b.p);
      // 랜드마크 몸체도 부딪히게
      for (const q of this.places) {
        if (['okj25', 'cheonbo', 'bulgok', 'gamak', 'lake', 'nari', 'gisan', 'songchu'].includes(q.id)) continue;
        for (const [x, z] of q.spots) {
          const h = 10, c4 = [[x - h, z - h * .6], [x + h, z - h * .6], [x + h, z + h * .6], [x - h, z + h * .6]];
          c4.forEach((a, i) => { const b = c4[(i + 1) % 4]; this.bgrid.add(a[0], a[1], b[0], b[1], { ax: a[0], az: a[1], bx: b[0], bz: b[1] }); });
        }
      }
    }
    // 새로 지은 옥정신도시 일부는 두 자료 모두 비어 있다 → 반경 110m 에 실제 건물이 없는 곳만 아파트를 추정 배치
    fillNewTown() {
      const [x0, z1] = this.proj(37.808, 127.072), [x1, z0] = this.proj(37.838, 127.101);
      const green = this.map.areas.filter(a => a[0] <= 3);
      const inArea = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
      const made = [];
      const real = this.buildings.filter(b => b.cx > x0 - 120 && b.cx < x1 + 120 && b.cz > z0 - 120 && b.cz < z1 + 120);
      for (let x = x0; x < x1; x += 48) for (let z = z0; z < z1; z += 40) {
        if (rand(x, z, 21) < 0.45) continue;
        const road = this.nearest(x, z, 75, s => s.r.c !== 8);
        if (!road || road.d - road.seg.r.w / 2 < 22) continue;
        const any = this.nearest(x, z, 30); if (any && any.d - any.seg.r.w / 2 < 16) continue;
        if (real.some(b => Math.hypot(b.cx - x, b.cz - z) < 110)) continue;
        if (Math.hypot(x - OKJ.center[0], z - OKJ.center[1]) < 650) continue; // 25단지 둘레는 실제 단지 경계만 채운다
        if (OKJ.around.some(c => inPoly(c[3], x, z))) continue;
        if (this.places.some(q => q.spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 40))) continue;
        if (green.some(a => inArea(a[1], x, z))) continue;
        const w = 13, d = 5.5, o = { kind: 1, levels: 15 + Math.floor(rand(x, z, 22) * 11), p: [x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d], cx: x, cz: z, guess: true };
        this.buildings.push(o); made.push(o);
        for (let i = 0; i < 8; i += 2) { const j = (i + 2) % 8, e = { ax: o.p[i], az: o.p[i + 1], bx: o.p[j], bz: o.p[j + 1], b: o }; this.bgrid.add(e.ax, e.az, e.bx, e.bz, e); }
      }
      return made.length;
    }
    // ── 도로 폭: 지도에 차로 수가 있으면 그대로, 없으면 도로명 규칙(대로·로·길)과 도로 등급으로 정하고
    //    양옆 건물 사이에 들어가는 폭을 넘지 않게 한다
    sizeRoads(map) {
      const cells = new Map(), cell = 40, key = (x, z) => Math.floor(x / cell) * 100000 + Math.floor(z / cell);
      for (const b of map.bld) {
        const pts = []; for (let i = 3, px = 0, pz = 0; i < b.length; i += 2) { px += b[i]; pz += b[i + 1]; pts.push([px / 2, pz / 2]); }
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6) || 1;
          for (let k = 0; k < n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, z = p[1] + (q[1] - p[1]) * k / n, id = key(x, z); let a = cells.get(id); if (!a) cells.set(id, a = []); a.push(x, z, b[0]); }
        }
      }
      const towns = [[37.795, 127.045, 37.872, 127.110], [37.770, 127.035, 37.795, 127.070], [37.775, 127.060, 37.800, 127.095]].map(t => { const [x0, z1] = this.proj(t[0], t[1]), [x1, z0] = this.proj(t[2], t[3]); return [x0, z0, x1, z1]; });
      const probe = (x, z, dx, dz) => { // 길 옆으로 가장 가까운 건물까지 거리, 주변 건물 수
        let d = 40, dense = 0;
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
          const a = cells.get(key(x + i * cell, z + j * cell)); if (!a) continue;
          for (let k = 0; k < a.length; k += 3) {
            const ex = a[k] - x, ez = a[k + 1] - z, along = Math.abs(ex * dx + ez * dz), side = Math.abs(ex * dz - ez * dx);
            if (a[k + 2] === 1 || a[k + 2] === 3) dense++;
            if (along < 7 && side > 1.5 && side < d) d = side;
          }
        }
        return { d, dense };
      };
      for (const r of this.roads) {
        const p = r.p, gaps = []; let urban = 0, n = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (!L) continue;
          for (let t = Math.min(L / 2, 12); t < L; t += 30) {
            const x = p[i] + (p[i + 2] - p[i]) * t / L, z = p[i + 1] + (p[i + 3] - p[i + 1]) * t / L, q = probe(x, z, (p[i + 2] - p[i]) / L, (p[i + 3] - p[i + 1]) / L);
            gaps.push(q.d); n++; if (q.dense > 12 || towns.some(v => x > v[0] && x < v[2] && z > v[1] && z < v[3])) urban++;
          }
        }
        r.urban = urban > n / 2;
        const name = r.name, avenue = /대로$/.test(name), street = /로$/.test(name) && !avenue, alley = /길$/.test(name);
        let lanes = r.tagged;
        if (!lanes) {
          if (r.c === 9) lanes = 1;
          else if (r.c === 8) lanes = 1;
          else if (avenue) lanes = r.one ? 4 : 8;
          else if (alley) lanes = r.c <= 4 && !r.one ? 2 : r.one ? 1 : 2;
          else if (r.c <= 1) lanes = r.one ? 2 : 4;
          else if (r.c <= 3) lanes = r.one ? (r.urban ? 3 : 2) : r.urban ? 6 : 2;
          else if (r.c === 4 || street) lanes = r.one ? (r.urban ? 2 : 1) : r.urban ? 4 : 2;
          else lanes = r.one ? 1 : 2;
        }
        const lw = r.c <= 1 ? 3.5 : r.c <= 4 || street || avenue ? 3.25 : 2.9;
        let median = !r.one && lanes >= 4 ? (lanes >= 6 ? 2 : 1.2) : 0;
        let w = r.c === 8 ? 4 : r.c === 9 ? 5.5 : lanes * lw + median + 0.7;
        if (r.c === 7) w = Math.min(w, 5.5);
        if (alley && r.c >= 5) w = /번길$/.test(name) ? 6 : 6.8;
        if (!r.tagged && r.c !== 8 && !(r.flag & 3) && gaps.length) {
          gaps.sort((x, y) => x - y); const cap = gaps[Math.floor(gaps.length * 0.15)] * 2 - 3;
          if (cap < w) { // 건물이 가까운 길은 차로를 줄인다
            while (lanes > 2 && lanes * lw + median + 0.7 > cap) { lanes -= r.one ? 1 : 2; if (lanes < 4) median = 0; }
            w = Math.max(r.one ? 4.5 : 5.5, Math.min(w, lanes * lw + median + 0.7, Math.max(cap, 5.5)));
          }
        }
        r.lanes = Math.max(1, lanes); r.lw = lw; r.median = median; r.w = w;
        r.side = r.urban && r.c >= 2 && r.c <= 6 && w >= 8 ? (w >= 14 ? 4 : 2.6) : (r.c >= 2 && r.c <= 4 ? 1.8 : 0);
      }
    }
    // 진행 방향 기준 차로 중심의 오른쪽 거리
    laneOffset(r, k) {
      if (r.one) { const n = r.lanes, i = Math.min(n - 1, k || 0); return n < 2 ? 0 : (n / 2 - 0.5 - i) * r.lw; }
      const n = Math.max(1, Math.floor(r.lanes / 2)), i = Math.min(n - 1, k || 0);
      return r.lanes < 2 || r.w < 5.8 ? r.w * 0.2 : r.lanes === 2 ? r.w * 0.25 : r.median / 2 + (i + 0.5) * r.lw;
    }
    // ── 교차로·신호등: 큰 길끼리 만나는 곳에는 신호를 둔다(위치·주기는 추정)
    makeJunctions() {
      const N = this.nodes; this.junctions = []; this.stops = []; this.sgrid = new Grid(80); this.zebras = [];
      for (let i = 0; i < N.length; i++) {
        const n = N[i]; n.R = 0;
        if (n.e.length < 3 || n.h > 0.3) continue;
        const big = n.e.filter(e => e.s.r.w >= 6.5 && e.s.r.c !== 8); if (big.length < 3) continue;
        n.R = big.map(e => e.s.r.w / 2).sort((a, b) => b - a)[2] + 1; this.junctions.push(i); // 가로지르는 길의 반폭
      }
      // 가까운 교차점은 한 교차로로 묶는다
      const jg = new Grid(60); for (const i of this.junctions) jg.add(N[i].x, N[i].z, N[i].x, N[i].z, i);
      const done = new Set();
      for (const i of this.junctions) {
        if (done.has(i)) continue;
        const group = [i]; done.add(i);
        for (let k = 0; k < group.length && group.length < 12; k++) for (const j of jg.near(N[group[k]].x, N[group[k]].z, 28)) if (!done.has(j) && Math.hypot(N[j].x - N[group[k]].x, N[j].z - N[group[k]].z) < 28) { done.add(j); group.push(j); }
        const cx = group.reduce((v, j) => v + N[j].x, 0) / group.length, cz = group.reduce((v, j) => v + N[j].z, 0) / group.length;
        // 교차로 밖으로 뻗는 팔: 시작 점에서 길을 따라 나가 정지선 자리를 찾는다
        const out = [];
        for (const j of group) for (const e of N[j].e) {
          if (e.s.r.w < 6.5 || e.s.r.c === 8 || group.includes(e.to)) continue;
          const dx = N[e.to].x - N[j].x, dz = N[e.to].z - N[j].z, L = Math.hypot(dx, dz) || 1;
          out.push({ j, e, ux: dx / L, uz: dz / L, r: e.s.r });
        }
        if (out.length < 3) continue;
        const wide = out.reduce((a, b) => b.r.w > a.r.w ? b : a);
        for (const o of out) o.g = Math.abs(o.ux * wide.uz - o.uz * wide.ux) < 0.7 ? 0 : 1;
        const major = out.filter(o => o.r.w >= 11.5), signal = major.length >= 3 && major.some(o => o.g === 0) && major.some(o => o.g === 1);
        const ctl = { x: cx, z: cz, offset: Math.floor(rand(cx, cz, 41) * 36) };
        ctl.span = 0;
        for (const o of out) {
          const other = Math.max(3, ...out.filter(q => q.g !== o.g).map(q => q.r.w / 2));
          const base = Math.max(...group.map(j => Math.abs((N[j].x - N[o.j].x) * o.ux + (N[j].z - N[o.j].z) * o.uz)));
          const at = this.walk(o.j, o.e, Math.min(base, 6) + other + 2.4); if (!at || o.r.w < 9) continue;
          this.zebras.push({ x: at.x, z: at.z, ux: at.ux, uz: at.uz, w: at.s.r.w, y: at.y });
          if (!signal) continue;
          const st = this.walk(o.j, o.e, Math.min(base, 6) + other + 5.4); if (!st) continue;
          const r = st.s.r, intoOk = r.one === 0 || (st.fwd ? r.one === -1 : r.one === 1); if (!intoOk) continue;
          // d = 교차로 쪽 방향
          ctl.span = Math.max(ctl.span, (Math.min(base, 6) + other + 5.4) * 2 - 2);
          const stop = { x: st.x, z: st.z, dx: -st.ux, dz: -st.uz, w: r.w, one: r.one, median: r.median, group: o.g, ctl, y: st.y };
          this.stops.push(stop); this.sgrid.add(st.x, st.z, st.x, st.z, stop);
        }
      }
    }
    // 다른 교차로 한가운데에 놓인 정지선·횡단보도는 뺀다
    tidyJunctions() {
      const jg = new Grid(40); for (const i of this.junctions) { const n = this.nodes[i]; jg.add(n.x, n.z, n.x, n.z, n); }
      const inside = q => { for (const n of jg.near(q.x, q.z, 20)) if (Math.hypot(n.x - q.x, n.z - q.z) < n.R * 0.9 && Math.abs((n.h || 0) - (q.y || 0)) < 1.5) return true; return false; };
      this.zebras = this.zebras.filter((q, i, a) => !inside(q) && !a.slice(Math.max(0, i - 40), i).some(o => Math.hypot(o.x - q.x, o.z - q.z) < 4));
      this.stops = this.stops.filter(q => !inside(q)); this.sgrid = new Grid(80);
      for (const q of this.stops) this.sgrid.add(q.x, q.z, q.x, q.z, q);
    }
    // 교차점에서 길을 따라 dist 만큼 나간 지점
    walk(from, e, dist) {
      const N = this.nodes; let u = from, left = dist;
      for (let k = 0; k < 40; k++) {
        const v = e.to, dx = N[v].x - N[u].x, dz = N[v].z - N[u].z, L = Math.hypot(dx, dz) || 1;
        if (left <= L) { const t = left / L; return { x: N[u].x + dx * t, z: N[u].z + dz * t, ux: dx / L, uz: dz / L, s: e.s, y: (N[u].h || 0) + ((N[v].h || 0) - (N[u].h || 0)) * t, fwd: e.s.a === u }; }
        left -= L;
        const next = N[v].e.filter(q => q.to !== u);
        if (!next.length) return null;
        let best = null, bd = -2; for (const q of next) { const ex = N[q.to].x - N[v].x, ez = N[q.to].z - N[v].z, d = (ex * dx + ez * dz) / ((Math.hypot(ex, ez) || 1) * L); if (d > bd) { bd = d; best = q; } }
        if (bd < 0.7) return null; u = v; e = best;
      }
      return null;
    }
    // 'g' 초록, 'y' 노랑, 'r' 빨강
    light(stop, shift) {
      const t = (this.time + (shift || 0) + 36 + stop.ctl.offset + (stop.group ? 18 : 0)) % 36;
      return t < 14 ? 'g' : t < 17 ? 'y' : 'r';
    }
    // 앞에 있는 정지선까지 거리 (차로 안, 같은 방향)
    stopAhead(x, z, h, y, range) {
      const fx = Math.sin(h), fz = -Math.cos(h); let best = null;
      for (const p of this.sgrid.near(x, z, range)) {
        if (fx * p.dx + fz * p.dz < 0.8 || Math.abs(p.y - (y || 0)) > 1.5) continue;
        const ex = p.x - x, ez = p.z - z, d = ex * p.dx + ez * p.dz, side = ex * -p.dz + ez * p.dx; // side>0 : 선 중심이 내 오른쪽
        if (d < -0.5 || d > range || side > 1.5 || side < -(p.one ? p.w / 2 + 1 : p.w / 2 + 1) || (p.one && Math.abs(side) > p.w / 2 + 1)) continue;
        if (!best || d < best.d) best = { d, p };
      }
      return best;
    }
    // ── 고가·다리: 다른 길이나 철길 위를 지나는 곳만 실제로 띄운다 (하천 다리는 낮게)
    // 1) 길이 서로 만나지 않고 엇갈리는 곳을 찾아 위·아래를 정하고, 그 둘레 도로를 잘게 나눈다
    liftRoads(map) {
      const raw = [], grid = new Grid(100);
      const level = r => r.flag & 1 ? 1 + (r.flag >> 2) : r.flag & 2 ? -1 : 0;
      for (const r of this.roads) {
        r.length = 0;
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const s = { r, i, ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], low: [], high: [], span: false };
          r.length += Math.hypot(s.bx - s.ax, s.bz - s.az); raw.push(s); grid.add(s.ax, s.az, s.bx, s.bz, s);
        }
      }
      const cross = (s, o) => {
        const rx = s.bx - s.ax, rz = s.bz - s.az, qx = o.bx - o.ax, qz = o.bz - o.az, den = rx * qz - rz * qx; if (!den) return -1;
        const t = ((o.ax - s.ax) * qz - (o.az - s.az) * qx) / den, u = ((o.ax - s.ax) * rz - (o.az - s.az) * rx) / den;
        return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999 ? t : -1;
      };
      const near = s => grid.near((s.ax + s.bx) / 2, (s.az + s.bz) / 2, Math.hypot(s.bx - s.ax, s.bz - s.az) / 2 + 1);
      const spots = [];
      for (const s of raw) {
        const ls = level(s.r); if (!ls) continue;
        for (const o of near(s)) {
          if (o.r === s.r) continue; const t = cross(s, o); if (t < 0) continue;
          const lo = level(o.r), u = cross(o, s);
          if (ls > 0 && lo < ls) { s.span = true; if (lo <= 0) o.low.push(u); spots.push([s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t]); }
          // 짧은 지하차도 위를 지나는 보통 길은 위로 올린다 (산 터널은 그대로)
          else if (ls < 0 && lo === 0 && s.r.length < 150) { o.high.push(u); s.low.push(t); spots.push([s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t]); }
        }
      }
      // 철길 위를 지나는 다리
      for (const [k, p] of map.lines) {
        if (!k) continue;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const o = { ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3] };
          for (const s of near(o)) if (s.r.flag & 1) { const t = cross(s, o); if (t >= 0) { s.span = true; spots.push([s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t]); } }
        }
      }
      const zone = new Grid(100); for (const q of spots) zone.add(q[0] - 260, q[1] - 260, q[0] + 260, q[1] + 260, q);
      const byRoad = new Map(); for (const s of raw) { let a = byRoad.get(s.r); if (!a) byRoad.set(s.r, a = []); a.push(s); }
      for (const r of this.roads) {
        const p = [r.p[0], r.p[1]], mark = [];
        for (const s of byRoad.get(r) || []) {
          const L = Math.hypot(s.bx - s.ax, s.bz - s.az), mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
          const fine = (r.flag & 1) || s.low.length || s.high.length || [...zone.near(mx, mz, 1)].some(q => segDist(q[0], q[1], s.ax, s.az, s.bx, s.bz).d < 220);
          const n = fine ? Math.max(1, Math.ceil(L / 10)) : 1;
          for (let k = 1; k <= n; k++) {
            const at = t => t >= (k - 1) / n && t < k / n;
            mark.push({ low: s.low.some(at), high: s.high.some(at), span: s.span });
            p.push(k === n ? s.bx : s.ax + (s.bx - s.ax) * k / n, k === n ? s.bz : s.az + (s.bz - s.az) * k / n);
          }
        }
        r.p = p; r.mark = mark;
      }
    }
    // 2) 다리는 정해진 높이, 이어지는 길은 7% 경사로 오르내리고, 밑을 지나는 길은 바닥을 지킨다
    setHeights() {
      const N = this.nodes, SLOPE = 0.07, H = 6.5, fixed = new Float32Array(N.length), under = [];
      const seg = this.segs, parent = new Map(), find = i => { while (parent.get(i) !== undefined && parent.get(i) !== i) i = parent.get(i); return i; };
      // 이어진 다리 조각 묶기
      for (const s of seg) if (s.r.flag & 1) { for (const n of [s.a, s.b]) if (!parent.has(n)) parent.set(n, n); const x = find(s.a), y = find(s.b); if (x !== y) parent.set(x, y); }
      const lifted = new Set(); for (const s of seg) if ((s.r.flag & 1) && s.mark.span) lifted.add(find(s.a));
      for (const s of seg) {
        if ((s.r.flag & 1) && lifted.has(find(s.a))) { const h = H * (1 + (s.r.flag >> 2)) - (s.r.flag >> 2) * 0.5; for (const n of [s.a, s.b]) fixed[n] = Math.max(fixed[n], h); }
        if (s.mark.high) for (const n of [s.a, s.b]) fixed[n] = Math.max(fixed[n], H);
        if (s.mark.low) under.push(s.a, s.b);
      }
      const spread = (start, init, step, better) => {
        const v = new Float32Array(N.length).fill(init), q = [];
        for (const [n, h] of start) { v[n] = h; q.push(n); }
        while (q.length) { const u = q.pop(); for (const e of N[u].e) { const h = v[u] + step * e.len; if (better(h, v[e.to])) { v[e.to] = h; q.push(e.to); } } }
        return v;
      };
      const starts = []; fixed.forEach((h, n) => { if (h) starts.push([n, h]); });
      const up = spread(starts, 0, -SLOPE, (h, old) => h > old + 0.01);
      const cap = spread(under.map(n => [n, 0]), 1e4, SLOPE, (h, old) => h < old - 0.01 && h < 40);
      N.forEach((n, i) => { n.h = fixed[i] ? fixed[i] : Math.max(0, Math.min(up[i], cap[i])); });
      // 입체교차가 얽힌 곳의 급경사는 양 끝을 서로 당겨 완만하게
      const steep = this.segs.filter(s => Math.abs(N[s.a].h - N[s.b].h) > 0.1);
      for (let k = 0; k < 60; k++) for (const s of steep) {
        const a = N[s.a], b = N[s.b], d = a.h - b.h, extra = Math.abs(d) - 0.13 * Math.max(4, s.len);
        if (extra > 0) { const q = Math.sign(d) * extra / 2; a.h -= q; b.h += q; }
      }
      for (const s of this.segs) { s.ha = N[s.a].h; s.hb = N[s.b].h; }
    }
    heightAt(seg, x, z) { return seg.ha + (seg.hb - seg.ha) * segDist(x, z, seg.ax, seg.az, seg.bx, seg.bz).t; }
    // 몸체 하나를 부딪히는 벽으로 등록
    solid(p) {
      let cx = 0, cz = 0; for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
      const o = { cx: cx / (p.length / 2), cz: cz / (p.length / 2), p };
      for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; this.bgrid.add(p[i], p[i + 1], p[j], p[j + 1], { ax: p[i], az: p[i + 1], bx: p[j], bz: p[j + 1], b: o }); }
    }
    insideBuilding(x, z) {
      if (OKJ.blocks.concat(OKJ.low).some(b => inPoly(b.p, x, z))) return true;
      for (const e of this.bgrid.near(x, z, 40)) if (e.b && e.b.p && inPoly(e.b.p, x, z)) return true;
      return false;
    }
    // 주변 새 단지: 실제 경계 안에, 긴 변 방향으로 맞춰 동을 늘어놓는다 (동 위치는 추정)
    fillAround() {
      let made = 0;
      for (const [name, type, count, poly] of OKJ.around) {
        const tower = type === 'tower', w = tower ? 15 : 11, d = tower ? 6 : 5;
        let ang = 0, long = 0;
        for (let i = 0; i < poly.length; i += 2) { const j = (i + 2) % poly.length, dx = poly[j] - poly[i], dz = poly[j + 1] - poly[i + 1], L = Math.hypot(dx, dz); if (L > long) { long = L; ang = Math.atan2(dz, dx); } }
        if (tower) ang = Math.PI / 6; // 25단지와 같은 향
        const c = Math.cos(ang), s = Math.sin(ang), mx = poly[0], mz = poly[1], all = [];
        // 촘촘한 격자에서 들어가는 자리를 모두 찾고, 서로 가장 멀리 떨어지게 고른다
        for (let u = -320; u <= 320; u += 6) for (let v = -320; v <= 320; v += 6) {
          const x = mx + u * c - v * s, z = mz + u * s + v * c;
          const p = [].concat(...[[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]));
          const m = [].concat(...[[-w - 5, -d - 5], [w + 5, -d - 5], [w + 5, d + 5], [-w - 5, d + 5]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]));
          let ok = true; for (let i = 0; i < 8; i += 2) if (!inPoly(poly, m[i], m[i + 1])) { ok = false; break; }
          if (ok && !this.onRoad(m)) all.push({ x, z, u, v, p });
        }
        const got = [];
        for (let gap = tower ? 52 : 34; gap >= 20 && got.length < count; gap -= 4) {
          for (const q of all) {
            if (got.length >= count) break;
            if (got.every(o => Math.abs(o.u - q.u) >= 2 * w + 7 || Math.abs(o.v - q.v) >= Math.max(2 * d + 8, gap * (tower ? 0.9 : 0.6)))) got.push(q);
          }
        }
        for (const q of got) {
          const r = rand(q.x, q.z, 31);
          const levels = tower ? 20 + Math.floor(r * 8) : type === 'villa4' ? 4 : 3;
          const o = { kind: tower ? 1 : 5, levels, p: q.p, cx: q.x, cz: q.z, guess: true, complex: name };
          this.buildings.push(o); this.solid(q.p); made++;
        }
      }
      return made;
    }
    onRoad(p) {
      const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, ax = p[i], az = p[i + 1], bx = p[j], bz = p[j + 1];
        for (const s of this.grid.near((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + 2)) {
          if (s.r.flag & 2) continue;
          if (side(ax, az, bx, bz, s.ax, s.az) * side(ax, az, bx, bz, s.bx, s.bz) < 0 && side(s.ax, s.az, s.bx, s.bz, ax, az) * side(s.ax, s.az, s.bx, s.bz, bx, bz) < 0) return true;
          if (s.r.c === 8) continue; // 마당 안 진입로는 가로지를 때만
          const reach = s.r.w / 2 - 0.8;
          if (segDist(ax, az, s.ax, s.az, s.bx, s.bz).d < reach || segDist((ax + bx) / 2, (az + bz) / 2, s.ax, s.az, s.bx, s.bz).d < reach) return true;
        }
      }
      return false;
    }
    // 도로에서 clear 이상 떨어진 빈 자리를 가까운 순서로
    freeSpots(x, z, count, clear, gap, maxR) {
      const out = [];
      for (let r = 0; r <= maxR && out.length < count; r += 6) {
        const n = Math.max(1, Math.round(r));
        for (let i = 0; i < n && out.length < count; i++) {
          const a = i / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          const s = this.nearest(px, pz, clear + 20);
          if (s && s.d - s.seg.r.w / 2 < clear - 4) continue;
          if (out.some(o => Math.hypot(o[0] - px, o[1] - pz) < gap)) continue;
          out.push([px, pz]);
        }
      }
      return out.length ? out : [[x, z]];
    }
    nearest(x, z, r, filter) {
      let best = null;
      for (const s of this.grid.near(x, z, r)) {
        if (filter && !filter(s)) continue;
        const h = segDist(x, z, s.ax, s.az, s.bx, s.bz);
        if (h.d <= r && (!best || h.d < best.d)) best = { d: h.d, x: h.x, z: h.z, t: h.t, seg: s };
      }
      return best;
    }
    mainSeg(x, z) {
      for (const r of [60, 150, 400, 1000, 2500, 6000]) {
        const h = this.nearest(x, z, r, s => this.comp[s.a] === this.main && !s.r.flag && s.r.c > 1 && s.r.c < 9);
        if (h) return h;
      }
      return null;
    }
    // 지금 달리는 도로: 겹칠 때는 차 방향과 맞는 쪽
    roadAt(x, z, h, y) {
      let best = null, bs = 1e9;
      for (const s of this.grid.near(x, z, 30)) {
        const q = segDist(x, z, s.ax, s.az, s.bx, s.bz); if (q.d > 30) continue;
        const dir = Math.atan2(s.bx - s.ax, -(s.bz - s.az));
        let diff = Math.abs(wrap(dir - h)); if (diff > Math.PI / 2) diff = Math.PI - diff;
        const sy = s.ha + (s.hb - s.ha) * q.t, gap = y === undefined ? 0 : Math.abs(sy - y); if (gap > 2.6) continue;
        const score = Math.max(0, q.d - s.r.w / 2) * 3 + q.d * 0.3 + diff * 4 + gap * 3;
        if (score < bs) { bs = score; best = { d: q.d, x: q.x, z: q.z, y: sy, seg: s, dir, diff, on: q.d <= s.r.w / 2 + 1 }; }
      }
      return best;
    }
    route(x, z, tx, tz) {
      const a = this.mainSeg(x, z), b = this.mainSeg(tx, tz); if (!a || !b) return null;
      return this.astar(a, b, true) || this.astar(a, b, false);
    }
    astar(a, b, oneway) {
      const N = this.nodes, G = new Float64Array(N.length).fill(Infinity), from = new Int32Array(N.length).fill(-1);
      const heap = [];
      const push = (f, u) => { heap.push([f, u]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      const goal = N[b.seg.a], hf = u => Math.hypot(N[u].x - goal.x, N[u].z - goal.z) / 28;
      for (const u of [a.seg.a, a.seg.b]) { G[u] = Math.hypot(N[u].x - a.x, N[u].z - a.z) / 12; push(G[u] + hf(u), u); }
      let end = -1;
      while (heap.length) {
        const [f, u] = pop();
        if (u === b.seg.a || u === b.seg.b) { end = u; break; }
        if (f > G[u] + hf(u) + 1e-6) continue;
        for (const e of N[u].e) {
          if (oneway && e.wrong) continue;
          const v = G[u] + e.cost + (e.wrong ? e.cost * 3 : 0);
          if (v < G[e.to]) { G[e.to] = v; from[e.to] = u; push(v + hf(e.to), e.to); }
        }
      }
      if (end < 0) return null;
      const pts = [[b.x, b.z]], hs = [this.heightAt(b.seg, b.x, b.z)];
      for (let u = end; u >= 0; u = from[u]) { pts.push([N[u].x, N[u].z]); hs.push(N[u].h); }
      pts.push([a.x, a.z]); hs.push(this.heightAt(a.seg, a.x, a.z)); pts.reverse(); hs.reverse();
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      // 각 구간에서 달릴 차로의 오른쪽 거리
      const lane = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const n = this.nearest((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2, 3);
        lane.push(n ? this.laneOffset(n.seg.r, 0) : 0);
      }
      lane.push(lane[lane.length - 1] || 0);
      return { pts, hs, lane, cum, len: cum[cum.length - 1], i: 0 };
    }
    // 경로 위 진행 상황
    progress(rt, x, z) {
      let bd = 1e9, bi = rt.i, bt = 0;
      const lo = Math.max(0, rt.i - 5), hi = Math.min(rt.pts.length - 1, rt.i + 40);
      for (let i = lo; i < hi; i++) { const q = segDist(x, z, ...rt.pts[i], ...rt.pts[i + 1]); if (q.d < bd) { bd = q.d; bi = i; bt = q.t; } }
      rt.i = bi;
      const done = rt.cum[bi] + (rt.cum[bi + 1] - rt.cum[bi] || 0) * bt;
      return { off: bd, done, left: rt.len - done };
    }
    pointAt(rt, d) {
      let i = rt.i; while (i < rt.pts.length - 2 && rt.cum[i + 1] < d) i++;
      const a = rt.pts[i], b = rt.pts[i + 1] || a, L = rt.cum[i + 1] - rt.cum[i] || 1, t = clamp((d - rt.cum[i]) / L, 0, 1);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    // 경로의 오른쪽 차로 위 점
    lanePoint(rt, d) {
      let i = rt.i; while (i < rt.pts.length - 2 && rt.cum[i + 1] < d) i++;
      const p = this.pointAt(rt, d), a = this.pointAt(rt, d - 6), b = this.pointAt(rt, d + 6), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, o = rt.lane ? rt.lane[i] || 0 : 0;
      return [p[0] - dz / L * o, p[1] + dx / L * o];
    }
    // 다음 갈림길 안내
    nextTurn(rt, done) {
      for (let i = rt.i + 1; i < rt.pts.length - 1 && rt.cum[i] - done < 600; i++) {
        if (rt.cum[i] - done < 3) continue;
        const dir = (a, b) => Math.atan2(b[0] - a[0], -(b[1] - a[1]));
        const at = d => { let j = 0; while (j < rt.pts.length - 2 && rt.cum[j + 1] < d) j++; const a = rt.pts[j], b = rt.pts[j + 1], t = clamp((d - rt.cum[j]) / (rt.cum[j + 1] - rt.cum[j] || 1), 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
        const c = rt.cum[i], turn = wrap(dir(at(c), at(c + 18)) - dir(at(c - 18), at(c)));
        if (Math.abs(turn) > 0.75) return { dist: c - done, side: turn > 0 ? 1 : -1 };
      }
      return null;
    }
    // 회전 도우미: 파란 선이 꺾이는 곳에서 그쪽으로 핸들을 밀면, 속도를 낮추고 선을 따라 돌려 준다
    turnAid(car, rt, done, inp, dt) {
      if (car.gear < 0 || car.v < 0.3) return 0;
      const at = d => { d = clamp(d, 0, rt.len); let j = Math.max(0, rt.i - 12); while (j < rt.pts.length - 2 && rt.cum[j + 1] < d) j++; const a = rt.pts[j], b = rt.pts[j + 1] || a, t = clamp((d - rt.cum[j]) / (rt.cum[j + 1] - rt.cum[j] || 1), 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
      const head = (d0, d1) => { const a = at(d0), b = at(d1); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); };
      const bend = wrap(head(done + 20, done + 26) - head(done - 12, done - 6));
      if (Math.abs(bend) < 0.6) return 0;
      const side = Math.sign(bend); if (inp.steer * side < 0.15) return 0;
      inp.steer = this.pilot(car, rt, done).steer;
      if (car.v > 5) car.v = Math.max(5, car.v - 6 * dt);
      return side;
    }
    spawn(placeId) {
      const q = this.places.find(p => p.id === placeId), h = q.gate;
      const s = h.seg; let dir = Math.atan2(s.bx - s.ax, -(s.bz - s.az)); if (s.r.one === -1) dir += Math.PI;
      else if (!s.r.one && Math.sin(dir) * (q.x - h.x) - Math.cos(dir) * (q.z - h.z) < 0) dir += Math.PI;
      const off = this.laneOffset(s.r, 0);
      return { x: h.x + Math.cos(dir) * off, z: h.z + Math.sin(dir) * off, y: this.heightAt(s, h.x, h.z), pitch: 0, h: wrap(dir), v: 0, steer: 0, gear: 1, hit: 0 };
    }
    // 정한 길가에서 경로 방향을 보고 출발
    spawnAt(q, rt) {
      const g2 = q.gate, a = this.pointAt(Object.assign({}, rt, { i: 0 }), 14), s = g2.seg;
      let h = Math.atan2(s.bx - s.ax, -(s.bz - s.az));
      if (Math.sin(h) * (a[0] - g2.x) - Math.cos(h) * (a[1] - g2.z) < 0) h += Math.PI;
      const off = this.laneOffset(s.r, 0);
      return { x: g2.x + Math.cos(h) * off, z: g2.z + Math.sin(h) * off, y: this.heightAt(s, g2.x, g2.z), pitch: 0, h: wrap(h), v: 0, steer: 0, gear: 1, hit: 0 };
    }
    // 자동운전 입력 (sim.js 봇과 같은 방식)
    pilot(car, rt, done) {
      const look = 6 + Math.abs(car.v) * 0.7, a = this.lanePoint(rt, done + look), far = this.lanePoint(rt, done + look * 2.5);
      const err = wrap(Math.atan2(a[0] - car.x, -(a[1] - car.z)) - car.h);
      const err2 = wrap(Math.atan2(far[0] - car.x, -(far[1] - car.z)) - car.h);
      const road = this.roadAt(car.x, car.z, car.h, car.y), top = Math.min(17, road ? road.seg.r.limit / 3.6 : 17);
      let want = clamp(17 - Math.max(Math.abs(err), Math.abs(err2)) * 18, 3.5, Math.max(5, top));
      const st = this.stopAhead(car.x, car.z, car.h, car.y, 55);
      if (st) { const l = this.light(st.p); if (l === 'r' || (l === 'y' && st.d > car.v * 1.2)) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 3.2 * (st.d - 2.5)))); }
      if (this.traffic) { const gap = this.traffic.gapAhead(car.x, car.z, car.h, car.y, null); if (gap < 40) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 3 * (gap - 7)))); }
      return { steer: clamp(err * 2.8, -1, 1), gas: car.v < want ? 1 : 0, brake: car.v > want + 1.2 || (want < 0.5 && car.v > 0.1) ? clamp((car.v - want) / 4 + 0.15, 0.15, 1) : 0 };
    }
    step(car, inp, dt) {
      this.time += dt; const px0 = car.x, pz0 = car.z; car.ran = false;
      const target = clamp(inp.steer, -1, 1), rate = inp.analog ? 7 : Math.abs(target) > Math.abs(car.steer) ? 2.6 : 6; // 핸들은 손을 바로 따라간다
      car.steer += clamp(target - car.steer, -rate * dt, rate * dt);
      const av = Math.abs(car.v);
      if (inp.gas) car.v += car.gear * (car.gear > 0 ? 4.6 * (car.pow || 1) * Math.max(0, 1 - av / 42) : 2) * inp.gas * dt;
      if (inp.brake) { const d = 9.5 * inp.brake * dt; car.v = Math.abs(car.v) <= d ? 0 : car.v - Math.sign(car.v) * d; }
      const drag = (inp.gas ? 0.08 : 0.55) + 0.0006 * car.v * car.v;
      car.v = Math.abs(car.v) <= drag * dt ? (inp.gas ? car.v : 0) : car.v - Math.sign(car.v) * drag * dt;
      if (car.v < -6) car.v = -6;
      const road = this.roadAt(car.x, car.z, car.h, car.y);
      const off = !road || !road.on;
      if (off && Math.abs(car.v) > 7) car.v -= Math.sign(car.v) * (4 + Math.abs(car.v) * 0.5) * dt;
      const delta = car.steer * 0.62 / (1 + Math.pow(car.v / 17, 2));
      let yaw = car.v / 2.7 * Math.tan(delta);
      const maxYaw = 7.5 / Math.max(4, Math.abs(car.v));
      car.h += clamp(yaw, -maxYaw, maxYaw) * dt;
      // 운전 도우미: 핸들을 놓으면 오른쪽 차선을 따라간다 (갈림길은 직접)
      if (inp.assist && Math.abs(target) < 0.05 && car.v > 1.5 && road && road.d < road.seg.r.w) {
        let dir = road.dir; if (Math.abs(wrap(dir - car.h)) > Math.PI / 2) dir += Math.PI;
        const diff = wrap(dir - car.h);
        if (Math.abs(diff) < 0.55) {
          const lat = (car.x - road.x) * Math.cos(dir) + (car.z - road.z) * Math.sin(dir);
          // 지금 가장 가까운 차로를 따라간다
          const r = road.seg.r, count = r.one ? r.lanes : Math.max(1, Math.floor(r.lanes / 2));
          let lane = this.laneOffset(r, 0); for (let k = 1; k < count; k++) { const o = this.laneOffset(r, k); if (Math.abs(o - lat) < Math.abs(lane - lat)) lane = o; }
          const corr = clamp(Math.atan((lane - lat) / 14), -0.25, 0.25);
          car.h += clamp(diff + corr, -0.5, 0.5) * Math.min(1, car.v / 9) * 2.2 * dt;
        }
      }
      car.h = wrap(car.h);
      car.x += Math.sin(car.h) * car.v * dt; car.z -= Math.cos(car.h) * car.v * dt;
      car.hit = 0;
      // 신호 위반: 빨간불에 정지선을 넘음
      for (const p of this.sgrid.near(car.x, car.z, 20)) {
        const before = (px0 - p.x) * p.dx + (pz0 - p.z) * p.dz, after = (car.x - p.x) * p.dx + (car.z - p.z) * p.dz;
        if (before >= 0 || after < 0 || car.v < 2 || Math.sin(car.h) * p.dx - Math.cos(car.h) * p.dz < 0.75 || Math.abs(p.y - car.y) > 1.5) continue;
        const side = (car.x - p.x) * -p.dz + (car.z - p.z) * p.dx;
        if ((p.one ? Math.abs(side) < p.w / 2 : side > -0.3 && side < p.w / 2 + 0.5) && this.light(p) === 'r' && this.light(p, -0.8) === 'r') car.ran = true;
      }
      if (this.traffic) this.traffic.bump(car);
      if (car.y > 1.2) this.rail(car);
      const now = this.roadAt(car.x, car.z, car.h, car.y);
      if (car.y < 3 && (!now || now.d > now.seg.r.w / 2 + 2.4)) this.collide(car);
      // 높이는 지금 밟은 길을 따라간다
      const ty = now && now.d <= now.seg.r.w / 2 + 2.4 ? now.y : 0, move = clamp(ty - car.y, -(2 + Math.abs(car.v) * 0.2) * dt, (2 + Math.abs(car.v) * 0.2) * dt);
      car.y += move;
      let pitch = 0;
      if (now && car.y > 0.05) { const s = now.seg, along = ((s.bx - s.ax) * Math.sin(car.h) - (s.bz - s.az) * Math.cos(car.h)) / s.len; pitch = Math.atan((s.hb - s.ha) / s.len) * along; }
      car.pitch += (pitch - car.pitch) * Math.min(1, dt * 8);
      return now;
    }
    // 높은 길에서는 난간 밖으로 못 나간다
    rail(car) {
      let best = null, over = 1e9;
      for (const s of this.grid.near(car.x, car.z, 30)) {
        const q = segDist(car.x, car.z, s.ax, s.az, s.bx, s.bz); if (Math.abs(s.ha + (s.hb - s.ha) * q.t - car.y) > 2.2) continue;
        const e = q.d - Math.max(1.2, s.r.w / 2 - 0.9); if (e < over) { over = e; best = q; }
      }
      if (!best || over <= 0 || over > 8) return;
      const k = over / best.d; car.x += (best.x - car.x) * k; car.z += (best.z - car.z) * k;
      if (over > 0.15) car.hit = Math.max(car.hit, Math.abs(car.v) * 0.4);
      car.v *= 0.985;
    }
    collide(car) {
      for (const o of [1.4, -1.4]) {
        const px = car.x + Math.sin(car.h) * o, pz = car.z - Math.cos(car.h) * o;
        for (const e of this.bgrid.near(px, pz, 3)) {
          const q = segDist(px, pz, e.ax, e.az, e.bx, e.bz);
          if (q.d < 1.15 && q.d > 0.001) {
            const k = (1.15 - q.d) / q.d;
            car.x += (px - q.x) * k; car.z += (pz - q.z) * k;
            car.hit = Math.max(car.hit, Math.abs(car.v));
            car.v *= 0.6;
          }
        }
      }
    }
  }
  const api = { World, inPoly, segDist, wrap, clamp, rand, WIDTH, LIMIT };
  if (typeof module !== 'undefined') module.exports = api; else g.Engine = api;
})(this);
