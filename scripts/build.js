import { build } from 'esbuild';
import { cp, writeFile, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { stadium } from './stadium.js';

await cp('public','dist',{recursive:true});
await writeFile('dist/stadium.svg',stadium());
const result = await build({
  entryPoints: ['client/app.jsx'], outfile: 'dist/app.js',
  loader: {'.woff2':'file', '.woff':'file'}, assetNames:'[name]',
  bundle:true, minify:true, metafile:true, jsx:'automatic', target:'es2022',
  define:{'process.env.NODE_ENV':'"production"'},
});
const files = (await readdir('dist')).filter(name=>name!=='sw.js' && !name.endsWith('.txt'));
const hash = createHash('sha256');
for (const name of files) hash.update(await readFile('dist/'+name));
const sw=await readFile('public/sw.js','utf8');
const version = hash.update(sw).digest('hex').slice(0,12);
await writeFile('dist/sw.js',sw.replace('SHELL_FILES',JSON.stringify(['/',...files.map(name=>'/'+name)])).replace('BUILD_REV',version));
console.log('Built '+files.length+' offline assets, JS '+Math.round(result.metafile.outputs['dist/app.js'].bytes/1024)+' KiB.');
