import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/app.js';
import {pages} from '../server/pages.js';
import {publicOrigin} from '../server/site.js';

async function start(t,publicUrl){
  const app=await createApp({interval:0,publicUrl});
  t.after(()=>app.close());
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  return (path,headers)=>fetch('http://127.0.0.1:'+app.server.address().port+path,{headers});
}

test('each fixture and section has a distinct preview before JavaScript starts',async t=>{
  const site='https://cricket.example';
  const request=await start(t,site+'/');
  const sitemap=await (await request('/sitemap.xml')).text();
  const titles=new Set(),descriptions=new Set();
  for(const path of Object.keys(pages))for(const rivals of [true,false]){
    const url=site+path+(rivals?'?match=rivals':'');
    const html=await (await request(path+'?source=ignore-this'+(rivals?'&match=rivals':''))).text();
    const teams=rivals?'England vs South Africa':'India vs Australia';
    assert.ok(html.includes('<h1>'+teams+'</h1>'));
    assert.ok(html.includes('<link rel="canonical" href="'+url+'">'));
    assert.ok(html.includes('property="og:url" content="'+url+'"'));
    assert.ok(html.includes('property="og:image" content="'+site+'/stadium.webp"'));
    assert.ok(sitemap.includes('<loc>'+url+'</loc>'));
    assert.doesNotMatch(html,/ignore-this|{{/);
    const title=html.match(/<title>(.+?)<\/title>/)[1];
    const description=html.match(/name="description" content="([^"]+)"/)[1];
    assert.ok(title.includes(teams)&&description.includes('Simulated T10'));
    titles.add(title);
    descriptions.add(description);
  }
  assert.equal(titles.size,Object.keys(pages).length*2);
  assert.equal(descriptions.size,titles.size);
  assert.ok((await (await request('/robots.txt')).text()).includes('Sitemap: '+site+'/sitemap.xml'));
  assert.equal((await request('/unknown')).status,404);
});

test('local builds omit production links and send equivalent Brotli and plain bundles',async t=>{
  const request=await start(t);
  assert.throws(()=>publicOrigin('https://name:pass@cricket.example'));
  assert.throws(()=>publicOrigin('https://cricket.example/other'));
  assert.doesNotMatch(await (await request('/')).text(),/canonical|og:url/);
  assert.doesNotMatch(await (await request('/index.html')).text(),/India|England|{{/);
  assert.equal((await request('/sitemap.xml')).status,404);
  for(const path of ['/app.js','/app.css']){
    const br=await request(path,{'Accept-Encoding':'gzip, deflate, br'});
    const plain=await request(path,{'Accept-Encoding':'identity'});
    assert.equal(br.headers.get('content-encoding'),'br');
    assert.equal(plain.headers.get('content-encoding'),null);
    assert.equal(br.headers.get('content-type'),plain.headers.get('content-type'));
    assert.match(br.headers.get('vary'),/accept-encoding/i);
    assert.ok(Number(br.headers.get('content-length'))<Number(plain.headers.get('content-length')));
    assert.equal(await br.text(),await plain.text());
  }
});
