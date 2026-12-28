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
    { id: 'T', name: 'Tam', hours: 8, day: true },
    { id: 'Y', name: 'Yarım', hours: 4, day: true },
    { id: 'N', name: 'Nöbet', hours: 24, day: true, night: true },
    { id: 'P', name: 'Pasif', hours: 12, day: true, active: false },
  ],
  need: { day: { weekday: 4, weekend: 2 }, night: { weekday: 1, weekend: 1 } },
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

// İhtiyaç aynı zamanda üst sınır: hiçbir dönemde fazla kişi olmaz; yetmeyen saat herkese eşit dağılır
function sinirVeDenge(d, ym, fark) {
  const r = S.check(d, ym), h = Object.values(r.hours);
  assert.deepStrictEqual(r.excess, {}, ym + ' ihtiyaçtan fazla kişi olmamalı');
  assert(Math.max(...h) - Math.min(...h) <= fark, `${ym} saatler dengeli olmalı: ${h}`);
}
// Gerçek ekip düzeni: 13 kişi yalnız 24, 6 kişi 8/16; her gün gündüz tam 5, gece tam 5 kişi
const ekip = {
  nurses: Array.from({ length: 19 }, (_, i) => ({ id: 'k' + i, target: 208, noShifts: i < 13 ? ['T', 'G'] : ['N'] })),
  shifts: [{ id: 'T', name: '8', hours: 8 }, { id: 'G', name: '16', hours: 16 }, { id: 'N', name: '24', hours: 24 }],
  need: { day: { weekday: 5, weekend: 5 }, night: { weekday: 5, weekend: 5 } },
  rules: { restAfter: 16, maxConsecutive: 5, maxOff: 4, maxTravel: 3, maxExtra: 8 }, schedules: {},
};
S.migrate(ekip); // 8 → gündüz, 16 → gece, 24 → ikisi
assert.deepStrictEqual(ekip.shifts.map(s => [s.day, s.night]), [[true, false], [false, true], [true, true]]);
for (const ym of ['2027-01', '2027-02', '2027-03']) {
  ekip.schedules[ym] = S.generate(ekip, ym);
  const r = S.check(ekip, ym);
  assert.deepStrictEqual(r.issues, {}, ym + ' kural ihlali olmamalı');
  sinirVeDenge(ekip, ym, 24); // yalnız 24 yazılabilen kişinin saati 24'er değişir
  assert.deepStrictEqual(r.missing, {}, ym + ' gündüz ve gece 5 kişi olmalı');
}
assert.notDeepStrictEqual(S.generate(ekip, '2027-01'), S.generate(ekip, '2027-01'), 'her dağıtım farklı olmalı');

// "Gerekirse": 24 çalışana 8/16 yalnız saatini tamamlamak için, az sayıda yazılır; 'yazılmaz' olan 24 kimseye yazılmaz
const esnek = { ...ekip, schedules: {}, nurses: ekip.nurses.map((p, i) => i < 13 ? { ...p, noShifts: [], softShifts: ['T', 'G'] } : p) };
for (const ym of ['2027-01', '2027-02', '2027-03']) {
  esnek.schedules[ym] = S.generate(esnek, ym);
  const r = S.check(esnek, ym), c = esnek.schedules[ym];
  assert.deepStrictEqual([r.missing, r.issues], [{}, {}], ym + ' esnek: eksik ya da ihlal olmamalı');
  esnek.nurses.forEach((p, i) => {
    const v = Object.values(c[p.id]);
    if (i < 13) assert(v.filter(x => x !== 'N').length <= 2, `${ym} ${p.id}: gereğinden fazla 8/16 yazıldı`);
    else assert(!v.includes('N'), 'istemeyene 24 yazılmamalı');
  });
  sinirVeDenge(esnek, ym, 16);
}
// İzinli 24 çalışan da kalan günlerde diğerleriyle aynı saate tamamlanır
esnek.schedules = { '2027-01': { k0: Object.fromEntries([11, 12, 13, 14, 15, 16, 17].map(d => [d, 'IZ'])) } };
esnek.schedules['2027-01'] = S.generate(esnek, '2027-01');
sinirVeDenge(esnek, '2027-01', 16);

// Cuma ve pazartesi izinliyse aradaki hafta sonu da izin (8 Ocak 2027 cuma, 11 Ocak pazartesi)
const izin = c => ({ ...esnek, schedules: c });
const kopru = (c, ym) => Array.from({ length: S.daysIn(ym) }, (_, i) => i + 1).filter(d => S.leaveBridge(izin(c), esnek.nurses[0], ym, d));
assert.deepStrictEqual(kopru({ '2027-01': { k0: { 8: 'IZ', 11: 'IZ' } } }, '2027-01'), [9, 10]);
assert.deepStrictEqual(kopru({ '2027-01': { k0: { 8: 'IZ', 9: 'IZ', 11: 'IZ' } } }, '2027-01'), [9, 10]);
assert.deepStrictEqual(kopru({ '2027-01': { k0: { 8: 'IZ' } } }, '2027-01'), [], 'yalnız cuma izni hafta sonunu kapatmaz');
assert.deepStrictEqual(kopru({ '2027-01': { k0: { 7: 'IZ', 11: 'IZ' } } }, '2027-01'), [], 'cuma çalışıyorsa hafta sonu izin olmaz');
assert.deepStrictEqual(kopru({ '2027-01': { k0: { 29: 'IZ' } }, '2027-02': { k0: { 1: 'IZ' } } }, '2027-01'), [30, 31], 'ay geçişinde de');
const kd = izin({ '2027-01': { k0: { 8: 'IZ', 9: 'N', 11: 'IZ' } } });                  // eski vardiya da kalkmalı
assert(S.check(kd, '2027-01').issues['k0-9'], 'izin arasına elle yazılan vardiya uyarı vermeli');
for (let i = 0; i < 5; i++) {
  kd.schedules['2027-01'] = S.generate(kd, '2027-01');
  const c = kd.schedules['2027-01'].k0;
  assert.deepStrictEqual([c[8], c[9], c[10], c[11]], ['IZ', undefined, undefined, 'IZ'], 'izin arasına vardiya yazılmamalı');
  assert.deepStrictEqual(S.check(kd, '2027-01').issues, {});
}

// İki vardiya arasında en fazla 4 gün boşluk; izin günleri boşluk sayılmaz, ay geçişinde de işler
const bos = (c, onceki) => Object.keys(S.check({ ...esnek, nurses: [{ id: 'k0', target: 0 }], rules: { ...esnek.rules, maxGap: 4 },
  schedules: { '2027-01': { k0: onceki || {} }, '2027-02': { k0: c } } }, '2027-02').issues);
const dolu = { 5: 'T', 10: 'T', 15: 'T', 20: 'T', 25: 'T' };
assert.deepStrictEqual(bos(dolu), [], '4 gün boşluk serbest');
assert.deepStrictEqual(bos({ ...dolu, 15: undefined, 16: 'T' }), ['k0-15'], '5. boş gün uyarı vermeli');
assert.deepStrictEqual(bos({ ...dolu, 10: undefined, 8: 'IZ', 9: 'IZ', 10: 'IZ' }), [], 'izin boşluk sayılmaz');
assert.deepStrictEqual(bos(dolu, { 30: 'T' }), ['k0-4'], 'önceki ayın son boş günleri de sayılmalı');
assert.deepStrictEqual(bos({}), [], 'dağıtılmamış ay uyarı vermez');
const ara = { ...esnek, rules: { ...esnek.rules, maxGap: 4 }, schedules: { '2027-01': { k1: { 11: 'IZ', 12: 'IZ', 13: 'IZ', 14: 'IZ', 15: 'IZ' } } },
  nurses: esnek.nurses.map((p, i) => i === 0 ? { ...p, offDays: { '2027-01': [13, 14, 15, 16] } } : p) };
for (const ym of ['2027-01', '2027-02', '2027-01']) {                                     // son tur: Şubat hazırken Ocak yeniden dağıtılır
  ara.schedules[ym] = S.generate(ara, ym);
  const r = S.check(ara, ym);
  assert.deepStrictEqual([r.missing, r.excess, r.issues], [{}, {}, {}], ym + ' boşluk kuralıyla da eksiksiz olmalı');
}
assert.deepStrictEqual(S.check(ara, '2027-02').issues, {}, 'yeniden dağıtılan Ocak, Şubat ile arayı açmamalı');

// İzin kuralları (Ocak 2027: 1 cuma, 4/11/18/25 pazartesi)
const aralik = (a, b, v = 'IZ') => Object.fromEntries(Array.from({ length: b - a + 1 }, (_, i) => [a + i, v]));
const izinli = (rules, schedules, ek = {}) => ({ ...esnek, rules: { ...esnek.rules, maxGap: 4, ...rules }, schedules, nurses: [{ ...esnek.nurses[0], ...ek }] });
const otoIzin = (rules, c, ym = '2027-01') => { const d = izinli(rules, c); return Array.from({ length: S.daysIn(ym) }, (_, i) => i + 1).filter(g => S.leaveBridge(d, d.nurses[0], ym, g)); };
// 1) Pazartesi–cuma izinliyse iki yandaki hafta sonları da izin; ayar kapalıysa değil
assert.deepStrictEqual(otoIzin({ leaveWeekends: true }, { '2027-01': { k0: aralik(18, 22) } }), [16, 17, 23, 24]);
assert.deepStrictEqual(otoIzin({ leaveWeekends: false }, { '2027-01': { k0: aralik(18, 22) } }), []);
assert.deepStrictEqual(otoIzin({ leaveWeekends: true }, { '2027-01': { k0: aralik(18, 21) } }), [], 'eksik hafta hafta sonunu kapatmaz');
assert.deepStrictEqual(otoIzin({ leaveWeekends: true }, { '2027-02': { k0: aralik(1, 5) } }), [30, 31], 'ay geçişinde de');
// 2) İzinden önce 3 gün boş, ondan önceki gün nöbet  3) dönüşte ilk gün nöbet
const kural = { leaveWeekends: true, leaveExit: 3, leaveReturn: true };
const plan = (d, ym = '2027-01') => S.leaveShifts(d, d.nurses[0], ym);
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(18, 22) } })), { must: [14, 25], blocked: [15, 16, 17] }, 'pazartesi izni: perşembe nöbet');
assert.deepStrictEqual(plan(izinli({}, { '2027-01': { k0: aralik(18, 22) } })), { must: [], blocked: [] }, 'ayar kapalıysa kural yok');
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(18, 22) } }, { offDays: { '2027-01': [14, 25] } })), { must: [13, 26], blocked: [14, 15, 16, 17] }, 'istenmeyen günse bir önceki / sonraki uygun gün');
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(4, 8) } })), { must: [11], blocked: [1, 2, 3] }, 'çıkış nöbeti önceki ayda kalır');
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(4, 8) } }), '2026-12'), { must: [31], blocked: [] });
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(25, 29) } }), '2027-02'), { must: [1], blocked: [] }, 'dönüş nöbeti sonraki aya geçer');
assert.deepStrictEqual(plan(izinli(kural, { '2027-01': { k0: aralik(18, 22) } }, { softShifts: [], noShifts: ['G', 'N'] })), { must: [], blocked: [] }, 'nöbet tutmayana uygulanmaz');
const izinUyari = c => S.check(izinli({ ...kural, maxGap: undefined }, { '2027-01': { k0: { ...aralik(18, 22), ...c } } }), '2027-01').issues;
assert.deepStrictEqual(izinUyari({ 14: 'N', 25: 'G' }), {}, '24 ile çıkıp 16 ile dönmek uygun');
assert.deepStrictEqual(Object.keys(izinUyari({ 14: 'T', 15: 'T', 26: 'N' })), ['k0-14', 'k0-15', 'k0-25']);
assert.deepStrictEqual(izinUyari({}), {}, 'dağıtılmamış ay uyarı vermez');
const izinEkip = { ...esnek, rules: { ...esnek.rules, maxGap: 4, ...kural }, schedules: { '2027-01': { k0: aralik(18, 22), k1: aralik(25, 29), k14: aralik(4, 15), k15: aralik(11, 13) } } };
for (const ym of ['2027-01', '2027-02']) {
  izinEkip.schedules[ym] = S.generate(izinEkip, ym);
  const r = S.check(izinEkip, ym);
  assert.deepStrictEqual([r.missing, r.excess, r.issues], [{}, {}, {}], ym + ' izin kurallarıyla da eksiksiz olmalı');
}

// Aylık sayı: 24 çalışanlar o ay tam bu kadar kere 16 / 8 tutar; boş bırakılan tür otomatik kalır, 24 çalışmayana uygulanmaz
const sayili = (c, ek = {}) => ({ ...esnek, rules: { ...esnek.rules, maxGap: 4, counts: { '2027-01': c } }, schedules: {}, ...ek });
const kota = (c, kisi, ym = '2027-01') => S.quota(sayili(c), { id: 'x', ...kisi }, ym);
assert.deepStrictEqual(kota({ G: 2, T: 0 }, { softShifts: ['T', 'G'] }), { G: 2, T: 0 });
assert.deepStrictEqual(kota({ G: 2 }, { softShifts: ['T', 'G'] }), { G: 2 }, 'boş bırakılan tür sayılmaz');
assert.deepStrictEqual(kota({ G: 2, T: 1 }, { noShifts: ['N'] }), {}, '24 çalışmayana uygulanmaz');
assert.deepStrictEqual(kota({ G: 2, T: 1 }, { noShifts: ['T'] }), { G: 2 }, 'hiç yazılmaz denen tür zorlanmaz');
assert.deepStrictEqual(kota({ G: 2, T: 1 }, { softShifts: ['T', 'G'] }, '2027-02'), {}, 'her ay ayrı girilir');
for (const c of [{ G: 2, T: 1 }, { G: 0, T: 0 }, { G: 1 }]) {
  const d = sayili(c); d.schedules['2027-01'] = S.generate(d, '2027-01');
  const r = S.check(d, '2027-01'), ad = JSON.stringify(c);
  assert.deepStrictEqual([r.missing, r.excess, r.issues, r.counts], [{}, {}, {}, {}], ad + ' sayılar tutmalı, eksik ya da ihlal olmamalı');
  for (const p of d.nurses.slice(0, 13)) for (const id in c) assert.strictEqual(Object.values(d.schedules['2027-01'][p.id]).filter(v => v === id).length, c[id], `${ad} ${p.id} ${id} sayısı`);
}
const elle = sayili({ G: 2, T: 0 }, { schedules: { '2027-01': { k0: { 1: 'N', 5: 'G' }, k13: { 1: 'T' } } } });
assert.deepStrictEqual(S.check(elle, '2027-01').counts, { k0: ['16: 1/2'] }, 'elle bozulan sayı uyarı vermeli; dağıtılmamış kişi vermez');

// Sayı payı (countSlack): sayı tam tutulunca 24 çalışan yalnız 184 ya da 208 alabilir; 1 pay ile herkesin saati eşitlenir
const payli = (c, ek) => { const d = sayili(c, ek); d.rules.countSlack = 1; return d; };
for (let i = 0; i < 2; i++) {
  const d = payli({ G: 2, T: 1 }); d.schedules['2027-01'] = S.generate(d, '2027-01');
  const r = S.check(d, '2027-01'), h = Object.values(r.hours);
  assert(Math.max(...h) - Math.min(...h) <= 16, 'pay ile saatler eşitlenmeli: ' + h);
  assert.deepStrictEqual([r.missing, r.excess, r.issues, r.counts], [{}, {}, {}, {}], 'pay ile de eksiksiz olmalı');
  for (const p of d.nurses.slice(0, 13)) for (const [id, want] of [['G', 2], ['T', 1]]) {
    const have = Object.values(d.schedules['2027-01'][p.id]).filter(v => v === id).length;
    assert(Math.abs(have - want) <= 1, `${p.id} ${id}: ${have}, istenen ${want} ± 1`);
  }
}
const payElle = g => S.check(payli({ G: 2 }, { schedules: { '2027-01': { k0: { 1: 'N', ...g } } } }), '2027-01').counts;
assert.deepStrictEqual([payElle({ 5: 'G' }), payElle({})], [{}, { k0: ['16: 0/2'] }], 'pay içindeki sapma uyarı vermez, dışındaki verir');

// Elle yazılan vardiya (fixedDays) yeniden dağıtımda yerinde kalır, kalan günler ona göre dolar
const sabitle = (yaz, c = { G: 2, T: 1 }) => {
  const d = sayili(c, { schedules: { '2027-01': structuredClone(yaz) } });
  d.nurses = d.nurses.map(p => yaz[p.id] ? { ...p, fixedDays: { '2027-01': Object.keys(yaz[p.id]).map(Number).filter(x => yaz[p.id][x] !== 'IZ') } } : p);
  return d;
};
const yerinde = (d, yaz, ad) => { for (const id in yaz) for (const g in yaz[id]) assert.strictEqual(d.schedules['2027-01'][id][g], yaz[id][g], `${ad}: ${id} ${g} yerinde kalmalı`); };
const elYazisi = { k0: { 5: 'N', 12: 'T' }, k1: { 5: 'N' }, k13: { 5: 'T', 6: 'G' } }, sabit = sabitle(elYazisi);
for (let i = 0; i < 2; i++) {
  sabit.schedules['2027-01'] = S.generate(sabit, '2027-01');
  yerinde(sabit, elYazisi, 'dağıtım ' + i);
  const r = S.check(sabit, '2027-01');
  assert.deepStrictEqual([r.missing, r.excess, r.issues, r.counts], [{}, {}, {}, {}], 'elle yazılanların etrafı eksiksiz dolmalı');
}
// Elle sınırdan fazla yazılan gün: fazlası durur, üstüne eklenmez, aynı günün gecesi yine dolar
const altiKisi = Object.fromEntries([13, 14, 15, 16, 17, 18].map(i => ['k' + i, { 3: 'T' }])), dolup = sabitle(altiKisi);
dolup.schedules['2027-01'] = S.generate(dolup, '2027-01');
yerinde(dolup, altiKisi, 'fazla gün');
assert.deepStrictEqual([S.check(dolup, '2027-01').missing, S.check(dolup, '2027-01').excess], [{}, { 3: ['Gündüz: 1 fazla'] }]);
// İzne bağlı hafta sonuna (9 Ocak cumartesi) elle yazılan vardiya da kalır
const izinArasi = { k0: { 8: 'IZ', 9: 'N', 11: 'IZ' } }, araGun = sabitle(izinArasi);
araGun.schedules['2027-01'] = S.generate(araGun, '2027-01'); yerinde(araGun, izinArasi, 'izne bağlı hafta sonu');
// Hiçbir güne yazılamayan kişinin elle vardiyası da kalır
const tek = { ...sabitle({ k0: { 5: 'N' } }) }; tek.nurses = [{ ...tek.nurses[0], noShifts: ['T', 'G', 'N'] }];
assert.deepStrictEqual(S.generate(tek, '2027-01'), { k0: { 5: 'N' } });
// İşaretli gün sonradan izne çevrilmiş ya da boşaltılmışsa işaret düşer; yoksa oraya dağıtılan vardiya elle yazılmış sanılır
const eski = sabitle({ k0: { 5: 'N', 6: 'IZ' } }); eski.nurses[0].fixedDays['2027-01'] = [5, 6, 7];
S.generate(eski, '2027-01'); assert.deepStrictEqual(eski.nurses[0].fixedDays['2027-01'], [5]);

// Yalnız vardiyaları temizleme: izin ve yol izni kalır, diğer aylara dokunulmaz
const temiz = { nurses: [{ id: 'a', fixedDays: { '2027-01': [1], '2027-02': [1] } }, { id: 'b' }], schedules: { '2027-01': { a: { 1: 'N', 2: 'YOL', 3: 'IZ', 9: 'T' }, b: { 4: 'G' } }, '2027-02': { a: { 1: 'N' } } } };
S.clearShifts(temiz, '2027-01'); S.clearShifts(temiz, '2027-03');
assert.deepStrictEqual(temiz.schedules, { '2027-01': { a: { 2: 'YOL', 3: 'IZ' }, b: {} }, '2027-02': { a: { 1: 'N' } } });
assert.deepStrictEqual(temiz.nurses[0].fixedDays, { '2027-02': [1] }, 'elle yazılan vardiyaların işareti de silinir');

// Ay geçişi: önceki ve sonraki ayın çizelgesi dinlenme ve art arda kuralına katılır
for (const ym of ['2027-02', '2027-01', '2027-03', '2027-02']) ekip.schedules[ym] = S.generate(ekip, ym); // ortadaki ay yeniden dağıtılsa da
for (const ym of ['2027-01', '2027-02', '2027-03']) {
  assert.deepStrictEqual(S.check(ekip, ym).issues, {}, ym + ' ay geçişinde ihlal olmamalı');
  for (const c of Object.values(ekip.schedules[ym])) for (const d in c) assert(+d >= 1 && +d <= S.daysIn(ym), 'komşu ayın günü bu aya yazılmamalı');
}
const gecis = (ocak, subat) => S.check({ ...ekip, schedules: { '2027-01': { k0: ocak }, '2027-02': { k0: subat } } }, '2027-02').issues;
assert.deepStrictEqual(Object.keys(gecis({ 31: 'N' }, { 1: 'N' })), ['k0-1'], '31 Ocak nöbetinden sonra 1 Şubat dinlenme');
const art = { ...ekip, nurses: [{ id: 'k0', target: 0 }], schedules: { '2027-01': { k0: { 28: 'T', 29: 'T', 30: 'T', 31: 'T' } }, '2027-02': { k0: { 1: 'T', 2: 'T' } } } };
assert.deepStrictEqual(Object.keys(S.check(art, '2027-02').issues), ['k0-2'], 'art arda gün önceki aydan sayılmalı');

// 24 saat iki döneme de, 16 yalnız geceye sayılır
ekip.schedules['2027-04'] = { k0: { 1: 'N' }, k13: { 1: 'G' }, k14: { 1: 'T' }, k15: { 1: 'T' } };
assert.deepStrictEqual([S.haveOf(ekip, '2027-04', 1, 'day'), S.haveOf(ekip, '2027-04', 1, 'night')], [3, 2]);
assert.deepStrictEqual(S.check(ekip, '2027-04').missing[1], ['Gündüz: 2 eksik', 'Gece: 3 eksik']);

// Elle sınırdan fazla kişi yazılırsa uyarı verir
const fazla = { ...ekip, schedules: { '2027-04': Object.fromEntries([0, 1, 2, 3, 4, 5].map(i => ['k' + i, { 1: 'N' }])) } };
assert.deepStrictEqual(S.check(fazla, '2027-04').excess, { 1: ['Gündüz: 1 fazla', 'Gece: 1 fazla'] });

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
// İstenmeyen günlerde pay (offSlack): serinin yalnız başından/sonundan, en fazla pay kadar güne yazılır; en az bir günü ve tek günler boş kalır
const tekKisi = (offSlack, offDays = { '2027-01': [5, 6, 7, 8, 15] }, schedules = {}) => ({
  nurses: [{ id: 'x', name: 'X', target: 400, offDays }], shifts: [{ id: 'T', name: '8', code: '8', hours: 8, day: true, night: false }],
  need: { day: { weekday: 1, weekend: 1 }, night: { weekday: 0, weekend: 0 } }, schedules,
  rules: { restAfter: 16, maxConsecutive: 40, maxOff: 4, maxTravel: 3, maxExtra: 8, maxGap: 9, offSlack },
});
const bosGun = (d, ym = '2027-01') => { d.schedules[ym] = S.generate(d, ym); return Object.keys(S.check(d, ym).missing).map(Number); };
assert.deepStrictEqual(bosGun(tekKisi(0)), [5, 6, 7, 8, 15]);
assert.deepStrictEqual(bosGun(tekKisi(undefined)), [5, 6, 7, 8, 15], 'ayar yoksa istenmeyen gün korunur');
const bir = tekKisi(1), b1 = bosGun(bir), rBir = S.check(bir, '2027-01');
assert([[6, 7, 8, 15], [5, 6, 7, 15]].some(x => x.join() === b1.join()), 'pay 1: yalnız ilk ya da son gün yazılmalı: ' + b1);
assert.deepStrictEqual([rBir.issues, Object.keys(rBir.bent)], [{}, [b1[0] === 6 ? 'x-5' : 'x-8']], 'pay içindeki gün ihlal değil, ayrıca bildirilir');
const b2 = bosGun(tekKisi(2)); assert(['5,6,15', '6,7,15', '7,8,15'].includes(b2.join()), 'pay 2: kalan günler bitişik olmalı: ' + b2);
assert.strictEqual(bosGun(tekKisi(9)).length, 2, 'pay ne olursa olsun serinin bir günü ve tek gün boş kalmalı');
// Ay geçişindeki seri tek seridir: ocakta kullanılan pay şubatta yeniden kullanılmaz
const gecisAy = tekKisi(1, { '2027-01': [30, 31], '2027-02': [1, 2] });
assert.deepStrictEqual(bosGun(gecisAy), [31]); assert.deepStrictEqual(bosGun(gecisAy, '2027-02'), [1, 2]);
// Elle yazılanlar: ortadaki gün, tek gün ve payı aşan uyarı verir
const istek = (c, pay = 1) => { const r = S.check(tekKisi(pay, undefined, { '2027-01': { x: c } }), '2027-01'); return [Object.keys(r.issues).filter(k => c[k.slice(2)]), Object.keys(r.bent)]; };
assert.deepStrictEqual([istek({ 5: 'T' }), istek({ 6: 'T' }), istek({ 15: 'T' }), istek({ 5: 'T', 8: 'T' }), istek({ 5: 'T' }, 0)],
  [[[], ['x-5']], [['x-6'], []], [['x-15'], []], [['x-5', 'x-8'], []], [['x-5'], []]]);

// Excel dosyası: geçerli zip (adlar, boyutlar, CRC), hücre adresleri, sayı / yazı ayrımı, renk ve özel karakterler
const { xlsx } = require('./excel.js'), zlib = require('zlib');
const kitap = Buffer.from(xlsx('Ocak 2027', [['Ad', ...Array.from({ length: 27 }, (_, i) => i + 1)], ['A & <B>', { v: 24, bg: '#dc2626', fg: '#ffffff' }, 'İZİN', '']], [20]));
const parca = {};
for (let i = 0; kitap.readUInt32LE(i) === 0x04034b50;) {
  const boy = kitap.readUInt32LE(i + 18), ad = kitap.readUInt16LE(i + 26), icerik = kitap.subarray(i + 30 + ad, i + 30 + ad + boy);
  // gzip aynı CRC'yi son 8 baytta saklar
  assert.strictEqual(kitap.readUInt32LE(i + 14), zlib.gzipSync(icerik).readUInt32LE(zlib.gzipSync(icerik).length - 8), 'CRC tutmalı');
  parca[kitap.toString('utf8', i + 30, i + 30 + ad)] = icerik.toString('utf8'); i += 30 + ad + boy;
}
assert.deepStrictEqual(Object.keys(parca).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
assert.strictEqual(kitap.readUInt16LE(kitap.length - 12), 6, 'dizinde 6 dosya olmalı');
assert.strictEqual(kitap.readUInt32LE(kitap.readUInt32LE(kitap.length - 6)), 0x02014b50, 'dizin gösterilen yerde başlamalı');
const sayfa = parca['xl/worksheets/sheet1.xml'];
assert.match(sayfa, /<c r="AB1" s="\d+"><v>27<\/v>/, '28. sütun AB olmalı');
assert.match(sayfa, /<c r="A2"[^>]*t="inlineStr"><is><t[^>]*>A &amp; &lt;B&gt;<\/t>/);
assert.match(sayfa, /<c r="B2" s="\d+"><v>24<\/v>/, 'sayı, yazı olarak değil sayı olarak yazılmalı');
assert.match(sayfa, />İZİN</);
assert.match(parca['xl/styles.xml'], /FFDC2626/); assert.match(parca['xl/workbook.xml'], /name="Ocak 2027"/);

// Geri al: adımlar sondan başa döner, veriyi değiştirmeyen işlem adım sayılmaz, eski adımlar sınırda silinir
const kayit = { gun: [] }, gecmis = S.history(kayit, 3);
assert.strictEqual(gecmis.undo(), undefined, 'değişiklik yokken geri alınacak adım olmamalı');
kayit.gun.push(1); gecmis.push(kayit, { what: 'bir' });
gecmis.push(kayit, { what: 'boş işlem' });
kayit.gun.push(2); gecmis.push(kayit, { what: 'iki' });
assert.strictEqual(gecmis.size(), 2);
let adim = gecmis.undo();
assert.deepStrictEqual([adim.what, adim.data], ['iki', { gun: [1] }]);
adim.data.gun.push(9); gecmis.push(adim.data, { what: 'dokuz' });            // geri aldıktan sonra yapılan değişiklik de geri alınır
assert.deepStrictEqual(gecmis.undo().data, { gun: [1] });
adim = gecmis.undo();
assert.deepStrictEqual([adim.what, adim.data, gecmis.size()], ['bir', { gun: [] }, 0]);
for (let i = 1; i <= 5; i++) gecmis.push({ gun: [i] }, { what: i });
assert.deepStrictEqual([gecmis.size(), gecmis.undo().data, gecmis.undo().what, gecmis.undo().data, gecmis.undo()], [3, { gun: [4] }, 4, { gun: [2] }, undefined]);
console.log('OK');
