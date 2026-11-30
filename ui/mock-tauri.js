// Browser-preview stand-in for the Tauri bridge. Does nothing inside the real app (window.__TAURI__
// exists there). Flags: ?offline=1 catalog fails, ?empty=1 empty catalog, ?fail=1 installs fail,
// ?hub=1 already joined as tester #1, ?hub=revoked saved token was revoked. Invite code "BAD" is refused.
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
  let hubToken = q.get('hub') ? 'tok' : '';
  const hubStatus = () => ({ server: HUB, connected: !!hubToken, tester: hubToken ? 1 : null, error: null });

  const handlers = {
    hub_status: async () => {
      await delay(300);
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
    hub_disconnect: () => ((hubToken = ''), hubStatus()),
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
      return q.get('packs') === 'empty' ? [] : packs.filter((p) => p.app === app);
    },
    ui_install: async ({ id }) => {
      await delay(600);
      const p = packs.find((x) => x.id === id);
      if (!p) throw 'UI 팩을 받지 못했습니다: 팩이 없습니다 (이미 지워졌을 수 있어요)';
      p.downloads++;
      uiDirs[p.app] = { files: p.files, name: p.name, description: p.description };
      return uiLocal(p.app);
    },
    ui_upload: async ({ app, name, description }) => {
      await delay(600);
      const d = uiDirs[app];
      if (!d || !d.files.length) throw '폴더가 비어 있습니다. 바꿀 파일을 먼저 넣어 주세요';
      if (!name.trim()) throw '팩 이름을 1~60자로 적어 주세요';
      const id = Math.max(0, ...packs.map((p) => p.id)) + 1;
      packs.unshift({ id, author: 1, app, name: name.trim(), description: description.trim(), size: 5200, has_script: d.files.some((f) => /\.(js|html)$/.test(f)), downloads: 0, created: Date.now() / 1000, mine: true, files: d.files });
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
    return { app, dir: `C:\\Users\\me\\AppData\\Roaming\\AxNox\\ui\\${app}`, files: d ? d.files : [], disabled: false, name: d ? d.name : '', description: d ? d.description : '' };
  };
  let packs = [
    { id: 3, author: 2, app: 'craft', name: '종이 라이트', description: '밝은 종이 톤 바탕에 글자를 조금 크게', size: 6400, has_script: false, downloads: 12, created: 1795700000, mine: false, files: ['base.css', 'app.css'] },
    { id: 2, author: 1, app: 'craft', name: '내 보라', description: '', size: 2100, has_script: false, downloads: 3, created: 1795600000, mine: true, files: ['base.css'] },
    { id: 1, author: 4, app: 'craft', name: '카드 두 줄 배치', description: '카드 목록을 두 줄로, 설치 버튼을 위로', size: 31000, has_script: true, downloads: 5, created: 1795500000, mine: false, files: ['app.css', 'main.js'] },
  ];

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
