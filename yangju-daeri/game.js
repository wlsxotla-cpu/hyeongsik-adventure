// 화면·조작·지도·도착
(function () {
  const BUILD = 'd';
  const $ = id => document.getElementById(id);
  if (!window.THREE) { $('load').textContent = '3D 부품을 못 받았어요. 인터넷 연결 확인 후 새로고침 해주세요.'; return; }
  const T = THREE, { World, wrap, clamp } = Engine;
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('yjd.' + k)); localStorage.setItem('yjd.' + k, JSON.stringify(v)); } catch (e) { return null; } };

  setTimeout(() => {
    const W = new World(MAP, PLACES);
    const renderer = new T.WebGLRenderer({ canvas: $('gl'), antialias: true, logarithmicDepthBuffer: false, powerPreference: 'high-performance' });
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(62, 2, 0.8, 9000);
    const sc = new Art.Scenery(W, scene), model = Art.carModel(); scene.add(model.group);
    const visited = new Set(store('visited') || ['okj25']);
    let car = W.spawn('okj25'), dest = null, route = null, auto = false, assist = store('assist') !== false;
    let camMode = store('cam') || 0, time = store('time') || 'night', paused = true, trip = { t: 0, d: 0, bump: 0 };
    let camH = car.h, offT = 0, lastBump = 0, odo = 0;
    const saved = store('pos'); if (saved && isFinite(saved.x) && !W.insideBuilding(saved.x, saved.z)) car = Object.assign(car, { x: saved.x, z: saved.z, y: saved.y || 0, h: saved.h });

    // 길 안내 선
    let line = null;
    function drawRoute() {
      if (line) { scene.remove(line); line.geometry.dispose(); line = null; }
      if (!route) return;
      const p = [], n = route.pts.length;
      for (let i = 0; i < n - 1; i++) {
        const [ax, az] = route.pts[i], [bx, bz] = route.pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (!L) continue;
        const nx = -(bz - az) / L * 0.45, nz = (bx - ax) / L * 0.45, y = 0.12 + route.hs[i], v = 0.12 + route.hs[i + 1];
        p.push(ax - nx, y, az - nz, bx - nx, v, bz - nz, bx + nx, v, bz + nz, ax - nx, y, az - nz, bx + nx, v, bz + nz, ax + nx, y, az + nz);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      line = new T.Mesh(g, new T.MeshBasicMaterial({ color: '#3f9bff', transparent: true, opacity: 0.72, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -9 }));
      line.frustumCulled = false; scene.add(line);
    }
    const beacon = new T.Mesh(new T.CylinderGeometry(2, 2, 160, 12, 1, true), new T.MeshBasicMaterial({ color: '#4fb0ff', transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false, fog: false }));
    beacon.visible = false; scene.add(beacon);

    function setDest(q) {
      dest = q; trip = { t: 0, d: 0, bump: 0 };
      route = q ? W.route(car.x, car.z, q.x, q.z) : null; drawRoute();
      beacon.visible = !!q; if (q) beacon.position.set(q.gate.x, 80, q.gate.z);
      store('dest', q ? q.id : null);
      $('goalname').textContent = q ? `${q.emoji} ${q.name}` : '자유 주행 중';
      if (!q) { $('goalsub').textContent = '🗺 지도에서 목적지를 고르세요'; $('turn').textContent = ''; setAuto(false); }
    }
    function teleport(q) {
      car = W.spawn(q.id); camH = car.h; dest = null; setDest(null);
      sc.update(car.x, car.z, 99); visit(q); toast(`${q.emoji} ${q.name} 앞으로 이동했어요`);
    }
    function visit(q) { visited.add(q.id); store('visited', [...visited]); }
    function toRoad() {
      const n = W.nearest(car.x, car.z, 3000, s => W.comp[s.a] === W.main); if (!n) return;
      const s = n.seg; let d = Math.atan2(s.bx - s.ax, -(s.bz - s.az)); if (Math.abs(wrap(d - car.h)) > Math.PI / 2) d += Math.PI;
      car.x = n.x; car.z = n.z; car.y = W.heightAt(s, n.x, n.z); car.h = wrap(d); car.v = 0; camH = car.h;
    }
    let toastT;
    function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }
    function setAuto(v) {
      if (v && !route) { toast('먼저 🗺 지도에서 목적지를 고르세요'); v = false; }
      auto = v; $('bauto').classList.toggle('on', v); if (v) { setGear(1); toast('🤖 자동운전 — 아무 조작이나 하면 꺼져요'); }
    }

    // ───── 화면 크기·회전 ─────
    let VW = 0, VH = 0;
    function layout() {
      const w = innerWidth, h = innerHeight; if (!w || !h) return;
      const portrait = h > w, app = $('app'), st = app.style;
      VW = portrait ? h : w; VH = portrait ? w : h;
      st.width = VW + 'px'; st.height = VH + 'px';
      st.transform = portrait ? `translateX(${w}px) rotate(90deg)` : 'none';
      const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(probe); const cs = getComputedStyle(probe); let t = parseFloat(cs.paddingTop) || 0, r = parseFloat(cs.paddingRight) || 0, b = parseFloat(cs.paddingBottom) || 0, l = parseFloat(cs.paddingLeft) || 0; probe.remove();
      const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      if (standalone && portrait) { t = Math.max(t, 48); b = Math.max(b, 20); }
      if (standalone && !portrait) { l = Math.max(l, 40); r = Math.max(r, 40); }
      st.setProperty('--sl', (portrait ? t : l) + 'px'); st.setProperty('--sr', (portrait ? b : r) + 'px'); st.setProperty('--sb', (portrait ? l : Math.min(b, 16)) + 'px');
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7)); renderer.setSize(VW, VH, false);
      $('gl').style.width = VW + 'px'; $('gl').style.height = VH + 'px';
      camera.aspect = VW / VH; camera.updateProjectionMatrix();
      if ($('maproom').classList.contains('on')) drawBig();
    }
    addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 300)); setTimeout(layout, 400); setTimeout(layout, 1500);

    // ───── 조작 ─────
    const held = { left: 0, right: 0, gas: 0, brake: 0 };
    const pointers = new Map();
    function recompute() { for (const k in held) { held[k] = [...pointers.values()].includes(k) ? 1 : 0; $(k).classList.toggle('down', !!held[k]); } }
    const keyAt = e => { const el = document.elementFromPoint(e.clientX, e.clientY); const b = el && el.closest('button'); return b && b.id in held ? b.id : null; };
    for (const id in held) $(id).addEventListener('pointerdown', e => { e.preventDefault(); Sound.start(); try { e.target.releasePointerCapture(e.pointerId); } catch (_) { } pointers.set(e.pointerId, id); if (auto) setAuto(false); recompute(); });
    addEventListener('pointermove', e => { if (!pointers.has(e.pointerId)) return; const k = keyAt(e), cur = pointers.get(e.pointerId); if (k && k !== cur && (k === 'left' || k === 'right' || k === 'gas' || k === 'brake')) { pointers.set(e.pointerId, k); recompute(); } });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { pointers.delete(e.pointerId); recompute(); });
    addEventListener('blur', () => { pointers.clear(); recompute(); });
    const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ArrowDown: 'brake' };
    addEventListener('keydown', e => { const k = KEYS[e.key]; if (k) { pointers.set('k' + k, k); if (auto) setAuto(false); recompute(); } });
    addEventListener('keyup', e => { const k = KEYS[e.key]; if (k) { pointers.delete('k' + k); recompute(); } });
    document.addEventListener('contextmenu', e => e.preventDefault());

    function setGear(g) { car.gear = g; $('gear').innerHTML = g > 0 ? '<span>D</span>전진' : '<span>R</span>후진'; }
    const tap = (id, fn) => $(id).addEventListener('click', () => { Sound.start(); Sound.tap(); fn(); });
    tap('gear', () => { if (Math.abs(car.v) > 1) return toast('멈춘 다음에 바꿀 수 있어요'); setGear(-car.gear); });
    tap('bauto', () => setAuto(!auto));
    tap('bcam', () => { camMode = (camMode + 1) % 3; store('cam', camMode); toast(['뒤에서 보기', '운전석 보기', '높이서 보기'][camMode]); });
    const TIMES = { night: ['dusk', '🌙', '밤'], dusk: ['day', '🌆', '노을'], day: ['night', '☀️', '낮'] };
    function setTime(t) { time = t; store('time', t); sc.theme(t); for (const [, gr] of sc.chunks) scene.remove(gr); sc.chunks.clear(); sc.update(car.x, car.z, 9); model.beam.visible = t !== 'day'; $('btime').querySelector('span').textContent = TIMES[t][1]; }
    tap('btime', () => { setTime(TIMES[time][0]); toast(TIMES[time][2]); });
    tap('bsnd', () => { $('bsnd').querySelector('span').textContent = Sound.toggle() ? '🔊' : '🔇'; });
    $('bsnd').querySelector('span').textContent = Sound.on ? '🔊' : '🔇';
    const modal = (id, on) => { $(id).classList.toggle('on', on); paused = !!document.querySelector('.modal.on'); if (on) { pointers.clear(); recompute(); } };
    tap('bhelp', () => modal('help', true));
    tap('go', () => { modal('help', false); if (!store('seen')) { store('seen', true); setDest(W.places.find(p => p.id === 'koteri')); toast('파란 선을 따라 연구원까지 가 보세요'); } });
    const assistText = () => $('assist').textContent = '운전 도우미: ' + (assist ? '켬' : '끔');
    tap('assist', () => { assist = !assist; store('assist', assist); assistText(); }); assistText();
    tap('reset', () => { toRoad(); modal('help', false); toast('가까운 길 위로 옮겼어요'); });
    $('build').textContent = ' · 빌드 ' + BUILD;

    // ───── 지도 ─────
    const base = document.createElement('canvas'); let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
    for (const q of W.places) { bx0 = Math.min(bx0, q.x - 1500); bx1 = Math.max(bx1, q.x + 1500); bz0 = Math.min(bz0, q.z - 1500); bz1 = Math.max(bz1, q.z + 1500); }
    const BS = 1400 / (bz1 - bz0); base.width = Math.ceil((bx1 - bx0) * BS); base.height = 1400;
    {
      const x = base.getContext('2d'), P = (a, b) => [(a - bx0) * BS, (b - bz0) * BS];
      x.fillStyle = '#101b30'; x.fillRect(0, 0, base.width, base.height);
      for (const [px, pz, ele] of MAP.peaks) { const [a, b] = P(px, pz), r = ele * 2.4 * BS, gd = x.createRadialGradient(a, b, 0, a, b, r); gd.addColorStop(0, 'rgba(76,128,92,.55)'); gd.addColorStop(1, 'rgba(76,128,92,0)'); x.fillStyle = gd; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
      for (const layer of [[8], [5, 6, 7, 9], [3, 4], [0, 1, 2]]) {
        x.beginPath();
        for (const r of W.roads) if (layer.includes(r.c)) { x.moveTo(...P(r.p[0], r.p[1])); for (let i = 2; i < r.p.length; i += 2) x.lineTo(...P(r.p[i], r.p[i + 1])); }
        const k = layer[0]; x.strokeStyle = k === 8 ? '#2b3a58' : k === 5 ? '#51668c' : k === 3 ? '#a9bbd8' : '#e0b566'; x.lineWidth = k === 8 ? 0.6 : k === 5 ? 1 : k === 3 ? 2 : 2.6; x.stroke();
      }
    }
    let view = null, selected = null;
    function drawBig() {
      const cv = $('big'), box = $('bigwrap'), w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
      if (!w || !h) return;
      cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
      const x = cv.getContext('2d'); x.scale(dpr, dpr);
      // 고른 곳이 가까우면 확대
      let x0 = bx0, x1 = bx1, z0 = bz0, z1 = bz1;
      if (selected) { const mx = (car.x + selected.x) / 2, mz = (car.z + selected.z) / 2, s = Math.max(2600, Math.abs(car.x - selected.x) * 1.35, Math.abs(car.z - selected.z) * 1.35 * w / h); x0 = mx - s / 2; x1 = mx + s / 2; z0 = mz - s / 2 * h / w; z1 = mz + s / 2 * h / w; }
      const k = Math.min(w / (x1 - x0), h / (z1 - z0)), ox = w / 2 - (x0 + x1) / 2 * k, oz = h / 2 - (z0 + z1) / 2 * k;
      const P = (a, b) => [a * k + ox, b * k + oz]; view = P;
      x.fillStyle = '#101b30'; x.fillRect(0, 0, w, h);
      x.drawImage(base, bx0 * k + ox, bz0 * k + oz, (bx1 - bx0) * k, (bz1 - bz0) * k);
      const r = selected ? W.route(car.x, car.z, selected.x, selected.z) : route;
      if (r) { x.beginPath(); r.pts.forEach((p, i) => i ? x.lineTo(...P(...p)) : x.moveTo(...P(...p))); x.strokeStyle = '#3f9bff'; x.lineWidth = 4; x.stroke(); }
      x.textAlign = 'center'; const used = [];
      const order = [...W.places].sort((a, b) => (b === selected || b.id === 'okj25' || b.id === 'koteri') - (a === selected || a.id === 'okj25' || a.id === 'koteri'));
      for (const q of order) {
        const [a, b] = P(q.x, q.z), key = q === selected || q.id === 'okj25' || q.id === 'koteri';
        x.fillStyle = q === selected ? '#3f9bff' : visited.has(q.id) ? '#5fd08f' : '#f4f6fb'; x.beginPath(); x.arc(a, b, key ? 6 : 4, 0, 7); x.fill();
        x.font = `${key ? 'bold ' : ''}12px sans-serif`;
        const tw = x.measureText(q.name).width;
        if (!used.some(u => Math.abs(u[0] - a) < (u[2] + tw) / 2 + 4 && Math.abs(u[1] - b) < 15)) { used.push([a, b, tw]); x.lineWidth = 3; x.strokeStyle = '#0b1226'; x.strokeText(q.name, a, b - 9); x.fillStyle = '#fff'; x.fillText(q.name, a, b - 9); }
      }
      const [a, b] = P(car.x, car.z); x.save(); x.translate(a, b); x.rotate(car.h); x.fillStyle = '#ff5d4d'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -10); x.lineTo(7, 8); x.lineTo(-7, 8); x.closePath(); x.fill(); x.stroke(); x.restore();
    }
    const km = d => d < 1000 ? Math.round(d / 10) * 10 + 'm' : (d / 1000).toFixed(1) + 'km';
    function buildList() {
      const list = $('list'), items = [...W.places].map(q => [q, Math.hypot(q.x - car.x, q.z - car.z)]);
      const pin = ['koteri', 'okj25'];
      items.sort((a, b) => (pin.includes(b[0].id) - pin.includes(a[0].id)) || a[1] - b[1]);
      list.innerHTML = '';
      for (const [q, d] of items) {
        const b = document.createElement('button'); b.dataset.id = q.id;
        b.innerHTML = `<span>${q.emoji} ${q.name}</span><small>${visited.has(q.id) ? '📍' : ''}${km(d)}</small>`;
        b.onclick = () => select(q); list.appendChild(b);
      }
      list.scrollTop = 0;
    }
    function select(q) {
      selected = q;
      for (const b of $('list').children) b.classList.toggle('sel', b.dataset.id === q.id);
      const r = W.route(car.x, car.z, q.x, q.z);
      $('info').innerHTML = `<b>${q.emoji} ${q.name}</b> · ${q.area}<br>${q.desc}${q.approx ? ' <span style="color:#ffd77a">(위치 대략)</span>' : ''}<br>도로 거리 ${r ? km(r.len) : '-'}<div class="btns"><button class="main" id="mroute">🚗 길 안내</button><button id="mtp">⚡ 바로 이동</button></div>`;
      $('mroute').onclick = () => { setDest(q); closeMap(); };
      $('mtp').onclick = () => { teleport(q); closeMap(); };
      drawBig();
    }
    function openMap() { selected = null; modal('maproom', true); buildList(); $('info').innerHTML = `📍 도장 <b>${visited.size}/${W.places.length}</b><br>장소를 고르면 길과 설명이 나와요`; drawBig(); }
    function closeMap() { modal('maproom', false); }
    tap('bmap', openMap); tap('mapclose', closeMap); $('mini').addEventListener('click', openMap);
    $('big').addEventListener('click', e => {
      const x = e.offsetX, y = e.offsetY; let best = null, bd = 30;
      for (const q of W.places) { const [a, b] = view(q.x, q.z), d = Math.hypot(a - x, b - y); if (d < bd) { bd = d; best = q; } }
      if (best) select(best);
    });

    const mini = $('mini').getContext('2d');
    function drawMini() {
      const s = 236, k = s / 520;
      mini.save(); mini.clearRect(0, 0, s, s); mini.beginPath(); mini.arc(s / 2, s / 2, s / 2, 0, 7); mini.clip();
      mini.fillStyle = 'rgba(14,24,44,.85)'; mini.fillRect(0, 0, s, s);
      mini.translate(s / 2, s * 0.62); mini.rotate(-car.h); mini.scale(k, k); mini.translate(-car.x, -car.z);
      const segs = W.grid.near(car.x, car.z, 420); mini.lineCap = 'round';
      for (const [f, col, wd] of [[c => c >= 5, '#6f83a8', 7], [c => c < 5, '#cdd9ee', 11]]) { mini.beginPath(); for (const q of segs) if (f(q.r.c)) { mini.moveTo(q.ax, q.az); mini.lineTo(q.bx, q.bz); } mini.strokeStyle = col; mini.lineWidth = wd; mini.stroke(); }
      if (route) { mini.beginPath(); route.pts.forEach((p, i) => i ? mini.lineTo(...p) : mini.moveTo(...p)); mini.strokeStyle = '#3f9bff'; mini.lineWidth = 12; mini.stroke(); }
      for (const q of W.places) if (Math.hypot(q.x - car.x, q.z - car.z) < 500) { mini.fillStyle = '#ffd77a'; mini.beginPath(); mini.arc(q.x, q.z, 13, 0, 7); mini.fill(); }
      mini.restore();
      mini.save(); mini.translate(s / 2, s * 0.62); mini.fillStyle = '#ff5d4d'; mini.strokeStyle = '#fff'; mini.lineWidth = 3; mini.beginPath(); mini.moveTo(0, -15); mini.lineTo(11, 12); mini.lineTo(-11, 12); mini.closePath(); mini.fill(); mini.stroke();
      mini.restore();
    }

    // ───── 도착 ─────
    let nextPlace = null;
    function arrive() {
      const q = dest; visit(q); Sound.arrive(); setAuto(false);
      const t = Math.max(1, Math.round(trip.t)), stars = trip.bump === 0 ? 3 : trip.bump < 4 ? 2 : 1;
      $('atitle').textContent = `${q.emoji} ${q.name} 도착!  ${'⭐'.repeat(stars)}`;
      $('adesc').textContent = q.desc;
      $('astat').innerHTML = `🛣 ${km(trip.d)} · ⏱ ${Math.floor(t / 60)}분 ${t % 60}초 · 💥 부딪힘 ${trip.bump}번<br>📍 도장 ${visited.size}/${W.places.length}`;
      const rest = W.places.filter(p => !visited.has(p.id)).sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z));
      nextPlace = rest[0] || W.places.find(p => p.id === 'okj25');
      $('anext').textContent = `다음: ${nextPlace.emoji} ${nextPlace.name}`;
      setDest(null); car.v = 0; modal('arrive', true);
    }
    tap('anext', () => { modal('arrive', false); setDest(nextPlace); });
    tap('amap', () => { $('arrive').classList.remove('on'); openMap(); });
    tap('astay', () => modal('arrive', false));

    // ───── 루프 ─────
    const camPos = new T.Vector3(); let camY = 0, hudT = 0;
    function step(dt) {
      const pr = route ? W.progress(route, car.x, car.z) : null;
      let inp = { steer: held.right - held.left, gas: held.gas, brake: held.brake, assist };
      if (auto && route) { inp = W.pilot(car, route, pr.done); }
      const ox = car.x, oz = car.z;
      const road = W.step(car, inp, dt);
      if (!isFinite(car.x)) { car = W.spawn('okj25'); }
      const moved = Math.hypot(car.x - ox, car.z - oz); trip.d += moved; odo += moved; if (dest) trip.t += dt;
      lastBump -= dt; if (car.hit > 3 && lastBump <= 0) { lastBump = 1.2; trip.bump++; Sound.bump(); toast(auto ? '앗, 부딪혔어요' : '💥 앗! 막히면 D/R 버튼으로 후진'); }
      if (dest && route) {
        offT = pr.off > 45 ? offT + dt : 0;
        if (offT > 2.5) { offT = 0; route = W.route(car.x, car.z, dest.x, dest.z); drawRoute(); toast('길을 다시 찾았어요'); }
        if (Math.hypot(car.x - dest.gate.x, car.z - dest.gate.z) < 25) arrive();
      }
      model.tail.color.set(inp.brake ? '#ff3b30' : '#8c1f1c');
      return { road, inp };
    }
    function hud(road, dt) {
      hudT -= dt; if (hudT > 0) return; hudT = 0.12;
      const sp = Math.round(Math.abs(car.v) * 3.6), r = road && road.on ? road.seg.r : null;
      $('speed').textContent = sp; $('speed').classList.toggle('over', !!r && sp > r.limit + 8);
      $('limit').textContent = r ? r.limit : '-'; $('limit').style.opacity = r ? 1 : 0.4;
      $('road').innerHTML = (r ? (r.name || (r.c === 8 ? '골목길' : '이름 없는 길')) : '길 밖') + `<small>km/h${r && !r.real ? ' · 제한속도 추정' : ''}</small>`;
      if (dest && route) {
        const pr = W.progress(route, car.x, car.z), t = W.nextTurn(route, pr.done);
        $('goalsub').textContent = `남은 거리 ${km(Math.max(0, pr.left))}`;
        $('turn').textContent = t ? `${t.side > 0 ? '↱ 오른쪽' : '↰ 왼쪽'} ${km(Math.max(10, t.dist))}` : '⬆️ 파란 선 따라 직진';
      }
      drawMini();
    }
    function view3d(dt) {
      camH = wrap(camH + wrap(car.h - camH) * Math.min(1, dt * 4));
      model.group.position.set(car.x, car.y, car.z); model.group.rotation.set(car.pitch, -car.h, 0, 'YXZ');
      camY += (car.y - camY) * Math.min(1, dt * 6);
      model.group.visible = camMode !== 1;
      if (camMode === 1) {
        const f = [Math.sin(car.h), -Math.cos(car.h)];
        camera.position.set(car.x + f[0] * 0.5 + Math.cos(car.h) * -0.35, car.y + 1.5, car.z + f[1] * 0.5 + Math.sin(car.h) * -0.35);
        camera.lookAt(camera.position.x + f[0] * 20, car.y + 1.2 + Math.tan(car.pitch) * 20, camera.position.z + f[1] * 20);
      } else {
        const back = camMode === 2 ? 26 : 9, up = camMode === 2 ? 30 : 4.2, f = [Math.sin(camH), -Math.cos(camH)];
        camPos.set(car.x - f[0] * back, camY + up, car.z - f[1] * back);
        camera.position.copy(camPos); camera.lookAt(car.x + f[0] * 8, camY + (camMode === 2 ? 0 : 1.5), car.z + f[1] * 8);
      }
      for (const l of sc.labels) { const d = camera.position.distanceTo(l.position); l.visible = d < 700 && d > 14; const s = clamp(d / 90, 0.55, 2.6); l.scale.set(14 * s, 4.4 * s, 1); }
      if (sc.wheel) sc.wheel.children.length && (sc.wheel.rotation.z += dt * 0.25);
    }
    let last = performance.now(), saveT = 0, fps = 60;
    function frame(dt) {
      let road = null, gas = 0;
      if (!paused) { const r = step(dt); road = r.road; gas = r.inp.gas || 0; }
      else road = W.roadAt(car.x, car.z, car.h, car.y);
      Sound.engine(car.v, gas, !paused);
      saveT += dt; if (saveT > 3) { saveT = 0; store('pos', { x: Math.round(car.x), z: Math.round(car.z), y: Math.round(car.y * 10) / 10, h: car.h }); }
      hud(road, dt);
      if ($('maproom').classList.contains('on')) return;
      sc.update(car.x, car.z, 1); view3d(dt); renderer.render(scene, camera);
    }
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      try { if (VW !== Math.max(innerWidth, innerHeight)) layout(); frame(dt); } catch (e) { console.error(e); }
      requestAnimationFrame(loop);
    }
    layout(); setTime(time);
    const d0 = store('dest'); if (d0) setDest(W.places.find(p => p.id === d0));
    sc.update(car.x, car.z, 99); view3d(1); drawMini(); renderer.render(scene, camera);
    $('load').remove(); modal('help', true); if (store('seen')) $('go').textContent = '계속 운전 🚗';
    requestAnimationFrame(loop);
    if (/debug/.test(location.search)) window.__yj = { W, sc, renderer, get car() { return car; }, get dest() { return dest; }, get route() { return route; }, frame, held, run(sec) { for (let i = 0; i < sec * 30 && !paused; i++) step(1 / 30); sc.update(car.x, car.z, 99); view3d(1); hudT = 0; hud(W.roadAt(car.x, car.z, car.h, car.y), 1); renderer.render(scene, camera); } };
  }, 60);
})();
