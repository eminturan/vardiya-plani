// Çalıştır: node test.js
const assert = require('assert');
const S = require('./scheduler.js');

assert.deepStrictEqual(S.weekendDays('2026-12'), [5, 6, 12, 13, 19, 20, 26, 27]);
// Eski "hafta sonu çifti" kaydı gün listesine çevrilir (Kasım 2026 pazar başlıyor, Ekim 2026 cumartesi bitiyor)
assert.deepStrictEqual(S.migrate({ nurses: [{ id: 'a', offWeekends: { '2026-12': [5], '2026-11': [1], '2026-10': [31] } }] }).nurses[0],
  { id: 'a', offDays: { '2026-12': [5, 6], '2026-11': [1], '2026-10': [31] } });

const data = {
  nurses: Array.from({ length: 10 }, (_, i) => ({ id: 'n' + i, name: 'H' + i, target: 120, offDays: i < 2 ? { '2026-12': [5, 9, 19, 20] } : {}, noShifts: i === 2 ? ['N'] : [] })),
  shifts: [
    { id: 'T', name: 'Tam', hours: 8, weekday: 2, weekend: 1 },
    { id: 'Y', name: 'Yarım', hours: 4, weekday: 1, weekend: 0 },
    { id: 'N', name: 'Nöbet', hours: 24, weekday: 1, weekend: 1 },
    { id: 'P', name: 'Pasif', hours: 12, weekday: 3, weekend: 3, active: false },
  ],
  rules: { restAfter: 16, maxConsecutive: 5, maxOff: 4, maxTravel: 3, maxExtra: 16 },
  schedules: { '2026-12': { n0: { 1: 'IZ', 2: 'IZ', 3: 'IZ' }, n1: { 8: 'YOL', 9: 'YOL', 10: 'IZ' } } },
};

for (let run = 0; run < 5; run++) {
  data.schedules['2026-12'] = { ...data.schedules['2026-12'], ...S.generate(data, '2026-12') };
  const s = data.schedules['2026-12'];
  assert.deepStrictEqual([s.n0[1], s.n0[2], s.n0[3], s.n1[8], s.n1[9], s.n1[10]], ['IZ', 'IZ', 'IZ', 'YOL', 'YOL', 'IZ'], 'izin ve yol izni korunmalı');
  const r = S.check(data, '2026-12');
  assert.deepStrictEqual(r.missing, {}, 'tüm günler dolmalı: ' + JSON.stringify(r.missing));
  assert.deepStrictEqual(r.issues, {}, 'kural ihlali olmamalı: ' + JSON.stringify(r.issues));
  for (const d of [5, 9, 19, 20]) assert(!s.n0[d], 'çalışmak istemediği güne vardiya yazılmamalı');
  assert(!Object.values(s).some(c => Object.values(c).includes('P')), 'pasif vardiya dağıtılmamalı');
  assert(!Object.values(s.n2).includes('N'), 'istemediği vardiya yazılmamalı');
  for (const h of Object.values(r.hours)) assert(h >= 120 && h <= 136, 'saat hedef aralığında olmalı: ' + h);
}

// Gerçek ekip düzeni: 13 kişi yalnız 24, 6 kişi 8/16; herkes 208–216 saat
const ekip = {
  nurses: Array.from({ length: 19 }, (_, i) => ({ id: 'k' + i, target: 208, noShifts: i < 13 ? ['T', 'G'] : ['N'] })),
  shifts: [{ id: 'T', name: '8', hours: 8, weekday: 2, weekend: 1 }, { id: 'G', name: '16', hours: 16, weekday: 5, weekend: 0 }, { id: 'N', name: '24', hours: 24, weekday: 5, weekend: 1 }],
  rules: { restAfter: 16, maxConsecutive: 5, maxOff: 4, maxTravel: 3, maxExtra: 8 }, schedules: {},
};
// 13 kişi × 9 nöbet = 117: Ocak ve Şubat ihtiyacına yeter, Mart'ta (123) en az 6 nöbet boş kalır
for (const [ym, bos] of [['2027-01', 0], ['2027-02', 0], ['2027-03', 6]]) {
  ekip.schedules[ym] = S.generate(ekip, ym);
  const r = S.check(ekip, ym);
  assert.deepStrictEqual(r.issues, {}, ym + ' kural ihlali olmamalı');
  for (const [id, h] of Object.entries(r.hours)) assert(h >= 208 && h <= 216, `${ym} ${id}: ${h} saat`);
  const eksik = Object.values(r.missing).flat().filter(x => x.startsWith('24')).reduce((t, x) => t + +x.match(/: (\d+)/)[1], 0);
  assert.strictEqual(eksik, bos, ym + ' boş kalan 24 saat nöbeti');
}
assert.notDeepStrictEqual(S.generate(ekip, '2027-01'), S.generate(ekip, '2027-01'), 'her dağıtım farklı olmalı');

// Elle yapılan hatalı atama yakalanmalı
data.schedules['2026-12'] = { n5: { 4: 'N', 5: 'T' } };
assert(S.check(data, '2026-12').issues['n5-5'], 'nöbet sonrası ihlal yakalanmalı');
data.schedules['2026-12'] = { n0: { 5: 'T' } }; // 5 Aralık 2026 Cumartesi
assert(S.check(data, '2026-12').issues['n0-5'], 'istenmeyen gün ihlali yakalanmalı');
data.schedules['2026-12'] = { n2: { 8: 'N' } };
assert(S.check(data, '2026-12').issues['n2-8'], 'istenmeyen vardiya ihlali yakalanmalı');

// Art arda istenmeyen gün: hafta sonu dahil en fazla 4, ay geçişinde de sayılır
const kisi = offDays => ({ ...data, schedules: {}, nurses: [{ id: 'x', target: 160, offDays }] });
const ihlal = d => Object.keys(S.check(d, '2026-12').issues);
assert.deepStrictEqual(ihlal(kisi({ '2026-12': [3, 4, 5, 6] })), []);
assert.strictEqual(ihlal(kisi({ '2026-12': [3, 4, 5, 6, 7] })).length, 5);
assert.deepStrictEqual(ihlal(kisi({ '2026-11': [28, 29, 30], '2026-12': [1, 2] })), ['x-1', 'x-2']);

// Yol izni: izne bitişik, en fazla 3 gün; izin sonraki ayın 1'inde başlayabilir
const yol = schedules => ({ ...data, nurses: [{ id: 'x', target: 160 }], schedules });
assert.deepStrictEqual(ihlal(yol({ '2026-12': { x: { 7: 'YOL', 8: 'YOL', 9: 'YOL', 10: 'IZ' } } })), []);
assert.deepStrictEqual(ihlal(yol({ '2026-12': { x: { 6: 'YOL', 7: 'YOL', 8: 'YOL', 9: 'YOL', 10: 'IZ' } } })), ['x-6']);
assert.deepStrictEqual(ihlal(yol({ '2026-12': { x: { 7: 'YOL', 10: 'IZ' } } })), ['x-7']);
assert.deepStrictEqual(ihlal(yol({ '2026-12': { x: { 30: 'YOL', 31: 'YOL' } }, '2027-01': { x: { 1: 'IZ' } } })), []);
console.log('OK');
