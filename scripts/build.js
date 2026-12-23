import { pages } from '../server/pages.js';
import { build } from 'esbuild';
import { cp, writeFile, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { brotliCompressSync } from 'node:zlib';

await cp('public','dist',{recursive:true});
const result = await build({
  entryPoints: ['client/app.jsx'], outfile: 'dist/app.js',
  loader: {'.woff2':'file', '.woff':'file'}, assetNames:'[name]',
  external:['/stadium.webp'], bundle:true, minify:true, metafile:true, jsx:'automatic', target:'es2022',
  define:{'process.env.NODE_ENV':'"production"'},
});
for(const name of ['app.js','app.css']){
  const compressed=brotliCompressSync(await readFile('dist/'+name));
  await writeFile('dist/'+name+'.br',compressed);
}
const files = [
  ...(await readdir('public')).filter(name=>name!=='sw.js'),
  ...Object.keys(result.metafile.outputs).map(f=>f.slice('dist/'.length)).filter(f=>!f.endsWith('.txt')),
];
const hash = createHash('sha256');
for (const name of files) hash.update(await readFile('dist/'+name));
const sw=(await readFile('public/sw.js','utf8')).replace('PAGE_ROUTES',JSON.stringify(Object.keys(pages)));
const version = hash.update(sw).digest('hex').slice(0,12);
await writeFile('dist/sw.js',sw.replace('SHELL_FILES',JSON.stringify(files.map(name=>'/'+name))).replace('BUILD_REV',version));
console.log('Built '+files.length+' offline assets, JS '+Math.round(result.metafile.outputs['dist/app.js'].bytes/1024)+' KiB.');
