// 다른 차: 내 차 둘레에만 만들고, 차로를 따라 달리며 신호와 앞차를 지킨다 (화면 없음)
(function (g) {
  const E = typeof require !== 'undefined' ? require('./engine.js') : g.Engine;
  const { clamp, wrap } = E;
  // kind: 길이(m), 폭(m), 속도 비율
  const KINDS = {
    sedan: { len: 4.6, wid: 1.85, pace: 0.95 }, suv: { len: 4.7, wid: 1.95, pace: 0.95 }, compact: { len: 3.6, wid: 1.6, pace: 0.88 },
    taxi: { len: 4.6, wid: 1.85, pace: 1.02 }, truck: { len: 5.2, wid: 1.75, pace: 0.82 }, bus: { len: 10.8, wid: 2.45, pace: 0.78 },
  };
  const MIX = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'compact', 'compact', 'taxi', 'taxi', 'truck', 'bus'];
  const COLORS = ['#e8e9ec', '#e8e9ec', '#2b2d31', '#2b2d31', '#9aa0a8', '#9aa0a8', '#2f4a78', '#7d2f31', '#4d6b5a'];

  class Traffic {
    constructor(world, rnd) { this.W = world; this.cars = []; this.rnd = rnd || Math.random; this.max = 22; this.nid = 0; world.traffic = this; }
    clear() { this.cars.length = 0; }
    usable(e) { const r = e.s.r; return r.c !== 8 && r.w >= 5.5 && !(r.flag & 2) && !e.wrong; }
    leg(u, e, k) {
      const N = this.W.nodes, a = N[u], b = N[e.to], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 0.01, r = e.s.r;
      const count = r.one ? r.lanes : Math.max(1, Math.floor(r.lanes / 2));
      return { u, v: e.to, e, len, ux: dx / len, uz: dz / len, off: this.W.laneOffset(r, Math.min(k, count - 1)), y0: a.h || 0, y1: b.h || 0 };
    }
    // 다음 갈 길: 직진을 좋아하고, 가끔 꺾는다
    choose(last, k) {
      const N = this.W.nodes, v = last.v, list = []; let sum = 0;
      for (const e of N[v].e) {
        if (e.to === last.u || !this.usable(e)) continue;
        const dx = N[e.to].x - N[v].x, dz = N[e.to].z - N[v].z, d = (dx * last.ux + dz * last.uz) / (Math.hypot(dx, dz) || 1);
        if (d < -0.5) continue;
        const w = (d > 0.85 ? 8 : d > 0.2 ? 1.2 : 0.7) * (e.s.r.c <= 4 ? 2 : e.s.r.c === 7 ? 0.3 : 1);
        list.push([w, e]); sum += w;
      }
      if (!list.length) return null;
      let t = this.rnd() * sum; for (const [w, e] of list) { t -= w; if (t <= 0) return this.leg(v, e, k); }
      return this.leg(v, list[0][1], k);
    }
    extend(c) {
      let ahead = -c.d; for (const l of c.legs) ahead += l.len;
      while (ahead < 70 && !c.end) { const n = this.choose(c.legs[c.legs.length - 1], c.k); if (!n) { c.end = true; break; } c.legs.push(n); ahead += n.len; }
      while (c.legs.length > 1 && c.d - c.legs[0].len > 8) { c.d -= c.legs[0].len; c.legs.shift(); }
    }
    // 길 위 d 지점의 차로 위치
    at(c, d) {
      let i = 0; while (i < c.legs.length - 1 && d > c.legs[i].len) { d -= c.legs[i].len; i++; }
      const l = c.legs[i], a = this.W.nodes[l.u], t = clamp(d / l.len, 0, 1);
      return [a.x + l.ux * d - l.uz * l.off, a.z + l.uz * d + l.ux * l.off, l.y0 + (l.y1 - l.y0) * t];
    }
    place(c) {
      const half = 3.2, p = this.at(c, Math.max(0, c.d - half)), q = this.at(c, c.d + half);
      c.x = (p[0] + q[0]) / 2; c.z = (p[1] + q[1]) / 2; c.y = (p[2] + q[2]) / 2;
      const dx = q[0] - p[0], dz = q[1] - p[1]; if (dx * dx + dz * dz > 0.05) c.h = Math.atan2(dx, -dz);
      c.pitch = Math.atan2(q[2] - p[2], Math.hypot(dx, dz) || 1);
    }
    spawn(me, near) {
      const W = this.W, segs = [];
      for (const s of W.grid.near(me.x, me.z, 260)) if (s.r.c <= 7 && s.r.w >= 5.5 && !(s.r.flag & 2) && s.len > 4 && W.comp[s.a] === W.main) segs.push(s);
      if (!segs.length) return false;
      // 큰 길에 차가 더 많게
      let sum = 0; const wt = segs.map(s => { const v = s.len * (s.r.c <= 4 ? 3 : s.r.main ? 1.5 : 0.35) * (Math.hypot(s.ax - me.x, s.az - me.z) < 140 ? 2.5 : 1); sum += v; return v; });
      let t = this.rnd() * sum, i = 0; while (i < segs.length - 1 && (t -= wt[i]) > 0) i++;
      const s = segs[i], fwd = s.r.one === 1 ? true : s.r.one === -1 ? false : this.rnd() < 0.5;
      const u = fwd ? s.a : s.b, e = W.nodes[u].e.find(q => q.s === s); if (!e) return false;
      let kind = MIX[Math.floor(this.rnd() * MIX.length)]; if ((kind === 'bus' || kind === 'truck') && s.r.w < 9) kind = 'sedan';
      const count = s.r.one ? s.r.lanes : Math.max(1, Math.floor(s.r.lanes / 2)), k = kind === 'bus' ? count - 1 : Math.floor(this.rnd() * count);
      const leg = this.leg(u, e, k), c = { id: ++this.nid, kind, K: KINDS[kind], color: kind === 'taxi' ? '#e0922f' : kind === 'bus' ? (this.rnd() < 0.5 ? '#3d8f58' : '#2f5fa8') : COLORS[Math.floor(this.rnd() * COLORS.length)], k, legs: [leg], d: this.rnd() * leg.len, v: 6, h: 0, wait: 0, ghost: 0, brake: false };
      this.extend(c); this.place(c);
      const dist = Math.hypot(c.x - me.x, c.z - me.z);
      if (dist < (near ? 22 : 100) || dist > 260) return false;
      if (this.cars.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 16)) return false;
      this.cars.push(c); return true;
    }
    // 앞쪽 같은 차로에 있는 것까지의 거리(범퍼 사이)와 상대
    gapAhead(x, z, h, y, self, me) {
      const fx = Math.sin(h), fz = -Math.cos(h); let best = 99; this.blocker = null;
      const test = (o, len) => {
        const ex = o.x - x, ez = o.z - z, along = ex * fx + ez * fz; if (along <= 0.5 || along > 55) return;
        const side = Math.abs(ex * -fz + ez * fx); if (side > 1.95 + (along < 12 ? 0.25 : 0) || Math.abs((o.y || 0) - (y || 0)) > 2) return;
        if (self && o.h !== undefined && o !== me && Math.cos(o.h - h) < -0.6 && side > 0.9) return; // 맞은편 차는 비켜 간다
        const gap = along - len / 2 - (self ? self.K.len / 2 : 2.3) + 4.6; if (gap < best) { best = gap; this.blocker = o; }
      };
      for (const o of this.cars) if (o !== self) test(o, o.K.len);
      if (me) test(me, 4.6);
      return best;
    }
    fill(me) { for (let i = 0; i < 400 && this.cars.length < this.max; i++) this.spawn(me, true); }
    update(me, dt) {
      const W = this.W;
      for (let i = this.cars.length - 1; i >= 0; i--) {
        const c = this.cars[i], dist = Math.hypot(c.x - me.x, c.z - me.z);
        if (dist > 300 || (c.end && c.d > c.legs.reduce((a, l) => a + l.len, 0) - 3) || (c.wait > 9 && dist > 25) || c.wait > 25) { this.cars.splice(i, 1); continue; }
        this.extend(c);
        const l = c.legs[0];
        let leg = l, d = c.d; for (const q of c.legs) { leg = q; if (d <= q.len) break; d -= q.len; }
        let want = leg.e.s.r.limit / 3.6 * c.K.pace;
        // 커브
        const a = this.at(c, c.d + 3), b = this.at(c, c.d + 12), p = this.at(c, c.d + 22);
        const bend = Math.abs(wrap(Math.atan2(p[0] - b[0], -(p[1] - b[1])) - Math.atan2(a[0] - c.x, -(a[1] - c.z))));
        want = Math.min(want, Math.max(4.5, 16 - bend * 11));
        // 신호
        let red = false;
        const st = W.stopAhead(c.x, c.z, c.h, c.y, 50);
        if (st) { const light = W.light(st.p), front = st.d - c.K.len / 2; if (light === 'r' || (light === 'y' && front > c.v * 1.1)) { if (front > -1) { want = Math.min(want, Math.sqrt(Math.max(0, 6 * (front - 0.8)))); red = true; } } }
        // 앞차(내 차 포함)
        if (c.ghost > 0) { // 서로 막혔을 때 다른 차는 비켜 가지만 내 차 앞에서는 선다
          c.ghost -= dt; const keep = this.cars; this.cars = []; const gap = this.gapAhead(c.x, c.z, c.h, c.y, c, me); this.cars = keep;
          if (gap < 50) want = Math.min(want, Math.sqrt(Math.max(0, 7 * (gap - 7.2))));
        } else {
          const gap = this.gapAhead(c.x, c.z, c.h, c.y, c, me);
          if (gap < 50) want = Math.min(want, Math.sqrt(Math.max(0, 7 * (gap - 7.2))));
          // 교차로에서 서로 기다리면 한쪽이 먼저 지나간다
          if (!red && this.blocker && this.blocker !== me && ((c.wait > 3.5 && c.id < this.blocker.id) || c.wait > 7)) c.ghost = 2.5;
        }
        const mx = me.x + Math.sin(me.h) * me.v * 0.8, mz = me.z - Math.cos(me.h) * me.v * 0.8, fx = Math.sin(c.h), fz = -Math.cos(c.h);
        const ahead = (mx - c.x) * fx + (mz - c.z) * fz;
        if (ahead > 2 && ahead < 8 + c.v * 1.2 && Math.abs((mx - c.x) * -fz + (mz - c.z) * fx) < 2 && Math.abs((me.y || 0) - c.y) < 2) want = 0;
        c.brake = want < c.v - 0.4 || c.v < 0.3;
        c.v = c.v < want ? Math.min(want, c.v + 2.4 * dt) : Math.max(want, c.v - 8 * dt);
        c.red = red; if (c.v >= 0.4) c.wait = 0; else if (!red) c.wait += dt;
        c.d += c.v * dt; this.place(c);
      }
      // 내 차 앞에서 신호도 아닌데 오래 서 있는 차는 치운다 (교착 방지)
      const gap = this.gapAhead(me.x, me.z, me.h, me.y, null), b = this.blocker;
      this.stuck = Math.abs(me.v) < 0.5 && gap < 9 && b && b.v < 0.3 && !b.red ? (this.stuck || 0) + dt : 0;
      if (this.stuck > 8) { this.cars.splice(this.cars.indexOf(b), 1); this.stuck = 0; }
      if (this.cars.length > this.max) this.cars.pop();
      else if (this.cars.length < this.max) this.spawn(me, false);
    }
    // 내 차와 겹치면 밀어내고 충격을 준다
    bump(me) {
      const pts = (c, len) => { const s = Math.sin(c.h), k = -Math.cos(c.h), o = len / 2 - 0.95, out = [-o, 0, o]; if (len > 7) out.push(-o / 2, o / 2); return out.map(d => [c.x + s * d, c.z + k * d]); };
      for (const c of this.cars) {
        if (Math.abs(c.x - me.x) > 9 || Math.abs(c.z - me.z) > 9 || Math.abs((c.y || 0) - (me.y || 0)) > 2) continue;
        let worst = 0, nx = 0, nz = 0;
        for (const p of pts(me, 4.6)) for (const q of pts(c, c.K.len)) {
          const d = Math.hypot(p[0] - q[0], p[1] - q[1]), over = (1.85 + c.K.wid) / 2 - 0.05 - d;
          if (over > worst && d > 0.01) { worst = over; nx = (p[0] - q[0]) / d; nz = (p[1] - q[1]) / d; }
        }
        if (!worst) continue;
        const vx = Math.sin(me.h) * me.v - Math.sin(c.h) * c.v, vz = -Math.cos(me.h) * me.v + Math.cos(c.h) * c.v, closing = -(vx * nx + vz * nz);
        me.x += nx * worst; me.z += nz * worst;
        if (closing > 0.5) { me.hit = Math.max(me.hit || 0, closing * 1.6); me.v *= 0.55; c.v = 0; c.wait = 0; }
      }
    }
  }
  const api = { Traffic, KINDS };
  if (typeof module !== 'undefined') module.exports = api; else g.Cars = api;
})(this);
