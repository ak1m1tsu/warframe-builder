import { launch, killTree, sleep, out, winlist } from '../helpers/launch.mjs';
import path from 'node:path';
const { child, logs, page } = await launch();
try {
  await sleep(2500);
  const dump = async (label) => console.log(label, (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 900));
  // item picker
  await page.getByText('AX-52').first().click();
  await sleep(800);
  await dump('PICKER:');
  await page.screenshot({ path: path.join(out, 'explore-picker.png') });
  console.log('inputs', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('input,[role=tab],[role=dialog] button')].map((e) => (e.placeholder || e.innerText || e.getAttribute('aria-label') || '').slice(0, 40)))));
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.getByRole('button', { name: 'Offline Cache' }).click();
  await sleep(1000);
  await dump('CACHE:');
  await page.screenshot({ path: path.join(out, 'explore-cache.png') });
  console.log('wins', JSON.stringify(winlist(child.pid)));
} catch (e) { console.log('ERR', e); }
finally { killTree(child); console.log('stderr', logs.stderr.slice(0, 1500)); process.exit(0); }
