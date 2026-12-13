/**
 * Excel and PDF export (browser UMD builds).
 * Exact 1:1 port of v3/client/lib/export.ts.
 */
(function (global) {
  'use strict';

  function saveBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  async function exportExcel(spec) {
    var ExcelJS = global.ExcelJS;
    if (!ExcelJS) throw new Error('Excel library is not loaded');
    var wb = new ExcelJS.Workbook();
    wb.creator = spec.businessName || 'Suhagan Jewellers';
    var ws = wb.addWorksheet(String(spec.title || 'Report').slice(0, 31));
    ws.addRow([spec.businessName || 'Suhagan Jewellers']).font = { bold: true, size: 14 };
    ws.addRow([spec.title]).font = { bold: true, size: 12 };
    if (spec.subtitle) ws.addRow([spec.subtitle]);
    (spec.meta || []).forEach(function (kv) { ws.addRow([kv[0], kv[1]]); });
    ws.addRow(['Generated ' + new Date().toLocaleString('en-IN')]).font = { italic: true, color: { argb: 'FF8F8778' } };
    ws.addRow([]);

    var head = ws.addRow(spec.columns.map(function (c) { return c.header; }));
    head.font = { bold: true };
    head.eachCell(function (cell) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3EFE5' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFCFC5AE' } } };
    });

    spec.rows.forEach(function (r) {
      ws.addRow(spec.columns.map(function (c) { return c.value(r); }));
    });
    if (spec.totals) {
      var t = ws.addRow(spec.totals);
      t.font = { bold: true };
    }
    spec.columns.forEach(function (c, i) {
      var col = ws.getColumn(i + 1);
      col.width = c.width || Math.min(40, Math.max(12, c.header.length + 4));
      if (c.align === 'right') col.alignment = { horizontal: 'right' };
    });

    var buf = await wb.xlsx.writeBuffer();
    saveBlob(
      new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      spec.filename + '.xlsx'
    );
  }

  function fmtNum(n) {
    return Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });
  }

  async function exportPdf(spec) {
    var jsPDF = global.jspdf && global.jspdf.jsPDF;
    if (!jsPDF) throw new Error('PDF library is not loaded');
    var landscape = spec.columns.length > 6;
    var doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    var W = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(spec.businessName || 'Suhagan Jewellers', 40, 44);
    doc.setFontSize(11.5);
    doc.text(spec.title, 40, 62);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(110);
    var y = 76;
    if (spec.subtitle) { doc.text(spec.subtitle, 40, y); y += 12; }
    (spec.meta || []).forEach(function (kv) { doc.text(kv[0] + ': ' + kv[1], 40, y); y += 12; });
    doc.text('Generated ' + new Date().toLocaleString('en-IN'), W - 40, 44, { align: 'right' });
    doc.setTextColor(0);

    // jsPDF core fonts have no ₹ glyph – use "Rs. " in PDF only.
    var clean = function (v) {
      return v === null || v === undefined ? '' : String(v).replace(/₹/g, 'Rs. ').replace(/−/g, '-');
    };

    var colStyles = {};
    spec.columns.forEach(function (c, i) {
      colStyles[i] = { halign: c.align === 'right' ? 'right' : 'left' };
    });

    var options = {
      startY: y + 6,
      head: [spec.columns.map(function (c) { return c.header; })],
      body: spec.rows.map(function (r) {
        return spec.columns.map(function (c) {
          var v = c.value(r);
          return clean(typeof v === 'number' ? fmtNum(v) : v);
        });
      }),
      foot: spec.totals ? [spec.totals.map(function (t) { return clean(typeof t === 'number' ? fmtNum(t) : t); })] : undefined,
      styles: { fontSize: 7.5, cellPadding: 4, lineColor: [227, 220, 203], lineWidth: 0.4 },
      headStyles: { fillColor: [36, 34, 30], textColor: [243, 230, 196], fontStyle: 'bold' },
      footStyles: { fillColor: [243, 239, 229], textColor: [36, 34, 30], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [251, 248, 241] },
      columnStyles: colStyles,
      margin: { left: 40, right: 40 },
      didDrawPage: function () {
        var h = doc.internal.pageSize.getHeight();
        doc.setFontSize(8);
        doc.setTextColor(140);
        doc.text('Page ' + doc.getNumberOfPages(), W - 40, h - 20, { align: 'right' });
        doc.setTextColor(0);
      },
    };

    if (typeof doc.autoTable === 'function') {
      doc.autoTable(options);
    } else if (global.jspdf && typeof global.jspdf.autoTable === 'function') {
      global.jspdf.autoTable(doc, options);
    } else {
      throw new Error('PDF table plugin is not loaded');
    }

    doc.save(spec.filename + '.pdf');
  }

  var g = function (mg) { return mg === null || mg === undefined ? null : mg / 1000; };
  var rs = function (paise) { return paise === null || paise === undefined ? null : paise / 100; };
  var pct = function (e4) { return e4 === null || e4 === undefined ? null : e4 / 10000; };

  global.SuhaganExport = {
    exportExcel: exportExcel,
    exportPdf: exportPdf,
    g: g,
    rs: rs,
    pct: pct,
  };
})(window);
