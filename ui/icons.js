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
