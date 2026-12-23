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

  function WR() { return typeof Wrap !== 'undefined' ? Wrap : require('./wrap.js'); }
  // 12/23 11:36 김형준 "결산 홈 디자인 개선": 첫 장 선수 카드를 홈으로 — 내 급수 색 · 캐릭터 · 머리띠 줄에 이름과 운동 일수
  function homeCard(ctx, data, me) {
    if (!data || !data.year) return '';
    var p = ctx.pm()[me], ch = p ? chOf(ctx, me) : '', n = p ? WR().attendance(data, me).days : 0;
    return '<button class="wr-home wr-g-' + (ch || 'no') + '" data-act="wr-open"><b class="wr-home-t">라뚱 ' + data.year + ' 결산</b>' +
      '<span class="wr-home-b"><span>' + (p ? nm(ctx, me) + (n ? ' <em class="num">' + n + '일</em>' : '') : '우리 클럽 한 해') + '</span></span>' +
      '<img src="' + bigSrc(ch || 'pk') + '" alt=""><span class="wr-home-go">' + (p ? '내 카드 보기' : '결산 보기') + '</span></button>';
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

  function overlay(ctx, wr) {
    var cs = wr.cards || [], i = Math.max(0, Math.min(wr.i || 0, cs.length - 1)), c = cs[i];
    var segs = cs.map(function (x, k) { return '<span class="wr-seg' + (k <= i ? ' on' : '') + '"></span>'; }).join('');
    return '<div class="wr-back" aria-hidden="true"></div><section class="wr-sheet wr-s-' + c.id + ' wr-g-' + (chOf(ctx, wr.pid) || 'no') + '" role="dialog" aria-modal="true" aria-label="' + nm(ctx, wr.pid) + '님의 결산">' +
      '<div class="wr-top"><div class="wr-segs">' + segs + '</div><div class="wr-top-row"><button class="wr-who-btn" data-act="wr-pick">' + face(ctx, wr.pid) + nm(ctx, wr.pid) + ' ▾</button><button class="wr-vsb" data-act="wr-vs">VS 비교</button>' +
      '<button class="wr-x" data-act="wr-close" aria-label="닫기">✕</button></div></div>' +
      '<div class="wr-card wr-c-' + c.id + '">' + card(ctx, c, wr.pid, cs) + '</div>' +
      '<div class="wr-nav"><button class="wr-prev" data-act="wr-prev" aria-label="이전"' + (i === 0 ? ' disabled' : '') + '>‹</button><span class="num">' + (i + 1) + ' / ' + cs.length + '</span>' +
      '<button class="wr-next" data-act="wr-next" aria-label="다음"' + (i === cs.length - 1 ? ' disabled' : '') + '>›</button></div></section>' + (wr.pick ? picker(ctx, wr, wr.people || []) : '');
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

  return { homeCard: homeCard, myRow: myRow, overlay: overlay, versus: versus, picker: picker, card: card, drawSummary: drawSummary, bigSrc: bigSrc, chOf: chOf };
})();
if (typeof module !== 'undefined') module.exports = WrapView;
