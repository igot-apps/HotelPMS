// Local test sign-in: DEMO_USER / DEMO_PASS env vars -> saves session to the given file.
import {chromium} from 'file:///C:/Users/Legend/Desktop/Playground/demo-video/engine/node_modules/playwright-core/index.mjs';
const [file = 'auth.json', url = 'http://localhost:5173/login'] = process.argv.slice(2);
const b = await chromium.launch({channel: 'msedge'});
const c = await b.newContext({viewport: {width: 1280, height: 720}});
const p = await c.newPage();
await p.goto(url, {waitUntil: 'networkidle'});
await p.fill('input[name="username"]', process.env.DEMO_USER);
await p.fill('input[name="password"]', process.env.DEMO_PASS);
await p.click('button[type="submit"]');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), {timeout: 20000});
console.log('signed in ->', new URL(p.url()).pathname);
await c.storageState({path: file});
await b.close();
