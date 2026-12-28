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
  // Kendiliğinden izin sayılan hafta sonu: iki izin gününün arasında kalan (ör. cuma ve pazartesi izinli)
  // ya da leaveWeekends açıksa pazartesi–cuma izinli haftanın iki yanındaki
  function leaveBridge(data, p, ym, d) {
    if (!isWeekend(ym, d)) return false;
    const sat = isWeekend(ym, d + 1) ? d : d - 1, week = mon => [0, 1, 2, 3, 4].every(k => stored(data, p, ym, mon + k) === LEAVE);
    if (data.rules.leaveWeekends && (week(sat - 5) || week(sat + 2))) return true;
    return [-1, 1].every(step => {
      let x = d + step;
      while (isWeekend(ym, x) && stored(data, p, ym, x) !== LEAVE) x += step;
      return stored(data, p, ym, x) === LEAVE;
    });
  }
  function cell(data, p, ym, d) { return stored(data, p, ym, d) || (leaveBridge(data, p, ym, d) ? LEAVE : undefined); }
  // Kişi bu gün çalışmak istemiyor mu (hafta sonu seçimleri dahil)
  function dayOff(p, ym, d) { const t = norm(ym, d); return ((p.offDays || {})[t.ym] || []).includes(t.d); }
  // d gününü içeren kesintisiz "çalışmak istemiyor" serisi: [ilk gün, son gün]; izinli günler sayılmaz
  function offSpan(data, p, ym, d) {
    const is = x => dayOff(p, ym, x) && ![LEAVE, TRAVEL].includes(cell(data, p, ym, x));
    if (!is(d)) return null;
    let a = d, b = d; while (is(a - 1)) a--; while (is(b + 1)) b++;
    return [a, b];
  }
  function offRun(data, p, ym, d) { const s = offSpan(data, p, ym, d); return s ? s[1] - s[0] + 1 : 0; }
  // İstenmeyen günlerde pay (offSlack): serinin yalnız başından ve sonundan, toplam slack kadar güne vardiya yazılabilir; en az bir gün boş kalır.
  // on(d): o gün vardiya yazılı mı
  function trimmed([a, b], on, slack) {
    let lo = a, hi = b; while (lo <= b && on(lo)) lo++; while (hi > lo && on(hi)) hi--;
    for (let d = lo; d <= hi; d++) if (on(d)) return false;
    return lo <= hi && lo - a + b - hi <= slack;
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

  // 24 çalışan (24'ü 'yes' olan) kişinin o ay tutması gereken 16 / 8 sayıları: { vardiya: sayı }. Sayı girilmeyen tür yer almaz.
  // Saatleri eşitlemek için sayı en fazla rules.countSlack kadar oynayabilir
  const full = s => s.day && s.night;
  function quota(data, p, ym) {
    const set = (data.rules.counts || {})[ym] || {}, on = data.shifts.filter(s => s.active !== false);
    if (!on.some(s => full(s) && shiftPref(p, s.id) === 'yes')) return {};
    return Object.fromEntries(on.filter(s => !full(s) && set[s.id] !== undefined && shiftPref(p, s.id) !== 'no').map(s => [s.id, set[s.id]]));
  }

  // İzne nöbetle çıkış ve nöbetle dönüş (nöbet: geceyi de tutan 16/24). Bu ayın günleri:
  // must: nöbet yazılması gereken, blocked: izne çıkmadan önce boş kalması gereken (leaveExit gün)
  function leaveShifts(data, p, ym) {
    const n = daysIn(ym), { leaveExit, leaveReturn } = data.rules, must = new Set(), blocked = new Set();
    const nights = data.shifts.some(s => s.active !== false && s.night && shiftPref(p, s.id) !== 'no');
    const L = d => cell(data, p, ym, d) === LEAVE;
    const free = d => cell(data, p, ym, d) !== TRAVEL && !dayOff(p, ym, d) && needOf(data, ym, d, 'night') > 0;
    const seek = (d, step) => { for (let k = 0; k < 7 && !L(d); k++, d += step) if (free(d)) return d; };  // o gün uygun değilse en yakın uygun gün
    for (let a = -45; nights && a <= n + 14; a++) {
      if (!L(a)) continue;
      let b = a; while (L(b + 1)) b++;                                  // a–b: kesintisiz izin
      let first = a; while (first <= b && isWeekend(ym, first)) first++; // izin hafta içi başlar; baştaki hafta sonu boş günlere sayılır
      if (first <= b) {
        const out = leaveExit > 0 ? seek(first - leaveExit - 1, -1) : undefined, back = leaveReturn ? seek(b + 1, 1) : undefined;
        if (out !== undefined) { must.add(out); for (let d = out + 1; d < first; d++) blocked.add(d); }
        if (back !== undefined) must.add(back);
      }
      a = b;
    }
    const inMonth = set => [...set].filter(d => d >= 1 && d <= n).sort((x, y) => x - y);
    return { must: inMonth(must), blocked: inMonth(blocked) };
  }

  // d gününden önce kesintisiz çalışılan gün sayısı
  function streak(cells, d, sh) { let c = 0; while (sh[cells[d - 1 - c]]) c++; return c; }
  // Kişinin ay hücrelerine komşu ayların bitişik günlerini ekler (0, -1… ve ay sonu + 1…), kurallar ay geçişinde de işlesin
  function withEdges(data, p, ym, cells) {
    const n = daysIn(ym), out = { ...cells };
    for (let k = 1; k <= Math.max(1, data.rules.maxConsecutive); k++) { out[1 - k] = cell(data, p, ym, 1 - k); out[n + k] = cell(data, p, ym, n + k); }
    return out;
  }

  // Komşu ayın bu aya bitişik boş günleri (step -1: önceki, 1: sonraki ay); o ay kişiye dağıtılmamışsa 0
  function edgeGap(data, p, ym, step) {
    const sh = shiftMap(data), start = step < 0 ? 0 : daysIn(ym) + 1;
    if (!Object.values((data.schedules[norm(ym, start).ym] || {})[p.id] || {}).some(v => sh[v])) return 0;
    let c = 0; while (c < data.rules.maxGap && !cell(data, p, ym, start + c * step)) c++;
    return c;
  }

  // d günündeki vardiya komşu günlerle birlikte kurallara uyuyor mu
  function fits(cells, d, sh, rules) {
    const prev = sh[cells[d - 1]], next = sh[cells[d + 1]];
    if (prev && prev.hours >= rules.restAfter) return false;            // uzun nöbetin ertesi günü dinlenme
    if (next && sh[cells[d]].hours >= rules.restAfter) return false;
    let after = 0; while (sh[cells[d + 1 + after]]) after++;
    return streak(cells, d, sh) + 1 + after <= rules.maxConsecutive;    // art arda çalışma sınırı
  }

  // Elle yazılan vardiyaların günleri (p.fixedDays[ay]). Sonradan boşaltılan ya da izne çevrilen gün sayılmaz
  function fixedDays(data, p, ym) {
    const sh = shiftMap(data);
    return ((p.fixedDays || {})[ym] || []).filter(d => sh[stored(data, p, ym, d)]);
  }

  // İzin, yol izinleri ve elle yazılan vardiyalar korunur, diğer tüm hücreler yeniden dağıtılır.
  // Rastgele değişiklikler dener, çizelgeyi iyileştirenleri tutar (benzetimli tavlama). Sıkı kurallar hiç bozulmaz:
  // izin, izne çıkış boşluğu, istenmeyen gün/vardiya, dinlenme, art arda sınırı, hedef + maxExtra saat tavanı ve günlük kişi sayısı (ihtiyaç aynı zamanda üst sınırdır).
  // İstenmeyen gün, serinin başında ya da sonundaysa offSlack kadar esneyebilir; ancak onsuz yapılan denemelerde boş yer kaldıysa ve pahalı puanlanarak.
  // Kalanı puanlanır: önce boş vardiyalar ve izin çıkış/dönüş nöbetleri dolar, aylık 16 / 8 sayıları (countSlack payıyla) tutar, kimse maxGap günden uzun boş kalmaz; sonra herkes hedef saatine yaklaşır; yetmeyen saat eşit paylaşılır.
  function generate(data, ym, rnd = Math.random) {
    for (const p of data.nurses) if ((p.fixedDays || {})[ym]) p.fixedDays[ym] = fixedDays(data, p, ym);  // eski işaret kalırsa dağıtılan vardiya elle yazılmış sanılır
    let best;
    const attemptBetter = (...a) => { const r = attempt(data, ym, rnd, ...a); if (!best || r.gaps < best.gaps || (r.gaps === best.gaps && r.score < best.score)) best = r; };
    // En az 5 bağımsız denemenin en iyisi (3 deneme her 4 dağıtımın birinde saatleri tam eşitleyemiyordu). Boş vardiya, uzun boşluk ya da
    // tutmayan 16 / 8 sayısı (gaps) kaldıysa 10'a kadar dener: tek denemenin yaklaşık dörtte üçü ufak bir boşlukla biter, çoğu yeni denemeyle kapanır
    for (let k = 0; k < 5 || (k < 10 && best.gaps); k++) attemptBetter(0);
    // Hâlâ boşluk varsa en iyi çizelge, istenmeyen günler esnetilerek onarılır
    if (data.rules.offSlack > 0) for (let k = 0; k < 3 && best.gaps; k++) attemptBetter(data.rules.offSlack, best.out);
    return best.out;
  }
  // start: verilirse sıfırdan değil bu çizelgeden başlar, düşük sıcaklıkla yalnız kalan boşlukları onarır
  function attempt(data, ym, rnd, offSlack, start) {
    const n = daysIn(ym), sh = shiftMap(data), rules = data.rules, old = data.schedules[ym] || {};
    const ks = Object.keys(PERIODS), covers = Object.fromEntries(data.shifts.map(s => [s.id, ks.filter(k => s[k])]));
    const need = {}, have = {}, usable = {};                            // gün → dönem → kişi sayısı
    for (let d = 1; d <= n; d++) {
      need[d] = {}; have[d] = {};
      for (const k of ks) { need[d][k] = needOf(data, ym, d, k); have[d][k] = 0; }
      usable[d] = data.shifts.filter(s => s.active !== false && covers[s.id].some(k => need[d][k] > 0)).map(s => s.id);
    }
    const all = data.nurses.map(p => {
      const cells = {}, fixed = fixedDays(data, p, ym), target = +p.target || 0, { must, blocked } = leaveShifts(data, p, ym), left = quota(data, p, ym);
      for (const [d, v] of Object.entries(old[p.id] || {})) if (v === LEAVE || v === TRAVEL) cells[d] = v;
      const days = [], flex = {};                                       // flex: payla yazılabilecek istenmeyen gün → serisi
      for (let d = 1; d <= n; d++) if (!cells[d] && !fixed.includes(d) && leaveBridge(data, p, ym, d)) cells[d] = LEAVE;
      for (let d = 1; d <= n; d++) {
        const s = offSpan(data, p, ym, d);
        if (s && s[0] < s[1] && Math.min(d - s[0], s[1] - d) < offSlack) flex[d] = s;
        const ids = usable[d].filter(id => shiftPref(p, id) !== 'no' && (sh[id].night || !must.includes(d)));
        if (!cells[d] && !fixed.includes(d) && (!dayOff(p, ym, d) || flex[d]) && !blocked.includes(d) && ids.length) days.push({ d, ids });
      }
      const busy = new Uint8Array(n + 1);                               // 1: vardiya ya da izin var, boşluk sayılmaz
      for (const d in cells) busy[d] = 1;
      const edged = withEdges(data, p, ym, cells);
      for (const s of Object.values(flex)) for (let d = s[0]; d <= s[1]; d++) if (d < 1 || d > n) edged[d] = cell(data, p, ym, d);  // serinin komşu aydaki günleri
      return { p, cells: edged, flex, bent: 0, busy, lead: edgeGap(data, p, ym, -1), tail: edgeGap(data, p, ym, 1), must, fixed, days, left, soft: new Set((p.softShifts || []).filter(id => !(id in left))), softs: 0, hours: 0, target, max: target + rules.maxExtra };
    });
    const put = (q, d, id) => {
      const cur = q.cells[d];
      if (cur) { for (const k of covers[cur]) have[d][k]--; q.hours -= sh[cur].hours; q.softs -= q.soft.has(cur); if (q.flex[d]) q.bent--; if (cur in q.left) q.left[cur]++; delete q.cells[d]; q.busy[d] = 0; }
      if (id) { q.cells[d] = id; q.busy[d] = 1; for (const k of covers[id]) have[d][k]++; q.hours += sh[id].hours; q.softs += q.soft.has(id); if (q.flex[d]) q.bent++; if (id in q.left) q.left[id]--; }
    };
    const out = Object.fromEntries(data.nurses.map(p => [p.id, {}]));
    for (const q of all) {
      for (const d of q.fixed) put(q, d, old[q.p.id][d]);
      for (const [d, v] of Object.entries(old[q.p.id] || {})) if (v === LEAVE || v === TRAVEL || q.fixed.includes(+d)) out[q.p.id][d] = v;
    }
    const people = all.filter(q => q.days.length);
    if (!people.length) return { out, gaps: 0, score: 0 };
    const cap = {};                                                     // günlük üst sınır: ihtiyaç; elle daha fazlası yazıldıysa o kadar
    for (const d in need) { cap[d] = {}; for (const k of ks) cap[d][k] = Math.max(need[d][k], have[d][k]); }
    if (start) for (const q of people) for (const { d } of q.days) if (sh[start[q.p.id][d]]) put(q, d, start[q.p.id][d]);

    // Eksik karesel: eksikler tek güne yığılmaz, aya yayılır
    const slot = (d, k) => { const m = need[d][k] - have[d][k]; return 160 * m * m; };
    // Hedefin altı en pahalı ve karesel (eksik saat tek kişide toplanmasın), sonra hedefi aşmak, sonra "gerekirse" vardiyası: 24'çü 9 nöbet (216) yerine 8 nöbet + 16 (208) alır
    const person = q => (q.hours < q.target ? 1.5 * (q.target - q.hours) + 0.15 * (q.target - q.hours) ** 2 : 3 * (q.hours - q.target)) + 4 * q.softs * q.softs;
    const slack = rules.countSlack || 0;
    const off = q => { let c = 0; for (const id in q.left) c += Math.max(0, Math.abs(q.left[id]) - slack); return c; };  // aylık 16 / 8 sayısından pay dışı sapma
    const drift = q => { let c = 0; for (const id in q.left) c += Math.abs(q.left[id]); return c; };                  // pay içindeki sapma: yalnız saat eşitlemeye değerse
    const maxGap = rules.maxGap || Infinity;
    const idle = q => {                                                 // sınırı aşan boş gün + yazılmamış izin nöbeti sayısı
      let c = 0, run = q.lead;
      for (const d of q.must) if (!q.busy[d]) c++;
      for (let d = 1; d <= n; d++) if (q.busy[d]) run = 0; else if (++run > maxGap) c++;
      return run ? c + Math.max(0, Math.min(q.tail, run + q.tail - maxGap)) : c;
    };
    const pick = a => a[Math.floor(rnd() * a.length)];
    const cost = (touched, qs) => {
      let c = 0;
      for (const d of touched) for (const k of ks) c += slot(d, k);
      for (const q of qs) c += person(q) + 160 * idle(q) + 160 * off(q) + 4 * drift(q) + 120 * q.bent + 4 * q.bent * q.bent;
      return c;
    };
    const at = {};                                                      // gün → o gün çalışabilecekler
    for (const q of people) for (const a of q.days) (at[a.d] = at[a.d] || []).push([q, a]);
    const same = (ch, d) => ks.every(k => ch.reduce((t, [x, , id]) => t + !!(sh[id] || {})[k] - !!(sh[x.cells[d]] || {})[k], 0) === 0);
    const STEPS = 800000, hot = start ? 80 : 160;
    for (let i = 0; i < STEPS; i++) {
      const T = hot * Math.pow(0.8 / hot, i / STEPS);
      const q = pick(people), kind = rnd();
      let a = pick(q.days);
      if (kind > 0.55) for (let t = 0; t < 4 && !q.cells[a.d]; t++) a = pick(q.days);  // taşıma ve takas için dolu bir gün ara
      const cur = q.cells[a.d];
      let ch, qs = [q], ds = [a.d];                                     // ch: [kişi, gün, yeni vardiya] listesi
      if (kind < 0.4) {                                                 // aynı gün 3 kişi arasında yeniden paylaştır (ör. bir 24 yerine iki kişiye 8 + 16)
        const trio = [[q, a], pick(at[a.d]), pick(at[a.d])];
        if (trio[1][0] === q || trio[2][0] === q || trio[1][0] === trio[2][0]) continue;
        ch = trio.map(([x, b]) => [x, a.d, rnd() < 0.4 ? undefined : pick(b.ids)]);
        if (!same(ch, a.d)) continue;
        qs = trio.map(t => t[0]);
      } else if (kind < 0.55) {                                                // kişinin iki gününü birlikte değiştir (ör. 16 + 8 yerine 24)
        const b = pick(q.days), ida = rnd() < 0.5 ? undefined : pick(a.ids), idb = rnd() < 0.5 ? undefined : pick(b.ids);
        if (a === b || (ida === cur && idb === q.cells[b.d])) continue;
        ch = [[q, a.d, ida], [q, b.d, idb]]; ds = [a.d, b.d];
      } else if (!cur || kind < 0.62) {                                         // ekle / çıkar / türünü değiştir
        const id = cur && rnd() < 0.5 ? undefined : pick(a.ids);
        if (id === cur) continue;
        ch = [[q, a.d, id]];
      } else if (kind < 0.85) {                                         // iki kişi farklı günlerdeki aynı tür vardiyayı takas eder
        let r = pick(people), b = pick(q.days);
        for (let t = 0; t < 6 && (q.cells[b.d] || r.cells[b.d] !== cur); t++) { r = pick(people); b = pick(q.days); }
        const ra = r.days.find(x => x.d === a.d);
        if (r === q || q.cells[b.d] || r.cells[b.d] !== cur || r.fixed.includes(b.d) || !b.ids.includes(cur) || !ra || r.cells[a.d] || !ra.ids.includes(cur)) continue;
        ch = [[q, a.d, undefined], [q, b.d, cur], [r, b.d, undefined], [r, a.d, cur]]; qs = [q, r]; ds = [a.d, b.d];
      } else if (kind < 0.9) {                                        // aynı kişinin başka gününe taşı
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
      const ok = ch.every(([x, d, id]) => (!x.flex[d] || trimmed(x.flex[d], k => sh[x.cells[k]], offSlack)) && (!id || (x.hours <= x.max && fits(x.cells, d, sh, rules))))
        && ds.every(d => ks.every(k => have[d][k] <= cap[d][k]));
      const delta = ok ? cost(ds, qs) - before : Infinity;
      if (delta > 0 && rnd() >= Math.exp(-delta / T)) undo.reverse().forEach(c => put(...c));
    }
    for (const q of people) for (let d = 1; d <= n; d++) if (sh[q.cells[d]]) out[q.p.id][d] = q.cells[d];
    let gaps = 0; for (let d = 1; d <= n; d++) for (const k of ks) gaps += Math.max(0, need[d][k] - have[d][k]);
    for (const q of people) gaps += idle(q) + off(q);
    return { out, gaps, score: cost(Object.keys(usable), people) };
  }

  // Ayın vardiyalarını (elle yazılanlar dahil) siler; izin ve yol izni kalır
  function clearShifts(data, ym) {
    for (const p of data.nurses) if (p.fixedDays) delete p.fixedDays[ym];
    for (const c of Object.values(data.schedules[ym] || {})) for (const d in c) if (c[d] !== LEAVE && c[d] !== TRAVEL) delete c[d];
  }

  // Mevcut çizelgeyi denetler (elle yapılan değişiklikler dahil).
  function check(data, ym) {
    const n = daysIn(ym), sh = shiftMap(data), s = data.schedules[ym] || {};
    const missing = {}, excess = {}, issues = {}, hours = {}, counts = {}, bent = {};  // bent: payla yazılan istenmeyen günler
    for (let d = 1; d <= n; d++) {
      for (const k in PERIODS) {
        const m = needOf(data, ym, d, k) - haveOf(data, ym, d, k);
        if (m > 0) (missing[d] = missing[d] || []).push(`${PERIODS[k]}: ${m} eksik`);
        if (m < 0) (excess[d] = excess[d] || []).push(`${PERIODS[k]}: ${-m} fazla`);
      }
    }
    for (const p of data.nurses) {
      const c = withEdges(data, p, ym, s[p.id]); hours[p.id] = 0;
      if (Object.values(s[p.id] || {}).some(v => sh[v])) {              // dağıtılmamış ayda boşluk aranmaz
        let run = edgeGap(data, p, ym, -1);
        for (let d = 1; d <= n; d++) if (cell(data, p, ym, d)) run = 0; else if (++run > data.rules.maxGap) issues[p.id + '-' + d] = `Art arda ${data.rules.maxGap} günden fazla boş kalıyor`;
      }
      for (let d = 1; d <= n; d++) {
        if (offRun(data, p, ym, d) > data.rules.maxOff) issues[p.id + '-' + d] = `Art arda ${data.rules.maxOff} günden fazla çalışmama isteği`;
        if (c[d] === TRAVEL && !travelOk(data, p, ym, d)) issues[p.id + '-' + d] = `Yol izni, iznin hemen öncesindeki en fazla ${data.rules.maxTravel} gün olabilir`;
        if (!sh[c[d]]) continue;
        hours[p.id] += sh[c[d]].hours;
        const prev = sh[c[d - 1]];
        if (leaveBridge(data, p, ym, d)) issues[p.id + '-' + d] = 'İzne bağlı hafta sonu: bu gün izinli sayılıyor';
        else if (dayOff(p, ym, d) && !trimmed(offSpan(data, p, ym, d), k => sh[cell(data, p, ym, k)], data.rules.offSlack || 0)) issues[p.id + '-' + d] = 'Bu gün çalışmak istemiyor';
        else if (shiftPref(p, c[d]) === 'no') issues[p.id + '-' + d] = `Ekip'te bu kişi için “${sh[c[d]].name}” kapalı (✕)`;
        else if (prev && prev.hours >= data.rules.restAfter) issues[p.id + '-' + d] = `Önceki gün ${prev.hours} saat çalıştı, bu gün dinlenmeli`;
        else if (streak(c, d, sh) >= data.rules.maxConsecutive) issues[p.id + '-' + d] = `Art arda ${data.rules.maxConsecutive} günden fazla çalışıyor`;
        if (dayOff(p, ym, d) && !issues[p.id + '-' + d]) bent[p.id + '-' + d] = true;
      }
    }
    for (const p of data.nurses) {
      const c = s[p.id] || {}; if (!Object.values(c).some(v => sh[v])) continue;
      const { must, blocked } = leaveShifts(data, p, ym);
      for (const [id, want] of Object.entries(quota(data, p, ym))) {
        const have = Object.values(c).filter(v => v === id).length;
        if (Math.abs(have - want) > (data.rules.countSlack || 0)) (counts[p.id] = counts[p.id] || []).push(`${sh[id].name}: ${have}/${want}`);
      }
      for (let d = 1; d <= n; d++) {
        const k = p.id + '-' + d;
        if (must.includes(d) && !(sh[c[d]] || {}).night) issues[k] = issues[k] || 'İzne çıkış ya da izinden dönüş nöbeti: bu gün 16 ya da 24 olmalı';
        else if (blocked.includes(d) && sh[c[d]]) issues[k] = issues[k] || `İzne çıkmadan önceki ${data.rules.leaveExit} gün boş olmalı`;
      }
    }
    return { missing, excess, issues, hours, counts, bent };
  }

  // Geri al: her değişiklikten önceki hali metin olarak saklar; info: ne değişti, hangi ekranda
  function history(data, max = 50) {
    let now = JSON.stringify(data), steps = [];
    return {
      size: () => steps.length,
      push(data, info) { const old = now; now = JSON.stringify(data); if (now !== old) steps = [...steps, { ...info, old }].slice(-max); },
      undo() { const s = steps.pop(); if (s) { now = s.old; return { ...s, data: JSON.parse(s.old) }; } },
    };
  }

  const api = { LEAVE, TRAVEL, cell, leaveBridge, PERIODS, shiftPref, full, quota, leaveShifts, needOf, haveOf, daysIn, isWeekend, weekendDays, norm, dayOff, offRun, leaveAfter, migrate, fixedDays, generate, clearShifts, check, history };
  if (typeof module !== 'undefined') module.exports = api; else root.Scheduler = api;
})(this);
