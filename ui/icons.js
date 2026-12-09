// Outline icons in the AxNox style (24px grid, 1.6 stroke).
const ICONS = {
  grid: '<rect x="4.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  up: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/>',
  down: '<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/><path d="M5 20h14"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4v4h-4"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  min: '<path d="M6 12h12"/>',
  max: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  chat: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A1.5 1.5 0 0 1 5 14.5z"/><path d="M9 9h6M9 12h4"/>',
  send: '<path d="M4.5 12L19.5 5l-4 14-3.5-5.5z"/><path d="M12 13.5L19.5 5"/>',
  brush: '<path d="M14.5 4.5l5 5-7.5 7.5-5-5z"/><path d="M7 12l-1.8 1.8a2.6 2.6 0 0 0 0 3.7l.3.3c-.6 1.2-1.6 1.9-3 2.2 2.6.6 4.9.2 6.4-1.3l1.9-1.9"/>',
  box: '<path d="M12 3.5l7.5 4v9L12 20.5 4.5 16.5v-9z"/><path d="M4.5 7.5L12 11.5l7.5-4M12 11.5v9"/>',
};

function ic(name, extra = '') {
  const body = ICONS[name];
  if (!body) return '';
  return `<svg class="i ${extra}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

/** Replace every <i data-ic="name"></i> placeholder under `root` with its SVG. */
function hydrateIcons(root = document) {
  root.querySelectorAll('i[data-ic]').forEach((el) => {
    el.outerHTML = ic(el.dataset.ic);
  });
}

/* ---- App icons: each AxNox app gets its own colour + mark (README §2.2 앱 색) ---- */
const APP_LOOK = {
  'AxNox Browser': { c: '#6c7bff', d: '<path d="M6.6 6.6L12 12l-5.4 5.4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/><path d="M12.4 6.6l5.4 5.4-5.4 5.4" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="2.6" stroke-linecap="square"/>' },
  'AxNox Craft':  { c: '#f5a524', d: '<path d="M5 17h14v2.5H5z"/><path d="M7.5 10.5h9l1.8 5.5H5.7z"/><rect x="10.2" y="4" width="3.6" height="6" rx="1"/>' },
  'AxNox Emote':  { c: '#9d7cff', d: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="2.3"/><circle cx="9.3" cy="10.3" r="1.3"/><circle cx="14.7" cy="10.3" r="1.3"/><path d="M8.8 13.8c1.7 2.1 4.7 2.1 6.4 0" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' },
  'AxNox Focus':  { c: '#ff6b4a', d: '<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 7.6v4.8l3.2 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
  'AxNox Mail':   { c: '#3d8bff', d: '<rect x="4.2" y="6.2" width="15.6" height="11.6" rx="2.2" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M5.5 8.2 12 12.8l6.5-4.6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>' },
  'AxNox MD':     { c: '#2fbf71', d: '<path d="M4.5 17V7h2.6l2.4 3.4L11.9 7h2.6v10h-2.6v-5.6l-2.4 3.2-2.4-3.2V17z"/><path d="M16.5 7h2.4v5.4h2l-3.2 4.6-3.2-4.6h2z"/>' },
  'AxNox Switch': { c: '#19c2b4', d: '<path d="M5 9h11.5l-3-3M19 15H7.5l3 3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' },
  'AxNox Video':  { c: '#b5d33d', d: '<rect x="4.2" y="5.8" width="15.6" height="12.4" rx="2.4" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M10.2 9.3v5.4l4.6-2.7z" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>' },
  'AxNox Sounds': { c: '#e85d9a', d: '<path d="M9 17.5V6.5l10-2v11" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/><circle cx="6.8" cy="17.5" r="2.4"/><circle cx="16.8" cy="15.5" r="2.4"/>' },
};
// Apps we don't know yet: first letter on a colour picked from the name (stable per app).
const APP_FALLBACK = ['#f5a524', '#ff6b4a', '#3d8bff', '#2fbf71', '#19c2b4', '#e85d9a', '#c79bff', '#9fc23a'];

function appColor(name) {
  const look = APP_LOOK[name];
  if (look) return look.c;
  let h = 0;
  for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return APP_FALLBACK[h % APP_FALLBACK.length];
}

/** Icon tile for an app. AxNox apps always use the built-in mark (the catalog still carries the old
 *  installer icons for older Craft versions); other apps use the catalog `iconUrl`, else a letter tile. */
function appIcon(name, iconUrl = null, extra = '') {
  const c = appColor(name);
  const look = APP_LOOK[name];
  if (!look && iconUrl) return `<span class="app-ic img ${extra}" style="--app:${c}"><img src="${iconUrl}" alt=""></span>`;
  if (look) return `<span class="app-ic ${extra}" style="--app:${c}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor">${look.d}</svg></span>`;
  const letter = (name || '?').replace(/^AxNox\s*/i, '').trim().charAt(0).toUpperCase() || '?';
  return `<span class="app-ic letter ${extra}" style="--app:${c}" aria-hidden="true">${letter}</span>`;
}

/** Replace <i data-app="AxNox Craft"></i> placeholders. */
function hydrateAppIcons(root = document) {
  root.querySelectorAll('i[data-app]').forEach((el) => {
    el.outerHTML = appIcon(el.dataset.app);
  });
}
