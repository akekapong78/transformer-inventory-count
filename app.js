// Configuration & State
const SPREADSHEET_ID = '1cDl3gpRPejMaRoNaY9AFDyS5zG9w6SUvx9ODbMHq4qc';
const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbwthmA1zzVaNYoGB-wVinvDllOf2Z4adCITNSRat5fJ-I4gsAhmu6-pFVRFwgc49Gqv/exec';
const STORAGE_API_URL = 'tr_count_api_url';
const STORAGE_TARGET_WH = 'tr_count_target_wh';

const KVA_OPTIONS = ['10', '20', '30', '50', '100', '160', '250', '315', '500', '1000'];
const QUICK_NOTES = ['ชำรุด', 'รอจำหน่าย', 'ไม่มีป้ายชื่อ', 'น้ำมันซึม', 'ย้ายมาจากคลังอื่น'];

const state = {
  apiUrl: localStorage.getItem(STORAGE_API_URL) || DEFAULT_API_URL,
  targetWarehouse: localStorage.getItem(STORAGE_TARGET_WH) || '2001',
  rows: [],
  maxSticker: 0,
  warehouses: new Map(), // code -> desc
  activeTab: 'uncounted',
  selectedRow: null,
  newMode: false,
  isSaving: false,
};

// DOM Elements
const el = {
  activeWarehouseBadge: document.getElementById('activeWarehouseBadge'),
  setupBanner: document.getElementById('setupBanner'),
  openSetupBtn: document.getElementById('openSetupBtn'),
  refreshBtn: document.getElementById('refreshBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  statTargetLabel: document.getElementById('statTargetLabel'),
  statTargetCount: document.getElementById('statTargetCount'),
  statOtherCount: document.getElementById('statOtherCount'),
  statNotFoundCount: document.getElementById('statNotFoundCount'),
  statMaxSticker: document.getElementById('statMaxSticker'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  autocompleteList: document.getElementById('autocompleteList'),
  actionCard: document.getElementById('actionCard'),
  toast: document.getElementById('toast'),
  listContainer: document.getElementById('listContainer'),
  tabUncountedCount: document.getElementById('tabUncountedCount'),
  tabCountedCount: document.getElementById('tabCountedCount'),
  tabOtherCount: document.getElementById('tabOtherCount'),
  tabNotFoundCount: document.getElementById('tabNotFoundCount'),
  settingsModal: document.getElementById('settingsModal'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  apiUrlInput: document.getElementById('apiUrlInput'),
  targetWarehouseSelect: document.getElementById('targetWarehouseSelect'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  copyCodeGsBtn: document.getElementById('copyCodeGsBtn'),
  settingsStatus: document.getElementById('settingsStatus'),
};

// Helpers
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, type = '') {
  el.toast.textContent = msg;
  el.toast.className = `toast ${type ? 'toast-' + type : ''}`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 3200);
}

function normalizeKey(s) {
  return String(s || '').toLowerCase().replace(/[\s\-_]/g, '');
}

function getWarehouseDesc(code) {
  return state.warehouses.get(code) || (code === '2001' ? 'ปฏิบัติฯกฟภ.นธ.' : '');
}

// Data Loading: Uses Apps Script if configured, else falls back to Google Sheet gviz JSON (read-only)
async function loadData() {
  el.refreshBtn.disabled = true;
  el.setupBanner.classList.toggle('hidden', Boolean(state.apiUrl));

  try {
    if (state.apiUrl) {
      const res = await fetch(`${state.apiUrl}?t=${Date.now()}`, { redirect: 'follow' });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'โหลดข้อมูลไม่สำเร็จ');
      applyRows(data.rows || []);
    } else {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&sheet=Sheet1`;
      const res = await fetch(gvizUrl);
      const text = await res.text();
      const jsonStr = text.substring(text.indexOf('{'), text.lastIndexOf('}') + 1);
      const parsed = JSON.parse(jsonStr);
      const tableRows = (parsed.table && parsed.table.rows) || [];
      const rows = [];
      const cell = (r, idx) => {
        const c = r.c && r.c[idx];
        if (!c) return '';
        return String(c.f != null ? c.f : (c.v != null ? c.v : '')).trim();
      };
      tableRows.forEach((r, idx) => {
        const pea = cell(r, 7);
        const sn = cell(r, 25);
        const sticker = cell(r, 1);
        const status = cell(r, 2);
        if (!pea && !sn && !sticker && !status) return;
        rows.push({
          rowNumber: idx + 2,
          timestamp: cell(r, 0),
          sticker,
          status,
          note: cell(r, 3),
          material: cell(r, 4),
          description: cell(r, 5),
          productNo: cell(r, 6),
          pea,
          kva: cell(r, 8),
          phase: cell(r, 9),
          batch: cell(r, 10),
          plant: cell(r, 11),
          warehouse: cell(r, 12),
          warehouseDesc: cell(r, 13),
          sysStatus: cell(r, 14),
          sn,
        });
      });
      applyRows(rows);
    }
  } catch (err) {
    showToast(`โหลดข้อมูลผิดพลาด: ${err.message}`, 'error');
    el.listContainer.innerHTML = `<div class="empty-state">ไม่สามารถโหลดข้อมูลได้: ${escapeHtml(err.message)}</div>`;
  } finally {
    el.refreshBtn.disabled = false;
  }
}

function applyRows(rows) {
  state.rows = rows;
  let maxSticker = 0;
  const whMap = new Map();

  rows.forEach((r) => {
    const n = parseInt(r.sticker, 10);
    if (!isNaN(n) && n > maxSticker) maxSticker = n;
    if (r.warehouse) {
      if (!whMap.has(r.warehouse) || (!whMap.get(r.warehouse) && r.warehouseDesc)) {
        whMap.set(r.warehouse, r.warehouseDesc || '');
      }
    }
  });

  state.maxSticker = maxSticker;
  state.warehouses = whMap;
  populateWarehouseSelect();
  renderStatsAndTabs();
  renderList();
}

function populateWarehouseSelect() {
  const current = state.targetWarehouse;
  const entries = Array.from(state.warehouses.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (entries.length === 0) return;
  el.targetWarehouseSelect.innerHTML = entries
    .map(([code, desc]) => `<option value="${escapeHtml(code)}">${escapeHtml(code)}${desc ? ' - ' + escapeHtml(desc) : ''}</option>`)
    .join('');
  el.targetWarehouseSelect.value = state.warehouses.has(current) ? current : entries[0][0];
  updateHeaderWarehouseBadge();
}

function updateHeaderWarehouseBadge() {
  const code = state.targetWarehouse;
  const desc = getWarehouseDesc(code);
  el.activeWarehouseBadge.textContent = `คลังหลัก: ${code}${desc ? ' ' + desc : ''}`;
  el.statTargetLabel.textContent = `คลัง ${code}`;
}

function isCounted(r) {
  return Boolean(r.status || r.sticker || r.timestamp);
}

function renderStatsAndTabs() {
  const wh = state.targetWarehouse;
  const targetRows = state.rows.filter((r) => r.warehouse === wh && r.status !== 'ไม่พบในระบบ');
  const targetCounted = targetRows.filter((r) => isCounted(r));
  const targetUncounted = targetRows.filter((r) => !isCounted(r));
  const allCounted = state.rows.filter((r) => isCounted(r));
  const otherCounted = state.rows.filter((r) => isCounted(r) && r.warehouse !== wh && r.status !== 'ไม่พบในระบบ');
  const notFoundRows = state.rows.filter((r) => r.status === 'ไม่พบในระบบ');

  el.statTargetCount.textContent = `${targetCounted.length} / ${targetRows.length}`;
  el.statOtherCount.textContent = String(otherCounted.length);
  el.statNotFoundCount.textContent = String(notFoundRows.length);
  el.statMaxSticker.textContent = `#${state.maxSticker}`;

  el.tabUncountedCount.textContent = String(targetUncounted.length);
  el.tabCountedCount.textContent = String(allCounted.length);
  el.tabOtherCount.textContent = String(otherCounted.length);
  el.tabNotFoundCount.textContent = String(notFoundRows.length);
}

function renderList() {
  const wh = state.targetWarehouse;
  let items = [];
  if (state.activeTab === 'uncounted') {
    items = state.rows.filter((r) => r.warehouse === wh && !isCounted(r));
  } else if (state.activeTab === 'counted') {
    items = state.rows.filter((r) => isCounted(r)).slice().reverse();
  } else if (state.activeTab === 'other') {
    items = state.rows.filter((r) => isCounted(r) && r.warehouse !== wh && r.status !== 'ไม่พบในระบบ').slice().reverse();
  } else if (state.activeTab === 'notfound') {
    items = state.rows.filter((r) => r.status === 'ไม่พบในระบบ').slice().reverse();
  }

  if (items.length === 0) {
    el.listContainer.innerHTML = '<div class="empty-state">ไม่มีรายการในหมวดนี้</div>';
    return;
  }

  const maxShow = 100;
  const sliced = items.slice(0, maxShow);
  el.listContainer.innerHTML = sliced
    .map((r) => {
      const counted = isCounted(r);
      const badgeClass =
        r.status === 'ไม่พบในระบบ'
          ? 'badge-red'
          : r.warehouse !== wh
          ? 'badge-amber'
          : counted
          ? 'badge-green'
          : 'badge-blue';
      const rightLabel = counted
        ? `#${escapeHtml(r.sticker || '-')} ${escapeHtml(r.status)}`
        : `${escapeHtml(r.kva)} kVA / ${escapeHtml(r.phase)}P`;

      return `
        <div class="list-card" data-row="${r.rowNumber}">
          <div>
            <div class="list-card-title">${escapeHtml(r.pea || '(ไม่มี PEA)')}</div>
            <div class="list-card-sub">
              SN: ${escapeHtml(r.sn || '-')} &bull; ${escapeHtml(r.kva || '-')} kVA / ${escapeHtml(r.phase || '-')}P &bull; คลัง ${escapeHtml(r.warehouse || '-')}
            </div>
            ${r.note ? `<div class="list-card-sub">หมายเหตุ: ${escapeHtml(r.note)}</div>` : ''}
          </div>
          <span class="badge ${badgeClass}">${rightLabel}</span>
        </div>
      `;
    })
    .join('');

  if (items.length > maxShow) {
    el.listContainer.innerHTML += `<div class="empty-state">แสดง ${maxShow} จาก ${items.length} รายการ (ใช้ช่องค้นหาด้านบนเพื่อเจาะจง)</div>`;
  }
}

// Search & Autocomplete
function handleSearchInput() {
  const q = el.searchInput.value.trim();
  el.clearSearchBtn.classList.toggle('hidden', !q);

  if (!q) {
    el.autocompleteList.classList.add('hidden');
    return;
  }

  const normQ = normalizeKey(q);
  const matches = state.rows
    .filter((r) => {
      return (
        normalizeKey(r.pea).includes(normQ) ||
        normalizeKey(r.sn).includes(normQ) ||
        normalizeKey(r.productNo).includes(normQ)
      );
    })
    .slice(0, 12);

  const wh = state.targetWarehouse;
  let html = matches
    .map((r) => {
      const isTarget = r.warehouse === wh;
      const counted = isCounted(r);
      const whBadge = isTarget
        ? `<span class="badge badge-green">${escapeHtml(r.warehouse)}</span>`
        : `<span class="badge badge-amber">คลังอื่น: ${escapeHtml(r.warehouse)} ${escapeHtml(r.warehouseDesc)}</span>`;
      const countBadge = counted
        ? `<span class="badge badge-blue">นับแล้ว #${escapeHtml(r.sticker)}</span>`
        : '';

      return `
        <div class="ac-item" data-row="${r.rowNumber}">
          <div>
            <div class="ac-main">${escapeHtml(r.pea || '-')} <small style="font-weight:500;color:#64748b">SN: ${escapeHtml(r.sn || '-')}</small></div>
            <div class="ac-sub">${escapeHtml(r.kva)} kVA &bull; ${escapeHtml(r.phase)} เฟส &bull; ${escapeHtml(r.description || '')}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            ${whBadge}
            ${countBadge}
          </div>
        </div>
      `;
    })
    .join('');

  html += `
    <div class="ac-item ac-add-new" data-add-new="1">
      + ไม่พบในระบบ — บันทึกเครื่องใหม่ ("${escapeHtml(q)}")
    </div>
  `;

  el.autocompleteList.innerHTML = html;
  el.autocompleteList.classList.remove('hidden');
}

function openExistingCard(row) {
  state.selectedRow = row;
  state.newMode = false;
  el.autocompleteList.classList.add('hidden');

  const wh = state.targetWarehouse;
  const whDesc = getWarehouseDesc(wh);
  const isOtherWh = row.warehouse !== wh && row.status !== 'ไม่พบในระบบ';
  const alreadyCounted = isCounted(row);
  const suggestedSticker = alreadyCounted && row.sticker ? row.sticker : String(state.maxSticker + 1);

  const defaultNote = alreadyCounted
    ? row.note
    : isOtherWh
    ? `พบจริงที่ ${wh} ${whDesc} (ในระบบอยู่ ${row.warehouse} ${row.warehouseDesc})`.trim()
    : '';

  const statusText = isOtherWh ? 'พบ (คลังอื่น)' : 'พบ';

  el.actionCard.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">${escapeHtml(row.pea || '(ไม่มี PEA)')}</h2>
        <div class="ac-sub">แถวที่ ${row.rowNumber} ใน Sheet1</div>
      </div>
      <span class="badge ${isOtherWh ? 'badge-amber' : 'badge-green'}">
        คลังในระบบ: ${escapeHtml(row.warehouse)} ${escapeHtml(row.warehouseDesc)}
      </span>
    </div>

    ${alreadyCounted ? `
      <div class="alert-box alert-amber">
        ⚠️ เครื่องนี้เคยนับไปแล้ว: สติ๊กเกอร์ #${escapeHtml(row.sticker)} (${escapeHtml(row.status)}) เมื่อ ${escapeHtml(row.timestamp)}
      </div>
    ` : ''}

    ${isOtherWh ? `
      <div class="alert-box alert-amber">
        ⚠️ พบในระบบแต่อยู่คลังอื่น (${escapeHtml(row.warehouse)} ${escapeHtml(row.warehouseDesc)}) ระบบจะบันทึกเป็น "${statusText}" พร้อมหมายเหตุให้อัตโนมัติ
      </div>
    ` : ''}

    <div class="info-grid">
      <div><div class="info-label">หมายเลข SN.</div><div class="info-val">${escapeHtml(row.sn || '-')}</div></div>
      <div><div class="info-label">ขนาด / เฟส</div><div class="info-val">${escapeHtml(row.kva || '-')} kVA / ${escapeHtml(row.phase || '-')} เฟส</div></div>
      <div><div class="info-label">คำอธิบาย</div><div class="info-val">${escapeHtml(row.description || '-')}</div></div>
      <div><div class="info-label">สถานะระบบ / ยี่ห้อ</div><div class="info-val">${escapeHtml(row.sysStatus || '-')}</div></div>
    </div>

    <div class="form-group">
      <label for="stickerInput">เลขลำดับ (สติ๊กเกอร์)</label>
      <div class="sticker-row">
        <button type="button" class="step-btn" id="stickerMinus">-1</button>
        <input id="stickerInput" type="number" inputmode="numeric" value="${escapeHtml(suggestedSticker)}" />
        <button type="button" class="step-btn" id="stickerPlus">+1</button>
      </div>
    </div>

    <div class="form-group">
      <label for="noteInput">หมายเหตุ</label>
      <input id="noteInput" type="text" value="${escapeHtml(defaultNote)}" placeholder="ระบุหมายเหตุ (ถ้ามี)..." />
      <div class="pill-group" id="quickNotePills">
        ${QUICK_NOTES.map((t) => `<button type="button" class="pill" data-tag="${escapeHtml(t)}">+ ${escapeHtml(t)}</button>`).join('')}
      </div>
    </div>

    <div class="card-actions">
      <button type="button" id="cancelCardBtn" class="btn btn-secondary">ยกเลิก</button>
      <button type="button" id="confirmSaveBtn" class="btn ${isOtherWh ? 'btn-amber' : 'btn-success'} btn-block">
        ${alreadyCounted ? 'อัปเดตทับข้อมูลเดิม' : `✓ ยืนยันบันทึก (${statusText})`}
      </button>
    </div>
  `;

  el.actionCard.classList.remove('hidden');
  bindCardCommonEvents(async () => {
    const sticker = document.getElementById('stickerInput').value.trim();
    const note = document.getElementById('noteInput').value.trim();
    if (!sticker) {
      showToast('กรุณากรอกเลขลำดับสติ๊กเกอร์', 'error');
      return;
    }
    await saveUpdateRow(row, sticker, statusText, note);
  });
}

function openNewTransformerCard(initialQuery) {
  state.selectedRow = null;
  state.newMode = true;
  el.autocompleteList.classList.add('hidden');

  const looksLikePea = /-/.test(initialQuery) || /^\d{2}\d{4,}/.test(initialQuery);
  const initPea = looksLikePea ? initialQuery : '';
  const initSn = !looksLikePea ? initialQuery : '';
  const suggestedSticker = String(state.maxSticker + 1);

  el.actionCard.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">บันทึกเครื่องใหม่ (ไม่พบในระบบ)</h2>
        <div class="ac-sub">จะเพิ่มต่อท้าย Sheet1 และลงสถานะ "ไม่พบในระบบ"</div>
      </div>
      <span class="badge badge-red">ไม่พบในระบบ</span>
    </div>

    <div class="form-row-2">
      <div class="form-group">
        <label for="newPeaInput">หมายเลข PEA</label>
        <input id="newPeaInput" type="text" value="${escapeHtml(initPea)}" placeholder="เช่น 65-012345" />
      </div>
      <div class="form-group">
        <label for="newSnInput">หมายเลข SN.</label>
        <input id="newSnInput" type="text" value="${escapeHtml(initSn)}" placeholder="เลข Serial No." />
      </div>
    </div>

    <div class="form-group">
      <label for="newKvaInput">ขนาด KVA</label>
      <input id="newKvaInput" type="number" inputmode="numeric" placeholder="เลือกด้านล่างหรือพิมพ์เอง" />
      <div class="pill-group" id="kvaPills">
        ${KVA_OPTIONS.map((k) => `<button type="button" class="pill" data-kva="${k}">${k}</button>`).join('')}
      </div>
    </div>

    <div class="form-group">
      <label>เฟส</label>
      <div class="phase-toggle">
        <button type="button" class="phase-btn active" data-phase="1">1 เฟส</button>
        <button type="button" class="phase-btn" data-phase="3">3 เฟส</button>
      </div>
    </div>

    <div class="form-group">
      <label for="stickerInput">เลขลำดับ (สติ๊กเกอร์)</label>
      <div class="sticker-row">
        <button type="button" class="step-btn" id="stickerMinus">-1</button>
        <input id="stickerInput" type="number" inputmode="numeric" value="${escapeHtml(suggestedSticker)}" />
        <button type="button" class="step-btn" id="stickerPlus">+1</button>
      </div>
    </div>

    <div class="form-group">
      <label for="noteInput">หมายเหตุ</label>
      <input id="noteInput" type="text" placeholder="ระบุหมายเหตุ (ถ้ามี)..." />
      <div class="pill-group" id="quickNotePills">
        ${QUICK_NOTES.map((t) => `<button type="button" class="pill" data-tag="${escapeHtml(t)}">+ ${escapeHtml(t)}</button>`).join('')}
      </div>
    </div>

    <div class="card-actions">
      <button type="button" id="cancelCardBtn" class="btn btn-secondary">ยกเลิก</button>
      <button type="button" id="confirmSaveBtn" class="btn btn-primary btn-block">
        + บันทึกเครื่องใหม่ (ไม่พบในระบบ)
      </button>
    </div>
  `;

  el.actionCard.classList.remove('hidden');

  let selectedPhase = '1';
  document.querySelectorAll('#kvaPills .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#kvaPills .pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('newKvaInput').value = btn.dataset.kva;
    });
  });

  document.querySelectorAll('.phase-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.phase-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedPhase = btn.dataset.phase;
    });
  });

  bindCardCommonEvents(async () => {
    const pea = document.getElementById('newPeaInput').value.trim();
    const sn = document.getElementById('newSnInput').value.trim();
    const kva = document.getElementById('newKvaInput').value.trim();
    const sticker = document.getElementById('stickerInput').value.trim();
    const note = document.getElementById('noteInput').value.trim();

    if (!pea && !sn) {
      showToast('กรุณากรอกอย่างน้อย หมายเลข PEA หรือ SN.', 'error');
      return;
    }
    if (!kva) {
      showToast('กรุณาระบุขนาด KVA', 'error');
      return;
    }
    if (!sticker) {
      showToast('กรุณากรอกเลขลำดับสติ๊กเกอร์', 'error');
      return;
    }

    await saveAppendRow({ pea, sn, kva, phase: selectedPhase, sticker, note });
  });
}

function bindCardCommonEvents(onConfirm) {
  const stickerInput = document.getElementById('stickerInput');
  document.getElementById('stickerMinus').addEventListener('click', () => {
    const val = parseInt(stickerInput.value, 10) || 0;
    if (val > 1) stickerInput.value = String(val - 1);
  });
  document.getElementById('stickerPlus').addEventListener('click', () => {
    const val = parseInt(stickerInput.value, 10) || 0;
    stickerInput.value = String(val + 1);
  });

  const noteInput = document.getElementById('noteInput');
  document.querySelectorAll('#quickNotePills .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag;
      const cur = noteInput.value.trim();
      if (!cur) {
        noteInput.value = tag;
      } else if (!cur.includes(tag)) {
        noteInput.value = `${cur}, ${tag}`;
      }
    });
  });

  document.getElementById('cancelCardBtn').addEventListener('click', () => {
    el.actionCard.classList.add('hidden');
    el.searchInput.focus();
  });

  document.getElementById('confirmSaveBtn').addEventListener('click', onConfirm);
}

// Saving to Apps Script
async function postToApi(payload) {
  if (!state.apiUrl) {
    openSettingsModal();
    throw new Error('กรุณาตั้งค่า Google Apps Script Web App URL ก่อนบันทึก');
  }
  const res = await fetch(state.apiUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
  return data;
}

async function saveUpdateRow(row, sticker, status, note) {
  const btn = document.getElementById('confirmSaveBtn');
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก...';
  try {
    const res = await postToApi({
      action: 'update',
      rowNumber: row.rowNumber,
      sticker,
      status,
      note,
    });
    row.timestamp = res.timestamp || new Date().toLocaleString('th-TH');
    row.sticker = sticker;
    row.status = status;
    row.note = note;

    const sNum = parseInt(sticker, 10);
    if (!isNaN(sNum) && sNum > state.maxSticker) state.maxSticker = sNum;

    renderStatsAndTabs();
    renderList();
    el.actionCard.classList.add('hidden');
    el.searchInput.value = '';
    el.clearSearchBtn.classList.add('hidden');
    showToast(`บันทึกสำเร็จ: ${row.pea} (สติ๊กเกอร์ #${sticker})`, 'success');
    el.searchInput.focus();
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'ลองบันทึกอีกครั้ง';
  }
}

async function saveAppendRow({ pea, sn, kva, phase, sticker, note }) {
  const btn = document.getElementById('confirmSaveBtn');
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก...';
  const wh = state.targetWarehouse;
  const whDesc = getWarehouseDesc(wh);
  try {
    const res = await postToApi({
      action: 'append',
      pea,
      sn,
      kva,
      phase,
      sticker,
      status: 'ไม่พบในระบบ',
      note,
      warehouse: wh,
      warehouseDesc: whDesc,
    });
    state.rows.push({
      rowNumber: res.rowNumber,
      timestamp: res.timestamp || new Date().toLocaleString('th-TH'),
      sticker,
      status: 'ไม่พบในระบบ',
      note,
      pea,
      sn,
      kva,
      phase,
      warehouse: wh,
      warehouseDesc: whDesc,
      description: '',
      sysStatus: '',
    });

    const sNum = parseInt(sticker, 10);
    if (!isNaN(sNum) && sNum > state.maxSticker) state.maxSticker = sNum;

    renderStatsAndTabs();
    renderList();
    el.actionCard.classList.add('hidden');
    el.searchInput.value = '';
    el.clearSearchBtn.classList.add('hidden');
    showToast(`เพิ่มเครื่องใหม่สำเร็จ: ${pea || sn} (สติ๊กเกอร์ #${sticker})`, 'success');
    el.searchInput.focus();
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'ลองบันทึกอีกครั้ง';
  }
}

// Settings Modal
function openSettingsModal() {
  el.apiUrlInput.value = state.apiUrl;
  el.targetWarehouseSelect.value = state.targetWarehouse;
  el.settingsStatus.textContent = '';
  el.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  el.settingsModal.classList.add('hidden');
}

// Event Listeners
el.searchInput.addEventListener('input', handleSearchInput);
el.searchInput.addEventListener('focus', handleSearchInput);

el.clearSearchBtn.addEventListener('click', () => {
  el.searchInput.value = '';
  el.clearSearchBtn.classList.add('hidden');
  el.autocompleteList.classList.add('hidden');
  el.searchInput.focus();
});

el.autocompleteList.addEventListener('click', (e) => {
  const addNew = e.target.closest('[data-add-new]');
  if (addNew) {
    openNewTransformerCard(el.searchInput.value.trim());
    return;
  }
  const item = e.target.closest('.ac-item[data-row]');
  if (!item) return;
  const rowNum = parseInt(item.dataset.row, 10);
  const row = state.rows.find((r) => r.rowNumber === rowNum);
  if (row) openExistingCard(row);
});

el.listContainer.addEventListener('click', (e) => {
  const card = e.target.closest('.list-card[data-row]');
  if (!card) return;
  const rowNum = parseInt(card.dataset.row, 10);
  const row = state.rows.find((r) => r.rowNumber === rowNum);
  if (row) {
    openExistingCard(row);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    state.activeTab = tab.dataset.tab;
    renderList();
  });
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-section')) {
    el.autocompleteList.classList.add('hidden');
  }
});

el.refreshBtn.addEventListener('click', loadData);
el.settingsBtn.addEventListener('click', openSettingsModal);
el.openSetupBtn.addEventListener('click', openSettingsModal);
el.closeModalBtn.addEventListener('click', closeSettingsModal);
el.modalBackdrop.addEventListener('click', closeSettingsModal);

el.saveSettingsBtn.addEventListener('click', () => {
  const url = el.apiUrlInput.value.trim();
  const wh = el.targetWarehouseSelect.value;
  state.apiUrl = url;
  state.targetWarehouse = wh;
  localStorage.setItem(STORAGE_API_URL, url);
  localStorage.setItem(STORAGE_TARGET_WH, wh);
  updateHeaderWarehouseBadge();
  renderStatsAndTabs();
  renderList();
  closeSettingsModal();
  loadData();
  showToast('บันทึกการตั้งค่าแล้ว', 'success');
});

el.copyCodeGsBtn.addEventListener('click', async () => {
  const codeUrl = `${window.location.origin}${window.location.pathname.replace(/\/[^/]*$/, '/')}Code.gs`;
  try {
    await navigator.clipboard.writeText(codeUrl);
    el.settingsStatus.textContent = `คัดลอกลิงก์ Code.gs แล้ว: ${codeUrl}`;
  } catch {
    el.settingsStatus.textContent = `เปิดดู Code.gs ได้ที่: ${codeUrl}`;
  }
});

// Init
updateHeaderWarehouseBadge();
loadData();
