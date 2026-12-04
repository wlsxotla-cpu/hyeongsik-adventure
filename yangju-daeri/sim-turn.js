// 교차로 검사: node sim-turn.js — 꺾이는 곳에서 핸들을 한쪽으로 밀고만 있는 '사람'이 길을 따라가는지
const { World, wrap } = require('./engine.js'), C = require('./call.js');
const W = new World(require('./map.js'), require('./places.js'));
for (const [aid, push] of [[false, 0.5], [false, 1], [true, 0.3], [true, 1]]) {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const job = C.newJob(); let car = W.spawn('okj25'), n = 0, arrived = 0, lost = 0, hits = 0, turns = 0, comfort = 0;
  while (n < 20) {
    const o = C.makeOffers(W, job, car, rnd)[0]; if (!o) break; n++;
    let rt = W.route(o.from.x, o.from.z, o.to.x, o.to.z); car = W.spawnAt(o.from, rt);
    const ride = new C.Ride(W, job, o); let inTurn = false, off = false;
    for (let t = 0; t < 1500; t += 1 / 30) {
      const pr = W.progress(rt, car.x, car.z), left = Math.hypot(car.x - o.to.gate.x, car.z - o.to.gate.z);
      const p = W.pilot(car, rt, pr.done), nt = W.nextTurn(rt, pr.done);
      // 모퉁이 18m 앞부터 방향이 맞을 때까지 한쪽으로 민다. 속도는 스스로 줄이지 않는다
      const turning = (nt && nt.dist < 18) || Math.abs(p.steer) > 0.45;
      let inp = { steer: p.steer, gas: car.v < 9 ? 1 : 0, brake: car.v > 10.5 ? 0.4 : 0 };
      if (turning) { const side = nt && nt.dist < 18 ? nt.side : Math.sign(p.steer); inp.steer = side * push; if (!inTurn) turns++; if (!aid && Math.abs(p.steer) < 0.1) inp.steer = 0; }
      inTurn = turning;
      if (left < 28) inp = { steer: p.steer, gas: 0, brake: 1 };
      else if (aid) W.turnAid(car, rt, pr.done, inp, 1 / 30);
      const road = W.step(car, inp, 1 / 30); ride.tick(car, inp, road, 1 / 30);
      if (car.hit > 3) hits++;
      if (pr.off > 18) { if (!off) lost++; off = true; if (pr.off > 45) rt = W.route(car.x, car.z, o.to.x, o.to.z) || rt; } else if (pr.off < 8) off = false;
      if (left < 36 && Math.abs(car.v) < 1.5) { arrived++; break; }
    }
    comfort += ride.comfort;
  }
  console.log(aid ? '도우미 켬' : '도우미 없음', '미는 정도', push, '| 도착', arrived + '/' + n, '회전', turns, '길 벗어남', lost, '벽 충돌', hits, '평균 승차감', Math.round(comfort / n));
}
