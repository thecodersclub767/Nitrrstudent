import { ready, client, $, esc, meta, openPdf } from './common.js';
const db = client(true);
let rows = [], status = 'pending';
const say = t => $('msg').textContent = t;

async function load() {
  const { data: { session } } = await db.auth.getSession();
  const admin = session && (await db.rpc('is_admin')).data === true;
  $('login').hidden = admin; $('panel').hidden = !admin;
  if (!admin) { if (session) { await db.auth.signOut(); say('This account is not an admin.'); } return; }
  const { data, error } = await db.from('submissions').select('*').eq('status', status).order('created_at').limit(200);
  if (error) return say(error.message);
  rows = data;
  $('list').innerHTML = rows.map(r => `<article class="box"><h2>${esc(r.title)}</h2>
    <p>${r.kind === 'pyq' ? 'PYQ' : 'Notes'} from ${esc(r.student_name)} (${esc(r.roll_no)}, ${esc(r.uploader_email)})</p>
    <p>${esc(r.description)}</p><p class="chips">${meta(r)}</p>
    ${[['view','Preview'],['dl','Download'],['approved','Approve'],['rejected','Reject'],['delete','Delete']]
      .filter(([a]) => a !== status).map(([a, l]) => `<button data-a="${a}" data-id="${r.id}">${l}</button>`).join(' ')}</article>`).join('')
    || `<p>No ${status} submissions.</p>`;
}

async function act(a, row) {
  if (a === 'view' || a === 'dl') return openPdf(db, row, a === 'dl');
  let res;
  if (a === 'delete') {
    if (!confirm('Permanently delete "' + row.title + '"?')) return;
    res = await db.storage.from('papers').remove([row.path]);
    if (!res.error) res = await db.from('submissions').delete().eq('id', row.id);
  } else res = await db.from('submissions').update({ status: a }).eq('id', row.id);
  say(res.error ? res.error.message : 'Done.');
  load();
}

if (!ready) say('Add your Supabase details to uploads/config.js first.');
else {
  $('login').onsubmit = async e => { e.preventDefault();
    const { error } = await db.auth.signInWithPassword({ email: $('email').value, password: $('password').value });
    say(error ? 'Sign in failed.' : ''); $('password').value = ''; load(); };
  $('logout').onclick = async () => { await db.auth.signOut(); $('list').innerHTML = ''; load(); };
  $('tabs').onclick = e => { if (e.target.dataset.s) { status = e.target.dataset.s;
    [...$('tabs').children].forEach(b => b.setAttribute('aria-pressed', b === e.target)); load(); } };
  $('list').onclick = e => { const b = e.target.closest('[data-a]');
    if (b) act(b.dataset.a, rows.find(r => r.id === b.dataset.id)); };
  load();
}
