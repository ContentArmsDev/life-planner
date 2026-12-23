// Supabase's editor takes one file, so this joins the mail function and the planner code it shares into one.
import { build } from 'esbuild';

await build({
  entryPoints: ['supabase/mail/main.ts'], outfile: 'supabase/functions/mail/index.ts', bundle: true, format: 'esm', target: 'es2022', charset: 'utf8',
  banner: { js: '// Made by "npm run build:mail" from supabase/mail. Change the files there, not this one.' },
});
