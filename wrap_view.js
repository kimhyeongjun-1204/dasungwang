// 라뚱 2026 결산 화면 (2026-12-22). 계산은 wrap.js, 여기는 HTML만
// ctx = { esc, md, pm(), gradeCh, groups }
var WrapView = (function () {
  'use strict';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'], MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉' };

  function nm(ctx, pid) { var p = ctx.pm()[pid]; return ctx.esc(p ? p.name : '(알 수 없음)'); }
  function face(ctx, pid) { var p = ctx.pm()[pid], ch = p && ctx.gradeCh[p.grade]; return ch ? '<i class="face face-' + ch + '" aria-hidden="true"></i>' : '<i class="face wr-noface" aria-hidden="true"></i>'; }
  function who(ctx, ps, xs) { return (ps || []).map(function (p) { return nm(ctx, p); }).concat((xs || []).map(ctx.esc)).join('·'); }
  function place(n) { return n ? (MEDAL[n] ? MEDAL[n] + ' ' : '') + n + '위' : ''; }
  function gname(ctx, gid) { var g = (ctx.groups || []).filter(function (x) { return x.id === gid; })[0]; return g ? ctx.esc(g.name) + '조' : ''; }

  function homeCard(ctx, data) {
    if (!data || !data.year) return '';
    return '<button class="wr-home" data-act="wr-open"><span class="wr-home-y num">' + data.year + '</span><span class="wr-home-t"><b>라뚱 ' + data.year + ' 결산</b>' +
      '<small>올해 나는 몇 번 나왔을까? 운동 메이트·대회·찬조까지</small></span><span class="wr-home-go">열어 보기 ›</span></button>';
  }
  function myRow(ctx, data) {
    if (!data || !data.year) return '';
    return '<button class="card my-rec wr-myrow" data-act="wr-open">📒 ' + data.year + ' 결산 보기 <span class="muted">›</span></button>';
  }

  function months(m) {
    var max = Math.max.apply(null, m.concat([1]));
    return '<div class="wr-months" role="img" aria-label="월별 운동 일수 ' + m.map(function (n, i) { return (i + 1) + '월 ' + n + '일'; }).join(', ') + '">' +
      m.map(function (n, i) { return '<span><i style="height:' + Math.round(n / max * 100) + '%"></i><b class="num">' + (n || '') + '</b><small>' + (i + 1) + '</small></span>'; }).join('') + '</div>';
  }

  function card(ctx, c, pid) {
    var esc = ctx.esc, md = ctx.md, me = ctx.pm()[pid];
    switch (c.id) {
      case 'intro':
        return '<div class="wr-hero">' + face(ctx, pid) + '<p class="wr-kicker">라켓뚱보단 ' + c.year + '</p><h2 class="wr-title">' + nm(ctx, pid) + '님의<br>' + c.year + '년</h2>' +
          '<p class="wr-sub">올해 라뚱에서 보낸 시간을<br>한 장씩 넘겨 보세요</p></div>';
      case 'attend':
        return '<p class="wr-kicker">올해 운동</p><p class="wr-bigline"><b class="wr-big num">' + c.big + '</b><span>일</span></p>' +
          '<p class="wr-sub">클럽 운동일 <b class="num">' + c.of + '</b>일 중 · 출석 <b class="num">' + c.rank + '</b>위 <small>(' + c.people + '명 중)</small></p>' + months(c.months) +
          '<ul class="wr-facts"><li><span>제일 많이 나온 요일</span><b>' + DOW[c.topDow] + '요일 · ' + c.dow[c.topDow] + '번</b></li>' +
          '<li><span>최장 연속 출석</span><b class="num">' + c.streak + '주</b></li><li><span>올해 첫 운동</span><b class="num">' + md(c.first) + '</b></li></ul>' +
          '<p class="wr-note">밴드 참가신청서 기준이에요</p>';
      case 'mates':
        return '<p class="wr-kicker">운동 메이트</p><h2 class="wr-title">같은 날 제일 많이<br>나온 사람</h2><ol class="wr-mates">' +
          c.list.map(function (x, i) { return '<li>' + face(ctx, x.p) + '<b>' + nm(ctx, x.p) + '</b><span class="num">' + x.n + '일 같이</span>' + (i === 0 ? '<em>찐친</em>' : '') + '</li>'; }).join('') + '</ol>';
      case 'dsw':
        return '<p class="wr-kicker">돼지지옥 다승왕전</p><p class="wr-bigline"><b class="wr-big num">' + c.w + '</b><span>승</span><b class="wr-big num wr-l">' + c.l + '</b><span>패</span></p>' +
          '<p class="wr-sub">' + gname(ctx, c.group) + (c.rank ? ' <b class="num">' + c.rank + '</b>위' : '') + ' · ' + c.weeks + '주 출전</p><ul class="wr-facts">' +
          (c.partner ? '<li><span>환상의 짝꿍</span><b>' + nm(ctx, c.partner.p) + ' <small class="num">' + c.partner.g + '경기 ' + c.partner.w + '승</small></b></li>' : '') +
          (c.rival ? '<li><span>제일 많이 만난 상대</span><b>' + nm(ctx, c.rival.p) + ' <small class="num">' + c.rival.w + '승 ' + c.rival.l + '패</small></b></li>' : '') +
          (c.bestWeek ? '<li><span>최고의 수요일</span><b class="num">' + md(c.bestWeek.date) + ' ' + c.bestWeek.w + '승 ' + c.bestWeek.l + '패</b></li>' : '') +
          (c.pred && (c.pred.hit + c.pred.miss) ? '<li><span>돼블스플랜</span><b class="num">적중 ' + c.pred.hit + ' · 빗나감 ' + c.pred.miss + (c.pred.bonus ? ' · 보너스 ' + (c.pred.bonus > 0 ? '+' : '') + c.pred.bonus + '승' : '') + '</b></li>' : '') + '</ul>';
      case 'cup':
        return '<p class="wr-kicker">뚱뚱배</p><h2 class="wr-title">올해 뚱뚱배 ' + c.list.length + '번</h2><ul class="wr-list">' + c.list.map(function (x) {
          return '<li><span class="wr-d num">' + md(x.d) + '</span><span class="wr-t"><b>' + esc(x.title) + '</b><small>' + esc(x.g) + (x.g && !/조$/.test(x.g) ? '조' : '') + ' · ' + (who(ctx, x.mates, x.x) || '개인') +
            (x.w != null && x.l != null && (x.w + x.l) ? ' · <span class="num">' + x.w + '승 ' + x.l + '패</span>' : '') + '</small></span><span class="wr-r">' + place(x.place) + '</span></li>';
        }).join('') + '</ul>';
      case 'tour':
        var mt = [1, 2, 3].filter(function (k) { return c.medals[k]; }).map(function (k) { return MEDAL[k] + ' ' + c.medals[k]; }).join('  ');
        return '<p class="wr-kicker">외부 대회</p><h2 class="wr-title">대회 ' + c.list.length + '종목 출전</h2>' + (mt ? '<p class="wr-medals num">' + mt + '</p>' : '') +
          '<ul class="wr-list">' + c.list.map(function (x) {
            return '<li><span class="wr-d num">' + md(x.d) + '</span><span class="wr-t"><b>' + esc(x.title) + '</b><small>' + esc(x.div) + (who(ctx, x.mates, x.x) ? ' · ' + who(ctx, x.mates, x.x) : '') + '</small></span>' +
              '<span class="wr-r">' + (x.res ? MEDAL[x.res] : '') + '</span></li>';
          }).join('') + '</ul><p class="wr-note">밴드 출전·입상 글 기준이에요 (결과 글이 없는 대회는 출전만)</p>';
      case 'club':
        return '<p class="wr-kicker">행사</p><h2 class="wr-title">' + (c.list.length ? '라뚱 행사 ' + c.list.length + '번' : '올해의 순간') + '</h2>' +
          (c.wins.length || c.badges.length ? '<ul class="wr-badges">' + c.wins.map(function (x) { return '<li>🏆 <b>' + esc(x.title) + '</b> ' + esc(x.note) + '</li>'; }).join('') +
            c.badges.map(function (x) { return '<li>⭐ <b>' + esc(x.title) + '</b> <small class="num">' + md(x.d) + '</small></li>'; }).join('') + '</ul>' : '') +
          (c.list.length ? '<ul class="wr-chips">' + c.list.map(function (x) { return '<li><span class="num">' + md(x.d) + '</span> ' + esc(x.title) + '</li>'; }).join('') + '</ul>' : '');
      case 'treat':
        return '<p class="wr-kicker">찬조</p><p class="wr-bigline"><b class="wr-big num">' + c.list.length + '</b><span>번</span></p>' +
          (c.rank ? '<p class="wr-sub">찬조 <b class="num">' + c.rank + '</b>위 · 덕분에 라뚱이 든든했어요</p>' : '') +
          '<ul class="wr-chips">' + c.list.map(function (x) { return '<li><span class="num">' + md(x.d) + '</span> ' + esc(x.what) + '</li>'; }).join('') + '</ul>';
      case 'club-total':
        var k = c.club;
        return '<p class="wr-kicker">라뚱 ' + (ctx.year || 2026) + '</p><h2 class="wr-title">우리 클럽은</h2><div class="wr-stats">' +
          '<div><b class="num">' + k.runDays + '</b><small>운동한 날</small></div><div><b class="num">' + k.signups.toLocaleString() + '</b><small>참가 신청</small></div>' +
          '<div><b class="num">' + k.medals + '</b><small>대회 입상</small></div></div>' +
          (k.busiest ? '<p class="wr-sub">제일 붐빈 날 <b class="num">' + md(k.busiest.d) + '</b> ' + esc(k.busiest.t) + ' <b class="num">' + k.busiest.n + '</b>명</p>' : '') +
          '<div class="wr-tops"><div><h3>출석왕</h3><ol>' + k.top.slice(0, 3).map(function (x) { return '<li>' + face(ctx, x.p) + nm(ctx, x.p) + ' <span class="num">' + x.n + '일</span></li>'; }).join('') + '</ol></div>' +
          (c.treatTop.length ? '<div><h3>찬조왕</h3><ol>' + c.treatTop.map(function (x) { return '<li>' + face(ctx, x.p) + nm(ctx, x.p) + ' <span class="num">' + x.n + '번</span></li>'; }).join('') + '</ol></div>' : '') + '</div>';
      case 'outro':
        return '<div class="wr-hero"><p class="wr-kicker">' + (me ? esc(me.name) + '님' : '') + '</p><h2 class="wr-title">2027에도<br>같이 쳐요 🏸</h2>' +
          '<div class="wr-out-btns"><button class="btn primary" data-act="wr-save">결산 이미지 저장</button><button class="btn" data-act="wr-pick">다른 회원 결산 보기</button></div></div>';
    }
    return '';
  }

  function overlay(ctx, wr) {
    var cs = wr.cards || [], i = Math.max(0, Math.min(wr.i || 0, cs.length - 1)), c = cs[i];
    var segs = cs.map(function (x, k) { return '<span class="wr-seg' + (k < i ? ' done' : k === i ? ' on' : '') + '"></span>'; }).join('');
    return '<div class="wr-back" aria-hidden="true"></div><section class="wr-sheet" role="dialog" aria-modal="true" aria-label="' + nm(ctx, wr.pid) + '님의 결산">' +
      '<div class="wr-top"><div class="wr-segs">' + segs + '</div><div class="wr-top-row"><button class="wr-who-btn" data-act="wr-pick">' + face(ctx, wr.pid) + nm(ctx, wr.pid) + ' ▾</button>' +
      '<button class="wr-x" data-act="wr-close" aria-label="닫기">✕</button></div></div>' +
      '<div class="wr-card wr-c-' + c.id + '">' + card(ctx, c, wr.pid) + '</div>' +
      '<div class="wr-nav"><button class="wr-prev" data-act="wr-prev" aria-label="이전"' + (i === 0 ? ' disabled' : '') + '>‹</button><span class="num">' + (i + 1) + ' / ' + cs.length + '</span>' +
      '<button class="wr-next" data-act="wr-next" aria-label="다음"' + (i === cs.length - 1 ? ' disabled' : '') + '>›</button></div></section>' + (wr.pick ? picker(ctx, wr, wr.people || []) : '');
  }

  function picker(ctx, wr, people) {
    var gs = ctx.groups || [];
    return '<div class="wr-pback" data-act="wr-pick-close" aria-hidden="true"></div><section class="wr-picker" role="dialog" aria-modal="true" aria-label="결산 볼 회원 고르기"><h3>누구 결산을 볼까요?</h3>' +
      gs.map(function (g) {
        var ps = people.filter(function (p) { return p.group === g.id; }); if (!ps.length) return '';
        return '<h4>' + ctx.esc(g.name) + '조</h4><div class="wr-pk">' + ps.map(function (p) {
          return '<button data-act="wr-who" data-v="' + ctx.esc(p.id) + '"' + (p.id === wr.pid ? ' aria-pressed="true"' : '') + '>' + face(ctx, p.id) + nm(ctx, p.id) + '</button>';
        }).join('') + '</div>';
      }).join('') + '<button class="btn" data-act="wr-pick-close">닫기</button></section>';
  }

  // 결산 이미지(1080×1350): 카드에서 숫자만 모아 한 장. canvas 2d 컨텍스트를 받아 그림
  function drawSummary(g, ctx, wr) {
    var W = 1080, H = 1350, cs = wr.cards || [], get = function (id) { return cs.filter(function (c) { return c.id === id; })[0]; };
    var p = ctx.pm()[wr.pid] || { name: '' };
    g.fillStyle = '#20264F'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#FFC928'; g.fillRect(0, 0, W, 16);
    g.textBaseline = 'alphabetic';
    var font = function (sz, w) { return (w || 900) + ' ' + sz + 'px "Noto Sans KR", sans-serif'; };
    g.fillStyle = '#FFC928'; g.font = font(40, 700); g.fillText('라켓뚱보단 ' + ((ctx.year) || 2026) + ' 결산', 80, 130);
    g.fillStyle = '#FFFFFF'; g.font = '96px "Black Han Sans", "Noto Sans KR", sans-serif'; g.fillText(p.name, 80, 250);
    var rows = [], at = get('attend'), dw = get('dsw'), tr = get('treat'), tu = get('tour'), cu = get('cup'), ma = get('mates');
    if (at) rows.push(['운동', at.big + '일', '출석 ' + at.rank + '위 · 최장 ' + at.streak + '주 연속']);
    if (ma) rows.push(['운동 메이트', (ctx.pm()[ma.list[0].p] || {}).name || '', ma.list[0].n + '일 같이']);
    if (dw) rows.push(['다승왕전', dw.w + '승 ' + dw.l + '패', dw.rank ? dw.rank + '위' : '']);
    if (cu) { var best = cu.list.filter(function (x) { return x.place; }).sort(function (a, b) { return a.place - b.place; })[0]; rows.push(['뚱뚱배', cu.list.length + '번', best ? '최고 ' + best.place + '위' : '']); }
    if (tu) rows.push(['외부 대회', tu.list.length + '종목', [1, 2, 3].filter(function (k) { return tu.medals[k]; }).map(function (k) { return ['', '금', '은', '동'][k] + ' ' + tu.medals[k]; }).join(' · ')]);
    if (tr) rows.push(['찬조', tr.list.length + '번', tr.rank ? tr.rank + '위' : '']);
    var y = 380;
    rows.slice(0, 6).forEach(function (r) {
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(80, y - 70, W - 160, 130);
      g.fillStyle = '#C9CFEA'; g.font = font(30, 700); g.fillText(r[0], 120, y - 26);
      g.fillStyle = '#FFFFFF'; g.font = font(60, 900); g.fillText(r[1], 120, y + 44);
      g.fillStyle = '#FFC928'; g.font = font(34, 700); var w = g.measureText(r[2]).width; g.fillText(r[2], W - 120 - w, y + 36);
      y += 150;
    });
    g.fillStyle = '#C9CFEA'; g.font = font(30, 500); g.fillText('2027에도 같이 쳐요 🏸', 80, H - 70);
  }

  return { homeCard: homeCard, myRow: myRow, overlay: overlay, picker: picker, card: card, drawSummary: drawSummary };
})();
if (typeof module !== 'undefined') module.exports = WrapView;
