// 검증: 모든 랜드마크 길찾기 + 봇이 실제 물리로 끝까지 운전
const { World, wrap, clamp } = require('./engine.js');
const t0 = Date.now();
const W = new World(require('./map.js'), require('./places.js'));
console.log('load', Date.now() - t0, 'ms', 'nodes', W.nodes.length, 'main', (W.mainCount / W.nodes.length * 100).toFixed(1) + '%', 'buildings', W.buildings.length);
const start = W.places.find(p => p.id === 'okj25');
console.log('25단지 동', new Set(require('./okj.js').blocks.map(b => b.dong)).size, '주변 단지 동', W.complex, '추정 아파트', W.guessed, '길에 걸쳐 뺀 건물', W.blocked);

function drive(from, to) {
  const car = W.spawn(from.id), goal = to.gate;
  let rt = W.route(car.x, car.z, to.x, to.z);
  if (!rt) return { fail: 'noroute' };
  const len = rt.len;
  { const a = W.pointAt(rt, 15); car.h = Math.atan2(a[0] - car.x, -(a[1] - car.z)); }
  let t = 0, hits = 0, stuck = 0, reroute = 0, last = 0;
  const dt = 1 / 30;
  while (t < 2400) {
    const pr = W.progress(rt, car.x, car.z);
    if (Math.hypot(car.x - goal.x, car.z - goal.z) < 25) return { ok: 1, len, t, hits };
    if (pr.off > 45) { rt = W.route(car.x, car.z, to.x, to.z); reroute++; if (reroute > 20) return { fail: 'lost', x: car.x, z: car.z, left: pr.left, len }; continue; }
    if (car.gear < 0) { stuck -= dt; if (stuck <= 0) { car.gear = 1; car.v = 0; } }
    const inp = W.pilot(car, rt, pr.done);
    if (car.gear < 0) { inp.steer = -inp.steer; inp.gas = 1; inp.brake = 0; }
    W.step(car, inp, dt);
    if (car.hit > 3) hits++;
    t += dt;
    if (t - last > 6) { if (car.moved !== undefined && Math.abs(pr.done - car.moved) < 4 && car.gear > 0) { car.gear = -1; car.v = 0; stuck = 2; } car.moved = pr.done; last = t; }
  }
  return { fail: 'timeout', x: car.x, z: car.z };
}
let ok = 0, n = 0;
for (const p of W.places) {
  if (p.id === 'okj25') continue; n++;
  const r = drive(start, p);
  if (r.ok) ok++;
  const gateOff = Math.hypot(p.x - p.gate.x, p.z - p.gate.z);
  console.log(p.name, r.ok ? `도착 ${(r.len / 1000).toFixed(1)}km ${(r.t / 60).toFixed(1)}분 충돌${r.hits}` : 'FAIL ' + JSON.stringify(r), `도로까지 ${gateOff.toFixed(0)}m`);
}
console.log(`봇 도착 ${ok}/${n}`);
process.exit(ok === n ? 0 : 1);
