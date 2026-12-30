import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * En `npm run dev` monta la misma función que Vercel sirve en /api/facturapi,
 * con las variables del .env.local. Así la llave de Facturapi tampoco pasa por
 * el navegador en desarrollo.
 */
const funcionesLocales = (env: Record<string, string>): Plugin => ({
    name: 'funciones-locales',
    configureServer(server) {
        for (const [k, v] of Object.entries(env)) {
            if (process.env[k] === undefined) process.env[k] = v;
        }
        server.middlewares.use('/api/facturapi', async (req, res) => {
            const { default: handler } = await import('./api/facturapi');
            await handler(req as any, res);
        });
    },
});

/**
 * El formulario de cotización es el mismo en la portada y en Mi cuenta: donde
 * la página dice <!-- formulario raiz="./" --> entra sitio/formulario.html.
 */
const formularioCompartido = (): Plugin => ({
    name: 'formulario-compartido',
    transformIndexHtml: {
        order: 'pre',
        handler: html => html.replace(/<!-- formulario raiz="([^"]*)" -->/g, (_, raiz) =>
            fs.readFileSync(path.resolve(__dirname, 'sitio/formulario.html'), 'utf8').replaceAll('{{raiz}}', raiz)),
    },
});

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react(), funcionesLocales(env), formularioCompartido()],
      // Dos sitios en un despliegue: la plataforma (/) y el sitio público
      // (/sitio/), que no carga React ni Tailwind.
      build: {
        rollupOptions: {
          input: {
            main: path.resolve(__dirname, 'index.html'),
            sitio: path.resolve(__dirname, 'sitio/index.html'),
            privacidad: path.resolve(__dirname, 'sitio/privacidad/index.html'),
            terminos: path.resolve(__dirname, 'sitio/terminos/index.html'),
            cuenta: path.resolve(__dirname, 'sitio/cuenta/index.html'),
            ar: path.resolve(__dirname, 'sitio/ar/index.html'),
            fabricantes: path.resolve(__dirname, 'sitio/fabricantes/index.html'),
          },
        },
      },
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
