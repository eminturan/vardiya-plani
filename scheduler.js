// Vardiya dağıtım algoritması — tarayıcıda ve Node testinde ortak kullanılır.
(function (root) {
  const LEAVE = 'IZ', TRAVEL = 'YOL';

  function daysIn(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  function isWeekend(ym, d) { const [y, m] = ym.split('-').map(Number); const w = new Date(y, m - 1, d).getDay(); return w === 0 || w === 6; }
  function weekendDays(ym) { const r = []; for (let d = 1; d <= daysIn(ym); d++) if (isWeekend(ym, d)) r.push(d); return r; }
  // Ayın dışına taşan günü (0, -1, 32…) doğru ay ve güne çevirir
  function norm(ym, d) {
    const [y, m] = ym.split('-').map(Number), t = new Date(y, m - 1, d);
    return { ym: t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'), d: t.getDate() };
  }
  function stored(data, p, ym, d) { const t = norm(ym, d); return ((data.schedules[t.ym] || {})[p.id] || {})[t.d]; }
  // İki izin gününün arasında kalan hafta sonu (ör. cuma ve pazartesi izinli) kendiliğinden izin sayılır
  function leaveBridge(data, p, ym, d) {
    if (!isWeekend(ym, d)) return false;
    return [-1, 1].every(step => {
      let x = d + step;
      while (isWeekend(ym, x) && stored(data, p, ym, x) !== LEAVE) x += step;
      return stored(data, p, ym, x) === LEAVE;
    });
  }
  function cell(data, p, ym, d) { return stored(data, p, ym, d) || (leaveBridge(data, p, ym, d) ? LEAVE : undefined); }
  // Kişi bu gün çalışmak istemiyor mu (hafta sonu seçimleri dahil)
  function dayOff(p, ym, d) { const t = norm(ym, d); return ((p.offDays || {})[t.ym] || []).includes(t.d); }
  // d gününü içeren kesintisiz "çalışmak istemiyor" günlerinin sayısı; izinli günler sayılmaz
  function offRun(data, p, ym, d) {
    const is = x => dayOff(p, ym, x) && ![LEAVE, TRAVEL].includes(cell(data, p, ym, x));
    if (!is(d)) return 0;
    let a = d, b = d; while (is(a - 1)) a--; while (is(b + 1)) b++;
    return b - a + 1;
  }
  // d gününden sonraki en fazla maxTravel gün içinde başlayan iznin ilk günü (yoksa 0)
  function leaveAfter(data, p, ym, d) {
    for (let k = 1; k <= data.rules.maxTravel; k++) if (cell(data, p, ym, d + k) === LEAVE) return d + k;
    return 0;
  }
  function travelOk(data, p, ym, d) {
    const start = leaveAfter(data, p, ym, d);
    for (let x = d; x < start; x++) if (cell(data, p, ym, x) !== TRAVEL) return false;
    return start > 0;
  }
  // Eski kayıt: hafta sonları cumartesi–pazar çifti olarak (offWeekends) tutuluyordu
  function migrate(data) {
    for (const p of data.nurses) {
      for (const [ym, keys] of Object.entries(p.offWeekends || {})) {
        const days = keys.flatMap(k => [k, k + 1]).filter(d => d <= daysIn(ym) && isWeekend(ym, d));
        p.offDays = p.offDays || {};
        p.offDays[ym] = [...new Set([...(p.offDays[ym] || []), ...days])];
      }
      delete p.offWeekends;
    }
    // Eski kayıt: ihtiyaç vardiya türü başına tutuluyordu
    for (const s of data.shifts || []) {
      if (s.day === undefined) { s.day = s.hours < 16 || s.hours >= 24; s.night = s.hours >= 16; }
      delete s.weekday; delete s.weekend;
    }
    return data;
  }
  function shiftMap(data) { return Object.fromEntries(data.shifts.map(s => [s.id, s])); }

  // İhtiyaç dönemleri: 8 saat gündüzü, 16 geceyi, 24 ikisini de doldurur (vardiyanın day/night alanları)
  const PERIODS = { day: 'Gündüz', night: 'Gece' };
  function needOf(data, ym, d, k) { return +data.need[k][isWeekend(ym, d) ? 'weekend' : 'weekday'] || 0; }
  function haveOf(data, ym, d, k) {
    const sh = shiftMap(data), s = data.schedules[ym] || {};
    return data.nurses.filter(p => sh[(s[p.id] || {})[d]]?.[k]).length;
  }

  // Kişinin bir vardiya türüyle ilişkisi: 'yes' çalışır, 'soft' yalnız gerekirse yazılır, 'no' yazılmaz
  function shiftPref(p, id) { return (p.noShifts || []).includes(id) ? 'no' : (p.softShifts || []).includes(id) ? 'soft' : 'yes'; }

  // d gününden önce kesintisiz çalışılan gün sayısı
  function streak(cells, d, sh) { let c = 0; while (sh[cells[d - 1 - c]]) c++; return c; }
  // Kişinin ay hücrelerine komşu ayların bitişik günlerini ekler (0, -1… ve ay sonu + 1…), kurallar ay geçişinde de işlesin
  function withEdges(data, p, ym, cells) {
    const n = daysIn(ym), out = { ...cells };
    for (let k = 1; k <= Math.max(1, data.rules.maxConsecutive); k++) { out[1 - k] = cell(data, p, ym, 1 - k); out[n + k] = cell(data, p, ym, n + k); }
    return out;
  }

  // d günündeki vardiya komşu günlerle birlikte kurallara uyuyor mu
  function fits(cells, d, sh, rules) {
    const prev = sh[cells[d - 1]], next = sh[cells[d + 1]];
    if (prev && prev.hours >= rules.restAfter) return false;            // uzun nöbetin ertesi günü dinlenme
    if (next && sh[cells[d]].hours >= rules.restAfter) return false;
    let after = 0; while (sh[cells[d + 1 + after]]) after++;
    return streak(cells, d, sh) + 1 + after <= rules.maxConsecutive;    // art arda çalışma sınırı
  }

  // İzin ve yol izinleri korunur, diğer tüm hücreler yeniden dağıtılır.
  // Rastgele değişiklikler dener, çizelgeyi iyileştirenleri tutar (benzetimli tavlama). Sıkı kurallar hiç bozulmaz:
  // izin, istenmeyen gün/vardiya, dinlenme, art arda sınırı ve hedef + maxExtra saat tavanı.
  // Kalanı puanlanır: önce boş vardiyalar dolar, sonra herkes hedef saatine ulaşır (gerekirse ihtiyaç fazlası yazılır).
  function generate(data, ym, rnd = Math.random) {
    let best;                                                           // birkaç bağımsız denemenin en iyisi
    for (let k = 0; k < 4; k++) { const r = attempt(data, ym, rnd); if (!best || r.score < best.score) best = r; }
    return best.out;
  }
  function attempt(data, ym, rnd) {
    const n = daysIn(ym), sh = shiftMap(data), rules = data.rules, old = data.schedules[ym] || {};
    const ks = Object.keys(PERIODS), covers = Object.fromEntries(data.shifts.map(s => [s.id, ks.filter(k => s[k])]));
    const need = {}, have = {}, usable = {};                            // gün → dönem → kişi sayısı
    for (let d = 1; d <= n; d++) {
      need[d] = {}; have[d] = {};
      for (const k of ks) { need[d][k] = needOf(data, ym, d, k); have[d][k] = 0; }
      usable[d] = data.shifts.filter(s => s.active !== false && covers[s.id].some(k => need[d][k] > 0)).map(s => s.id);
    }
    const people = data.nurses.map(p => {
      const cells = {}, target = +p.target || 0;
      for (const [d, v] of Object.entries(old[p.id] || {})) if (v === LEAVE || v === TRAVEL) cells[d] = v;
      const days = [];
      for (let d = 1; d <= n; d++) if (!cells[d] && leaveBridge(data, p, ym, d)) cells[d] = LEAVE;
      for (let d = 1; d <= n; d++) {
        const ids = usable[d].filter(id => shiftPref(p, id) !== 'no');
        if (!cells[d] && !dayOff(p, ym, d) && ids.length) days.push({ d, ids });
      }
      return { p, cells: withEdges(data, p, ym, cells), days, soft: new Set(p.softShifts), softs: 0, hours: 0, target, max: target + rules.maxExtra };
    }).filter(q => q.days.length);
    const out = Object.fromEntries(data.nurses.map(p => [p.id, {}]));
    for (const p of data.nurses) for (const [d, v] of Object.entries(old[p.id] || {})) if (v === LEAVE || v === TRAVEL) out[p.id][d] = v;
    if (!people.length) return { out, score: 0 };

    // Eksik karesel: eksikler tek güne yığılmaz, aya yayılır
    const slot = (d, k) => { const m = need[d][k] - have[d][k]; return m > 0 ? 20 * m * m : 2 * m * m; };
    // Hedefin altı en pahalı, sonra hedefi aşmak, sonra "gerekirse" vardiyası: 24'çü 9 nöbet (216) yerine 8 nöbet + 16 (208) alır
    const person = q => (q.hours < q.target ? 1.5 * (q.target - q.hours) : 0.5 * (q.hours - q.target)) + 1.5 * q.softs * q.softs;
    const pick = a => a[Math.floor(rnd() * a.length)];
    const put = (q, d, id) => {
      const cur = q.cells[d];
      if (cur) { for (const k of covers[cur]) have[d][k]--; q.hours -= sh[cur].hours; q.softs -= q.soft.has(cur); delete q.cells[d]; }
      if (id) { q.cells[d] = id; for (const k of covers[id]) have[d][k]++; q.hours += sh[id].hours; q.softs += q.soft.has(id); }
    };
    const cost = (touched, qs) => {
      let c = 0;
      for (const d of touched) for (const k of ks) c += slot(d, k);
      for (const q of qs) c += person(q);
      return c;
    };
    const STEPS = 250000;
    for (let i = 0; i < STEPS; i++) {
      const T = 40 * Math.pow(0.005, i / STEPS);
      const q = pick(people), a = pick(q.days), cur = q.cells[a.d];
      let ch, qs = [q], ds = [a.d];                                     // ch: [kişi, gün, yeni vardiya] listesi
      const kind = rnd();
      if (kind < 0.25) {                                                // kişinin iki gününü birlikte değiştir (ör. 16 + 8 yerine 24)
        const b = pick(q.days), ida = rnd() < 0.5 ? undefined : pick(a.ids), idb = rnd() < 0.5 ? undefined : pick(b.ids);
        if (a === b || (ida === cur && idb === q.cells[b.d])) continue;
        ch = [[q, a.d, ida], [q, b.d, idb]]; ds = [a.d, b.d];
      } else if (!cur || kind < 0.45) {                                         // ekle / çıkar / türünü değiştir
        const id = cur && rnd() < 0.5 ? undefined : pick(a.ids);
        if (id === cur) continue;
        ch = [[q, a.d, id]];
      } else if (kind < 0.7) {                                         // aynı kişinin başka gününe taşı
        const b = pick(q.days);
        if (q.cells[b.d] || !b.ids.includes(cur)) continue;
        ch = [[q, a.d, undefined], [q, b.d, cur]]; ds = [a.d, b.d];
      } else {                                                          // aynı gün başka kişiye devret
        const r = pick(people), b = r.days.find(x => x.d === a.d);
        if (r === q || !b || r.cells[a.d] || !b.ids.includes(cur)) continue;
        ch = [[q, a.d, undefined], [r, a.d, cur]]; qs = [q, r];
      }
      const undo = ch.map(([x, d]) => [x, d, x.cells[d]]), before = cost(ds, qs);
      ch.forEach(c => put(...c));
      const ok = ch.every(([x, d, id]) => !id || (x.hours <= x.max && fits(x.cells, d, sh, rules)));
      const delta = ok ? cost(ds, qs) - before : Infinity;
      if (delta > 0 && rnd() >= Math.exp(-delta / T)) undo.reverse().forEach(c => put(...c));
    }
    for (const q of people) for (let d = 1; d <= n; d++) if (sh[q.cells[d]]) out[q.p.id][d] = q.cells[d];
    return { out, score: cost(Object.keys(usable), people) };
  }

  // Mevcut çizelgeyi denetler (elle yapılan değişiklikler dahil).
  function check(data, ym) {
    const n = daysIn(ym), sh = shiftMap(data), s = data.schedules[ym] || {};
    const missing = {}, issues = {}, hours = {};
    for (let d = 1; d <= n; d++) {
      for (const k in PERIODS) {
        const m = needOf(data, ym, d, k) - haveOf(data, ym, d, k);
        if (m > 0) (missing[d] = missing[d] || []).push(`${PERIODS[k]}: ${m} eksik`);
      }
    }
    for (const p of data.nurses) {
      const c = withEdges(data, p, ym, s[p.id]); hours[p.id] = 0;
      for (let d = 1; d <= n; d++) {
        if (offRun(data, p, ym, d) > data.rules.maxOff) issues[p.id + '-' + d] = `Art arda ${data.rules.maxOff} günden fazla çalışmama isteği`;
        if (c[d] === TRAVEL && !travelOk(data, p, ym, d)) issues[p.id + '-' + d] = `Yol izni, iznin hemen öncesindeki en fazla ${data.rules.maxTravel} gün olabilir`;
        if (!sh[c[d]]) continue;
        hours[p.id] += sh[c[d]].hours;
        const prev = sh[c[d - 1]];
        if (leaveBridge(data, p, ym, d)) issues[p.id + '-' + d] = 'İki izin arasındaki hafta sonu, izinli sayılır';
        else if (dayOff(p, ym, d)) issues[p.id + '-' + d] = 'Bu gün çalışmak istemiyor';
        else if (shiftPref(p, c[d]) === 'no') issues[p.id + '-' + d] = `${sh[c[d]].name} vardiyasında çalışmıyor`;
        else if (prev && prev.hours >= data.rules.restAfter) issues[p.id + '-' + d] = `${prev.hours} saatlik vardiya sonrası dinlenme yok`;
        else if (streak(c, d, sh) >= data.rules.maxConsecutive) issues[p.id + '-' + d] = `${data.rules.maxConsecutive} günden fazla art arda çalışma`;
      }
    }
    return { missing, issues, hours };
  }

  const api = { LEAVE, TRAVEL, cell, leaveBridge, PERIODS, shiftPref, needOf, haveOf, daysIn, isWeekend, weekendDays, norm, dayOff, offRun, leaveAfter, migrate, generate, check };
  if (typeof module !== 'undefined') module.exports = api; else root.Scheduler = api;
})(this);
