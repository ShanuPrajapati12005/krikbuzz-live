import {readFileSync} from 'node:fs';
import {fixtures} from './fixtures.js';
import {pages,pageInfo} from './pages.js';

// Never use the incoming Host or arbitrary query parameters to build public URLs.
export function publicOrigin(value){
  if(!value)return '';
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||url.pathname!=='/'||url.username||url.password||url.search||url.hash)
    throw new Error('PUBLIC_URL must be the site origin, without a path or credentials.');
  return url.origin;
}

export function registerSite(app,origin){
  const routes=Object.keys(pages);
  const urls=Object.keys(fixtures).flatMap(id=>routes.map(path=>origin+pageInfo(path,id).url));
  app.get('/robots.txt',(req,res)=>res.type('txt').send(
    'User-agent: *\nDisallow: /api/\nDisallow: /ws\n'+(origin?'Sitemap: '+origin+'/sitemap.xml\n':'')));
  if(origin)app.get('/sitemap.xml',(req,res)=>res.type('xml').send(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    urls.map(url=>'<url><loc>'+url+'</loc></url>').join('')+'</urlset>'));

  let template;
  app.get([...routes,'/index.html'],(req,res)=>{
    template??=readFileSync('dist/index.html','utf8');
    const path=req.path.toLowerCase().replace(/\/$/,'')||'/';
    const offline=path==='/index.html';
    const id=new URL(req.url,'http://local').searchParams.get('match')==='rivals'?'rivals':'demo';
    const info=pageInfo(offline?'/':path,id);
    // The service worker caches a neutral shell for repeat visits to either fixture.
    if(offline)Object.assign(info,{teams:'Krikbuzz Live',title:'Krikbuzz Live',description:info.summary});
    const links=origin?`<link rel="canonical" href="${origin+info.url}">
  <meta property="og:url" content="${origin+info.url}">
  <meta property="og:image" content="${origin}/stadium.webp">
  <meta property="og:image:alt" content="A floodlit cricket stadium at dusk">`:'';
    const preload='<link rel="preload" as="image" href="/stadium.webp" fetchpriority="high">';
    res.set('Cache-Control','no-cache').send(template
      .replace('<!-- public-links -->',links)
      .replace('<!-- match-preload -->',path==='/'?preload:'')
      .replace(/{{(\w+)}}/g,(_,key)=>info[key]));
  });

  // Precompress once during build so serving a new fan never compresses on the match thread.
  app.get(['/app.js','/app.css'],(req,res,next)=>{
    res.vary('Accept-Encoding');
    if(!req.headers['accept-encoding']||req.acceptsEncodings('br','identity')!=='br')return next();
    const name=req.path.slice(1).toLowerCase().replace(/\/$/,'');
    res.type(name.endsWith('.js')?'js':'css').set('Content-Encoding','br')
      .sendFile(name+'.br',{root:'dist'});
  });
}
