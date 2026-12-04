// 콜 규칙 검사: node sim-call.js — 봇이 여러 밤을 일하면서 콜·요금·별점을 확인
const { World } = require('./engine.js'), C = require('./call.js'), { Traffic } = require('./traffic.js');
const W = new World(require('./map.js'), require('./places.js'));
let tseed = 11; const traffic = new Traffic(W, () => (tseed = (tseed * 16807) % 2147483647) / 2147483647); traffic.max = 18;
let reds = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function drive(job, o, style) {
  const rt = W.route(o.from.x, o.from.z, o.to.x, o.to.z), car = W.spawnAt(o.from, rt), ride = new C.Ride(W, job, o);
  car.pow = o.car.pow; traffic.clear(); traffic.fill(car);
  for (let t = 0; t < 2400; t += 1 / 30) {
    rt.i = rt.i || 0; const pr = W.progress(rt, car.x, car.z);
    let inp = W.pilot(car, rt, pr.done);
    if (style === 'wild') inp = { steer: inp.steer, gas: 1, brake: car.v > 24 ? 1 : 0 };
    const left = Math.hypot(car.x - o.to.gate.x, car.z - o.to.gate.z);
    if (left < 28) inp = { steer: inp.steer, gas: 0, brake: 1 };
    traffic.update(car, 1 / 30);
    const road = W.step(car, inp, 1 / 30); if (car.ran) reds++; ride.tick(car, inp, road, 1 / 30); job.clock += C.RATE / 30;
    if (left < 36 && Math.abs(car.v) < 1.5) return Object.assign(ride.settle(job), { ok: true, car });
  }
  return { ok: false, left: Math.hypot(car.x - o.to.gate.x, car.z - o.to.gate.z), car };
}
for (const style of ['calm', 'wild']) {
  const job = C.newJob(); let car = W.spawn('okj25'), fail = 0, res = [], days = 0, empty = 0;
  seed = 7;
  while (job.calls < (style === 'calm' ? 32 : 8) && fail < 4) {
    job.clock += 0;
    const offers = C.makeOffers(W, job, car, rnd);
    if (!offers.length) { empty++; fail++; continue; }
    if (offers.length < 3) empty++;
    const o = offers[Math.floor(rnd() * offers.length)]; job.clock += o.walk;
    const r = drive(job, o, style);
    if (!r.ok) { fail++; console.log('  못 도착', o.from.name, '>', o.to.name, Math.round(r.left)); car = r.car; continue; }
    res.push(Object.assign(r, { len: o.len, fare0: o.fare, type: o.type })); car = r.car;
    if (r.over) { days++; C.nextDay(job); }
    for (const it of C.ITEMS) C.buy(job, it.id);
  }
  const avg = k => (res.reduce((a, b) => a + b[k], 0) / res.length);
  console.log(style, '콜', res.length, '실패', fail, '부족한 목록', empty, '| 평균 거리', (avg('len') / 1000).toFixed(1), 'km, 시간', Math.round(avg('time')), '초, 승차감', Math.round(avg('comfort')), '별', avg('stars').toFixed(1), '순수익', Math.round(avg('net')), '| 정시', res.filter(r => r.onTime).length, '| 영업일', days + 1, '돈', job.money, '장비', job.items.join(','), '레벨', C.level(job), '신호위반', reds); reds = 0;
}
