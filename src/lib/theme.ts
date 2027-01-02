export const THEMES = ['device', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = 'stockpitches_theme';

export const isTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);

/** Runs before the first paint, so a reader who chose dark never sees a white flash. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;
