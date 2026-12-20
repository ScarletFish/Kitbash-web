import { defineConfig, type Connect, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.env.PORT) || 5173;

// 曲线编辑器写回接口：仅存在于 dev server，POST JSON 到 /__write_curves 直接写 src/data/curves.json。
// 正式校验在编辑器端复用 src/curves.ts 完成，这里只做健全性检查；构建版不含编辑器页，preview 无此接口。
function curvesWriteback(): Plugin {
  return {
    name: 'curves-editor-writeback',
    configureServer(server) {
      server.middlewares.use('/__write_curves', (req: Connect.IncomingMessage, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('POST only');
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk;
          if (body.length > 65536) req.destroy(); // 曲线数据很小，超限视为恶意/异常
        });
        req.on('end', () => {
          try {
            JSON.parse(body);
            fs.writeFileSync(path.resolve(server.config.root, 'src/data/curves.json'), body, 'utf8');
            res.statusCode = 200;
            res.end('ok');
          } catch {
            res.statusCode = 400;
            res.end('invalid json');
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  plugins: [curvesWriteback()],
  server: { host: '0.0.0.0', port, allowedHosts: true },
  preview: { host: '0.0.0.0', port, allowedHosts: true }
});
