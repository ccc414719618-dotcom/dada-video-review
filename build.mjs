#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');
fs.mkdirSync(distDir, { recursive: true });

const result = await esbuild.build({
  entryPoints: [path.join(srcDir, 'app.ts')],
  bundle: true,
  minify: false,
  format: 'iife',
  target: ['es2022'],
  write: false,
  platform: 'browser',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

const jsBundle = result.outputFiles[0].text;
const template = fs.readFileSync(path.join(srcDir, 'app.html'), 'utf8');
if (!template.includes('<!--APP_SCRIPT_INLINE-->')) {
  throw new Error('src/app.html missing <!--APP_SCRIPT_INLINE--> placeholder');
}
const finalHtml = template.replace(
  '<!--APP_SCRIPT_INLINE-->',
  () => `<script>\n${jsBundle}\n</script>`
);
const outPath = path.join(distDir, 'app.html');
fs.writeFileSync(outPath, finalHtml, 'utf8');
console.log(`Built ${outPath} (${(Buffer.byteLength(finalHtml, 'utf8') / 1024).toFixed(1)} KB)`);
