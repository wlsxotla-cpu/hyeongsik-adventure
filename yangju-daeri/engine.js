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
        const [c, n, s, lanes, one, flag, p] = r;
        let w = WIDTH[c];
        if (lanes) w = Math.max(4.5, lanes * 3.2 + 0.6);
        else if (one && c < 5) w = Math.max(6.5, w * 0.65);
        const main = (c === 5 || c === 6) && /로$/.test(map.names[n]);
        if (main) w = Math.max(w, 8.5);
        return { c, main, name: map.names[n], limit: s || (main ? 50 : LIMIT[c]), real: !!s, lanes, one, flag, w, p };
      });
      this.segs = []; this.grid = new Grid(100);
      this.nodes = []; const ids = new Map();
      const node = (x, z) => { const k = x + ',' + z; let i = ids.get(k); if (i === undefined) { i = this.nodes.length; ids.set(k, i); this.nodes.push({ x, z, e: [] }); } return i; };
      for (const r of this.roads) {
        const p = r.p;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const a = node(p[i], p[i + 1]), b = node(p[i + 2], p[i + 3]);
          const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (!len) continue;
          const s = { ax: p[i], az: p[i + 1], bx: p[i + 2], bz: p[i + 3], r, a, b, len };
          this.segs.push(s); this.grid.add(s.ax, s.az, s.bx, s.bz, s);
          const cost = len / (r.limit / 3.6) * (r.c === 8 ? 2.2 : 1);
          this.nodes[a].e.push({ to: b, len, cost, wrong: r.one === -1 });
          this.nodes[b].e.push({ to: a, len, cost, wrong: r.one === 1 });
        }
      }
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
    roadAt(x, z, h) {
      let best = null, bs = 1e9;
      for (const s of this.grid.near(x, z, 30)) {
        const q = segDist(x, z, s.ax, s.az, s.bx, s.bz); if (q.d > 30) continue;
        const dir = Math.atan2(s.bx - s.ax, -(s.bz - s.az));
        let diff = Math.abs(wrap(dir - h)); if (diff > Math.PI / 2) diff = Math.PI - diff;
        const score = Math.max(0, q.d - s.r.w / 2) * 3 + q.d * 0.3 + diff * 4;
        if (score < bs) { bs = score; best = { d: q.d, x: q.x, z: q.z, seg: s, dir, diff, on: q.d <= s.r.w / 2 + 1 }; }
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
      const pts = [[b.x, b.z]];
      for (let u = end; u >= 0; u = from[u]) pts.push([N[u].x, N[u].z]);
      pts.push([a.x, a.z]); pts.reverse();
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return { pts, cum, len: cum[cum.length - 1], i: 0 };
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
    spawn(placeId) {
      const q = this.places.find(p => p.id === placeId), h = q.gate;
      const s = h.seg; let dir = Math.atan2(s.bx - s.ax, -(s.bz - s.az)); if (s.r.one === -1) dir += Math.PI;
      else if (!s.r.one && Math.sin(dir) * (q.x - h.x) - Math.cos(dir) * (q.z - h.z) < 0) dir += Math.PI;
      const off = s.r.one ? 0 : s.r.w * 0.25;
      return { x: h.x + Math.cos(dir) * off, z: h.z + Math.sin(dir) * off, h: wrap(dir), v: 0, steer: 0, gear: 1, hit: 0 };
    }
    // 자동운전 입력 (sim.js 봇과 같은 방식)
    pilot(car, rt, done) {
      const look = 6 + Math.abs(car.v) * 0.7, a = this.pointAt(rt, done + look), far = this.pointAt(rt, done + look * 2.5);
      const err = wrap(Math.atan2(a[0] - car.x, -(a[1] - car.z)) - car.h);
      const err2 = wrap(Math.atan2(far[0] - car.x, -(far[1] - car.z)) - car.h);
      const road = this.roadAt(car.x, car.z, car.h), top = Math.min(17, road ? road.seg.r.limit / 3.6 : 17);
      const want = clamp(17 - Math.max(Math.abs(err), Math.abs(err2)) * 18, 3.5, Math.max(5, top));
      return { steer: clamp(err * 2.8, -1, 1), gas: car.v < want ? 1 : 0, brake: car.v > want + 1.5 ? 1 : 0 };
    }
    step(car, inp, dt) {
      const target = clamp(inp.steer, -1, 1), rate = Math.abs(target) > Math.abs(car.steer) ? 2.6 : 6;
      car.steer += clamp(target - car.steer, -rate * dt, rate * dt);
      const av = Math.abs(car.v);
      if (inp.gas) car.v += car.gear * (car.gear > 0 ? 4.6 * Math.max(0, 1 - av / 42) : 2) * inp.gas * dt;
      if (inp.brake) { const d = 9.5 * inp.brake * dt; car.v = Math.abs(car.v) <= d ? 0 : car.v - Math.sign(car.v) * d; }
      const drag = (inp.gas ? 0.08 : 0.55) + 0.0006 * car.v * car.v;
      car.v = Math.abs(car.v) <= drag * dt ? (inp.gas ? car.v : 0) : car.v - Math.sign(car.v) * drag * dt;
      if (car.v < -6) car.v = -6;
      const road = this.roadAt(car.x, car.z, car.h);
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
          const lane = road.seg.r.one ? 0 : road.seg.r.w * 0.25;
          const lat = (car.x - road.x) * Math.cos(dir) + (car.z - road.z) * Math.sin(dir);
          const corr = clamp(Math.atan((lane - lat) / 14), -0.25, 0.25);
          car.h += clamp(diff + corr, -0.5, 0.5) * Math.min(1, car.v / 9) * 2.2 * dt;
        }
      }
      car.h = wrap(car.h);
      car.x += Math.sin(car.h) * car.v * dt; car.z -= Math.cos(car.h) * car.v * dt;
      car.hit = 0;
      const now = this.roadAt(car.x, car.z, car.h);
      if (!now || now.d > now.seg.r.w / 2 + 2.4) this.collide(car);
      return now;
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
