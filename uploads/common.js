import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const ready = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const client = (keep, storageKey) => ready ? createClient(SUPABASE_URL, SUPABASE_KEY,
  { auth: { persistSession: keep, autoRefreshToken: keep, ...(storageKey && { storageKey }) } }) : null;
export const $ = id => document.getElementById(id);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const BRANCHES = ['Common to all branches','Architecture','Biomedical','Biotechnology','Chemical','Civil','Computer Science','Electrical','Electronics & Communication','Information Technology','Mechanical','Metallurgical','Mining'];
export const options = (list, first) => `<option value="">${first}</option>` + list.map(v => `<option>${esc(v)}</option>`).join('');
export const meta = r => [r.subject, r.branch, 'Semester ' + r.semester, r.exam_year, r.exam_type,
  new Date(r.created_at).toLocaleDateString('en-IN')].filter(Boolean).map(v => `<span class="chip">${esc(v)}</span>`).join('');

export async function openPdf(db, row, download) {
  const tab = download ? null : window.open('about:blank');
  const name = row.title.replace(/[^\w-]+/g, '_') + '.pdf';
  const { data, error } = await db.storage.from('papers').createSignedUrl(row.path, 600, download ? { download: name } : {});
  if (error) { tab?.close(); return alert('Could not open the file. Please try again.'); }
  if (tab) tab.location = data.signedUrl; else location.href = data.signedUrl;
}
