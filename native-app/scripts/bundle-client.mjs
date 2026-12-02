import { build } from 'esbuild';

await build({
  entryPoints: ['scripts/supabase-bootstrap.js'],
  outfile: 'app/supabase-bundle.js',
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
});

