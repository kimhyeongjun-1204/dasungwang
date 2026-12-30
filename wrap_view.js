// 라뚱 2026 결산 화면 (2026-12-22). 계산은 wrap.js, 여기는 HTML·그림만
// 디자인(12/22 17:45 김형준 "AI 티 안 나게" → 선택): 첫 장 = 선수 카드, 출석 = 도장판, 마지막·저장 이미지 = 고깃집 주문서.
// 급수 캐릭터가 주인공, 캐릭터 머리띠 줄(빨강·남색)을 모든 장에
// ctx = { esc, md, pm(), gradeCh, groups, year }
var WrapView = (function () {
  'use strict';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'], MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉' };
  var BAND = '<div class="wr-band" aria-hidden="true"></div>';

  function nm(ctx, pid) { var p = ctx.pm()[pid]; return ctx.esc(p ? p.name : '(알 수 없음)'); }
  function chOf(ctx, pid) { var p = ctx.pm()[pid]; return (p && (ctx.gradeCh[p.grade] || (ctx.groupCh || {})[p.group])) || ''; }
  function face(ctx, pid) { var ch = chOf(ctx, pid); return '<i class="face ' + (ch ? 'face-' + ch : 'wr-noface') + '" aria-hidden="true"></i>'; }
  function bigSrc(ch) { return ch ? 'icons/face-' + ch + '.webp' : 'icons/icon-192.png'; }   // 256px 얼굴(급수 없으면 클럽 아이콘)
  function big(ctx, pid) { return '<img src="' + bigSrc(chOf(ctx, pid)) + '" alt="">'; }
  function who(ctx, ps, xs) { return (ps || []).map(function (p) { return nm(ctx, p); }).concat((xs || []).map(ctx.esc)).join('·'); }
  function gname(ctx, gid) { var g = (ctx.groups || []).filter(function (x) { return x.id === gid; })[0]; return g ? ctx.esc(g.name) + '조' : ''; }
  function mascot(ctx, pid) { return '<div class="wr-mas" aria-hidden="true">' + big(ctx, pid) + '</div>'; }   // 기록이 적어 자리가 남을 때만 보임(wrap.css @container)
  function row(k, v) { return '<li><span>' + k + '</span><b>' + v + '</b></li>'; }

  // 12/23 13:22 김형준 "이전처럼 클릭해서 보는거란걸 더 돋보이게": 일수를 미리 보여 주지 않고 물어본 뒤 큰 버튼, 캐릭터 넷은 버튼 위에
  function homeCard(ctx, data) {
    if (!data || !data.year) return '';
    return '<button class="wr-home" data-act="wr-open"><b>라뚱 ' + data.year + ' 결산</b><small>올해 나는<br>몇 번 나왔을까?</small>' +
      '<span class="wr-home-f" aria-hidden="true">' + ['lb', 'bf', 'pk', 'ck'].map(function (c) { return '<i class="face face-' + c + '"></i>'; }).join('') + '</span>' +
      '<span class="wr-home-go">내 결산 열어 보기<i aria-hidden="true">›</i></span></button>';
  }
  function myRow(ctx, data) {
    if (!data || !data.year) return '';
    return '<button class="card my-rec wr-myrow" data-act="wr-open">📒 ' + data.year + ' 결산 보기 <span class="muted">›</span></button>';
  }

  // 도장판: 도장 하나 = 운동 하루. 처음 나오기 전 달과 아직 안 온 달은 비움
  function stamps(ctx, c, pid) {
    var ch = chOf(ctx, pid), one = '<i class="wr-stamp ' + (ch ? 'face-' + ch : 'wr-dot') + '"></i>', max = Math.max.apply(null, c.months.concat([12]));
    var from = +c.first.slice(5, 7), to = c.asOf ? +c.asOf.slice(5, 7) : 12;
    return '<ol class="wr-board" style="--m:' + max + '">' + c.months.map(function (n, i) {
      var m = i + 1;
      return '<li aria-label="' + m + '월 ' + n + '번"><b>' + m + '월</b><span>' + (n ? new Array(n + 1).join(one) : m >= from && m <= to ? '<small>쉬었어요</small>' : '') + '</span></li>';
    }).join('') + '</ol>';
  }

  function intro(ctx, c, pid, cs) {
    var get = function (id) { return cs.filter(function (x) { return x.id === id; })[0]; }, p = ctx.pm()[pid], r = [];
    var add = function (k, n, u) { r.push('<li><span>' + k + '</span><span><b class="num">' + n + '</b><small>' + u + '</small></span></li>'); };
    var at = get('attend'), dw = get('dsw'), cu = get('cup'), to = get('tour'), tr = get('treat');
    if (at) { add('운동', at.big, '일'); add('최장 연속 출석', at.streak, '주'); }
    if (dw) add('다승왕전', dw.w, '승');
    var best = cu ? cu.list.map(function (x) { return x.place; }).filter(Boolean).sort(function (a, b) { return a - b; })[0] : null;
    if (best) add('뚱뚱배 최고', best, '위');
    if (to) add('외부 대회', to.list.length, '종목');
    if (tr) add('찬조', tr.list.length, '번');
    return '<div class="wr-player"><p class="wr-pl-top"><span class="num">' + c.year + '</span><span>' + ((p && p.grade) ? ctx.esc(p.grade) : (p && gname(ctx, p.group)) || '라뚱') + '</span></p><div class="wr-pl-pic">' + BAND + big(ctx, pid) + '</div>' +
      '<h2>' + nm(ctx, pid) + '</h2>' + (r.length ? '<ul class="wr-pl-st">' + r.slice(0, 4).join('') + '</ul>' : '<p>앱과 밴드에 남은 올해 기록이 아직 없어요.</p>') + '</div>';
  }

  function card(ctx, c, pid, cs) {
    var esc = ctx.esc, md = ctx.md;
    switch (c.id) {
      case 'intro': return intro(ctx, c, pid, cs || []);
      case 'attend':
        return BAND + '<h2>' + nm(ctx, pid) + ' 님은 올해<br><em class="num">' + c.big + '번</em> 나왔어요</h2><p class="wr-sub">도장 하나가 운동 하루예요. 밴드 참가신청 기준.</p>' + stamps(ctx, c, pid) +
          '<p class="wr-foot"><span class="num">' + c.people + '명 중 ' + c.rank + '등</span><span class="num">' + c.streak + '주 연속 출석</span><span>' + c.topDows.map(function (d) { return DOW[d]; }).join('·') + '요일 단골</span></p>';
      case 'mates':
        return BAND + '<h2>같은 날 제일 많이<br>마주친 사람</h2><ol class="wr-mates">' + c.list.map(function (x) {
          return '<li>' + big(ctx, x.p) + '<b>' + nm(ctx, x.p) + '</b><span class="num">' + x.n + '일</span></li>';
        }).join('') + '</ol>';
      case 'dsw':
        return BAND + '<h2>돼지지옥 다승왕전</h2><div class="wr-score"><div><b class="num">' + c.w + '</b><span>승</span></div><div><b class="num">' + c.l + '</b><span>패</span></div></div><ul class="wr-rows">' +
          row(gname(ctx, c.group) || '순위', '<span class="num">' + (c.rank ? c.rank + '위' : '-') + ' · ' + c.weeks + '주 출전</span>') +
          (c.partner ? row('제일 많이 같이 이긴 짝', nm(ctx, c.partner.p) + ' <small class="num">' + c.partner.g + '경기 ' + c.partner.w + '승</small>') : '') +
          (c.rival ? row('제일 많이 만난 상대', nm(ctx, c.rival.p) + ' <small class="num">' + c.rival.w + '승 ' + c.rival.l + '패</small>') : '') +
          (c.bestWeek ? row('제일 잘한 날', '<span class="num">' + md(c.bestWeek.date) + ' ' + c.bestWeek.w + '승 ' + c.bestWeek.l + '패</span>') : '') +
          (c.pred && (c.pred.hit + c.pred.miss) ? row('돼블스플랜', '<span class="num">' + (c.pred.hit + c.pred.miss) + '번 중 ' + c.pred.hit + '번 적중</span>') : '') + '</ul>' + mascot(ctx, pid);
      case 'fans':   // 12/30: 돼블스플랜에서 나에게 건 사람 / 내가 건 사람. 상대에게 건 사람은 안 보여 줌
        var bk = function (x) { return x.n + '번 걸어서 ' + x.hit + '번 맞힘'; };
        return BAND + (c.fans ? '<h2>나의 응원단</h2><p class="wr-sub">돼블스플랜에서 내가 이긴다고 걸어 준 사람이에요.</p>' + backers(ctx, c.fans.list, bk) : '') +
          (c.trust ? '<h2' + (c.fans ? ' class="aw-h2"' : '') + '>내가 제일 믿은 사람</h2>' + backers(ctx, c.trust.list.slice(0, c.fans ? 3 : 5), bk) : '');
      case 'cup':
        return BAND + '<h2>뚱뚱배에<br><em class="num">' + c.list.length + '번</em> 나갔어요</h2><ul class="wr-list">' + c.list.map(function (x) {
          var sub = [x.g ? esc(x.g) + (/조$/.test(x.g) ? '' : '조') : '', who(ctx, x.mates, x.x), x.w != null && x.l != null && (x.w + x.l) ? '<span class="num">' + x.w + '승 ' + x.l + '패</span>' : ''].filter(Boolean).join(', ');
          return '<li><span class="num">' + md(x.d) + '</span><span><b>' + esc(x.title) + '</b><small>' + sub + '</small></span><strong class="num">' + (x.place ? x.place + '위' : '') + '</strong></li>';
        }).join('') + '</ul>' + mascot(ctx, pid);
      case 'tour':
        var mt = [1, 2, 3].filter(function (k) { return c.medals[k]; }).map(function (k) { return MEDAL[k] + ' ' + c.medals[k]; }).join('  ');
        return BAND + '<h2>외부 대회<br><em class="num">' + c.list.length + '종목</em>에 나갔어요</h2>' + (mt ? '<p class="wr-medals num">' + mt + '</p>' : '') + '<ul class="wr-list">' + c.list.map(function (x) {
          return '<li><span class="num">' + md(x.d) + '</span><span><b>' + esc(x.title) + '</b><small>' + [esc(x.div), who(ctx, x.mates, x.x)].filter(Boolean).join(', ') + '</small></span><strong>' + (x.res ? MEDAL[x.res] : '') + '</strong></li>';
        }).join('') + '</ul><p class="wr-sub">밴드 글과 단톡 기준이에요. 결과를 못 찾은 대회는 출전만 적었어요.</p>' + mascot(ctx, pid);
      case 'club':
        var ev = c.wins.map(function (x) { return { d: x.d, t: x.title, s: x.note, m: '🏆' }; }).concat(c.badges.map(function (x) { return { d: x.d, t: x.title, m: '⭐' }; }), c.list.map(function (x) { return { d: x.d, t: x.title }; }));
        ev = ev.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { return a.x.d < b.x.d ? -1 : a.x.d > b.x.d ? 1 : a.i - b.i; }).map(function (q) { return q.x; });
        return BAND + '<h2>' + (c.list.length ? '라뚱 행사에<br><em class="num">' + c.list.length + '번</em> 함께했어요' : '올해 이런 일이<br>있었어요') + '</h2><ul class="wr-list">' +
          ev.map(function (x) { return '<li><span class="num">' + md(x.d) + '</span><span><b>' + esc(x.t) + '</b>' + (x.s ? '<small>' + esc(x.s) + '</small>' : '') + '</span><strong>' + (x.m || '') + '</strong></li>'; }).join('') + '</ul>' + mascot(ctx, pid);
      case 'treat':
        return BAND + '<h2>찬조 <em class="num">' + c.list.length + '번</em>,<br>잘 먹었습니다</h2>' + (c.rank ? '<p class="wr-sub num">라뚱 찬조 ' + c.rank + '위</p>' : '') + '<ul class="wr-list">' +
          c.list.map(function (x) { return '<li><span class="num">' + md(x.d) + '</span><span><b>' + esc(x.what) + '</b></span><strong></strong></li>'; }).join('') + '</ul>' + mascot(ctx, pid);
      case 'club-total':
        var k = c.club, top = function (h, l, u) { return l.length ? '<section><h3>' + h + '</h3><ol>' + l.slice(0, 3).map(function (x) { return '<li>' + face(ctx, x.p) + nm(ctx, x.p) + '<span class="num">' + x.n + u + '</span></li>'; }).join('') + '</ol></section>' : ''; };
        return BAND + '<h2>라뚱은 올해<br><em class="num">' + k.runDays + '일</em> 모였어요</h2><ul class="wr-rows">' + row('참가 신청', '<span class="num">' + k.signups.toLocaleString() + '번</span>') +
          (k.busiest ? row('제일 붐빈 날', '<span class="num">' + md(k.busiest.d) + ' ' + k.busiest.n + '명</span>') : '') + row('외부 대회 입상', '<span class="num">' + k.medals + '번</span>') + '</ul>' +
          '<div class="wr-tops">' + top('출석왕', k.top, '일') + top('찬조왕', c.treatTop, '번') + '</div>';
      case 'outro':
        return BAND + '<div class="wr-cvbox"><canvas class="wr-cv" width="1080" height="1350" role="img" aria-label="' + nm(ctx, pid) + '님의 결산 주문서"></canvas></div>' +
          '<div class="wr-out-btns"><button class="btn primary" data-act="wr-save">이미지 저장</button><button class="btn" data-act="wr-pick">다른 회원 결산 보기</button></div>';
    }
    return '';
  }

  // ---- 라뚱 어워드 (12/30 14:18) ----
  function awardHome(ctx, year) {
    return '<button class="aw-home" data-act="aw-open"><small>돼지지옥 마지막 날까지 다 세었어요</small><b>' + year + ' 라뚱 어워드</b><span>수상자 보기<i aria-hidden="true">›</i></span></button>';
  }
  function faces(ctx, ps) { return '<div class="aw-f n' + Math.min(ps.length, 4) + '">' + ps.slice(0, 4).map(function (p) { return big(ctx, p); }).join('') + '</div>'; }
  function names(ctx, ps) { return ps.slice(0, 4).map(function (p) { return nm(ctx, p); }).join(' · ') + (ps.length > 4 ? ' 외 ' + (ps.length - 4) + '명' : ''); }
  function prize(ctx, title, ps, why) { return '<li>' + faces(ctx, ps) + '<div><h3>' + title + '</h3><b>' + names(ctx, ps) + '</b><p>' + why + '</p></div></li>'; }
  // 동률인 쌍: 서로 모두 짝이면(셋이면 세 쌍) 한 줄, 아니면 쌍마다 한 줄
  function pairs(ctx, title, t, one, many) {
    var u = []; t.list.forEach(function (p) { p.forEach(function (x) { if (u.indexOf(x) < 0) u.push(x); }); });
    return t.list.length > 1 && t.list.length === u.length * (u.length - 1) / 2 ? prize(ctx, title, u, many) : t.list.map(function (p) { return prize(ctx, title, p, one); }).join('');
  }
  function backers(ctx, l, f) { return '<ol class="aw-back">' + l.slice(0, 5).map(function (x) { return '<li><span class="num">' + x.rank + '</span>' + big(ctx, x.p) + '<b>' + nm(ctx, x.p) + '</b><small class="num">' + f(x) + '</small></li>'; }).join('') + '</ol>' + (l.length > 5 ? '<p class="wr-sub num">같은 순위로 ' + (l.length - 5) + '명 더 있어요</p>' : ''); }
  function awardCard(ctx, c) {
    var md = ctx.md, n = function (x) { return '<em class="num">' + x + '</em>'; };
    switch (c.id) {
      case 'aw-game':
        return BAND + '<h2>돼지지옥 다승왕</h2><ul class="aw-kings">' + c.groups.map(function (g) { return '<li><h3>' + gname(ctx, g.id) + (g.shared ? ' <small>공동</small>' : '') + '</h3><div>' + g.rows.map(function (r) {
          return '<span>' + big(ctx, r.id) + '<b>' + nm(ctx, r.id) + '</b><small class="num">' + r.total + '승</small></span>'; }).join('') + '</div></li>'; }).join('') + '</ul>' +
          (c.extra ? '<ul class="aw-list">' + prize(ctx, '연장근무왕', c.extra.list, '기록에 안 들어가는 추가출전에서 ' + n(c.extra.w + '승') + (c.extra.l ? ' ' + c.extra.l + '패' : '')) + '</ul>' : '');
      case 'aw-upset':
        return BAND + '<h2>이변의 경기</h2><p class="wr-sub">돼블스플랜에서 모두의 예상을 뒤집은 승리예요.</p><ol class="aw-up">' + c.list.map(function (x) {
          return '<li>' + faces(ctx, x.w) + '<div><b>' + names(ctx, x.w) + '</b><p>' + n(x.m + '명') + '이 상대가 이긴다고 했는데, 이겼어요!</p><small class="num">' + md(x.d) + ' 상대 ' + names(ctx, x.x) + (x.n ? ', 맞힌 사람 ' + x.n + '명' : ', 맞힌 사람 없음') + '</small></div></li>'; }).join('') + '</ol>' +
          (c.solo.length ? '<ul class="aw-list">' + c.solo.slice(0, 2).map(function (x) { return prize(ctx, '나 홀로 적중상', [x.only], n(x.m + '명') + '이 틀릴 때 혼자 맞혔어요<br><small class="num">' + md(x.d) + ' ' + names(ctx, x.w) + ' 승</small>'); }).join('') + '</ul>' : '');
      case 'aw-pred':
        return BAND + '<h2>돼블스플랜 상</h2><ul class="aw-list">' + (c.king ? prize(ctx, c.king.list.length > 1 ? '공동 예측왕' : '예측왕', c.king.list, '시즌 보너스 ' + n('+' + c.king.n + '승')) : '') +
          (c.sharp ? prize(ctx, '족집게상', c.sharp.list, '고른 경기 ' + c.sharp.of + '개 중 ' + n(c.sharp.hit + '개') + ' 적중 (' + Math.round(c.sharp.hit / c.sharp.of * 100) + '%)') : '') +
          (c.pop ? prize(ctx, '인기왕', c.pop.list, '이길 것 같다는 표를 ' + n(c.pop.n + '번') + ' 받았어요') : '') +
          (c.twins && c.twins.n > 1 ? pairs(ctx, '이심전심상', c.twins, '똑같이 고른 예측이 ' + n(c.twins.n + '개'), '서로 똑같이 고른 예측이 ' + n(c.twins.n + '개') + '씩') : '') + '</ul>';
      case 'aw-year':
        var y = c.y;
        return BAND + '<h2>출석과 찬조</h2><p class="wr-sub num">밴드 참가신청 기준' + (y.asOf ? ', ' + md(y.asOf) + '까지' : '') + '</p><ul class="aw-list">' + (y.attend ? prize(ctx, '출석왕', y.attend.list, '올해 ' + n(y.attend.n + '일') + ' 나왔어요') : '') +
          (y.pair && y.pair.n > 1 ? pairs(ctx, '단짝상', y.pair, '같은 날 ' + n(y.pair.n + '일') + ' 함께 나왔어요', '서로 같은 날 ' + n(y.pair.n + '일') + '씩 나왔어요') : '') +
          (y.rise ? prize(ctx, '급상승상', y.rise.list, y.rise.list.length > 1 ? '상반기보다 ' + n((y.rise.to - y.rise.from) + '일') + ' 더 나왔어요' : '상반기 ' + y.rise.from + '일, 하반기 ' + n(y.rise.to + '일')) : '') +
          (y.treat ? prize(ctx, '찬조왕', y.treat.list, n(y.treat.n + '번') + ' 잘 먹었습니다') : '') + '</ul>' +
          (y.every.length ? '<section class="aw-every"><h3>개근상 <small class="num">매달 나온 ' + y.every.length + '명</small></h3><p>' + y.every.map(function (p) { return nm(ctx, p); }).join(', ') + '</p></section>' : '');
    }
    return '';
  }
  function awardOverlay(ctx, wr) {
    var cs = wr.cards || [], i = Math.max(0, Math.min(wr.i || 0, cs.length - 1)), c = cs[i];
    return '<div class="wr-back" aria-hidden="true"></div><section class="wr-sheet aw-sheet" role="dialog" aria-modal="true" aria-label="라뚱 어워드"><div class="wr-top"><div class="wr-segs">' + cs.map(function (x, k) { return '<span class="wr-seg' + (k <= i ? ' on' : '') + '"></span>'; }).join('') +
      '</div><div class="wr-top-row"><b class="aw-t">' + ctx.year + ' 라뚱 어워드</b><button class="wr-x" data-act="wr-close" aria-label="닫기">✕</button></div></div><div class="wr-card">' + awardCard(ctx, c) + '</div>' +
      (i > 0 ? '<button class="wr-side wr-prev" data-act="wr-prev" aria-label="이전">‹</button>' : '') + (i < cs.length - 1 ? '<button class="wr-side wr-next" data-act="wr-next" aria-label="다음">›</button>' : '') +
      '<p class="wr-nav num">' + (i + 1) + ' / ' + cs.length + '</p></section>';
  }

  function overlay(ctx, wr) {
    if (wr.award) return awardOverlay(ctx, wr);
    var cs = wr.cards || [], i = Math.max(0, Math.min(wr.i || 0, cs.length - 1)), c = cs[i];
    var segs = cs.map(function (x, k) { return '<span class="wr-seg' + (k <= i ? ' on' : '') + '"></span>'; }).join('');
    return '<div class="wr-back" aria-hidden="true"></div><section class="wr-sheet wr-s-' + c.id + ' wr-g-' + (chOf(ctx, wr.pid) || 'no') + '" role="dialog" aria-modal="true" aria-label="' + nm(ctx, wr.pid) + '님의 결산">' +
      '<div class="wr-top"><div class="wr-segs">' + segs + '</div><div class="wr-top-row"><button class="wr-who-btn" data-act="wr-pick">' + face(ctx, wr.pid) + nm(ctx, wr.pid) + ' ▾</button><button class="wr-vsb" data-act="wr-vs">VS 비교</button>' +
      '<button class="wr-x" data-act="wr-close" aria-label="닫기">✕</button></div></div>' +
      '<div class="wr-card wr-c-' + c.id + '">' + card(ctx, c, wr.pid, cs) + '</div>' +
      (i > 0 ? '<button class="wr-side wr-prev" data-act="wr-prev" aria-label="이전">‹</button>' : '') + (i < cs.length - 1 ? '<button class="wr-side wr-next" data-act="wr-next" aria-label="다음">›</button>' : '') +
      '<p class="wr-nav num">' + (i + 1) + ' / ' + cs.length + '</p></section>' + (wr.pick ? picker(ctx, wr, wr.people || []) : '');
  }

  // VS: 위는 두 사람 급수 색으로 나눈 대진표, 아래는 항목마다 앞선 쪽만 빨강
  function versus(ctx, wr) {
    var v = wr.vsData, num = function (r, s) { var n = r[s]; return '<b class="' + (r.win === s ? 'wr-vw ' : '') + 'num">' + (n == null || (n === 0 && r.u === '위') ? '-' : n + '<small>' + r.u + '</small>') + '</b>'; };
    var side = function (pid, act) { return '<' + (act ? 'button data-act="wr-vs-pick"' : 'div') + ' class="wr-vside wr-g-' + (chOf(ctx, pid) || 'no') + '">' + big(ctx, pid) + '<strong>' + nm(ctx, pid) + '</strong>' + (act ? '<small>상대 바꾸기</small>' : '<small>나</small>') + '</' + (act ? 'button' : 'div') + '>'; };
    var rec = function (t) { return t.g ? '<span class="num">' + t.g + '경기 ' + t.w + '승 ' + t.l + '패</span>' : '아직 없어요'; };
    var na = v.rows.filter(function (r) { return r.win === 'a'; }).length, nb = v.rows.filter(function (r) { return r.win === 'b'; }).length;
    return '<div class="wr-back" aria-hidden="true"></div><section class="wr-sheet wr-vs" role="dialog" aria-modal="true" aria-label="' + nm(ctx, v.a) + ' 대 ' + nm(ctx, v.b) + '">' +
      '<div class="wr-top"><div class="wr-top-row"><button class="wr-who-btn" data-act="wr-vs-close">‹ 결산으로</button><button class="wr-x" data-act="wr-close" aria-label="닫기">✕</button></div></div>' +
      '<div class="wr-card"><div class="wr-vtop">' + side(v.a, false) + side(v.b, true) + '<i aria-hidden="true">VS</i></div>' +
      '<ul class="wr-rows">' + row(nm(ctx, v.a) + ' 맞대결 전적', rec(v.h2h)) + row('같은 편일 때', rec(v.pair)) + row('같이 나온 날', '<span class="num">' + v.together + '일</span>') + '</ul>' +
      (v.rows.length ? '<p class="wr-vsum num" aria-label="앞선 항목 ' + na + ' 대 ' + nb + '">' + na + ' : ' + nb + '</p><ul class="wr-vrows">' + v.rows.map(function (r) { return '<li>' + num(r, 'a') + '<span>' + r.k + '</span>' + num(r, 'b') + '</li>'; }).join('') + '</ul>' : '<p class="wr-sub">아직 비교할 기록이 없어요.</p>') +
      '</div></section>' + (wr.pick ? picker(ctx, wr, wr.people || []) : '');
  }

  function picker(ctx, wr, people) {
    var vs = wr.pick === 'vs', cur = vs ? wr.vs : wr.pid;
    if (vs) people = people.filter(function (p) { return p.id !== wr.me; });
    return '<div class="wr-pback" data-act="wr-pick-close" aria-hidden="true"></div><section class="wr-picker" role="dialog" aria-modal="true" aria-label="' + (vs ? '비교할 회원 고르기' : '결산 볼 회원 고르기') + '"><h3>' + (vs ? '누구랑 비교할까요?' : '누구 결산을 볼까요?') + '</h3>' +
      (ctx.groups || []).map(function (g) {
        var ps = people.filter(function (p) { return p.group === g.id; }); if (!ps.length) return '';
        return '<h4>' + ctx.esc(g.name) + '조</h4><div class="wr-pk">' + ps.map(function (p) {
          return '<button data-act="' + (vs ? 'wr-vs-who' : 'wr-who') + '" data-v="' + ctx.esc(p.id) + '"' + (p.id === cur ? ' aria-pressed="true"' : '') + '>' + face(ctx, p.id) + nm(ctx, p.id) + '</button>';
        }).join('') + '</div>';
      }).join('') + '<button class="btn" data-act="wr-pick-close">닫기</button></section>';
  }

  // 고깃집 주문서(1080×1350). sh = Wrap.sheet(cards), img = 얼굴 그림(없어도 됨). 마지막 장과 저장 이미지가 같은 그림
  function drawSummary(g, ctx, wr, sh, img) {
    var W = 1080, H = 1350, INK = '#1F3F8F', p = ctx.pm()[wr.pid] || { name: '' }, rows = sh.days.concat(sh.extra), rh = Math.min(68, Math.floor(700 / Math.max(rows.length + 1, 1)));
    var bh = "'Black Han Sans', 'Noto Sans KR', sans-serif", ns = "'Noto Sans KR', sans-serif", hand = "'Jua', 'Noto Sans KR', sans-serif";
    var tableH = rh * (rows.length + (sh.days.length ? 1 : 0)) + 46, foot = sh.total ? 270 : 130, paper = 250 + tableH + foot, x0 = 90, x1 = W - 90, y0 = Math.max(50, (H - paper) / 2), L = x0 + 50, R = x1 - 50, c1 = L + 390, c2 = c1 + 130;
    var tx = function (s, x, y, font, col, al) { g.font = font; g.fillStyle = col; g.textAlign = al || 'left'; g.fillText(s, x, y); };
    g.save(); g.fillStyle = '#8F1D1D'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate(-0.012); g.translate(-W / 2, -H / 2);
    g.fillStyle = '#FFFFFF'; g.fillRect(x0, y0, x1 - x0, paper);
    g.fillStyle = '#8F1D1D'; for (var q = x0 + 15; q < x1; q += 30) { g.beginPath(); g.arc(q, y0, 9, 0, 7); g.fill(); }   // 뜯은 자국
    g.textBaseline = 'alphabetic';
    if (img) g.drawImage(img, L, y0 + 34, 130, 130);
    tx('주 문 서', W / 2, y0 + 128, '84px ' + bh, INK, 'center');
    tx('성함 ' + p.name, L, y0 + 216, '700 32px ' + ns, INK); tx(((ctx.year) || 2026) + '년', R, y0 + 216, '700 32px ' + ns, INK, 'right');
    var y = y0 + 236; g.strokeStyle = INK; g.lineWidth = 2;
    g.fillStyle = '#E8EDF9'; g.fillRect(L, y, R - L, 46);
    tx('품목', L + 16, y + 33, '700 25px ' + ns, INK); tx('수량', (c1 + c2) / 2, y + 33, '700 25px ' + ns, INK, 'center'); tx('비고', c2 + 16, y + 33, '700 25px ' + ns, INK);
    var top = y; g.strokeRect(L, y, R - L, 46); y += 46;
    var line = function (r, bold) {
      if (bold) { g.fillStyle = '#E8EDF9'; g.fillRect(L, y, R - L, rh); }
      var m = y + rh / 2;
      tx(r.name, L + 16, m + 11, (bold ? '900' : '500') + ' 31px ' + ns, INK); tx(String(r.n), (c1 + c2) / 2, m + 16, '46px ' + hand, '#111111', 'center'); tx(r.note || '', c2 + 16, m + 10, '500 27px ' + ns, INK);
      g.strokeRect(L, y, R - L, rh); y += rh;
    };
    sh.days.forEach(function (r) { line(r); });
    if (sh.days.length) line({ name: '민턴 합계', n: sh.total, note: '일' }, true);
    sh.extra.forEach(function (r) { line(r); });
    g.beginPath(); g.moveTo(c1, top); g.lineTo(c1, y); g.moveTo(c2, top); g.lineTo(c2, y); g.stroke();
    if (sh.total) {
      tx('올해 운동', L, y + 82, '900 38px ' + ns, INK); tx('밴드 참가신청 기준', L, y + 126, '500 25px ' + ns, INK);
      tx('일', R, y + 148, '900 40px ' + ns, '#111111', 'right'); tx(String(sh.total), R - 54, y + 148, '170px ' + bh, '#111111', 'right');
    }
    tx('추가 주문은 ' + (((ctx.year) || 2026) + 1) + '년에 받습니다 - 라켓뚱보단', W / 2, y + foot - 52, '500 27px ' + ns, INK, 'center');
    g.restore();
  }

  return { awardHome: awardHome, homeCard: homeCard, myRow: myRow, overlay: overlay, versus: versus, picker: picker, card: card, drawSummary: drawSummary, bigSrc: bigSrc, chOf: chOf };
})();
if (typeof module !== 'undefined') module.exports = WrapView;
