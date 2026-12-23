import { useEffect, useState } from 'react';

export type Theme = 'auto' | 'light' | 'dark';
export const THEMES: [Theme, string][] = [['auto', 'Follow the time'], ['light', 'Always day'], ['dark', 'Always night']];

/** What the sky shows. Kept per device, so a bedside screen can stay dark. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('life-planner-theme') as Theme | null) ?? 'auto');
  useEffect(() => {
    localStorage.setItem('life-planner-theme', theme);
  }, [theme]);
  return [theme, setTheme] as const;
}
