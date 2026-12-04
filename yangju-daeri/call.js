// 대리 콜 규칙 (화면 없음, node sim-call.js 로 검증). 손님·가게 이름과 요금은 모두 지어낸 게임 값.
(function (g) {
  const E = typeof require !== 'undefined' ? require('./engine.js') : g.Engine;
  const { wrap, clamp } = E;
  const SHIFT = 480; // 21:00 ~ 05:00 (게임 분)
  const RATE = 0.5;  // 운전 1초 = 0.5분
  const LEVELS = [
    { name: '신입 기사', need: 0, min: 900, max: 2600 },
    { name: '일반 기사', need: 3, min: 1200, max: 3800 },
    { name: '베테랑 기사', need: 10, min: 1500, max: 6000 },
    { name: '양주의 전설', need: 25, min: 2000, max: 9000 },
  ];
  const ITEMS = [
    { id: 'kick', name: '🛴 접이식 전동킥보드', price: 60000, desc: '손님에게 가는 시간이 절반' },
    { id: 'box', name: '📹 단속 알리미', price: 50000, desc: '과속카메라를 미리 알려줌' },
    { id: 'suit', name: '👔 단정한 유니폼', price: 90000, desc: '팁 +25%' },
    { id: 'lesson', name: '🎓 방어운전 연수', price: 130000, desc: '승차감 감점 25% 감소' },
    { id: 'vip', name: '💎 프리미엄 기사 등록', price: 220000, desc: '고급차 콜 (요금 1.5배)', lv: 2 },
  ];
  const TYPES = {
    normal: { name: '보통 손님', k: 1, fare: 1, pace: 10, ontime: 0.08, say: '천천히 부탁드려요.' },
    quiet: { name: '조용한 손님', k: 1, fare: 1, pace: 9, ontime: 0.08, tip: 1.3, say: '…도착하면 말씀해 주세요.' },
    rush: { name: '급한 손님', k: 0.85, fare: 1.15, pace: 12.5, ontime: 0.3, say: '막차 같은 사정이 있어요, 서둘러 주세요!' },
    sick: { name: '멀미하는 손님', k: 1.7, fare: 1.2, pace: 8, ontime: 0.05, say: '속이 좀 안 좋아요… 살살요.' },
    drunk: { name: '많이 취한 손님', k: 1.3, fare: 1.1, pace: 9, ontime: 0.05, say: '기사님~ 우리 집 알죠? 하하.' },
  };
  const CARS = [
    { key: 'sedan', name: '중형 세단', color: '#d8dde4', sx: 1, sy: 1, pow: 1, fare: 1 },
    { key: 'compact', name: '경차', color: '#d9a441', sx: 0.86, sy: 1.04, pow: 0.82, fare: 1 },
    { key: 'suv', name: 'SUV', color: '#4a6a8a', sx: 1.06, sy: 1.22, pow: 0.95, fare: 1.05 },
    { key: 'old', name: '오래된 승용차', color: '#8a9078', sx: 0.98, sy: 1, pow: 0.8, fare: 0.95 },
    { key: 'lux', name: '대형 고급 세단', color: '#23262e', sx: 1.08, sy: 0.98, pow: 1.15, fare: 1.5, vip: true },
  ];
  const PEOPLE = ['김 과장님', '박 사장님', '이 선생님', '최 실장님', '정 대리님', '한 팀장님', '윤 반장님', '서 원장님', '강 연구원님', '오 여사님'];
  const VENUES = ['양주국밥', '옥정치킨', '별빛호프', '덕정분식', '호수곱창', '감악갈비', '달빛노래방', '새벽해장국', '송추면옥', '천보포차'];
  // 콜이 나오는 동네 [장소 id, 비중]
  const TOWNS = [['okj25', 5], ['deokjeong', 5], ['deokgye', 4], ['lake', 3], ['cityhall', 3], ['yangju', 4], ['byeol', 1], ['lamp', 1], ['songchu', 1], ['jang', 1]];

  const newJob = () => ({ money: 0, calls: 0, stars: 0, day: 1, clock: 0, today: 0, todayN: 0, items: [] });
  const level = job => { let i = 0; while (i + 1 < LEVELS.length && job.calls >= LEVELS[i + 1].need) i++; return i; };
  const rating = job => job.calls ? job.stars / job.calls : 0;
  const clockText = m => { const t = (21 * 60 + Math.floor(m)) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const won = v => (v < 0 ? '-' : '') + Math.abs(Math.round(v)).toLocaleString('ko-KR') + '원';
  const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
  function weighted(list, rnd) { let s = list.reduce((a, b) => a + b[1], 0) * rnd(); for (const x of list) { s -= x[1]; if (s <= 0) return x[0]; } return list[0][0]; }

  // 동네 안의 길가 한 점
  function spot(W, place, radius, rnd) {
    const list = [...W.grid.near(place.x, place.z, radius)].filter(s => s.r.c >= 4 && s.r.c <= 7 && !s.r.flag && s.len > 4 && W.comp[s.a] === W.main && s.ha < 0.2 && s.hb < 0.2);
    for (let n = 0; n < 30 && list.length; n++) {
      const s = pick(list, rnd), x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2;
      let homes = 0; for (const e of W.bgrid.near(x, z, 60)) if (e.b && (e.b.kind === 1 || e.b.kind === 3 || e.b.kind === 5)) { homes++; break; }
      if (homes || n > 22) return { x, z, gate: { d: 0, x, z, t: 0.5, seg: s }, road: s.r.name };
    }
    return null;
  }

  function makeOffers(W, job, car, rnd) {
    rnd = rnd || Math.random;
    const lv = level(job), L = LEVELS[lv], byId = id => W.places.find(p => p.id === id), offers = [];
    const towns = TOWNS.map(([id, w]) => { const p = byId(id), d = Math.hypot(p.x - car.x, p.z - car.z); return [p, w * (d < 2500 ? 4 : d < 6000 ? 1 : 0.12)]; });
    for (let n = 0; n < 60 && offers.length < 3; n++) {
      const from = weighted(towns, rnd), a = spot(W, from, 650, rnd); if (!a) continue;
      const far = lv >= 3 && rnd() < 0.18;
      const to = far ? byId('koteri') : weighted(TOWNS.map(([id, w]) => { const p = byId(id), d = Math.hypot(p.x - from.x, p.z - from.z); return [p, d < L.max * 0.8 ? w : 0.02]; }), rnd);
      const b = far ? { x: to.gate.x, z: to.gate.z, gate: to.gate, road: '' } : spot(W, to, 800, rnd); if (!b) continue;
      const rt = W.route(a.x, a.z, b.x, b.z); if (!rt || rt.len < L.min || rt.len > (far ? 20000 : L.max)) continue;
      const vip = job.items.includes('vip') && rnd() < 0.3;
      const type = lv === 0 && !offers.length ? 'normal' : weighted([['normal', 4], ['quiet', 2], ['rush', 2], ['sick', lv ? 2 : 0.5], ['drunk', 2]], rnd);
      const model = vip ? CARS[4] : pick(CARS.slice(0, 4), rnd), T = TYPES[type];
      const night = job.clock >= 180 ? 1.2 : 1;
      const fare = Math.round((13000 + rt.len / 1000 * 3000) * T.fare * model.fare * night / 500) * 500;
      const straight = Math.hypot(a.x - car.x, a.z - car.z), walk = Math.max(2, Math.round(straight * 1.3 / (job.items.includes('kick') ? 420 : 210)));
      const venue = pick(VENUES, rnd);
      offers.push({
        who: pick(PEOPLE, rnd), type, car: model, fare, len: rt.len, walk, night: night > 1,
        from: Object.assign(a, { id: 'pickup', emoji: '🙋', area: from.area, name: `${from.area} ${venue} 앞` }),
        to: Object.assign(b, { id: 'drop', emoji: '🏁', area: to.area, name: far ? to.name : `${to.area} ${b.road ? b.road + ' ' : ''}${pick(['아파트 앞', '빌라 앞', '편의점 앞', '정류장 앞'], rnd)}` }),
        expect: Math.round(rt.len / T.pace + 30 + rt.len / 40), // 신호 대기 여유
      });
    }
    return offers;
  }

  // 손님을 태우고 달리는 동안
  class Ride {
    constructor(W, job, offer) {
      this.o = offer; this.T = TYPES[offer.type]; this.items = job.items.slice();
      this.comfort = 100; this.t = 0; this.fine = 0; this.auto = false; this.hits = 0;
      this.k = this.T.k * (this.items.includes('lesson') ? 0.75 : 1);
      this.prevH = null; this.over = 0; this.brake = 0; this.lat = 0; this.cool = 0; this.talk = 0; this.seen = new Set(); this.warned = new Set();
      this.cams = W.map.cams;
    }
    lose(v) { this.comfort = Math.max(0, this.comfort - v * this.k); }
    tick(car, inp, road, dt) {
      const out = [], v = Math.abs(car.v), kmh = v * 3.6, on = road && road.on, limit = on ? road.seg.r.limit : 50;
      this.t += dt; this.cool -= dt; this.talk -= dt;
      const say = (text, force) => { if (force || this.talk <= 0) { this.talk = 7; out.push(text); } };
      if (car.hit > 3 && this.cool <= 0) { this.cool = 1.5; this.hits++; this.lose(14); say('💥 "어이쿠! 내 차!"', true); }
      this.over = on && kmh > limit + 15 ? this.over + dt : 0;
      if (this.over > 2) { this.lose((this.o.type === 'rush' ? 0.5 : 1.6) * dt); say('🗣 "속도가 좀 빠른데요…"'); }
      this.brake = inp.brake && v > 9 ? this.brake + dt : 0;
      if (this.brake > 0.7) { this.lose(5 * dt); say('🗣 "브레이크 살살이요!"'); }
      const yaw = this.prevH === null ? 0 : wrap(car.h - this.prevH) / Math.max(dt, 0.001); this.prevH = car.h;
      const lat = Math.abs(yaw) * v; this.lat = lat > 5.5 ? this.lat + dt : 0;
      if (this.lat > 0.35) { this.lose(Math.min(3, lat - 5.5) * 1.6 * dt); say('🗣 "몸이 막 쏠려요!"'); }
      if (!on && v > 4) { this.lose(1.8 * dt); say('🗣 "기사님, 길이 아닌데요?"'); }
      if (car.ran) { this.lose(8); this.fine += 70000; out.push('🚦 신호위반! 과태료 70,000원'); }
      for (let i = 0; i < this.cams.length; i++) {
        const d = Math.hypot(this.cams[i][0] - car.x, this.cams[i][1] - car.z);
        if (this.items.includes('box') && d < 220 && d > 60 && !this.warned.has(i)) { this.warned.add(i); out.push('📹 앞에 과속카메라'); }
        if (d < 16 && kmh > limit + 10 && !this.seen.has(i)) { this.seen.add(i); this.fine += 40000; out.push('📸 과속 단속! 과태료 40,000원'); }
      }
      if (this.talk <= -25) say(this.comfort > 80 ? '😌 "운전 편안하게 하시네요."' : this.comfort > 50 ? '😐 "음… 조금만 부드럽게요."' : '😣 "저 좀 힘들어요…"');
      return out;
    }
    settle(job) {
      let stars = this.comfort >= 90 ? 5 : this.comfort >= 75 ? 4 : this.comfort >= 55 ? 3 : this.comfort >= 35 ? 2 : 1;
      if (this.auto) stars = Math.min(stars, 3);
      const onTime = this.t <= this.o.expect;
      const fare = this.comfort <= 0 ? this.o.fare / 2 : this.o.fare, fee = Math.round(fare * 0.2);
      let tip = 0;
      if (!this.auto && stars >= 3) tip = fare * ([0, 0, 0, 0.03, 0.1, 0.2][stars] + (onTime ? this.T.ontime : 0)) * (this.T.tip || 1) * (this.items.includes('suit') ? 1.25 : 1);
      tip = Math.round(tip / 100) * 100;
      const net = fare - fee + tip - this.fine;
      job.money = Math.max(0, job.money + net); job.today += net; job.calls++; job.todayN++; job.stars += stars;
      return { stars, onTime, fare, fee, tip, fine: this.fine, net, comfort: Math.round(this.comfort), time: this.t, over: job.clock >= SHIFT };
    }
  }
  const nextDay = job => { job.day++; job.clock = 0; job.today = 0; job.todayN = 0; };
  function buy(job, id) { const it = ITEMS.find(i => i.id === id); if (!it || job.items.includes(id) || job.money < it.price || (it.lv && level(job) < it.lv)) return false; job.money -= it.price; job.items.push(id); return true; }

  const api = { SHIFT, RATE, LEVELS, ITEMS, TYPES, CARS, newJob, level, rating, clockText, won, makeOffers, Ride, nextDay, buy, clamp };
  if (typeof module !== 'undefined') module.exports = api; else g.Call = api;
})(this);
