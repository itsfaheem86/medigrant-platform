import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Builds one self-contained script. Host pages load it with a single <script> tag.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    lib: {
      entry: 'src/main.tsx',
      name: 'MedigrantChat',
      formats: ['iife'],
      fileName: () => 'medigrant-chat.js',
    },
    outDir: 'dist',
    cssCodeSplit: false,
  },
});
