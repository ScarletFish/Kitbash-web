import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (key, fallback) => {
  const hit = process.argv.find(a => a.startsWith(`--${key}=`));
  return hit ? hit.slice(key.length + 3) : fallback;
};

const port = Number(arg('port', process.env.SHOT_PORT || '4173'));
const baseUrl = arg('url', process.env.SHOT_URL || `http://127.0.0.1:${port}/`);
const outDir = path.resolve(root, arg('out', 'screenshots/auto'));
const waitMs = Number(arg('wait', '4500'));
const only = arg('only', '').split(',').map(s => s.trim()).filter(Boolean);

const shots = [
  { name: 'menu', query: 'scene=menu' },
  { name: 'help', query: 'scene=help' },
  { name: 'game-layer-3', query: 'scene=game&layer=3' },
  { name: 'inventory', query: 'scene=game&layer=3&ui=inventory' },
  { name: 'inventory-relic', query: 'scene=game&layer=3&ui=inventory&tab=relic' },
  { name: 'relic-reward', query: 'scene=relic&layer=3' },
  { name: 'shop', query: 'scene=game&layer=3&ui=shop' },
  { name: 'pause', query: 'scene=pause&layer=3' },
].filter(s => !only.length || only.includes(s.name));

function findEdge() {
  const candidates = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) throw new Error('未找到 Edge，请设置 EDGE_PATH 指向 msedge.exe');
  return found;
}

function startServer() {
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', d => { log += d.toString(); });
  child.stderr.on('data', d => { log += d.toString(); });
  child.on('error', e => { log += String(e); });
  return { child, getLog: () => log };
}

async function waitForServer(url, child, getLog, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`Vite 提前退出：${getLog()}`);
    const ok = await new Promise(resolve => {
      const req = http.get(url, res => { res.resume(); resolve(res.statusCode >= 200 && res.statusCode < 400); });
      req.on('error', () => resolve(false));
      req.setTimeout(1000, () => { req.destroy(); resolve(false); });
    });
    if (ok) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`等待 Vite 超时：${getLog()}`);
}

function capture(edge, profile, url, target) {
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${profile}`,
    '--window-size=640,360',
    `--virtual-time-budget=${waitMs}`,
    `--screenshot=${target}`,
    url,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(edge, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', d => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('exit', code => {
      if (code === 0 && fs.existsSync(target)) resolve();
      else reject(new Error(`Edge 退出码 ${code}：${stderr.trim()}`));
    });
  });
}

async function main() {
  if (!shots.length) throw new Error('没有匹配的截图任务');
  const edge = findEdge();
  fs.mkdirSync(outDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kitbash-shot-'));
  let server;

  try {
    if (!arg('url', null) && !process.env.SHOT_URL) {
      server = startServer();
      await waitForServer(baseUrl, server.child, server.getLog);
      console.log(`[shot] 已启动本地服务 ${baseUrl}`);
    }
    for (const shot of shots) {
      const target = path.join(outDir, `${shot.name}.png`);
      await capture(edge, profile, `${baseUrl}?${shot.query}`, target);
      console.log(`[shot] ${shot.name} -> ${path.relative(root, target)}`);
    }
  } finally {
    if (server) server.child.kill();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error(`[shot] 失败：${err.message}`);
  process.exitCode = 1;
});
