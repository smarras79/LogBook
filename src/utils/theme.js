// Night / day style. The choice is kept on this device only.
const KEY = 'theme';

export const getTheme = () => {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; }
};

export const applyTheme = (theme) => {
  const value = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', value);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', value === 'light' ? '#f2f5f8' : '#141a22');
  return value;
};

export const saveTheme = (theme) => {
  try { localStorage.setItem(KEY, theme); } catch (e) { /* private mode: the choice lasts for this visit */ }
  return applyTheme(theme);
};
