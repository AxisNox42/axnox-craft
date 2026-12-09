// macOS: native traffic-light buttons replace the custom ones; the install folder is fixed.
if (/Mac/.test(navigator.userAgent) || new URLSearchParams(location.search).get('mac') === '1') document.documentElement.classList.add('mac');

// AxNox Craft UI: shows the app list Rust builds, forwards button presses, and draws job progress
// from `job` events. Filtering by tab/search is the only thing decided here.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function fmtSize(n) {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const TITLES = {
  all: ['전체 앱', ''],
  installed: ['설치됨', '이 PC에 설치된 AxNox 앱이에요'],
  update: ['업데이트', ''],
};

const state = {
  filter: 'all',
  query: '',
  apps: [],
  loading: false,
  error: null,
  jobs: {}, // id -> { phase, pct, message }
};

/* ---------- feedback ---------- */
function showError(msg) {
  $('#errtext').textContent = msg;
  $('#errbar').hidden = false;
}
function hideError() {
  $('#errbar').hidden = true;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    $('#modal-ok').textContent = okLabel;
    $('#modal').hidden = false;
    const done = (v) => {
      $('#modal').hidden = true;
      $('#modal-ok').onclick = $('#modal-cancel').onclick = $('#modal').onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => e.key === 'Escape' && done(false);
    document.addEventListener('keydown', onKey);
    $('#modal-ok').onclick = () => done(true);
    $('#modal-cancel').onclick = () => done(false);
    $('#modal').onclick = (e) => e.target.id === 'modal' && done(false);
    $('#modal-cancel').focus();
  });
}

/* ---------- data ---------- */
async function refresh() {
  if (state.loading) return;
  state.loading = true;
  renderStatus();
  try {
    const res = await api.invoke('list_apps');
    state.apps = res.apps;
    state.error = res.error;
    if (res.error) showError(res.error);
    else hideError();
  } catch (e) {
    state.error = errText(e);
    showError(state.error);
  } finally {
    state.loading = false;
    render();
    renderHub();
  }
}

/* ---------- render ---------- */
const busy = (id) => state.jobs[id] && !['done', 'error'].includes(state.jobs[id].phase);

function visibleApps() {
  const q = state.query.trim().toLowerCase();
  return state.apps.filter((a) => {
    if (state.filter === 'installed' && a.status === 'not_installed') return false;
    if (state.filter === 'update' && a.status !== 'update') return false;
    return !q || a.name.toLowerCase().includes(q) || a.tagline.toLowerCase().includes(q);
  });
}

function logo(a) {
  return appIcon(a.name, a.icon ? esc(a.icon) : null);
}

/** Version line under the app name: "0.1.0 → 0.2.0 · 3.9 MB". */
function verHtml(a) {
  const size = a.status !== 'installed' && a.size ? ` · ${fmtSize(a.size)}` : '';
  if (a.status === 'update') return `${esc(a.installed)} → ${esc(a.latest)}${size}`;
  if (a.status === 'installed') return `${esc(a.installed)}${a.in_catalog ? ' · 최신' : ''}`;
  return `${esc(a.latest)}${size}`;
}

/** Status tag next to the buttons. */
function tagHtml(a) {
  if (a.status === 'update') return `<span class="tag up">업데이트 있음</span>`;
  if (a.status === 'installed') return a.in_catalog ? `<span class="tag ok">설치됨</span>` : `<span class="tag">목록 밖 앱</span>`;
  if (a.available === false) return `<span class="tag">Mac 버전 준비 중</span>`;
  return `<span class="tag new">새로 나왔어요</span>`;
}

function descText(a) {
  if (a.tagline) return [a.tagline, ''];
  if (!a.in_catalog) return ['Craft 앱 목록에는 없지만 이 PC에 설치돼 있어요.', ' muted'];
  return ['아직 소개 글이 없어요.', ' muted'];
}

function jobHtml(j) {
  const indeterminate = j.phase !== 'download' || j.pct <= 0;
  const pct = Math.round(j.pct * 100);
  return `<div class="job">
    <div class="job-line"><span>${esc(j.message)}</span><span class="num">${indeterminate ? '' : pct + '%'}</span></div>
    <div class="bar ${indeterminate ? 'busy' : ''}"><i style="--p:${pct}%"></i></div>
  </div>`;
}

function actionsHtml(a) {
  // Craft itself: only update (it restarts), never launch or remove from here.
  if (a.is_self) {
    const self = a.status === 'update'
      ? `<button class="btn primary" data-act="install">${ic('up')}업데이트 후 다시 시작</button>`
      : `<button class="btn" disabled>${ic('check')}지금 사용 중</button>`;
    return `<div class="app-actions">${self}</div>`;
  }
  if (a.available === false && a.status === 'not_installed') {
    return `<div class="app-actions"><button class="btn" disabled title="이 앱은 아직 Mac에서 쓸 수 없어요">${ic('down')}설치</button></div>`;
  }
  const main =
    a.status === 'not_installed'
      ? `<button class="btn primary" data-act="install">${ic('down')}설치</button>`
      : a.status === 'update'
      ? `<button class="btn" data-act="launch">${ic('play')}실행</button><button class="btn primary" data-act="install">${ic('up')}업데이트</button>`
      : `<button class="btn" data-act="launch">${ic('play')}실행</button>`;
  const remove = a.status !== 'not_installed' ? `<button class="btn ghost icon danger" data-act="remove" title="${esc(a.name)} 제거" aria-label="${esc(a.name)} 제거">${ic('trash')}</button>` : '';
  return `<div class="app-actions">${remove}${main}</div>`;
}

function cardHtml(a, i) {
  const j = state.jobs[a.id];
  const err = j && j.phase === 'error' ? `<div class="app-err">${esc(j.message)}</div>` : '';
  const [desc, muted] = descText(a);
  return `<article class="card app" data-id="${esc(a.id)}" style="--app:${appColor(a.name)}">
    <div class="app-head">
      ${logo(a)}
      <div class="app-name"><h3>${esc(a.name)}</h3><div class="ver num">${verHtml(a)}</div></div>
      ${tagHtml(a)}
    </div>
    <div class="app-body">
      <p class="desc${muted}" title="${esc(a.description || a.tagline)}">${esc(desc)}</p>
      ${err}
      ${busy(a.id) ? jobHtml(j) : actionsHtml(a)}
    </div>
  </article>`;
}

function emptyHtml() {
  if (state.loading && !state.apps.length) return `<div class="empty">앱 목록을 받아오는 중이에요…</div>`;
  if (state.query) return `<div class="empty">"${esc(state.query)}"과(와) 이름이 맞는 앱이 없어요</div>`;
  if (state.filter === 'update') return `<div class="empty">${ic('check')}설치한 앱이 모두 최신이에요</div>`;
  if (state.filter === 'installed') return `<div class="empty">아직 설치한 앱이 없어요<button class="btn sm" data-go="all">전체 앱 보기</button></div>`;
  return `<div class="empty">${ic('box')}앱 목록을 받지 못했어요<button class="btn sm" data-go="settings">앱 목록 주소 확인</button></div>`;
}

function renderGrid() {
  const list = visibleApps();
  $('#grid').innerHTML = list.length ? list.map(cardHtml).join('') : emptyHtml();
}

function renderCard(id) {
  const el = $(`.app[data-id="${CSS.escape(id)}"]`);
  const a = state.apps.find((x) => x.id === id);
  if (!el || !a) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = cardHtml(a, 0);
  const next = tmp.firstElementChild;
  next.style.animation = 'none';
  el.replaceWith(next);
}

function renderCounts() {
  const n = (f) => state.apps.filter(f).length;
  const updates = n((a) => a.status === 'update');
  $('#cnt-all').textContent = state.apps.length || '';
  $('#cnt-installed').textContent = n((a) => a.status !== 'not_installed') || '';
  const cu = $('#cnt-update');
  cu.textContent = updates || '';
  cu.classList.toggle('hot', updates > 0);
  renderSummary();
}

/** "업데이트 3개를 받을 수 있어요 · 합계 30.7 MB  [모두 업데이트]" above the grid. */
function renderSummary() {
  const ups = state.apps.filter((a) => a.status === 'update');
  // Craft's own update restarts it, so "update all" leaves it for its own button.
  const others = ups.filter((a) => !a.is_self && !busy(a.id));
  const show = ups.length > 0 && (state.filter === 'all' || state.filter === 'update') && !state.query;
  $('#sumbar').hidden = !show;
  if (!show) return;
  $('#sum-icons').innerHTML = ups.slice(0, 4).map((a) => appIcon(a.name, a.icon ? esc(a.icon) : null)).join('');
  const total = ups.reduce((s, a) => s + (a.size || 0), 0);
  const self = ups.some((a) => a.is_self) && others.length ? ' · Craft는 카드에서 따로 업데이트해요' : '';
  $('#sum-text').innerHTML = `<b>업데이트 ${ups.length}개</b>를 받을 수 있어요${total ? ` · 합계 ${fmtSize(total)}` : ''}${self}`;
  $('#btn-update-all').hidden = others.length < 1;
}

function renderStatus() {
  const working = Object.keys(state.jobs).filter(busy).length;
  const st = $('#status');
  const dot = $('.dot', st);
  st.classList.toggle('bad', !!state.error && !state.loading);
  dot.classList.toggle('live', state.loading || working > 0);
  $('#btn-refresh').classList.toggle('spin', state.loading);
  let text;
  if (state.loading) text = '새 버전 확인 중';
  else if (working) text = `${working}개 설치하는 중`;
  else if (state.error) text = '목록을 받지 못했어요';
  else text = `${new Date().toTimeString().slice(0, 5)}에 확인했어요`;
  renderSummary();
  $('#status-text').textContent = text;
}

function render() {
  const [title, sub] = TITLES[state.filter] || TITLES.all;
  $('#apps-title').textContent = title;
  $('#apps-sub').textContent = sub;
  renderGrid();
  renderCounts();
  renderStatus();
}

/* ---------- actions ---------- */
async function startJob(cmd, a, firstMsg) {
  state.jobs[a.id] = { phase: 'start', pct: 0, message: firstMsg };
  renderCard(a.id);
  renderStatus();
  try {
    await api.invoke(cmd, { id: a.id });
  } catch (e) {
    state.jobs[a.id] = { phase: 'error', pct: 0, message: errText(e) };
    renderCard(a.id);
    renderStatus();
  }
}

async function onAction(act, a) {
  if (act === 'install' && a.is_self) return selfUpdate(a);
  if (act === 'install') return startJob('install_app', a, '준비 중');
  if (act === 'launch') {
    try {
      await api.invoke('launch_app', { id: a.id });
      toast(`${a.name} 실행`);
    } catch (e) {
      showError(errText(e));
    }
    return;
  }
  if (act === 'remove') {
    const ok = await confirmBox(`${a.name} 제거`, '앱을 이 PC에서 제거합니다. 앱에 저장한 데이터는 남아 있어서 다시 설치하면 이어서 쓸 수 있습니다.', '제거');
    if (ok) startJob('uninstall_app', a, '제거 준비 중');
  }
}

async function selfUpdate(a) {
  if (Object.keys(state.jobs).some(busy)) return showError('다른 앱 작업이 끝난 뒤 Craft를 업데이트하세요');
  const ok = await confirmBox(`${a.name} 업데이트`, `v${a.latest}을(를) 설치하는 동안 Craft가 잠시 닫혔다가 새 버전으로 다시 열립니다.`, '업데이트');
  if (ok) startJob('install_app', a, '준비 중');
}

function onJob(j) {
  state.jobs[j.id] = j;
  if (j.phase === 'done') {
    toast(j.message);
    delete state.jobs[j.id];
    refresh();
    return;
  }
  renderCard(j.id);
  renderStatus();
}

/* ---------- settings ---------- */
async function loadSettings() {
  try {
    const s = await api.invoke('get_settings');
    $('#set-catalog').value = s.catalog;
    $('#set-root').value = s.install_root;
  } catch (e) {
    showError(errText(e));
  }
}
async function saveSettings(reset) {
  const settings = reset ? { catalog: '', install_root: '' } : { catalog: $('#set-catalog').value, install_root: $('#set-root').value };
  try {
    const s = await api.invoke('save_settings', { settings });
    $('#set-catalog').value = s.catalog;
    $('#set-root').value = s.install_root;
    toast('설정을 저장했습니다');
    refresh();
  } catch (e) {
    showError(errText(e));
  }
}

/* ---------- tester (AxNox Hub) ---------- */
const hub = { status: null, checking: false, sending: false, kind: 'general', applyOpen: false };
// Admin card: waiting join requests and testers (null until loaded).
const adm = { apps: null, testers: null, busy: false, error: null, fb: null, fbTotal: 0, fbError: null, fbApp: '', fbKind: '', fbOpen: new Set() };
const FB_KINDS = { bug: '버그', idea: '아이디어', general: '일반' };

/** Apps feedback can be about: Craft and every installed app (catalog order). */
function feedbackApps() {
  return state.apps.filter((a) => a.is_self || a.status !== 'not_installed');
}

function renderHub() {
  const s = hub.status;
  const on = !!(s && s.connected);
  const pill = $('#hub-pill');
  const applying = !on && !!(s && s.applying);
  pill.className = 'pill' + (on && !s.error ? ' ok' : applying ? ' wait' : s && s.error ? ' bad' : '');
  pill.textContent = hub.checking ? '확인 중' : on ? (s.error ? '확인 못 함' : '연결됨') : applying ? '승인 대기' : '연결 안 됨';
  $('#hub-join-form').hidden = on || applying || hub.applyOpen;
  $('#hub-apply-form').hidden = on || applying || !hub.applyOpen;
  $('#hub-waiting').hidden = !applying;
  if (applying) $('#hub-wait-name').textContent = `「${s.applying}」`;
  $('#hub-joined').hidden = !on;
  $('#hub-admin').hidden = $('#hub-apps').hidden = !(on && s.admin);
  $('#ap-send').disabled = hub.checking;
  $$('#ap-withdraw, #ap-recheck').forEach((b) => (b.disabled = hub.checking));
  if (s) {
    $('#hub-tester').textContent = (s.tester ? `테스터 #${s.tester}` : '테스터') + (s.admin ? ' · 관리자' : '');
    $('#hub-server-text').textContent = s.server;
    if (!on && !$('#hub-server').value) $('#hub-server').placeholder = s.server;
  }
  $('#hub-dot').className = 'cnt hub-dot' + (on ? (s.error ? ' bad' : ' on') : '');

  const sel = $('#fb-app');
  const prev = sel.value;
  const apps = feedbackApps();
  sel.innerHTML = apps.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.installed ? ' · v' + esc(a.installed) : ''}</option>`).join('');
  if (apps.some((a) => a.id === prev)) sel.value = prev;
  const off = !on || hub.sending;
  $$('#hub-fb select, #hub-fb textarea, #hub-fb .seg button').forEach((el) => (el.disabled = off));
  $('#fb-send').disabled = off || !$('#fb-text').value.trim();
  $('#fb-send span').textContent = hub.sending ? '보내는 중' : '보내기';
  $('#hub-connect').disabled = hub.checking;
}

async function hubCall(cmd, args) {
  hub.checking = true;
  renderHub();
  try {
    const was = hub.status && hub.status.applying;
    hub.status = await api.invoke(cmd, args);
    if (hub.status.error) showError(hub.status.error);
    if (was && hub.status.connected) toast('테스터 신청이 승인되어 Hub에 연결했습니다');
    if (hub.status.connected && hub.status.admin && state.filter === 'hub') loadAdmin();
    return true;
  } catch (e) {
    showError(errText(e));
    return false;
  } finally {
    hub.checking = false;
    renderHub();
  }
}

async function hubConnect() {
  const code = $('#hub-code').value.trim();
  if (!code) {
    showError('초대 코드를 입력하세요');
    return $('#hub-code').focus();
  }
  hideError();
  if (await hubCall('hub_connect', { server: $('#hub-server').value, code })) {
    $('#hub-code').value = '';
    toast('AxNox Hub에 연결했습니다');
  }
}

async function hubDisconnect() {
  const ok = await confirmBox('Hub 연결 해제', '이 PC에서 테스터 연결을 지웁니다. 다시 연결하려면 새 초대 코드가 필요합니다.', '연결 해제');
  if (ok && (await hubCall('hub_disconnect'))) toast('연결을 해제했습니다');
}

/* join request (no invite code) */
function openApply(open) {
  hub.applyOpen = open;
  hideError();
  renderHub();
  if (open) $('#ap-name').focus();
}

async function hubApply() {
  const name = $('#ap-name').value.trim();
  if (!name) {
    showError('이름(닉네임)을 적어 주세요');
    return $('#ap-name').focus();
  }
  hideError();
  if (await hubCall('hub_apply', { server: $('#hub-server').value, name, note: $('#ap-note').value })) {
    hub.applyOpen = false;
    $('#ap-name').value = $('#ap-note').value = '';
    renderHub();
    toast('신청을 보냈습니다');
  }
}

async function hubWithdraw() {
  const ok = await confirmBox('신청 취소', '이 PC에서 테스터 신청을 지웁니다. 나중에 승인되더라도 이 Craft는 연결되지 않습니다.', '신청 취소');
  if (ok) await hubCall('hub_cancel_apply');
}

/* admin card */
const admDate = (t) => new Date(t * 1000).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function renderAdmin() {
  const appsBox = $('#adm-apps');
  const apps = adm.apps;
  $('#adm-app-cnt').textContent = apps ? apps.length : '';
  if (adm.error && !apps) appsBox.innerHTML = `<p class="adm-empty">${esc(adm.error)}</p>`;
  else if (!apps) appsBox.innerHTML = '<p class="adm-empty">불러오는 중…</p>';
  else if (!apps.length) appsBox.innerHTML = '<p class="adm-empty">기다리는 신청이 없습니다.</p>';
  else
    appsBox.innerHTML = apps
      .map(
        (a) => `<div class="adm-row" data-id="${a.id}">
        <div class="adm-who"><b>${esc(a.name)}</b>${a.note ? `<span class="msg">${esc(a.note)}</span>` : ''}<span class="note">신청 #${a.id} · ${admDate(a.created)}</span></div>
        <div class="adm-acts"><button class="btn ghost sm" data-adm="reject" ${adm.busy ? 'disabled' : ''}>거절</button><button class="btn primary sm" data-adm="approve" ${adm.busy ? 'disabled' : ''}>승인</button></div>
      </div>`,
      )
      .join('');

  const tBox = $('#adm-testers');
  const ts = adm.testers;
  $('#adm-t-cnt').textContent = ts ? ts.filter((t) => !t.revoked).length : '';
  if (!ts) tBox.innerHTML = '<p class="adm-empty">불러오는 중…</p>';
  else
    tBox.innerHTML = ts
      .slice()
      .reverse()
      .map((t) => {
        const me = t.id === hub.status?.tester;
        const tag = t.revoked ? '<span class="adm-tag off">끊김</span>' : t.redeemed == null ? '<span class="adm-tag wait">코드 미사용</span>' : '';
        const admin = t.admin ? '<span class="adm-tag admin">관리자</span>' : '';
        const act = t.revoked || me ? (me ? '<span class="note">나</span>' : '') : `<button class="btn ghost sm danger" data-adm="revoke" ${adm.busy ? 'disabled' : ''}>끊기</button>`;
        return `<div class="adm-row${t.revoked ? ' gone' : ''}" data-id="${t.id}">
          <div class="adm-who"><b>#${t.id} ${esc(t.name)}${admin}${tag}</b><span class="note">${t.redeemed ? '연결 ' + admDate(t.redeemed) : '만든 날 ' + admDate(t.created)}</span></div>
          <div class="adm-acts">${act}</div>
        </div>`;
      })
      .join('');
  $('#adm-inv-make').disabled = adm.busy;
}

/* received feedback (admin card) */
const fbAppName = (f) => (f.context && f.context.app_name) || f.app.replace(/^local:/, '');

function renderFeedback() {
  const box = $('#adm-fb');
  const all = adm.fb;
  // app filter: every app that has feedback, by name
  const sel = $('#adm-fb-app');
  const apps = new Map();
  (all || []).forEach((f) => apps.has(f.app) || apps.set(f.app, fbAppName(f)));
  if (adm.fbApp && !apps.has(adm.fbApp)) adm.fbApp = '';
  sel.innerHTML = '<option value="">모든 앱</option>' + [...apps].sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
  sel.value = adm.fbApp;
  const list = (all || []).filter((f) => (!adm.fbApp || f.app === adm.fbApp) && (!adm.fbKind || f.kind === adm.fbKind));
  $('#adm-fb-cnt').textContent = all ? (list.length === all.length ? adm.fbTotal : `${list.length} / ${adm.fbTotal}`) : '';
  if (adm.fbError && !all) box.innerHTML = `<p class="adm-empty">${esc(adm.fbError)}</p>`;
  else if (!all) box.innerHTML = '<p class="adm-empty">불러오는 중…</p>';
  else if (!all.length) box.innerHTML = '<p class="adm-empty">아직 받은 피드백이 없습니다.</p>';
  else if (!list.length) box.innerHTML = '<p class="adm-empty">조건에 맞는 피드백이 없습니다.</p>';
  else
    box.innerHTML = list
      .map((f) => {
        const ctx = f.context || {};
        const meta = [f.version ? 'v' + f.version : '', ctx.os || '', ctx.craft_version ? 'Craft ' + ctx.craft_version : ''].filter(Boolean).join(' · ');
        const long = f.text.length > 280 || f.text.split('\n').length > 5;
        const open = adm.fbOpen.has(f.id);
        return `<div class="adm-row fb-row" data-id="${f.id}">
          <div class="adm-who">
            <div class="fb-top"><span class="fb-kind k-${esc(f.kind)}">${esc(FB_KINDS[f.kind] || f.kind)}</span><b>${esc(fbAppName(f))}</b><span class="note">${esc(meta)}</span></div>
            <p class="msg fb-text${long && !open ? ' clamp' : ''}">${esc(f.text)}</p>
            ${long ? `<button class="fb-more" data-fb="more">${open ? '접기' : '전체 보기'}</button>` : ''}
            <span class="note">${esc(f.tester)} · #${f.id} · ${admDate(f.created)}</span>
          </div>
          <div class="adm-acts"><button class="btn ghost sm" data-fb="copy">복사</button><button class="btn ghost sm danger" data-fb="delete" ${adm.busy ? 'disabled' : ''}>삭제</button></div>
        </div>`;
      })
      .join('');
  $('#adm-fb-refresh').disabled = adm.busy;
}

async function loadFeedback() {
  adm.fbError = null;
  renderFeedback();
  try {
    const r = await api.invoke('hub_admin', { action: 'feedback' });
    adm.fb = r.feedback || [];
    adm.fbTotal = r.total ?? adm.fb.length;
  } catch (e) {
    adm.fbError = errText(e);
  }
  renderFeedback();
}

async function fbAction(action, id) {
  const f = adm.fb && adm.fb.find((x) => x.id === id);
  if (!f) return;
  if (action === 'more') {
    if (adm.fbOpen.has(id)) adm.fbOpen.delete(id);
    else adm.fbOpen.add(id);
    return renderFeedback();
  }
  if (action === 'copy') {
    const head = `[${FB_KINDS[f.kind] || f.kind}] ${fbAppName(f)}${f.version ? ' v' + f.version : ''} — ${f.tester}, ${admDate(f.created)}`;
    try {
      await navigator.clipboard.writeText(`${head}\n${f.text}`);
      toast('피드백을 복사했습니다');
    } catch {
      showError('클립보드에 복사하지 못했습니다');
    }
    return;
  }
  if (!(await confirmBox('피드백 삭제', `${f.tester}의 #${f.id} 피드백을 Hub에서 지웁니다. 되돌릴 수 없습니다.`, '삭제'))) return;
  adm.busy = true;
  renderFeedback();
  try {
    await api.invoke('hub_admin', { action: 'delete-feedback', id });
    adm.fb = adm.fb.filter((x) => x.id !== id);
    adm.fbTotal = Math.max(0, adm.fbTotal - 1);
    toast('피드백을 삭제했습니다');
    hideError();
  } catch (e) {
    showError(errText(e));
  } finally {
    adm.busy = false;
  }
  renderFeedback();
}

async function loadAdmin() {
  adm.error = null;
  renderAdmin();
  loadFeedback();
  try {
    const [a, t] = await Promise.all([api.invoke('hub_admin', { action: 'applications' }), api.invoke('hub_admin', { action: 'testers' })]);
    adm.apps = a.applications || [];
    adm.testers = t.testers || [];
  } catch (e) {
    adm.error = errText(e);
  }
  renderAdmin();
}

async function admAction(action, id) {
  const list = action === 'revoke' ? adm.testers : adm.apps;
  const item = list && list.find((x) => x.id === id);
  if (!item) return;
  if (action === 'reject' && !(await confirmBox('신청 거절', `「${item.name}」의 신청을 거절합니다. 그 Craft에는 "승인되지 않았습니다"라고 보입니다.`, '거절'))) return;
  if (action === 'revoke' && !(await confirmBox('테스터 끊기', `#${item.id} ${item.name}의 Hub 연결을 끊습니다. 피드백·팩 올리기를 더 할 수 없고, 다시 들어오려면 새 코드나 승인이 필요합니다.`, '끊기'))) return;
  adm.busy = true;
  renderAdmin();
  try {
    await api.invoke('hub_admin', { action, id });
    toast(action === 'approve' ? `「${item.name}」을(를) 승인했습니다. 그 Craft가 다음 확인 때 연결됩니다` : action === 'reject' ? '신청을 거절했습니다' : '연결을 끊었습니다');
    hideError();
  } catch (e) {
    showError(errText(e));
  } finally {
    adm.busy = false;
  }
  await loadAdmin();
}

async function admInvite() {
  const name = $('#adm-inv-name').value.trim();
  if (!name) {
    showError('받을 사람 이름을 적어 주세요');
    return $('#adm-inv-name').focus();
  }
  adm.busy = true;
  renderAdmin();
  try {
    const r = await api.invoke('hub_admin', { action: 'invite', name });
    $('#adm-code-for').textContent = `#${r.id} ${name}의 초대 코드`;
    $('#adm-code-text').textContent = r.code;
    $('#adm-code').hidden = false;
    $('#adm-inv-name').value = '';
    hideError();
  } catch (e) {
    showError(errText(e));
  } finally {
    adm.busy = false;
  }
  await loadAdmin();
}

async function admCopy() {
  const code = $('#adm-code-text').textContent;
  try {
    await navigator.clipboard.writeText(code);
    toast('초대 코드를 복사했습니다');
  } catch {
    getSelection().selectAllChildren($('#adm-code-text'));
    toast('코드를 선택했습니다. Ctrl+C로 복사하세요');
  }
}

async function sendFeedback() {
  const a = state.apps.find((x) => x.id === $('#fb-app').value);
  const text = $('#fb-text').value;
  if (!a || !text.trim()) return;
  hub.sending = true;
  renderHub();
  try {
    await api.invoke('hub_feedback', { feedback: { app: a.id, app_name: a.name, version: a.installed || '', kind: hub.kind, text } });
    $('#fb-text').value = '';
    $('#fb-count').textContent = '0';
    hideError();
    toast('피드백을 보냈습니다. 고맙습니다!');
  } catch (e) {
    showError(errText(e));
    // A revoked token: re-check so the join form comes back.
    if (/취소/.test(errText(e))) hubCall('hub_status');
  } finally {
    hub.sending = false;
    renderHub();
  }
}

/* ---------- UI packs (theme-store layout) ---------- */
const PACK_APPS = [['craft', 'AxNox Craft'], ['emote', 'AxNox Emote'], ['focus', 'AxNox Focus'], ['mail', 'AxNox Mail'], ['switch', 'AxNox Switch'], ['video', 'AxNox Video']];
// app: '' = every app. locals: app -> LocalUi. list: every pack on Hub (filtered here).
const packs = { app: '', query: '', sort: 'pop', locals: {}, list: null, loading: false, busy: false, error: null, open: null, upApp: 'craft' };
const packAppName = (k) => (PACK_APPS.find((a) => a[0] === k) || [k, k])[1];
const packDate = (t) => new Date(t * 1000).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
const hasLocal = (l) => !!(l && l.files.length);
// "In use": the app's folder came from this pack (same name in its pack.json).
const packApplied = (p) => {
  const l = packs.locals[p.app];
  return hasLocal(l) && !l.disabled && l.name === p.name;
};

/** 16:10 picture: the pack's preview image, else a small window drawn in the app's colour. */
function packThumb(app, preview, icon = true) {
  const name = packAppName(app);
  const tile = icon ? appIcon(name) : '';
  if (preview) return `<div class="pk-thumb"><img src="${esc(preview)}" alt="" loading="lazy">${tile}</div>`;
  return `<div class="pk-thumb ph" style="--app:${appColor(name)}" aria-hidden="true"><div class="ph-win"><span class="ph-side"></span><span class="ph-main"><i></i><i></i><i></i><i></i></span></div>${tile}</div>`;
}

function packBadges(p) {
  return (
    (packApplied(p) ? '<span class="pk-badge on">적용 중</span>' : '') +
    (p.mine ? '<span class="pk-badge mine">내 팩</span>' : '') +
    (p.has_script ? '<span class="pk-badge js" title="앱 권한으로 실행되는 코드(.js/.html)가 들어 있습니다">코드 포함</span>' : '')
  );
}

function shownPacks() {
  const q = packs.query.trim().toLowerCase();
  const list = (packs.list || []).filter((p) => (!packs.app || p.app === packs.app) && (!q || (p.name + ' ' + p.description).toLowerCase().includes(q)));
  const by = { pop: (a, b) => b.downloads - a.downloads || b.id - a.id, new: (a, b) => b.id - a.id, name: (a, b) => a.name.localeCompare(b.name, 'ko') };
  return list.sort(by[packs.sort]);
}

function renderApplied() {
  const box = $('#pk-applied');
  const on = PACK_APPS.filter(([k]) => hasLocal(packs.locals[k]));
  if (!Object.keys(packs.locals).length) return (box.innerHTML = '');
  if (!on.length) return (box.innerHTML = '<span class="pk-none">모든 앱이 기본 화면을 쓰고 있습니다.</span>');
  box.innerHTML =
    '<span class="pk-applied-head">이 PC에 적용된 화면</span><div class="pk-applied-row">' +
    on
      .map(([k, n]) => {
        const l = packs.locals[k];
        const what = l.name ? `「${esc(l.name)}」` : '직접 고친 화면';
        const sub = `${n.replace('AxNox ', '')} · 파일 ${l.files.length}개${l.disabled ? ' · 꺼 둠' : ''}`;
        return `<div class="pk-on" data-app="${k}" title="${esc(l.dir)}">${appIcon(n)}<div class="pk-on-text"><b>${what}</b><span>${sub}</span></div>
          <button class="btn ghost sm icon" data-local="folder" title="폴더 열기" aria-label="${n} 화면 폴더 열기"><i data-ic="box"></i></button>
          <button class="btn ghost sm" data-local="reset" ${packs.busy ? 'disabled' : ''}>기본으로</button></div>`;
      })
      .join('') +
    '</div>';
  hydrateIcons(box);
}

function renderPacks() {
  renderApplied();
  const chips = $('#pk-apps');
  const count = (k) => (packs.list || []).filter((p) => !k || p.app === k).length;
  chips.innerHTML = [['', '전체'], ...PACK_APPS]
    .map(([k, n]) => {
      const label = k ? n.replace('AxNox ', '') : n;
      const dot = k ? `<span class="dot" style="--app:${appColor(n)}"></span>` : '';
      const c = packs.list ? `<i>${count(k)}</i>` : '';
      return `<button class="pk-chip${packs.app === k ? ' on' : ''}" role="radio" aria-checked="${packs.app === k}" data-app="${k}">${dot}${label}${c}</button>`;
    })
    .join('');

  // Search, sort and app filters only mean something once there is a list to filter.
  $('.pk-tools').hidden = chips.hidden = !hub.status?.connected;
  const box = $('#pk-list');
  const msg = (icon, html) => `<div class="pk-msg">${icon ? `<i data-ic="${icon}"></i>` : ''}${html}</div>`;
  if (!hub.status?.connected) {
    box.innerHTML = msg('brush', '<p>테스터 탭에서 초대 코드로 Hub에 연결하면<br>다른 테스터가 올린 팩을 둘러보고 설치할 수 있습니다.</p><button class="btn sm" data-go-hub><i data-ic="chat"></i><span>테스터 탭으로</span></button>');
    return hydrateIcons(box);
  }
  if (packs.loading && !packs.list) return (box.innerHTML = '<div class="pk-skel"></div>'.repeat(3));
  if (packs.error) {
    box.innerHTML = msg('x', `<p>${esc(packs.error)}</p><button class="btn sm" data-retry><i data-ic="refresh"></i><span>다시 시도</span></button>`);
    return hydrateIcons(box);
  }
  const list = shownPacks();
  if (!list.length) {
    const where = packs.app ? `${packAppName(packs.app)} 팩이` : '팩이';
    box.innerHTML = packs.query.trim() ? msg('', `<p>「${esc(packs.query.trim())}」에 맞는 팩이 없습니다.</p>`) : msg('brush', `<p>아직 올라온 ${where} 없습니다.</p><button class="btn sm" data-new><i data-ic="up"></i><span>첫 팩 올리기</span></button>`);
    return hydrateIcons(box);
  }
  box.innerHTML = list
    .map((p) => {
      const desc = p.description ? `<p class="pk-cdesc">${esc(p.description)}</p>` : '<p class="pk-cdesc muted">설명 없음</p>';
      const who = `${packs.app ? '' : packAppName(p.app).replace('AxNox ', '') + ' · '}${p.mine ? '내가 올림' : `테스터 #${p.author}`}`;
      return `<article class="pk-card${packApplied(p) ? ' applied' : ''}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(p.name)} 자세히 보기">
        ${packThumb(p.app, p.preview)}
        <div class="pk-cbody">
          <div class="pk-ctitle"><b>${esc(p.name)}</b>${packBadges(p)}</div>
          ${desc}
          <div class="pk-cfoot"><span class="who">${esc(who)}</span><span class="dl num" title="받은 수">${ic('down')}${p.downloads}</span></div>
        </div>
      </article>`;
    })
    .join('');
  if (packs.open) renderPackDetail();
}

function renderPackDetail() {
  const p = packs.open;
  const sheet = $('#pk-detail .pk-sheet');
  const applied = packApplied(p);
  sheet.innerHTML = `${packThumb(p.app, p.preview)}
    <button class="btn ghost sm icon pkd-close" data-pkd="close" title="닫기" aria-label="닫기">${ic('x')}</button>
    <div class="pkd-info">
      <div class="pkd-head"><h3 id="pkd-name">${esc(p.name)}</h3><span class="note">${esc(packAppName(p.app))}용 UI 팩</span></div>
      <div class="pkd-badges">${packBadges(p)}</div>
      <p class="pkd-desc${p.description ? '' : ' muted'}">${p.description ? esc(p.description) : '설명이 없습니다.'}</p>
      <dl class="pkd-meta">
        <dt>만든 사람</dt><dd>${p.mine ? '나' : `테스터 #${p.author}`}</dd>
        <dt>크기</dt><dd class="num">${fmtSize(Math.round((p.size * 3) / 4))}</dd>
        <dt>받은 수</dt><dd class="num">${p.downloads}</dd>
        <dt>올린 날</dt><dd>${packDate(p.created)}</dd>
      </dl>
      ${p.has_script ? '<div class="pkd-warn">이 팩에는 앱 권한으로 실행되는 코드(.js/.html)가 들어 있습니다. 믿을 수 있는 사람이 만든 팩만 설치하세요.</div>' : ''}
      <div class="pkd-acts">
        ${p.mine ? `<button class="btn ghost danger" data-pkd="delete" ${packs.busy ? 'disabled' : ''}>${ic('trash')}<span>지우기</span></button>` : ''}
        <button class="btn primary" data-pkd="install" ${packs.busy ? 'disabled' : ''}>${ic('down')}<span>${packs.busy ? '받는 중…' : applied ? '다시 설치' : '설치'}</span></button>
      </div>
    </div>`;
}

function openPack(p) {
  packs.open = p;
  renderPackDetail();
  $('#pk-detail').hidden = false;
  $('#pk-detail [data-pkd="install"]').focus();
}
function closePack() {
  packs.open = null;
  $('#pk-detail').hidden = true;
}

async function loadLocals() {
  const all = await Promise.all(PACK_APPS.map(([k]) => api.invoke('ui_local', { app: k }).catch(() => null)));
  PACK_APPS.forEach(([k], i) => all[i] && (packs.locals[k] = all[i]));
}

async function loadPacks() {
  packs.error = null;
  packs.loading = true;
  renderPacks();
  try {
    await loadLocals();
    if (hub.status?.connected) packs.list = await api.invoke('ui_packs', { app: '' });
  } catch (e) {
    packs.error = errText(e);
  } finally {
    packs.loading = false;
    renderPacks();
  }
}

async function packAction(act, p) {
  const name = packAppName(p.app);
  if (act === 'install') {
    const l = packs.locals[p.app];
    let text = `${name}의 화면 폴더를 「${p.name}」 팩 파일로 바꿉니다.`;
    if (hasLocal(l)) text += ` 지금 폴더에 있는 파일 ${l.files.length}개는 지워집니다.`;
    if (p.has_script) text += '\n\n이 팩에는 앱 권한으로 실행되는 코드(.js/.html)가 들어 있습니다. 메일 읽기·앱 설치처럼 그 앱이 할 수 있는 일을 모두 할 수 있으니, 믿을 수 있는 사람이 만든 팩만 설치하세요.';
    // A plain CSS pack into an empty folder needs no question; anything that overwrites or runs code does.
    if ((hasLocal(l) || p.has_script) && !(await confirmBox('UI 팩 설치', text, '설치'))) return;
  } else if (!(await confirmBox('내 팩 지우기', `Hub에서 「${p.name}」 팩을 지웁니다. 이미 받은 사람의 화면은 그대로입니다.`, '지우기'))) return;
  packs.busy = true;
  renderPacks();
  try {
    if (act === 'install') {
      packs.locals[p.app] = await api.invoke('ui_install', { id: p.id });
      p.downloads++;
      toast(`설치했습니다. ${name}을(를) 다시 켜면 적용됩니다`);
    } else {
      await api.invoke('ui_delete_pack', { id: p.id });
      packs.list = packs.list.filter((x) => x.id !== p.id);
      closePack();
      toast('팩을 지웠습니다');
    }
    hideError();
  } catch (e) {
    showError(errText(e));
  } finally {
    packs.busy = false;
    renderPacks();
  }
}

async function packReset(app) {
  const name = packAppName(app);
  if (!(await confirmBox('기본 화면으로', `${name}의 화면 폴더를 지웁니다. 앱을 다시 켜면 기본 화면으로 돌아갑니다.`, '기본으로'))) return;
  try {
    packs.locals[app] = await api.invoke('ui_reset', { app });
    toast(`${name}을(를) 다시 켜면 기본 화면이 됩니다`);
  } catch (e) {
    showError(errText(e));
  }
  renderPacks();
}

async function packFolder(app) {
  try {
    await api.invoke('ui_open_folder', { app });
  } catch (e) {
    showError(errText(e));
  }
}

/* upload dialog */
function renderUpload() {
  const app = packs.upApp;
  const sel = $('#pku-app');
  if (!sel.options.length) sel.innerHTML = PACK_APPS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  sel.value = app;
  const l = packs.locals[app];
  const has = hasLocal(l);
  $('#pku-shot').innerHTML = packThumb(app, l && l.preview, false);
  $('#pku-ftitle').textContent = !has ? '폴더가 비어 있습니다' : `파일 ${l.files.length}개${l.preview ? ' · 카드 그림 있음' : ''}`;
  $('#pku-fsub').textContent = has ? l.files.slice(0, 5).join(', ') + (l.files.length > 5 ? ' …' : '') : '폴더를 열어 바꿀 파일을 넣어 주세요';
  $('#pku-fsub').title = l ? l.dir : '';
  if (l && !$('#pk-name').value && l.name) $('#pk-name').value = l.name;
  if (l && !$('#pk-desc').value && l.description) $('#pk-desc').value = l.description;
  $('#pk-upload').disabled = !hub.status?.connected || !has || packs.busy;
  $('#pk-upload span').textContent = packs.busy ? '올리는 중…' : '올리기';
}

function openUpload() {
  if (!hub.status?.connected) return go('hub');
  packs.upApp = packs.app || PACK_APPS.map((a) => a[0]).find((k) => hasLocal(packs.locals[k])) || 'craft';
  $('#pk-name').value = '';
  $('#pk-desc').value = '';
  renderUpload();
  $('#pk-up').hidden = false;
  $('#pk-name').focus();
}
const closeUpload = () => ($('#pk-up').hidden = true);

async function packUpload() {
  const app = packs.upApp;
  const name = $('#pk-name').value.trim();
  if (!name) {
    showError('팩 이름을 적어 주세요');
    return $('#pk-name').focus();
  }
  packs.busy = true;
  renderUpload();
  try {
    await api.invoke('ui_upload', { app, name, description: $('#pk-desc').value });
    closeUpload();
    hideError();
    toast('UI 팩을 올렸습니다');
    packs.list = await api.invoke('ui_packs', { app: '' });
  } catch (e) {
    showError(errText(e));
  } finally {
    packs.busy = false;
    renderUpload();
    renderPacks();
  }
}

/* ---------- navigation ---------- */
const PAGES = { settings: '#view-settings', hub: '#view-hub', packs: '#view-packs' };
function go(filter) {
  state.filter = filter;
  $$('.nav .tab').forEach((t) => t.classList.toggle('active', t.dataset.filter === filter));
  const page = PAGES[filter] || '#view-apps';
  $$('.main .page').forEach((p) => p.classList.toggle('active', '#' + p.id === page));
  if (filter === 'settings') loadSettings();
  else if (filter === 'hub') {
    renderHub();
    hubCall('hub_status');
  } else if (filter === 'packs') {
    renderPacks();
    hubCall('hub_status').then(loadPacks);
  } else render();
}

function bind() {
  $$('.nav .tab').forEach((t) => t.addEventListener('click', () => go(t.dataset.filter)));
  $('#btn-refresh').addEventListener('click', refresh);
  $('#errclose').addEventListener('click', hideError);
  $('#search').addEventListener('input', (e) => {
    state.query = e.target.value;
    renderGrid();
  });
  $('#grid').addEventListener('click', (e) => {
    const goBtn = e.target.closest('[data-go]');
    if (goBtn) return go(goBtn.dataset.go);
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const a = state.apps.find((x) => x.id === btn.closest('.app').dataset.id);
    if (a && !busy(a.id)) onAction(btn.dataset.act, a);
  });
  $('#btn-update-all').addEventListener('click', () => {
    state.apps.filter((a) => a.status === 'update' && !a.is_self && !busy(a.id)).forEach((a) => startJob('install_app', a, '대기 중'));
  });
  $('#hub-connect').addEventListener('click', hubConnect);
  $('#hub-code').addEventListener('keydown', (e) => e.key === 'Enter' && hubConnect());
  $('#hub-disconnect').addEventListener('click', hubDisconnect);
  $('#hub-apply-open').addEventListener('click', () => openApply(true));
  $('#ap-cancel').addEventListener('click', () => openApply(false));
  $('#ap-send').addEventListener('click', hubApply);
  $('#ap-name').addEventListener('keydown', (e) => e.key === 'Enter' && hubApply());
  $('#ap-withdraw').addEventListener('click', hubWithdraw);
  $('#ap-recheck').addEventListener('click', () => hubCall('hub_status'));
  $('#adm-refresh').addEventListener('click', loadAdmin);
  $('#adm-inv-make').addEventListener('click', admInvite);
  $('#adm-inv-name').addEventListener('keydown', (e) => e.key === 'Enter' && admInvite());
  $('#adm-code-copy').addEventListener('click', admCopy);
  $('#adm-fb-refresh').addEventListener('click', loadFeedback);
  $('#adm-fb-app').addEventListener('change', (e) => ((adm.fbApp = e.target.value), renderFeedback()));
  $('#adm-fb-kind').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    adm.fbKind = b.dataset.kind;
    $$('#adm-fb-kind button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-checked', x === b);
    });
    renderFeedback();
  });
  $('#adm-fb').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fb]');
    if (b && !(adm.busy && b.dataset.fb === 'delete')) fbAction(b.dataset.fb, Number(b.closest('.fb-row').dataset.id));
  });
  $$('#adm-apps, #adm-testers').forEach((box) =>
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-adm]');
      if (b && !adm.busy) admAction(b.dataset.adm, Number(b.closest('.adm-row').dataset.id));
    }),
  );
  $('#hub-recheck').addEventListener('click', () => hubCall('hub_status'));
  $('#fb-kind').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    hub.kind = b.dataset.kind;
    $$('#fb-kind button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-checked', x === b);
    });
  });
  $('#fb-text').addEventListener('input', (e) => {
    $('#fb-count').textContent = e.target.value.length;
    $('#fb-send').disabled = !hub.status?.connected || hub.sending || !e.target.value.trim();
  });
  $('#fb-send').addEventListener('click', sendFeedback);
  $('#pk-apps').addEventListener('click', (e) => {
    const c = e.target.closest('[data-app]');
    if (!c) return;
    packs.app = c.dataset.app;
    renderPacks();
  });
  $('#pk-search').addEventListener('input', (e) => {
    packs.query = e.target.value;
    renderPacks();
  });
  $('#pk-sort').addEventListener('change', (e) => {
    packs.sort = e.target.value;
    renderPacks();
  });
  const cardOf = (e) => {
    const c = e.target.closest('.pk-card');
    return c && packs.list && packs.list.find((x) => x.id === Number(c.dataset.id));
  };
  $('#pk-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-go-hub]')) return go('hub');
    if (e.target.closest('[data-retry]')) return loadPacks();
    if (e.target.closest('[data-new]')) return openUpload();
    const p = cardOf(e);
    if (p) openPack(p);
  });
  $('#pk-list').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const p = cardOf(e);
    if (p) (e.preventDefault(), openPack(p));
  });
  $('#pk-applied').addEventListener('click', (e) => {
    const b = e.target.closest('[data-local]');
    if (!b || packs.busy) return;
    const app = b.closest('.pk-on').dataset.app;
    b.dataset.local === 'reset' ? packReset(app) : packFolder(app);
  });
  $('#pk-detail').addEventListener('click', (e) => {
    if (e.target.id === 'pk-detail') return closePack();
    const b = e.target.closest('[data-pkd]');
    if (!b) return;
    if (b.dataset.pkd === 'close') return closePack();
    if (!packs.busy && packs.open) packAction(b.dataset.pkd, packs.open);
  });
  $('#pk-new').addEventListener('click', openUpload);
  $('#pku-app').addEventListener('change', (e) => {
    packs.upApp = e.target.value;
    $('#pk-name').value = '';
    $('#pk-desc').value = '';
    renderUpload();
  });
  $('#pku-open').addEventListener('click', () => packFolder(packs.upApp));
  $('#pku-cancel').addEventListener('click', closeUpload);
  $('#pk-up').addEventListener('click', (e) => e.target.id === 'pk-up' && closeUpload());
  $('#pk-upload').addEventListener('click', packUpload);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !$('#modal').hidden) return;
    if (!$('#pk-detail').hidden) closePack();
    else if (!$('#pk-up').hidden) closeUpload();
  });
  $('#pk-guide').addEventListener('click', (e) => {
    e.preventDefault();
    api.invoke('open_url', { url: 'https://github.com/AxisNox42/axnox-ui#readme' }).catch((x) => showError(errText(x)));
  });
  $('#set-save').addEventListener('click', () => saveSettings(false));
  $('#set-reset').addEventListener('click', () => saveSettings(true));
  $('#btn-min').addEventListener('click', () => api.win().minimize());
  $('#btn-max').addEventListener('click', () => api.win().toggleMaximize());
  $('#btn-close').addEventListener('click', () => api.win().close());
  window.addEventListener('focus', () => {
    // Apps installed or removed outside Craft show up when the window comes back.
    if (!Object.keys(state.jobs).some(busy)) refresh();
    // A waiting join request may have been approved meanwhile; admins see new requests.
    if (state.filter === 'hub' && !hub.checking && (hub.status?.applying || hub.status?.admin)) hubCall('hub_status');
    // Files dropped into a UI folder show up when the window comes back.
    if (state.filter === 'packs' && !packs.busy)
      loadLocals().then(() => {
        renderPacks();
        if (!$('#pk-up').hidden) renderUpload();
      });
  });
}

hydrateIcons();
hydrateAppIcons();
// Broken catalog icon URL → fall back to the built-in mark / letter tile.
$('#grid').addEventListener('error', (e) => {
  if (e.target.tagName !== 'IMG') return;
  const card = e.target.closest('.app');
  const a = card && state.apps.find((x) => x.id === card.dataset.id);
  if (a) e.target.parentElement.outerHTML = appIcon(a.name);
}, true);
bind();
// The nav dot shows whether this PC is joined as a tester.
// A revoked token is forgotten by this check, so say why (offline errors stay quiet here).
api.invoke('hub_status').then((s) => {
  hub.status = s;
  if (!s.connected && s.error) showError(s.error);
  renderHub();
}).catch(() => {});
api.listen('job', (e) => onJob(e.payload));
refresh();
