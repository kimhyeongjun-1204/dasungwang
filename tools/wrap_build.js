// 라뚱 결산 데이터 만들기 (2026-12-22). 밴드에서 모은 로컬 파일(저장소 밖, 실명) → DB year_wrap에 넣을 SQL
// node tools/wrap_build.js --players players.txt --days attendance_raw.txt --full full.json --events events.json --asof 2026-12-23 --out wrap.sql
//   players.txt: "pid|이름" 한 줄씩 (days의 번호 = 이 파일의 줄 순서)
//   attendance_raw.txt: "월-일|신청서 제목|현재 인원|정원|앱에 없는 이름 수|번호.번호;" (밴드 글 안에 보이는 명단, 20명까지만 보임)
//   full.json: [{ d: '월-일' 또는 'YYYY-MM-DD', t: 제목, names: ['이름(급수)', ...] }] — 20명 넘는 신청서의 '참가자' 창 전체 명단
//   events.json: 행사·대회·찬조·배지 (이름으로 적고 여기서 pid로 바꿈. x = 앱에 없는 사람 이름 그대로)
'use strict';
const RUN = /민턴|민톤|민텈|운동/;
function stripGrade(n) { return String(n).replace(/\s*\(.*$/, '').trim(); }
function uniq(a) { const s = {}; return a.filter(x => x && !s[x] && (s[x] = 1)); }
function nameMap(players) { const m = {}; players.forEach(p => { m[p.name] = p.id; }); return m; }
function fullDate(d, year) { return /^\d{4}-/.test(d) ? d : year + '-' + d; }

function parseDays(raw, players, year) {
  return String(raw).replace(/\n/g, '').split(';').filter(s => s.trim()).map(r => {
    const f = r.split('|');
    const p = uniq((f[5] || '').split('.').filter(x => x !== '').map(i => { const pl = players[+i]; if (!pl) throw new Error('없는 번호 ' + i); return pl.id; }));
    return { d: fullDate(f[0], year || 2026), t: f[1], run: RUN.test(f[1]) ? 1 : 0, n: +f[2] || 0, p };
  });
}
function applyFull(days, full, players, year) {
  const nm = nameMap(players); let unknown = 0;
  (full || []).forEach(x => {
    const d = fullDate(x.d, year || 2026), day = days.filter(y => y.d === d && y.t === x.t)[0];
    if (!day) throw new Error('없는 신청서 ' + d + ' ' + x.t);
    const ids = [];
    x.names.forEach(n => { const id = nm[stripGrade(n)]; if (id) ids.push(id); else unknown++; });
    day.p = uniq(ids);
  });
  return { days, unknown };
}
// 같은 날 정기 운동 신청이 둘이면(1/9 투표 + 오후 신청서) 하루로 합침. n은 큰 쪽
function mergeDays(days) {
  const at = {}, out = [];
  days.forEach(x => {
    if (!x.run) { out.push(x); return; }
    const y = at[x.d]; if (!y) { out.push(at[x.d] = Object.assign({}, x, { p: x.p.slice() })); return; }
    y.p = uniq(y.p.concat(x.p)); y.n = Math.max(y.n, x.n);
  });
  return out;
}
// 신청 2명 미만(민턴이 안 됨)이거나 취소가 확인된 날은 운동일에서 뺌 (2026-12-22: 취소된 날까지 '운동한 날'로 세던 것)
function dropCancelled(days, cancelled) {
  (cancelled || []).forEach(d => { if (!days.some(x => x.d === d && x.run)) throw new Error('없는 날 ' + d); });
  return days.map(x => (x.run && (x.n < 2 || (cancelled || []).indexOf(x.d) >= 0) ? Object.assign({}, x, { run: 0 }) : x));
}
function buildEvents(events, days, players, opt) {
  const nm = nameMap(players);
  const loose = (list) => (list || []).map(n => nm[stripGrade(n)]).filter(Boolean);
  const ids = (list, where) => (list || []).map(n => { const id = nm[stripGrade(n)]; if (!id) throw new Error('앱 회원이 아닌 이름 "' + n + '" (' + where + ') — 외부 사람이면 x에'); return id; });
  return events.map(e => {
    const w = e.d + ' ' + (e.title || e.kind), o = { d: e.d, kind: e.kind };
    if (e.title) o.title = e.title;
    if (e.kind === 'club') {
      if (e.fromDay) {
        const [md, t] = e.fromDay.split('|'), day = days.filter(y => y.d.slice(5) === md && y.t === t)[0];
        if (!day) throw new Error('fromDay 신청서 없음 ' + e.fromDay);
        o.p = day.p.slice();
      } else o.p = ids(e.p, w);
      if (e.win) o.win = ids(e.win, w);
      if (e.note) o.note = e.note;
    } else if (e.kind === 'cup') {
      if (e.p) o.p = uniq(loose(e.p));   // 참가 명단(신청서 그대로, 앱 회원만)
      o.teams = e.teams.map(t => { const r = { g: t.g, p: ids(t.p, w) }; if (t.x) r.x = t.x; r.place = t.place || null; return r; });
    } else if (e.kind === 'tour') {
      o.entries = e.entries.map(en => { const r = { div: en.div, p: ids(en.p, w) }; if (en.x) r.x = en.x; r.res = en.res || null; return r; });
    } else {
      o.p = ids(e.p, w);
      if (e.what) o.what = e.what;
    }
    if (e.post && e.kind !== 'club') o.post = e.post;
    return o;
  });
}
function toSql(data) {
  return "insert into public.year_wrap (year, data) values (" + (+data.year) + ", '" + JSON.stringify(data).replace(/'/g, "''") + "'::jsonb)\n" +
    'on conflict (year) do update set data = excluded.data, updated_at = now();\n';
}

if (require.main === module) {
  const fs = require('fs'), a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const players = fs.readFileSync(a.players, 'utf8').split('\n').filter(Boolean).map(l => { const [id, name] = l.split('|'); return { id, name }; });
  const year = +(a.year || 2026);
  let days = parseDays(fs.readFileSync(a.days, 'utf8'), players, year);
  let unknown = 0;
  if (a.full) { const r = applyFull(days, JSON.parse(fs.readFileSync(a.full, 'utf8')), players, year); days = r.days; unknown = r.unknown; }
  days = mergeDays(days);
  days = dropCancelled(days, a.cancel ? a.cancel.split(',') : []);
  const events = buildEvents(JSON.parse(fs.readFileSync(a.events, 'utf8')), days, players);
  const data = { year, asOf: a.asof, days: days.filter(d => d.d >= year + '-01-01' && (!a.asof || d.d <= a.asof)), events };
  fs.writeFileSync(a.out, toSql(data));
  if (a.json) fs.writeFileSync(a.json, JSON.stringify(data));
  console.log('days', data.days.length, 'run', data.days.filter(d => d.run).length, 'events', events.length, 'full-unknown', unknown, 'bytes', fs.statSync(a.out).size);
}
module.exports = { mergeDays, dropCancelled, parseDays, applyFull, buildEvents, toSql };
