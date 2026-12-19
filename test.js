// Çalıştır: node test.js
const assert = require('assert');
const S = require('./scheduler.js');

assert.deepStrictEqual(S.weekends('2026-12'), [5, 12, 19, 26]);
assert.deepStrictEqual(S.weekends('2026-11'), [1, 7, 14, 21, 28]); // ay pazar günü başlıyor

const data = {
  nurses: Array.from({ length: 10 }, (_, i) => ({ id: 'n' + i, name: 'H' + i, target: 160, offWeekends: i < 2 ? { '2026-12': [5, 19] } : {}, noShifts: i === 2 ? ['N'] : [] })),
  shifts: [
    { id: 'T', name: 'Tam', hours: 8, weekday: 2, weekend: 1 },
    { id: 'Y', name: 'Yarım', hours: 4, weekday: 1, weekend: 0 },
    { id: 'N', name: 'Nöbet', hours: 24, weekday: 1, weekend: 1 },
    { id: 'P', name: 'Pasif', hours: 12, weekday: 3, weekend: 3, active: false },
  ],
  rules: { restAfter: 16, maxConsecutive: 5 },
  schedules: { '2026-12': { n0: { 1: 'IZ', 2: 'IZ', 3: 'IZ' }, n1: { 10: 'IZ' } } },
};

for (let run = 0; run < 50; run++) {
  data.schedules['2026-12'] = { ...data.schedules['2026-12'], ...S.generate(data, '2026-12') };
  const s = data.schedules['2026-12'];
  assert.deepStrictEqual([s.n0[1], s.n0[2], s.n0[3], s.n1[10]], ['IZ', 'IZ', 'IZ', 'IZ'], 'izinler korunmalı');
  const r = S.check(data, '2026-12');
  assert.deepStrictEqual(r.missing, {}, 'tüm günler dolmalı: ' + JSON.stringify(r.missing));
  assert.deepStrictEqual(r.issues, {}, 'kural ihlali olmamalı: ' + JSON.stringify(r.issues));
  for (const d of [5, 6, 19, 20]) assert(!s.n0[d], 'çalışmayacağı hafta sonuna vardiya yazılmamalı');
  assert(!Object.values(s).some(c => Object.values(c).includes('P')), 'pasif vardiya dağıtılmamalı');
  assert(!Object.values(s.n2).includes('N'), 'istemediği vardiya yazılmamalı');
  const h = Object.values(r.hours).slice(3);
  assert(Math.max(...h) - Math.min(...h) <= 48, 'yük dengeli olmalı: ' + h);
}

// Elle yapılan hatalı atama yakalanmalı
data.schedules['2026-12'] = { n5: { 4: 'N', 5: 'T' } };
assert(S.check(data, '2026-12').issues['n5-5'], 'nöbet sonrası ihlal yakalanmalı');
data.schedules['2026-12'] = { n0: { 5: 'T' } }; // 5 Aralık 2026 Cumartesi
assert(S.check(data, '2026-12').issues['n0-5'], 'hafta sonu ihlali yakalanmalı');
data.schedules['2026-12'] = { n2: { 8: 'N' } };
assert(S.check(data, '2026-12').issues['n2-8'], 'istenmeyen vardiya ihlali yakalanmalı');
console.log('OK');
