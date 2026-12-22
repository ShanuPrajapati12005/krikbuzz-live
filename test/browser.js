// Run npm run test:ui with Chrome installed. No live accounts, API keys or timers.
import {chromium} from 'playwright-core';
import {AxeBuilder} from '@axe-core/playwright';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {createApp} from '../server/app.js';

const app=await createApp({interval:0});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:1366,height:900}});
  const page=await context.newPage();
  const errors=[],violations=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7000);
  const find=selector=>page.locator(selector);
  const click=selector=>find(selector).click();
  const nav=name=>find('.bottom').getByRole('button',{name,exact:true}).click();
  const ready=()=>page.waitForFunction(()=>document.querySelector('.live')?.textContent==='Live');
  async function inspect(name,audit=false){
    const width=page.viewportSize().width;
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name+' overflow');
    if(process.env.UI_SHOTS){
      await mkdir('.local/qa',{recursive:true});
      await page.screenshot({path:'.local/qa/'+name+'.png'});
    }
    if(audit){
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      for(const v of result.violations){
        violations.push([name,v.id,v.nodes.length,v.nodes[0].target,v.nodes[0].failureSummary]);
      }
    }
    console.log('Checked',name);
  }
  await page.goto('http://127.0.0.1:'+app.server.address().port+'/');
  await ready();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;await document.fonts.ready;});
  await inspect('day',true);
  await click('[aria-label="Dark mode"]');
  await inspect('night',true);
  await find('[role=tab]').first().focus();
  await page.keyboard.press('ArrowRight');
  await find('table').first().waitFor();
  await inspect('batting');
  await page.keyboard.press('ArrowRight');
  await find('.graph').waitFor();
  await inspect('insights',true);
  await click('[role=tab]:first-child');
  await click('.catch');
  const frozen=await find('dialog').innerText();
  app.tick(6);
  await page.waitForFunction(()=>document.querySelector('.feed-title')?.dataset.seq==='18');
  assert.equal(await find('dialog').innerText(),frozen);
  await page.keyboard.press('Escape');
  await find('dialog').waitFor({state:'detached'});
  assert(await find('.catch').evaluate(el=>el===document.activeElement),'Restore keyboard focus');
  for(const width of [1201,1080,920,851,820,581,390,320]){
    await page.setViewportSize({width,height:800});
    await inspect('width-'+width);
  }
  await click('.feed-title button:nth-child(3)');
  assert.equal(await find('.delivery').count(),1);
  await click('.feed-title button:first-child');
  await page.evaluate(()=>scrollTo(0,820));
  await find('.dock.away').waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const before=await find('.stamp').first().innerText();
  app.tick(0);
  await find('.new-balls button').waitFor();
  assert.equal(await find('.stamp').first().innerText(),before);
  await click('.new-balls button');
  await find('.new-balls').waitFor({state:'hidden'});
  await nav('Predict');
  await find('.compact').waitFor();
  await click('.choices button:first-child');
  assert.equal(await find('.recent-row').count(),3);
  await inspect('prediction',true);
  await click('.predict .primary');
  await click('dialog .more');
  await find('[name=name]').fill('Match fan');
  await find('[name=email]').fill('fan@example.test');
  await find('[name=password]').fill(randomUUID());
  await click('dialog .primary');
  await find('dialog').waitFor({state:'detached'});
  await click('.predict .primary');
  await find('.predict .primary:disabled').filter({hasText:'Locked'}).waitFor();
  assert.match(await find('.predict .primary').textContent(),/Locked/);
  for(let i=0;i<6;i++)app.tick(0);
  await find('.rules').filter({hasText:'Over 4 · +10 pts'}).waitFor();
  await click('.points');
  assert.match(await find('.rank').innerText(),/10 pts/);
  await page.keyboard.press('Escape');
  await nav('Chat');
  await find('[name=message]').fill('What a match!');
  await click('.send');
  await find('.message').waitFor();
  await inspect('chat',true);
  await nav('Ask');
  await inspect('questions');
  await click('.suggestion:first-of-type');
  await find('.exchange p').waitFor();
  assert.match(await find('.exchange p').innerText(),/Top scorer/);
  await inspect('answers',true);
  await nav('Match');
  for(let i=0;i<36;i++)app.tick(1);
  for(const x of [6,4,'Wd','Wd','Nb',4,0,'W'])app.tick(x);
  await find('.rates').getByText(/Required/).waitFor();
  assert.match(await find('.equation').innerText(),/55 runs from 55 balls/);
  assert.match(await find('.rates').innerText(),/Required 6.00/);
  await inspect('chase',true);
  await page.setViewportSize({width:390,height:844});
  await inspect('chase-phone');
  await page.getByRole('tab',{name:'Scorecard'}).click();
  await click('.inner .textbtn');
  await inspect('first-card',true);
  await page.getByRole('tab',{name:'Insights'}).click();
  await inspect('comparison',true);
  await page.getByRole('tab',{name:'Commentary'}).click();
  await click('[aria-label="Light mode"]');
  await nav('Ask');
  await inspect('ask-phone');
  await nav('Match');
  await context.setOffline(true);
  await page.reload();
  await find('.offline').waitFor();
  await inspect('offline');
  app.tick(1);app.tick(2);
  await context.setOffline(false);
  await ready();
  await find('.toast').getByText(/2 deliveries recovered/).waitFor();
  assert.equal(await find('.score strong').innerText(),'20/1');
  await inspect('reconnected');
  assert.deepEqual(errors,[]);
  assert.deepEqual(violations,[]);
  console.log('Browser checks passed.');
}finally{
  await browser?.close();
  await app.close();
}
