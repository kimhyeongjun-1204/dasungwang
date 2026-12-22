// 페이지 조립: node build.js → dist/ (index.html + config.js, sw.js, manifest, 아이콘, 알림 안내 guide.html·사진). GitHub Pages가 dist/를 그대로 배포
// 데이터는 넣지 않음: 앱이 시작할 때 Supabase에서 읽는다
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
// 뚱뚱배(2026-12-01): 화면 틀(tourney_app.js) + 화면 파일 3개(관리·회원 보기·경기 진행), css도 파일마다
const css = read('images.css') + read('app.css') + read('tourney.css') + read('tourney_admin.css') + read('tourney_view.css') + read('tourney_live.css') + read('wrap.css');
const logic = read('logic.js'), remote = read('remote.js'), club = read('club.js'), app = read('app.js');
const tourney = read('tourney.js'), tapp = read('tourney_app.js'), tadmin = read('tourney_admin.js'), tview = read('tourney_view.js'), tlive = read('tourney_live.js'), wrap = read('wrap.js'), wrapv = read('wrap_view.js');
for (const [n, s] of [['css', css], ['logic', logic], ['remote', remote], ['club', club], ['app', app], ['tourney', tourney], ['tapp', tapp], ['tadmin', tadmin], ['tview', tview], ['tlive', tlive], ['wrap', wrap], ['wrapv', wrapv]]) if (/<\/script|<\/style/i.test(s)) throw new Error(n + '에 닫는 태그 문자열이 있음');

const TITLE = '라켓뚱보단';
const THEME = '#20264F';
const FONT_LINK = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Jua&family=Noto+Sans+KR:wght@500;700;900&display=swap">';
// supabase-js 버전 고정 + 무결성 해시 (버전을 바꾸면 integrity도 다시 계산)
const SUPABASE_JS = '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.0/dist/umd/supabase.js" integrity="sha384-xPW3QHswsICVC2mW6BFNwMbhpLkbZ133fKOhxNx3QGGgAOJfL3O9t8r2aWn1aez6" crossorigin="anonymous"></script>';
const LOADING = '<main><div class="card empty"><div class="pig" aria-hidden="true"></div><b>불러오는 중…</b></div></main>';

// 12/22 새 버전 알림: 앱 코드·스타일 내용으로 만든 빌드 번호(같은 코드면 같은 번호)
const BUILD = require('crypto').createHash('sha1').update([css, logic, remote, club, tourney, tapp, tadmin, tview, tlive, wrap, wrapv, app].join('\n')).digest('hex').slice(0, 12);
const html = '<!doctype html>\n<html lang="ko"><head>' +
  '<meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
  '<title>' + TITLE + '</title>' +
  '<meta name="theme-color" content="' + THEME + '">' +
  '<link rel="manifest" href="manifest.webmanifest">' +
  '<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">' +
  '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">' +
  '<meta name="mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-title" content="라켓뚱보단">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">' +
  FONT_LINK +
  '<style>body{margin:0}</style>' +
  '<style id="app-css">' + css + '</style>' +
  '</head><body>' +
  '<div id="app">' + LOADING + '</div>' +
  SUPABASE_JS +
  '<script>window.DDW_BUILD = ' + JSON.stringify(BUILD) + ';</script>' +   // 12/22 새 버전 알림
  '<script src="config.js"></script>' +
  '<script id="app-logic">' + logic + '</script>' +
  '<script id="app-remote">' + remote + '</script>' +
  '<script id="app-club">' + club + '</script>' +
  '<script id="app-tourney">' + tourney + '</script>' +
  '<script id="app-tapp">' + tapp + '</script>' +
  '<script id="app-tadmin">' + tadmin + '</script>' +
  '<script id="app-tview">' + tview + '</script>' +
  '<script id="app-tlive">' + tlive + '</script>' +
  '<script id="app-wrap">' + wrap + '</script>' +
  '<script id="app-wrapv">' + wrapv + '</script>' +
  '<script id="app-js">' + app + '</script>' +
  "<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });</script>" +
  '</body></html>\n';

const dist = path.join(__dirname, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'icons'), { recursive: true });
fs.mkdirSync(path.join(dist, 'guide'), { recursive: true });
fs.writeFileSync(path.join(dist, 'index.html'), html);
fs.writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ v: BUILD }) + '\n');   // 12/22 열려 있는 앱이 새 버전을 알아챔
for (const f of ['config.js', 'sw.js', 'manifest.webmanifest', 'guide.html']) fs.copyFileSync(path.join(__dirname, f), path.join(dist, f));
for (const f of fs.readdirSync(path.join(__dirname, 'icons'))) fs.copyFileSync(path.join(__dirname, 'icons', f), path.join(dist, 'icons', f));
// 갤럭시 알림 사진 안내(guide.html)의 사진
for (const f of fs.readdirSync(path.join(__dirname, 'guide'))) fs.copyFileSync(path.join(__dirname, 'guide', f), path.join(dist, 'guide', f));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('built dist/index.html', (html.length / 1024).toFixed(1) + 'KB');
