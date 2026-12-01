const THEMES = ['underworld', 'emerald', 'crimson', 'midnight'] as const;
const KEY = 'liar-theme';
let cur = 0;
function apply() { document.documentElement.dataset.theme = THEMES[cur]; }
export function initTheme() {
  try { const i = THEMES.indexOf(localStorage.getItem(KEY) as (typeof THEMES)[number]); if (i >= 0) cur = i; } catch { /* storage blocked */ }
  apply();
}
export const THEME_IDS = THEMES;
export const getTheme = () => THEMES[cur];
export function setTheme(id: (typeof THEMES)[number]) {
  const i = THEMES.indexOf(id); if (i < 0) return;
  cur = i; try { localStorage.setItem(KEY, id); } catch { /* blocked */ } apply();
}
export function nextTheme() {
  cur = (cur + 1) % THEMES.length;
  try { localStorage.setItem(KEY, THEMES[cur]); } catch { /* storage blocked */ }
  apply();
}
