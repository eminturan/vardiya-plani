// Vardiya dağıtım algoritması — tarayıcıda ve Node testinde ortak kullanılır.
(function (root) {
  const LEAVE = 'IZ';

  function daysIn(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
  function isWeekend(ym, d) { const [y, m] = ym.split('-').map(Number); const w = new Date(y, m - 1, d).getDay(); return w === 0 || w === 6; }
  // Hafta sonu anahtarı: cumartesinin gün numarası (ay pazar ile başlıyorsa o pazar)
  function weekendKey(ym, d) { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, d).getDay() === 0 && d > 1 ? d - 1 : d; }
  function weekends(ym) { const r = []; for (let d = 1; d <= daysIn(ym); d++) if (isWeekend(ym, d) && weekendKey(ym, d) === d) r.push(d); return r; }
  // Kişi o ay bu hafta sonunu çalışmayacak olarak işaretlenmiş mi
  function weekendOff(p, ym, d) { return isWeekend(ym, d) && ((p.offWeekends || {})[ym] || []).includes(weekendKey(ym, d)); }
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

  // İzinler korunur, diğer tüm hücreler yeniden dağıtılır.
  function generate(data, ym, rnd = Math.random) {
    const n = daysIn(ym), sh = shiftMap(data), old = data.schedules[ym] || {};
    const out = {}, hours = {};
    for (const p of data.nurses) {
      out[p.id] = {}; hours[p.id] = 0;
      for (const [d, v] of Object.entries(old[p.id] || {})) if (v === LEAVE) out[p.id][d] = LEAVE;
    }
    const order = data.shifts.filter(x => x.active !== false).sort((a, b) => b.hours - a.hours);  // uzun vardiyalar önce yerleşir
    const load = p => hours[p.id] / (p.target || 1);
    for (let d = 1; d <= n; d++) {
      const we = isWeekend(ym, d);
      for (const s of order) {
        let need = +(we ? s.weekend : s.weekday) || 0;
        if (!need) continue;
        // yük oranı en düşük olan önce; eşitlikte rastgele
        const cands = data.nurses.filter(p => !weekendOff(p, ym, d) && !(p.noShifts || []).includes(s.id) && canWork(out[p.id], d, sh, data.rules))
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
        if (!sh[c[d]]) continue;
        hours[p.id] += sh[c[d]].hours;
        const prev = sh[c[d - 1]];
        if (weekendOff(p, ym, d)) issues[p.id + '-' + d] = 'Bu hafta sonu çalışmıyor';
        else if ((p.noShifts || []).includes(c[d])) issues[p.id + '-' + d] = `${sh[c[d]].name} vardiyasında çalışmıyor`;
        else if (prev && prev.hours >= data.rules.restAfter) issues[p.id + '-' + d] = `${prev.hours} saatlik vardiya sonrası dinlenme yok`;
        else if (streak(c, d, sh) >= data.rules.maxConsecutive) issues[p.id + '-' + d] = `${data.rules.maxConsecutive} günden fazla art arda çalışma`;
      }
    }
    return { missing, issues, hours };
  }

  const api = { LEAVE, daysIn, isWeekend, weekendKey, weekends, weekendOff, generate, check };
  if (typeof module !== 'undefined') module.exports = api; else root.Scheduler = api;
})(this);
