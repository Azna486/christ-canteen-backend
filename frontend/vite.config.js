import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'fs';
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

// `npm run dev:https` serves over https, so the camera (QR scanning) works when
// you open the apps on a phone over Wi-Fi. It uses a self-signed certificate in
// frontend/.cert/ (made once with `npm run cert`; the phone will warn once, tap "visit anyway").
function httpsOptions() {
  if (process.env.HTTPS !== '1') return undefined;
  const key = resolve(__dirname, '.cert/key.pem');
  const cert = resolve(__dirname, '.cert/cert.pem');
  if (!existsSync(key) || !existsSync(cert)) {
    throw new Error('No certificate yet. Run  npm run cert  in the frontend folder first.');
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), canteenPortalPages],
  server: {
    port: 5173,
    host: true, // also reachable from your phone on the same Wi-Fi: http(s)://<your-Mac's-IP>:5173
    https: httpsOptions(),
    proxy: { '/api': 'http://127.0.0.1:4000', '/uploads': 'http://127.0.0.1:4000' }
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
