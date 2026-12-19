import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Code splitting comes from React.lazy route chunks (see src/App.jsx).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
});
