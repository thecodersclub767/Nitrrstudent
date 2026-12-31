import { ready, client, $, BRANCHES, options } from './common.js';
const db = client(true, 'sc_student'), form = $('form'), msg = $('msg');
let kind, signedIn = false, email = '';
$('branch').innerHTML = options(BRANCHES, 'Choose branch');
// Same spellings as the Notes list, so uploads group with the existing notes.
$('subjects').innerHTML = ['Mathematics-I','Mathematics-II','Physics-I','Physics-II','Applied Chemistry','Environment and Ecology','Communication Skills','Computer Programming','Basic Electrical Engineering','Engineering Mechanics','Engineering Graphics','Data Structures','Basic Bioscience','Basic Biomedical Engineering','Basic Mechanical Engineering']
  .map(s => `<option value="${s}"></option>`).join('');

function choose(k) {
  kind = k;
  form.hidden = !signedIn;
  $('heading').textContent = k === 'pyq' ? 'Upload a question paper' : 'Upload notes';
  $('pyqOnly').hidden = $('pyqOnly').disabled = k !== 'pyq';
  $('notesOnly').hidden = $('notesOnly').disabled = k !== 'notes';
  document.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === k));
  msg.textContent = '';
}
document.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => choose(b.dataset.kind));
const isCollege = v => /^[^@\s]+@([a-z0-9-]+\.)*nitrr\.ac\.in$/i.test(v);
async function refresh() {
  const user = db && (await db.auth.getSession()).data.session?.user;
  signedIn = Boolean(user && isCollege(user.email));
  $('auth').hidden = signedIn; $('who').hidden = !signedIn; form.hidden = !signedIn || !kind;
  if (signedIn) $('me').textContent = user.email;
}
$('auth').onsubmit = async e => {
  e.preventDefault();
  if (!ready) return say('Uploads are not set up yet.', 'bad');
  if (!email) {
    const value = $('email').value.trim().toLowerCase();
    if (!isCollege(value)) return say('Use your @nitrr.ac.in email address.', 'bad');
    const { error } = await db.auth.signInWithOtp({ email: value });
    if (error) return say('Could not send the code. Wait a minute and try again.', 'bad');
    email = value; $('email').readOnly = true; $('codeBox').hidden = $('codeBox').disabled = false;
    return say('Check your college email for the code.', 'good');
  }
  const { error } = await db.auth.verifyOtp({ email, token: $('code').value.trim(), type: 'email' });
  if (error) return say('That code is wrong or has expired. Reload to get a new one.', 'bad');
  say('Signed in.', 'good'); refresh();
};
$('out').onclick = async () => { await db.auth.signOut(); location.reload(); };
refresh();
const start = new URLSearchParams(location.search).get('type');
if (start === 'notes' || start === 'pyq') choose(start);

const say = (text, type) => { msg.textContent = text; msg.className = type; };

form.onsubmit = async e => {
  e.preventDefault();
  if (!ready) return say('Uploads are not set up yet.', 'bad');
  const f = Object.fromEntries(new FormData(form)), file = f.file;
  delete f.file;
  if (!file.size || !/\.pdf$/i.test(file.name)) return say('Choose a PDF file.', 'bad');
  if (file.size > 10 * 1024 * 1024) return say('The PDF must be 10 MB or smaller.', 'bad');
  if (await file.slice(0, 5).text() !== '%PDF-') return say('This file is not a valid PDF.', 'bad');

  $('send').disabled = true;
  say('Uploading…', '');
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const path = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('') + '.pdf';
    const up = await db.storage.from('papers').upload(path, file, { contentType: 'application/pdf' });
    // An existing object may be left over from a failed attempt, so still try the record.
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
    for (const k in f) f[k] = f[k].trim() || null;
    // The unit is stored at the start of the title, so the database needs no new column.
    const { unit, ...row } = f;
    if (+unit) row.title = `Unit ${unit} · ${row.title}`;
    const { error } = await db.from('submissions').insert({ ...row, kind, path });
    if (error?.code === '23505') return say('This PDF has already been submitted.', 'bad');
    if (error) throw error;
    form.reset();
    say('Uploaded. Thank you! It may need admin approval before it appears.', 'good');
  } catch (err) {
    console.error(err);
    say('Upload failed. Check your connection and try again.', 'bad');
  } finally { $('send').disabled = false; }
};
