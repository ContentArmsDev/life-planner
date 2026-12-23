import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative paths let the same build work at any GitHub Pages address.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // The Echo Show runs Android 11, whose browser part can be older than a phone's.
    target: ['chrome80', 'safari15', 'firefox100'],
    // The Life Planner site, and the Echo Show's own screens.
    rolldownOptions: { input: ['index.html', 'echo.html'] },
  },
});
