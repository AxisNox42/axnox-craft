// Browser-preview stand-in for the Tauri bridge. Does nothing inside the real app (window.__TAURI__
// exists there). Flags: ?offline=1 catalog fails, ?empty=1 empty catalog, ?fail=1 installs fail,
// ?hub=1 already joined as tester #1, ?hub=admin joined as an admin, ?hub=applying a join request is waiting
// (window.__mockApprove() approves it), ?hub=revoked saved token was revoked. Invite code "BAD" is refused.
// Calls are recorded in window.__mockCalls.
(function () {
  if (window.__TAURI__) return;
  const q = new URLSearchParams(location.search);
  const calls = [];
  window.__mockCalls = calls;
  const listeners = {};
  const emit = (evt, payload) => (listeners[evt] || []).forEach((f) => f({ payload }));
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  const catalog = q.get('empty') === '1' ? [] : [
    ['craft', 'AxNox Craft', 'AxNox 앱 설치와 업데이트', q.get('selfnew') === '0' ? '0.1.0' : '0.2.0', 4_100_000],
    ['focus', 'AxNox Focus', '게임 시간 제한과 집중 타이머', '0.8.0', 18_400_000],
    ['mail', 'AxNox Mail', 'Gmail·네이버 메일을 한곳에서 확인', '0.2.0', 9_800_000],
    ['md', 'AxNox MD', '가볍고 빠른 마크다운 편집기', '0.3.1', 6_900_000],
  ];
  const installed = { 'AxNox Craft': '0.1.0', 'AxNox Focus': '0.7.1', 'AxNox Mail': '0.1.0', 'AxNox Switch': '0.1.0' };
  if (q.get('mac') === '1') for (const k of Object.keys(installed)) if (k !== 'AxNox Craft') delete installed[k];
  let settings = { catalog: 'https://raw.githubusercontent.com/AxisNox42/axnox-releases/main/catalog.json', install_root: '' };

  const newer = (a, b) => {
    const pa = a.split('.').map(Number), pb = (b || '').split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };
  function list() {
    const offline = q.get('offline') === '1';
    const apps = offline ? [] : catalog.map(([id, name, tagline, latest, size]) => {
      const inst = installed[name];
      const available = q.get('mac') !== '1' || id === 'craft';
      return { id, name, tagline, description: tagline, available, icon: null, latest, installed: inst || null, size, in_catalog: true, is_self: name === 'AxNox Craft',
        status: !inst ? 'not_installed' : newer(latest, inst) ? 'update' : 'installed' };
    });
    for (const [name, ver] of Object.entries(installed)) {
      if (offline || !catalog.some((c) => c[1] === name))
        apps.push({ id: 'local:' + name, name, tagline: '', description: '', icon: null, latest: null, installed: ver, size: null, status: 'installed', in_catalog: false, is_self: false });
    }
    return { apps, source: settings.catalog, error: offline ? '인터넷에 연결하지 못해 앱 목록을 받지 못했습니다: Dns Failed' : null };
  }
  const nameOf = (id) => (id.startsWith('local:') ? id.slice(6) : catalog.find((c) => c[0] === id)[1]);

  async function install(id) {
    const c = catalog.find((x) => x[0] === id);
    for (let p = 0; p <= 1.0001; p += 0.1) {
      emit('job', { id, phase: 'download', pct: p, message: '내려받는 중' });
      await delay(180);
    }
    emit('job', { id, phase: 'verify', pct: 1, message: '파일 확인 중' });
    await delay(300);
    if (id === 'craft') return emit('job', { id, phase: 'restart', pct: 1, message: 'Craft를 새 버전으로 바꾸고 다시 시작합니다' });
    emit('job', { id, phase: 'install', pct: 1, message: installed[c[1]] ? '업데이트 설치 중' : '설치 중' });
    await delay(900);
    if (q.get('fail') === '1') return emit('job', { id, phase: 'error', pct: 0, message: '설치가 실패했습니다 (종료 코드 2)' });
    installed[c[1]] = c[3];
    emit('job', { id, phase: 'done', pct: 1, message: `${c[1]} ${c[3]} 설치 완료` });
  }
  async function uninstall(id) {
    const name = nameOf(id);
    emit('job', { id, phase: 'uninstall', pct: 1, message: '제거 중' });
    await delay(1000);
    delete installed[name];
    emit('job', { id, phase: 'done', pct: 1, message: `${name} 제거 완료` });
  }

  const HUB = 'https://168-110-5-67.sslip.io';
  let hubToken = q.get('hub') && q.get('hub') !== 'applying' ? 'tok' : '';
  let hubAdmin = q.get('hub') === 'admin';
  // join request on this PC: { name, state: 'pending' | 'approved' | 'rejected' }
  let application = q.get('hub') === 'applying' ? { name: '민수', state: 'pending' } : null;
  window.__mockApprove = (ok = true) => application && (application.state = ok ? 'approved' : 'rejected');
  const hubStatus = () => ({ server: HUB, connected: !!hubToken, tester: hubToken ? (hubAdmin ? 4 : 1) : null, error: null, admin: !!hubToken && hubAdmin, applying: !hubToken && application ? application.name : null });
  const adminApps = [
    { id: 12, name: '지수', note: 'Discord AxNox 서버의 지수예요. Mail이랑 Focus 써 보고 싶어요', created: 1796000000 },
    { id: 13, name: 'pixel_dev', note: '', created: 1796010000 },
  ];
  const adminFeedback = new URLSearchParams(location.search).has('nofb') ? [] : [
    { id: 9, tester: '지수', app: 'mail', version: '0.3.1', kind: 'bug', text: '라이트 테마에서 안 읽은 메일 막대가 거의 안 보여요.', context: { app_name: 'AxNox Mail', craft_version: '0.5.6', os: 'windows' }, created: 1796020000 },
    { id: 8, tester: 'pixel_dev', app: 'focus', version: '0.8.2', kind: 'idea', text: '시간표에 주말만 따로 켜는 옵션이 있으면 좋겠습니다.\n평일은 지금처럼 쓰고요.', context: { app_name: 'AxNox Focus', craft_version: '0.5.6', os: 'windows' }, created: 1796010500 },
    { id: 7, tester: '나 (개발용)', app: 'craft', version: '0.5.6', kind: 'general', text: '업데이트 요약 바 좋네요. '.repeat(30) + '\n\n끝.', context: { app_name: 'AxNox Craft', craft_version: '0.5.6', os: 'windows' }, created: 1795990000 },
    { id: 5, tester: '지수', app: 'local:AxNox Sounds', version: '0.3.29', kind: 'bug', text: '미니 플레이어를 작게 줄이면 제목이 잘려요.', context: { app_name: 'AxNox Sounds', craft_version: '0.5.5', os: 'windows' }, created: 1795900000 },
  ];
  const adminTesters = [
    { id: 1, name: '나 (개발용)', created: 1795400000, redeemed: 1795400100, revoked: false, admin: false },
    { id: 2, name: '임시 테스트', created: 1795500000, redeemed: 1795500100, revoked: true, admin: false },
    { id: 4, name: 'AxNox 공식 (UI 팩 배포)', created: 1795790000, redeemed: 1795790100, revoked: false, admin: true },
    { id: 5, name: '하늘', created: 1795800000, redeemed: null, revoked: false, admin: false },
  ];

  const handlers = {
    hub_status: async () => {
      await delay(300);
      if (!hubToken && application && application.state !== 'pending') {
        const ok = application.state === 'approved';
        application = null;
        if (ok) return ((hubToken = 'tok'), hubStatus());
        return { ...hubStatus(), error: '테스터 신청이 승인되지 않았습니다. 초대 코드를 받았다면 코드로 연결하세요' };
      }
      if (q.get('hub') === 'revoked' && hubToken) {
        hubToken = '';
        return { ...hubStatus(), error: 'Hub 연결이 취소됐습니다. 새 초대 코드로 다시 연결하세요' };
      }
      return hubStatus();
    },
    hub_connect: async ({ code }) => {
      await delay(500);
      if (/^bad$/i.test(code.trim())) throw '초대 코드가 틀렸거나 이미 사용한 코드입니다';
      hubToken = 'tok';
      return hubStatus();
    },
    hub_disconnect: () => ((hubToken = ''), (application = null), hubStatus()),
    hub_apply: async ({ name }) => {
      await delay(500);
      if (!name.trim()) throw '이름(닉네임)을 1~40자로 적어 주세요';
      application = { name: name.trim(), state: 'pending' };
      return hubStatus();
    },
    hub_cancel_apply: () => ((application = null), hubStatus()),
    hub_admin: async ({ action, id, name }) => {
      await delay(300);
      if (!hubAdmin) throw '관리자만 할 수 있습니다';
      if (action === 'applications') return { applications: adminApps.slice() };
      if (action === 'testers') return { testers: adminTesters.slice() };
      if (action === 'approve' || action === 'reject') {
        const i = adminApps.findIndex((a) => a.id === id);
        if (i < 0) throw '이미 처리됐거나 없는 항목입니다';
        const [a] = adminApps.splice(i, 1);
        if (action === 'approve') adminTesters.push({ id: Math.max(...adminTesters.map((t) => t.id)) + 1, name: a.name, created: Date.now() / 1000, redeemed: null, revoked: false, admin: false });
        return {};
      }
      if (action === 'revoke') {
        const t = adminTesters.find((x) => x.id === id);
        if (!t) throw '이미 처리됐거나 없는 항목입니다';
        t.revoked = true;
        return { revoked: id };
      }
      if (action === 'feedback') return { feedback: adminFeedback.slice(), total: adminFeedback.length };
      if (action === 'delete-feedback') {
        const i = adminFeedback.findIndex((f) => f.id === id);
        if (i < 0) throw '이미 처리됐거나 없는 항목입니다';
        adminFeedback.splice(i, 1);
        return { deleted: id };
      }
      if (action === 'invite') {
        if (!(name || '').trim()) throw '받을 사람 이름을 1~40자로 적어 주세요';
        const nid = Math.max(...adminTesters.map((t) => t.id)) + 1;
        adminTesters.push({ id: nid, name: name.trim(), created: Date.now() / 1000, redeemed: null, revoked: false, admin: false });
        return { id: nid, code: '7F3A-91C2-B04E' };
      }
      throw '알 수 없는 관리 작업';
    },
    hub_feedback: async ({ feedback }) => {
      await delay(500);
      if (!hubToken) throw '먼저 초대 코드로 Hub에 연결하세요';
      if (!feedback.text.trim()) throw '피드백 내용을 적어 주세요';
      return 1;
    },
    list_apps: async () => (await delay(250), list()),
    install_app: ({ id }) => { setTimeout(() => install(id)); },
    uninstall_app: ({ id }) => { setTimeout(() => uninstall(id)); },
    launch_app: () => null,
    get_settings: () => ({ ...settings }),
    save_settings: ({ settings: s }) => {
      settings = { catalog: s.catalog.trim() || 'https://raw.githubusercontent.com/AxisNox42/axnox-releases/main/catalog.json', install_root: s.install_root.trim() };
      return { ...settings };
    },
    open_url: () => null,
    // UI packs. ?packs=empty: no packs on the server.
    ui_local: async ({ app }) => (await delay(120), uiLocal(app)),
    ui_reset: async ({ app }) => (delete uiDirs[app], uiLocal(app)),
    ui_open_folder: () => null,
    ui_packs: async ({ app }) => {
      await delay(350);
      if (!hubToken) throw '먼저 초대 코드로 Hub에 연결하세요';
      return q.get('packs') === 'empty' ? [] : packs.filter((p) => !app || p.app === app);
    },
    ui_install: async ({ id }) => {
      await delay(600);
      const p = packs.find((x) => x.id === id);
      if (!p) throw 'UI 팩을 받지 못했습니다: 팩이 없습니다 (이미 지워졌을 수 있어요)';
      p.downloads++;
      uiDirs[p.app] = { files: p.files, name: p.name, description: p.description, preview: p.preview };
      return uiLocal(p.app);
    },
    ui_upload: async ({ app, name, description }) => {
      await delay(600);
      const d = uiDirs[app];
      if (!d || !d.files.length) throw '폴더가 비어 있습니다. 바꿀 파일을 먼저 넣어 주세요';
      if (!name.trim()) throw '팩 이름을 1~60자로 적어 주세요';
      const id = Math.max(0, ...packs.map((p) => p.id)) + 1;
      packs.unshift({ id, author: 1, app, name: name.trim(), description: description.trim(), size: 5200, has_script: d.files.some((f) => /\.(js|html)$/.test(f)), downloads: 0, created: Date.now() / 1000, mine: true, files: d.files, preview: d.preview || null });
      return id;
    },
    ui_delete_pack: async ({ id }) => {
      await delay(300);
      packs = packs.filter((p) => p.id !== id);
    },
  };

  const uiDirs = { mail: { files: ['app.css', 'pack.json'], name: '파란 메일', description: '' } };
  const uiLocal = (app) => {
    const d = uiDirs[app];
    return { app, dir: `C:\\Users\\me\\AppData\\Roaming\\AxNox\\ui\\${app}`, files: d ? d.files : [], disabled: false, name: d ? d.name : '', description: d ? d.description : '', preview: (d && d.preview) || null };
  };
  // Fake screenshots: a window in the pack's colours.
  const shot = (bg, card, accent, light) =>
    'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="${bg}"/><rect width="320" height="18" fill="${card}" opacity=".6"/><rect y="18" width="64" height="182" fill="${card}" opacity=".5"/><rect x="12" y="34" width="40" height="6" rx="3" fill="${accent}"/><rect x="12" y="50" width="34" height="5" rx="2.5" fill="${light}" opacity=".35"/><rect x="12" y="62" width="30" height="5" rx="2.5" fill="${light}" opacity=".35"/>${[0, 1, 2, 3].map((i) => `<rect x="${80 + (i % 2) * 118}" y="${34 + Math.floor(i / 2) * 78}" width="108" height="66" rx="8" fill="${card}"/><rect x="${92 + (i % 2) * 118}" y="${46 + Math.floor(i / 2) * 78}" width="20" height="20" rx="5" fill="${accent}"/><rect x="${92 + (i % 2) * 118}" y="${74 + Math.floor(i / 2) * 78}" width="70" height="5" rx="2.5" fill="${light}" opacity=".5"/>`).join('')}</svg>`);
  let packs = [
    { id: 7, author: 4, app: 'craft', name: '클래식 (구버전 디자인)', description: '디자인 v2 이전의 반투명 유리 면·라벤더 강조색·회색 아이콘. CSS만 바꿉니다', size: 41000, has_script: false, downloads: 31, created: 1795800000, mine: false, files: ['base.css', 'app.css', 'pack.json', 'preview.png'], preview: shot('#0c0c10', '#1b1c24', '#a0b4ff', '#ffffff') },
    { id: 6, author: 4, app: 'mail', name: '클래식 (구버전 디자인)', description: '디자인 v2 이전의 반투명 유리 면·라벤더 강조색. CSS만 바꿉니다', size: 38000, has_script: false, downloads: 18, created: 1795790000, mine: false, files: ['base.css', 'app.css', 'pack.json'], preview: shot('#0d0e14', '#1c1d27', '#a0b4ff', '#ffffff') },
    { id: 5, author: 2, app: 'switch', name: '민트 소다', description: '청록 강조색과 둥근 카드', size: 5100, has_script: false, downloads: 7, created: 1795750000, mine: false, files: ['base.css'], preview: shot('#0f1716', '#18302d', '#19c2b4', '#e8fffb') },
    { id: 4, author: 3, app: 'emote', name: '큰 피커', description: '피커 칸을 크게, 이름은 숨김', size: 3300, has_script: false, downloads: 2, created: 1795720000, mine: false, files: ['picker.css'] },
    { id: 3, author: 2, app: 'craft', name: '종이 라이트', description: '밝은 종이 톤 바탕에 글자를 조금 크게', size: 6400, has_script: false, downloads: 12, created: 1795700000, mine: false, files: ['base.css', 'app.css'], preview: shot('#f4f1ea', '#ffffff', '#f5a524', '#1d1b16') },
    { id: 2, author: 1, app: 'craft', name: '내 보라', description: '', size: 2100, has_script: false, downloads: 3, created: 1795600000, mine: true, files: ['base.css'] },
    { id: 1, author: 4, app: 'craft', name: '카드 두 줄 배치', description: '카드 목록을 두 줄로, 설치 버튼을 위로', size: 31000, has_script: true, downloads: 5, created: 1795500000, mine: false, files: ['app.css', 'main.js'] },
  ];
  // Mail's folder came from the classic pack.
  uiDirs.mail = { files: ['app.css', 'base.css', 'pack.json'], name: '클래식 (구버전 디자인)', description: '', preview: packs[1].preview };

  window.__TAURI__ = {
    core: {
      invoke: async (cmd, args) => {
        calls.push([cmd, args]);
        if (!handlers[cmd]) throw `mock: unknown command ${cmd}`;
        return handlers[cmd](args || {});
      },
    },
    event: { listen: async (evt, fn) => ((listeners[evt] = listeners[evt] || []).push(fn), () => {}) },
    window: { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {} }) },
  };
})();
