import { ready, client, esc, options, meta, openPdf } from './common.js';

function mount(db, all, kind, listId, buttonId) {
  const anchor = document.getElementById(listId);
  if (!anchor) return;
  const button = document.getElementById(buttonId);
  if (button) { button.href = 'upload.html?type=' + kind; button.removeAttribute('target');
    button.textContent = kind === 'pyq' ? '⇧ Upload a question paper' : '⇧ Upload notes'; }

  const box = document.createElement('div');
  anchor.after(box);
  const data = all.filter(r => r.kind === kind);
  if (!data.length) return;

  const keys = [['branch','All branches'],['semester','All semesters'],['subject','All subjects']];
  if (kind === 'pyq') keys.push(['exam_year','All years']);
  box.innerHTML = `<div class="panel"><b>Student uploads</b>
    <input type="search" placeholder="Search student uploads" aria-label="Search student uploads">
    <div class="grid">${keys.map(([k, label]) => `<div><select data-k="${k}" aria-label="${label}">${
      options([...new Set(data.map(r => r[k]))].sort((a, b) => String(a).localeCompare(String(b), 'en', { numeric: true })), label)}</select></div>`).join('')}</div></div><div></div>`;
  const out = box.lastElementChild;
  const draw = () => {
    const words = box.querySelector('input').value.toLowerCase().split(/\s+/);
    const picked = [...box.querySelectorAll('select')];
    const rows = data.filter(r => picked.every(s => !s.value || String(r[s.dataset.k]) === s.value)
      && words.every(w => `${r.title} ${r.subject} ${r.description || ''}`.toLowerCase().includes(w)));
    out.innerHTML = rows.map(r => `<div class="card"><div class="nm">${esc(r.title)}</div>
      <div class="meta">${esc(r.description)}</div><div class="chips">${meta(r)}</div>
      <button type="button" data-id="${r.id}">Preview</button> <button type="button" data-id="${r.id}" data-dl="1">Download</button></div>`).join('')
      || '<div class="empty">No student uploads match these filters.</div>';
  };
  box.addEventListener('input', draw);
  out.addEventListener('click', e => { const b = e.target.closest('button[data-id]');
    if (b) openPdf(db, data.find(r => r.id === b.dataset.id), b.dataset.dl); });
  draw();
}
// Put approved notes inside the site's own Notes list, next to the same subject and unit.
function merge(db, data) {
  const list = window.SC_NOTES, nlist = document.getElementById('nlist');
  const button = document.getElementById('unt');
  if (button) { button.href = 'upload.html?type=notes'; button.removeAttribute('target');
    button.textContent = '⇧ Upload notes'; }
  const select = document.getElementById('ns');
  if (!list || !nlist || !select) return;
  const notes = data.filter(r => r.kind === 'notes'), byLink = {};
  const unit = t => +(/\bUnit\s+(\d)\b/.exec(t)?.[1] || 0);
  for (const r of [...notes].reverse()) {
    const link = '#upload-' + r.id, title = `${r.title} (Sem ${r.semester})`;
    byLink[link] = r;
    let at = list.length;
    for (let i = 0; i < list.length; i++) {
      if (list[i][0].toLowerCase() !== r.subject.toLowerCase()) continue;
      at = i + 1;
      if (unit(list[i][1]) > unit(title)) { at = i; break; }
    }
    const same = list.find(n => n[0].toLowerCase() === r.subject.toLowerCase());
    list.splice(at, 0, [same ? same[0] : r.subject, title, link, '', r.created_at.slice(0, 10)]);
  }
  // Files are private, so ask for a temporary link when a card is tapped.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#upload-"]');
    if (!a || e.target.closest('[data-bm],[data-rp]')) return;
    e.preventDefault();
    const r = byLink[a.getAttribute('href')];
    if (r) openPdf(db, r, false);
  }, true);
  // Uploads have no page count: hide the empty "page" label.
  const tidy = () => nlist.querySelectorAll('.chip').forEach(c => { if (c.textContent.trim() === 'page') c.remove(); });
  new MutationObserver(tidy).observe(nlist, { childList: true });
  select.innerHTML = '<option value="">All subjects</option>' +
    [...new Set(list.map(n => n[0]))].sort().map(s => `<option>${esc(s)}</option>`).join('');
  select.onchange?.(); // the site's own function that redraws the list
}
async function start() {
  const db = client(false);
  const { data, error } = await db.from('submissions')
    .select('id,kind,title,subject,branch,semester,description,exam_year,exam_type,path,created_at')
    .eq('status', 'approved').order('created_at', { ascending: false }).limit(1000);
  if (error) return console.error(error);
  merge(db, data);
  mount(db, data, 'pyq', 'plist', 'upq');

  // home page counters
  for (const [id, kind] of [['n_notes', 'notes'], ['n_pyq', 'pyq']]) {
    const el = document.getElementById(id);
    if (el) el.textContent = Number(el.textContent) + data.filter(r => r.kind === kind).length;
  }

  // main search: runs after the site's own handler has drawn its results
  const input = document.getElementById('gs'), view = document.getElementById('gv');
  if (!input || !view) return;
  const search = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    view.querySelector('[data-student]')?.remove();
    if (!words.length) return;
    // Notes are already found by the site's own search, so only add question papers here.
    const hits = data.filter(r => r.kind === 'pyq' && words.every(w =>
      `${r.title} ${r.subject} ${r.branch} ${r.kind} ${r.exam_type || ''} ${r.exam_year || ''} ${r.description || ''}`.toLowerCase().includes(w)));
    if (!hits.length) return;
    view.querySelector('.empty')?.remove();
    const box = document.createElement('div');
    box.dataset.student = '';
    box.innerHTML = '<div class="meta">Student uploads</div>' + hits.slice(0, 30).map(r =>
      `<button type="button" class="card" data-id="${r.id}" style="display:block;width:100%;text-align:left">
       <div class="nm">${esc(r.title)}</div><div class="chips"><span class="chip cat">${r.kind === 'pyq' ? 'PYQ' : 'Notes'}</span>${meta(r)}</div></button>`).join('');
    box.onclick = e => { const b = e.target.closest('[data-id]');
      if (b) openPdf(db, data.find(r => r.id === b.dataset.id), false); };
    view.append(box);
  };
  input.addEventListener('input', search);
  search();
}
if (ready) start();

// Link to the timetable page from the Attendance section.
const anchorTt = document.getElementById('attd');
if (anchorTt) anchorTt.insertAdjacentHTML('beforebegin',
  '<a class="upbtn" href="timetable.html">Upload timetable and get class reminders</a>');
