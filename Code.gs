/**
 * Google Apps Script Web App API for "นับคลังหม้อแปลง ประจำปี 2569"
 * Spreadsheet ID: 1cDl3gpRPejMaRoNaY9AFDyS5zG9w6SUvx9ODbMHq4qc
 * Sheet: Sheet1
 *
 * Deploy instructions:
 * 1. Open the Google Sheet -> Extensions -> Apps Script
 * 2. Paste this entire code into Code.gs (replace existing)
 * 3. Click Deploy -> New deployment -> Select type: Web app
 * 4. Execute as: Me | Who has access: Anyone
 * 5. Copy the Web App URL and paste it into the Web App Settings
 */

const SHEET_NAME = 'Sheet1';

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const sheet = getSheet_();
    const lastRow = sheet.getLastRow();
    const lastCol = Math.max(sheet.getLastColumn(), 26); // Ensure at least Col Z (26)
    if (lastRow < 2) {
      return jsonResponse_({ ok: true, rows: [], maxSticker: 0 });
    }

    const values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
    const rows = [];
    let maxSticker = 0;

    for (let i = 1; i < values.length; i++) {
      const r = values[i];
      const pea = (r[7] || '').trim();   // Col H
      const sn = (r[25] || '').trim();   // Col Z
      const sticker = (r[1] || '').trim(); // Col B
      const status = (r[2] || '').trim();  // Col C

      // Skip completely blank trailing rows
      if (!pea && !sn && !sticker && !status) continue;

      const stickerNum = parseInt(sticker, 10);
      if (!isNaN(stickerNum) && stickerNum > maxSticker) {
        maxSticker = stickerNum;
      }

      rows.push({
        rowNumber: i + 1, // 1-based sheet row
        timestamp: (r[0] || '').trim(),
        sticker: sticker,
        status: status,
        note: (r[3] || '').trim(),
        material: (r[4] || '').trim(),
        description: (r[5] || '').trim(),
        productNo: (r[6] || '').trim(),
        pea: pea,
        kva: (r[8] || '').trim(),
        phase: (r[9] || '').trim(),
        batch: (r[10] || '').trim(),
        plant: (r[11] || '').trim(),
        warehouse: (r[12] || '').trim(),
        warehouseDesc: (r[13] || '').trim(),
        sysStatus: (r[14] || '').trim(),
        sn: sn
      });
    }

    return jsonResponse_({
      ok: true,
      total: rows.length,
      maxSticker: maxSticker,
      rows: rows
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const payload = JSON.parse(e.postData.contents);
    const sheet = getSheet_();
    const now = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm:ss');

    if (payload.action === 'update') {
      const rowNumber = parseInt(payload.rowNumber, 10);
      if (!rowNumber || rowNumber < 2) {
        return jsonResponse_({ ok: false, error: 'Invalid rowNumber' });
      }
      // Update Col A..D: Timestamp, Sticker, Status, Note
      sheet.getRange(rowNumber, 1, 1, 4).setValues([[
        now,
        String(payload.sticker || ''),
        String(payload.status || ''),
        String(payload.note || '')
      ]]);

      return jsonResponse_({
        ok: true,
        action: 'update',
        rowNumber: rowNumber,
        timestamp: now
      });
    }

    if (payload.action === 'append') {
      const lastCol = Math.max(sheet.getLastColumn(), 26);
      const newRow = new Array(lastCol).fill('');
      newRow[0] = now;                                      // A: Timestamp
      newRow[1] = String(payload.sticker || '');            // B: ลำดับ (สติกเกอร์)
      newRow[2] = String(payload.status || 'ไม่พบในระบบ');  // C: พบ/ไม่พบ
      newRow[3] = String(payload.note || '');               // D: หมายเหตุ
      newRow[7] = String(payload.pea || '');                // H: หมายเลข PEA
      newRow[8] = String(payload.kva || '');                // I: ขนาด KVA
      newRow[9] = String(payload.phase || '');              // J: เฟส
      newRow[12] = String(payload.warehouse || '2001');     // M: ที่เก็บสินค้า
      newRow[13] = String(payload.warehouseDesc || 'ปฏิบัติฯกฟภ.นธ.'); // N: คำอธิบายที่เก็บสินค้า
      newRow[25] = String(payload.sn || '');                // Z: หมายเลข SN.

      // Find actual last non-empty row across A..Z
      const lastRow = sheet.getLastRow();
      const targetRow = lastRow + 1;
      sheet.getRange(targetRow, 1, 1, lastCol).setValues([newRow]);

      return jsonResponse_({
        ok: true,
        action: 'append',
        rowNumber: targetRow,
        timestamp: now
      });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}
