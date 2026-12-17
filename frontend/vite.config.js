import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

// Two apps from one codebase:
//   /          student ordering app   (index.html)
//   /canteen/  Canteen Portal          (canteen/index.html)
// Both call the same backend under /api.
const canteenPortalPages = {
  name: 'canteen-portal-pages',
  configureServer(server) {
    // Refreshing a portal page like /canteen/menu should load the portal, not the student app.
    server.middlewares.use((req, res, next) => {
      const path = (req.url || '').split('?')[0];
      if ((path === '/canteen' || path.startsWith('/canteen/')) && !path.includes('.')) req.url = '/canteen/index.html';
      next();
    });
  }
};

export default defineConfig({
  plugins: [react(), tailwindcss(), canteenPortalPages],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4000' }
  },
  build: {
    rollupOptions: {
      input: {
        student: resolve(__dirname, 'index.html'),
        canteen: resolve(__dirname, 'canteen/index.html')
      }
    }
  }
});
