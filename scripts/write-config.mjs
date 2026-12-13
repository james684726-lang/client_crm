// Runs on Vercel at build time: writes public/config.js from the project's environment variables.
import { writeFileSync } from 'node:fs';
const cfg = {
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || ''
};
if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
  console.warn('SUPABASE_URL or SUPABASE_ANON_KEY is missing. The app will open without a database.');
}
writeFileSync('public/config.js', `window.CD_CONFIG=${JSON.stringify(cfg)};\n`);
console.log('Wrote public/config.js');
