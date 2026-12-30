import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    route: { type: 'string', default: '' },
    states: { type: 'string', default: 'normal' },
    themes: { type: 'string', default: 'light,dark' },
    widths: { type: 'string', default: '390' },
    base: { type: 'string', default: 'http://localhost:3000' },
    name: { type: 'string' },
    scale: { type: 'string', default: '1' },
    'max-height': { type: 'string', default: '20000' },
  },
});

if (/^[A-Za-z]:/.test(o.route)) throw new Error(`Route bị shell đổi thành đường dẫn (${o.route}); viết không có "/" đầu.`);
const route = '/' + o.route.replace(/^\/+|\/+$/g, '');
const root = path.resolve(import.meta.dirname, '../..');
const name = o.name ?? (route.slice(1).replace(/[/[\]]/g, '-') || 'home');
const outDir = path.join(root, '.ui-qa', name);
mkdirSync(outDir, { recursive: true });
const seed = readFileSync(path.join(import.meta.dirname, 'seed.js'), 'utf8');

const timeout = Number(process.env.AB_TIMEOUT_MS) || 60_000;
const run = (args, input) =>
  (process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/c', 'agent-browser', ...args], { encoding: 'utf8', input, timeout })
    : execFileSync('agent-browser', args, { encoding: 'utf8', input, timeout })
  ).trim();
const ab = (args, input) => {
  try {
    return run(args, input);
  } catch (first) {
    if (first.code !== 'ETIMEDOUT') throw new Error(`agent-browser ${args[0]} lỗi: ${first.message}`);
    console.error(`agent-browser ${args[0]} treo quá ${timeout} ms, kill và thử lại một lần`);
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/F', '/IM', 'agent-browser-win32-x64.exe'], { stdio: 'ignore' });
      else execFileSync('pkill', ['-f', 'agent-browser'], { stdio: 'ignore' });
    } catch {  }
    try {
      return run(args, input);
    } catch (second) {
      throw new Error(`agent-browser ${args[0]} vẫn lỗi sau khi thử lại: ${second.message}`);
    }
  }
};
const evalJs = (js) => ab(['eval', '--stdin'], js);

const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const files = [];
for (const width of list(o.widths)) {
  for (const state of list(o.states)) {
    for (const theme of list(o.themes)) {
      ab(['set', 'viewport', width, '900', o.scale]);
      ab(['open', o.base]);
      ab(['wait', '1500']);
      evalJs(`window.__STATE=${JSON.stringify(state)};window.__THEME=${JSON.stringify(theme)};\n${seed}`);
      ab(['open', o.base + route]);
      ab(['wait', '3500']);
      const height = Number(
        evalJs(`(() => {
          document.querySelectorAll('nextjs-portal').forEach((e) => e.remove());
          const m = document.getElementById('app-scroll-container');
          return Math.ceil(m ? m.getBoundingClientRect().top + m.scrollHeight : document.documentElement.scrollHeight);
        })()`).replace(/"/g, ''),
      );
      ab(['set', 'viewport', width, String(Math.min(Math.max(height, 640), Number(o['max-height']))), o.scale]);
      ab(['wait', '800']);
      evalJs(`document.querySelectorAll('nextjs-portal').forEach((e) => e.remove()); 1`);
      const file = path.join(outDir, `${state}-${theme}-${width}.png`);
      ab(['screenshot', file]);
      files.push(path.relative(root, file));
    }
  }
}
console.log(files.join('\n'));
