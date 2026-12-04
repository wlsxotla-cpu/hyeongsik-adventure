// 소리: 엔진음·도착 알림·부딪힘 (WebAudio 합성)
(function (g) {
  let ac, osc, osc2, gain, filt, on = localStorage.getItem('yjd.snd') !== '0';
  function start() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 220;
    gain = ac.createGain(); gain.gain.value = 0; filt.connect(gain); gain.connect(ac.destination);
    osc = ac.createOscillator(); osc.type = 'sawtooth'; osc2 = ac.createOscillator(); osc2.type = 'triangle';
    osc.connect(filt); osc2.connect(filt); osc.start(); osc2.start();
  }
  function engine(v, gas, active) {
    if (!ac) return;
    const s = Math.abs(v), gear = Math.min(4, Math.floor(s / 8)), rpm = 38 + (s - gear * 8) * 4.2 + gear * 6 + gas * 8, t = ac.currentTime;
    osc.frequency.setTargetAtTime(rpm, t, 0.08); osc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    filt.frequency.setTargetAtTime(160 + s * 9 + gas * 130, t, 0.1);
    gain.gain.setTargetAtTime(on && active ? 0.035 + gas * 0.025 : 0, t, 0.12);
  }
  function tone(f, at, len, vol, type) {
    if (!ac || !on) return;
    const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at;
    o.type = type || 'sine'; o.frequency.value = f; a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(a); a.connect(ac.destination); o.start(t); o.stop(t + len);
  }
  g.Sound = {
    start, engine,
    arrive() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.5, 0.12, 'triangle')); },
    bump() { tone(70, 0, 0.25, 0.2, 'square'); },
    tap() { tone(660, 0, 0.08, 0.06); },
    ring() { [880, 1175, 880, 1175].forEach((f, i) => tone(f, i * 0.16, 0.14, 0.07, 'sine')); },
    coin() { [988, 1319].forEach((f, i) => tone(f, i * 0.09, 0.25, 0.09, 'triangle')); },
    toggle() { on = !on; localStorage.setItem('yjd.snd', on ? '1' : '0'); return on; },
    get on() { return on; },
  };
})(this);
