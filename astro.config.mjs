// 根站点仓库：首页为 public/ 下的手写静态页，书签站挂 /navs/ 路由
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url));

const servePublicDirectoryIndex = () => ({
  name: 'serve-public-directory-index',
  configureServer(server) {
    server.middlewares.use(rewriteEffectDirectoryIndex);
  },
  configurePreviewServer(server) {
    server.middlewares.use(rewriteEffectDirectoryIndex);
  }
});

function rewriteEffectDirectoryIndex(req, _res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }

  const requestUrl = new URL(req.url || '/', 'http://localhost');
  const match = requestUrl.pathname.match(/^\/effects\/([^/]+)\/?$/);
  if (!match) {
    next();
    return;
  }

  const publicIndex = `${publicRoot}/effects/${match[1]}/index.html`;
  if (!existsSync(publicIndex)) {
    next();
    return;
  }

  requestUrl.pathname = `/effects/${match[1]}/index.html`;
  req.url = `${requestUrl.pathname}${requestUrl.search}`;
  next();
}

export default defineConfig({
  site: 'https://azrng.github.io',
  vite: {
    plugins: [servePublicDirectoryIndex()]
  }
});
