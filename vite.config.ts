import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative paths let the same build work at any GitHub Pages address.
export default defineConfig({ base: './', plugins: [react()] });
