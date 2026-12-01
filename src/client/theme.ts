const THEMES = ['underworld', 'emerald', 'crimson', 'midnight'] as const;
const KEY = 'liar-theme';
let cur = 0;
function apply() { document.documentElement.dataset.theme = THEMES[cur]; }
export function initTheme() {
  try { const i = THEMES.indexOf(localStorage.getItem(KEY) as (typeof THEMES)[number]); if (i >= 0) cur = i; } catch { /* storage blocked */ }
  apply();
}
export function nextTheme() {
  cur = (cur + 1) % THEMES.length;
  try { localStorage.setItem(KEY, THEMES[cur]); } catch { /* storage blocked */ }
  apply();
}
