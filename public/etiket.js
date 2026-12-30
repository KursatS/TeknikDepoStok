'use strict';
// ---------- Çekmece etiketi: sayım Excel'inden 4x4 inç termal yazıcı PDF'i ----------
let lblData = null;            // { file, rows, skipped, repeated } (sunucunun okuduğu Excel)
let lblRack = '';              // seçili raf sekmesi; '' = hepsi
let lblText = '';
let lblSel = new Set();        // seçilen satırlar (Excel satır no)
let lblBusy = false;
const LBL_LIMIT = 300;
const lblRackName = (r) => (/^[A-Z]$/.test(r) ? `${r} rafı` : r);
// dosya adı: Türkçe harfler sadeleşir (A rafı -> A-rafi)
const lblFile = (s) => s.replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9.]+/g, '-');

async function lblPost(url, body, json) {
  const r = await fetch(url, { method: 'POST', body, headers: json ? { 'Content-Type': 'application/json' } : {} });
  if (r.ok) return r;
  const j = await r.json().catch(() => ({}));
  throw new Error(j.error || 'Sunucu hatası');
}
async function lblRun(fn) {
  if (lblBusy) return;
  lblBusy = true;
  try { await fn(); } catch (e) { toast(e.message, true); } finally { lblBusy = false; }
}
const lblLoad = (file) => lblRun(async () => {
  toast('Excel okunuyor…');
  const d = await (await lblPost('/api/etiket/excel', file)).json();
  lblData = { ...d, file: file.name }; lblSel = new Set(); lblText = '';
  lblRack = d.rows[0].rack;
  toast(`${d.rows.length.toLocaleString('tr')} etiketlik satır okundu`);
  renderLabels();
});
const lblPdf = (rows, name) => lblRun(async () => {
  toast(`${rows.length.toLocaleString('tr')} etiket hazırlanıyor…`);
  const r = await lblPost('/api/etiket/pdf', JSON.stringify({ labels: rows.map(({ pn, name, rack }) => ({ pn, name, rack })) }), true);
  const url = URL.createObjectURL(await r.blob());
  h('a', { href: url, download: `etiket-${lblFile(name)}.pdf` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(`PDF indirildi: ${rows.length.toLocaleString('tr')} etiket. Yazdırırken kağıt 4×4 inç, ölçek %100.`);
});

function renderLabels() {
  const root = $('#view-labels');
  const file = h('input', { type: 'file', accept: '.xlsx', hidden: true, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) lblLoad(f); } });
  const printNote = h('p', { class: 'lblnote' }, 'Yazdırırken kağıt boyutu ', h('b', {}, '4×4 inç'), ', ölçek ', h('b', {}, '%100'), ' olmalı ("sayfaya sığdır" kapalı). Her sayfada iki etiket var, kesikli çizgiden kesilir.');
  if (!lblData) {
    root.replaceChildren(file, h('div', { class: 'empty' }, h('p', {}, h('b', {}, 'Çekmece etiketi oluştur')),
      h('p', {}, 'Depo sayım Excel’ini seçin; rafın tamamı, tek çekmece veya seçtiğiniz çekmeceler için etiket PDF’i indirin.'),
      h('div', { style: 'margin-top:12px' }, btn('Sayım Excel’ini seç', () => file.click(), 'primary', 'upload'))), printNote);
    return;
  }
  const { rows, skipped, repeated } = lblData;
  const racks = [...new Set(rows.map((r) => r.rack))];
  const inRack = lblRack ? rows.filter((r) => r.rack === lblRack) : rows;
  const words = lblText.split(/\s+/).map((w) => norm(oldPn(w))).filter(Boolean);
  const list = inRack.filter((r) => { const t = norm(r.konum) + ' ' + norm(r.pn) + ' ' + norm(r.name); return words.every((w) => t.includes(w)); });
  const shown = list.slice(0, LBL_LIMIT);
  const picked = rows.filter((r) => lblSel.has(r.n)); // sıra Excel'deki raf sırasıdır
  const bad = rows.filter((r) => r.error);
  const tab = (id, label) => h('button', { type: 'button', class: 'rtab' + (id === lblRack ? ' on' : ''), 'aria-current': id === lblRack ? 'true' : null, onclick: () => { lblRack = id; renderLabels(); } }, label);
  const filter = h('input', { class: 'filter', placeholder: 'Yer (A/4), PN veya ad…', value: lblText, oninput: (e) => { lblText = e.target.value; renderLabels(); const el = $('#view-labels .filter'); el.focus(); el.setSelectionRange(999, 999); } });
  const allOn = list.length > 0 && list.every((r) => lblSel.has(r.n));
  const all = h('input', { type: 'checkbox', title: 'Listedekilerin hepsini seç', 'aria-label': 'Listedekilerin hepsini seç', onchange: () => { for (const r of list) allOn ? lblSel.delete(r.n) : lblSel.add(r.n); renderLabels(); } });
  all.checked = allOn;
  all.indeterminate = !allOn && list.some((r) => lblSel.has(r.n));
  const toggle = (r) => { lblSel.has(r.n) ? lblSel.delete(r.n) : lblSel.add(r.n); renderLabels(); };
  const pickedBtn = btn(`Seçilenler (${picked.length.toLocaleString('tr')})`, () => lblPdf(picked, 'secilenler'), picked.length ? 'primary' : '', 'download');
  pickedBtn.disabled = !picked.length;
  root.replaceChildren(file,
    h('div', { class: 'rackbar' }, h('nav', { class: 'racktabs', 'aria-label': 'Raflar' }, racks.map((r) => tab(r, r)), racks.length > 1 ? tab('', 'Tümü') : null)),
    h('div', { class: 'toolbar' }, filter, h('span', { class: 'grow' }),
      picked.length ? btn('Seçimi temizle', () => { lblSel.clear(); renderLabels(); }, 'ghost') : null,
      btn(lblRack ? `${lblRackName(lblRack)}, tamamı (${inRack.length.toLocaleString('tr')})` : `Bütün raflar (${rows.length.toLocaleString('tr')})`, () => lblPdf(inRack, lblRack ? lblRackName(lblRack) : 'butun raflar'), picked.length ? '' : 'primary', 'download'),
      pickedBtn,
      btn('Başka Excel', () => file.click(), 'ghost', 'upload')),
    printNote,
    h('div', { class: 'count', style: 'margin-top:0' }, `${lblData.file} · ${list.length.toLocaleString('tr')} çekmece`
      + (list.length > shown.length ? ` · ilk ${shown.length} gösteriliyor, aramayla daraltın` : '') + (repeated ? ` · aynı yerde tekrar yazılmış ${repeated} satır tek sayıldı` : '')),
    bad.length ? h('p', { class: 'lblwarn' }, `${bad.length} satırın ismi etikete basılamıyor (listede işaretli). Bu satırlar seçiliyse PDF oluşturulmaz; Excel’de ismi kısaltın.`) : null,
    skipped.length ? h('details', { class: 'lblwarn' }, h('summary', {}, `PN biçimi uymadığı için alınmayan ${skipped.length} satır`),
      h('ul', {}, skipped.map((s) => h('li', {}, `Satır ${s.n}: ${[s.pn, s.name, s.konum].filter(Boolean).join(' · ')}`)))) : null,
    shown.length ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', { style: 'width:36px' }, all), ['Yer', 'PN', 'İsim', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, shown.map((r) => {
        const box = h('input', { type: 'checkbox', 'aria-label': `${r.konum} ${r.pn} seç`, onchange: () => toggle(r) });
        box.checked = lblSel.has(r.n);
        return h('tr', { onclick: (e) => { if (!e.target.closest('button,input')) toggle(r); }, style: 'cursor:pointer' },
          h('td', {}, box), h('td', { style: 'white-space:nowrap' }, r.konum || h('span', { class: 'muted' }, 'yazılmamış')), h('td', { class: 'pn' }, r.pn),
          h('td', { class: 'td-name' }, r.name || h('span', { class: 'muted' }, 'İsim yok, etikete elle yazmak için çizgi konur'), r.error ? h('div', { class: 'lblerr' }, r.error) : null),
          h('td', { class: 'td-act' }, btn('PDF', () => lblPdf([r], `${r.konum} ${r.pn}`), 'ghost small', 'download', 'Yalnız bu çekmecenin etiketi')));
      }))) : h('div', { class: 'empty' }, 'Eşleşen çekmece yok.'));
}
