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
  function cell(data, p, ym, d) { const t = norm(ym, d); return ((data.schedules[t.ym] || {})[p.id] || {})[t.d]; }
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
    return data;
  }
  function shiftMap(data) { return Object.fromEntries(data.shifts.map(s => [s.id, s])); }

  // d gününden önce kesintisiz çalışılan gün sayısı
  // shortcut: önceki ayın son günleri hesaba katılmıyor; ay geçişlerinde kural gerekirse eklenir.
  function streak(cells, d, sh) { let c = 0; while (d - 1 - c >= 1 && sh[cells[d - 1 - c]]) c++; return c; }

  function canWork(cells, d, sh, rules) {
    if (cells[d]) return false;                                         // izinli ya da zaten atanmış
    const prev = sh[cells[d - 1]];
    if (prev && prev.hours >= rules.restAfter) return false;            // uzun nöbetin ertesi günü dinlenme
    if (streak(cells, d, sh) >= rules.maxConsecutive) return false;     // art arda çalışma sınırı
    return true;
  }

  // İzin ve yol izinleri korunur, diğer tüm hücreler yeniden dağıtılır.
  function generate(data, ym, rnd = Math.random) {
    const n = daysIn(ym), sh = shiftMap(data), old = data.schedules[ym] || {};
    const out = {}, hours = {};
    for (const p of data.nurses) {
      out[p.id] = {}; hours[p.id] = 0;
      for (const [d, v] of Object.entries(old[p.id] || {})) if (v === LEAVE || v === TRAVEL) out[p.id][d] = v;
    }
    const order = data.shifts.filter(x => x.active !== false).sort((a, b) => b.hours - a.hours);  // uzun vardiyalar önce yerleşir
    const load = p => hours[p.id] / (p.target || 1);
    for (let d = 1; d <= n; d++) {
      const we = isWeekend(ym, d);
      for (const s of order) {
        let need = +(we ? s.weekend : s.weekday) || 0;
        if (!need) continue;
        // yük oranı en düşük olan önce; eşitlikte rastgele
        const cands = data.nurses.filter(p => !dayOff(p, ym, d) && !(p.noShifts || []).includes(s.id) && canWork(out[p.id], d, sh, data.rules))
          .map(p => ({ p, r: rnd() })).sort((a, b) => load(a.p) - load(b.p) || a.r - b.r);
        for (const { p } of cands) {
          if (!need) break;
          out[p.id][d] = s.id; hours[p.id] += s.hours; need--;
        }
      }
    }
    return out;
  }

  // Mevcut çizelgeyi denetler (elle yapılan değişiklikler dahil).
  function check(data, ym) {
    const n = daysIn(ym), sh = shiftMap(data), s = data.schedules[ym] || {};
    const missing = {}, issues = {}, hours = {};
    for (let d = 1; d <= n; d++) {
      const we = isWeekend(ym, d);
      for (const sf of data.shifts.filter(x => x.active !== false)) {
        const need = +(we ? sf.weekend : sf.weekday) || 0;
        const have = data.nurses.filter(p => (s[p.id] || {})[d] === sf.id).length;
        if (have < need) (missing[d] = missing[d] || []).push(`${sf.name}: ${need - have} eksik`);
      }
    }
    for (const p of data.nurses) {
      const c = s[p.id] || {}; hours[p.id] = 0;
      for (let d = 1; d <= n; d++) {
        if (offRun(data, p, ym, d) > data.rules.maxOff) issues[p.id + '-' + d] = `Art arda ${data.rules.maxOff} günden fazla çalışmama isteği`;
        if (c[d] === TRAVEL && !travelOk(data, p, ym, d)) issues[p.id + '-' + d] = `Yol izni, iznin hemen öncesindeki en fazla ${data.rules.maxTravel} gün olabilir`;
        if (!sh[c[d]]) continue;
        hours[p.id] += sh[c[d]].hours;
        const prev = sh[c[d - 1]];
        if (dayOff(p, ym, d)) issues[p.id + '-' + d] = 'Bu gün çalışmak istemiyor';
        else if ((p.noShifts || []).includes(c[d])) issues[p.id + '-' + d] = `${sh[c[d]].name} vardiyasında çalışmıyor`;
        else if (prev && prev.hours >= data.rules.restAfter) issues[p.id + '-' + d] = `${prev.hours} saatlik vardiya sonrası dinlenme yok`;
        else if (streak(c, d, sh) >= data.rules.maxConsecutive) issues[p.id + '-' + d] = `${data.rules.maxConsecutive} günden fazla art arda çalışma`;
      }
    }
    return { missing, issues, hours };
  }

  const api = { LEAVE, TRAVEL, daysIn, isWeekend, weekendDays, norm, dayOff, offRun, leaveAfter, migrate, generate, check };
  if (typeof module !== 'undefined') module.exports = api; else root.Scheduler = api;
})(this);
