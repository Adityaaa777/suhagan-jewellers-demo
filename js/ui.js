/**
 * Shared UI helpers, Modals, DataTable, LedgerTable, Detail Modals & Chart.
 * Mirrors v3/client/components/{ui,DataTable,LedgerTable,Details}.tsx.
 */
(function (global) {
  'use strict';

  var C = global.SuhaganCalc;
  var S = global.SuhaganStore;
  var E = global.SuhaganExport;
  var icon = global.SuhaganIcon;
  var esc = C.escapeHtml;

  /* ---------- Toasts ---------- */
  function toast(kind, text) {
    var root = document.getElementById('toasts');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = icon(kind === 'success' ? 'checkCircle' : 'xCircle', 18) + '<div>' + esc(text) + '</div>';
    root.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, kind === 'error' ? 7000 : 4000);
  }

  /* ---------- Small HTML builders ---------- */
  function metalBadge(metal) {
    return '<span class="badge ' + (metal === 'GOLD' ? 'gold' : 'silver') + '">' + (metal === 'GOLD' ? 'Gold' : 'Silver') + '</span>';
  }

  function pageHeaderHtml(opts) {
    return (
      '<div class="page-head">' +
        '<div>' +
          (opts.crumbs ? '<div class="crumbs">' + opts.crumbs + '</div>' : '') +
          '<h1>' + opts.title + '</h1>' +
          (opts.subtitle ? '<p>' + opts.subtitle + '</p>' : '') +
        '</div>' +
        (opts.actions ? '<div class="page-actions">' + opts.actions + '</div>' : '') +
      '</div>'
    );
  }

  function kpiHtml(opts) {
    return (
      '<div class="card kpi accent-' + (opts.accent || 'neutral') + '"' + (opts.title ? ' title="' + esc(opts.title) + '"' : '') + '>' +
        '<div class="kpi-label">' + opts.label + '</div>' +
        '<div class="kpi-value ' + (opts.valueClass || '') + '">' + opts.value + '</div>' +
        (opts.sub ? '<div class="kpi-sub">' + opts.sub + '</div>' : '') +
      '</div>'
    );
  }

  function noticeHtml(kind, html) {
    var k = kind || 'info';
    var warnIcon = (k === 'warn' || k === 'err') ? icon('alertTriangle', 16) : '';
    return '<div class="' + k + '-box">' + warnIcon + '<div>' + html + '</div></div>';
  }

  function summaryRowHtml(k, v, opts) {
    opts = opts || {};
    return (
      '<div class="summary-row ' + (opts.className || '') + '">' +
        '<span class="k">' + k + '</span>' +
        '<span class="v ' + (opts.vClass || '') + '">' + v + '</span>' +
      '</div>'
    );
  }

  function emptyHtml(title, bodyHtml, iconName) {
    return (
      '<div class="empty">' +
        icon(iconName || 'inbox', 34) +
        '<h3>' + esc(title) + '</h3>' +
        (bodyHtml ? '<div>' + bodyHtml + '</div>' : '') +
      '</div>'
    );
  }

  function fieldHtml(opts) {
    return (
      '<div class="field ' + (opts.className || '') + '">' +
        '<label>' + opts.label + (opts.required ? '<span class="req">*</span>' : '') + '</label>' +
        opts.control +
        (opts.error
          ? '<span class="error-text">' + esc(opts.error) + '</span>'
          : opts.hint ? '<span class="hint">' + opts.hint + '</span>' : '') +
      '</div>'
    );
  }

  /* ---------- Modal Stack ---------- */
  var modalStack = [];

  function syncModalBackdropListeners() {
    if (modalStack.length === 1 && !global.__suhaganEscBound) {
      global.__suhaganEscBound = true;
      global.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && modalStack.length > 0) {
          var top = modalStack[modalStack.length - 1];
          if (!top.locked) top.close();
        }
      });
    }
  }

  function openModal(opts) {
    var root = document.getElementById('modals');
    var overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML =
      '<div class="modal ' + (opts.wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head">' +
          '<h2>' + opts.title + '</h2>' +
          '<button type="button" class="btn ghost icon-btn" data-modal-close aria-label="Close">' + icon('x', 18) + '</button>' +
        '</div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') +
      '</div>';

    var entry = {
      el: overlay,
      locked: !!opts.locked,
      close: function () {
        var idx = modalStack.indexOf(entry);
        if (idx !== -1) modalStack.splice(idx, 1);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (opts.onClose) opts.onClose();
      },
    };
    modalStack.push(entry);
    syncModalBackdropListeners();

    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay && !entry.locked) entry.close();
    });
    var closeBtn = overlay.querySelector('[data-modal-close]');
    if (closeBtn) closeBtn.addEventListener('click', function () { if (!entry.locked) entry.close(); });

    root.appendChild(overlay);
    return {
      overlay: overlay,
      body: overlay.querySelector('.modal-body'),
      footer: overlay.querySelector('.modal-foot'),
      close: entry.close,
      setLocked: function (b) { entry.locked = !!b; },
    };
  }

  function openConfirmDialog(opts) {
    var confirmCls = opts.danger ? 'danger-solid' : 'primary';
    var m = openModal({
      title: esc(opts.title),
      body: opts.body,
      footer:
        '<button type="button" class="btn" data-confirm-cancel>Cancel</button>' +
        '<button type="button" class="btn ' + confirmCls + '" data-confirm-ok ' + (opts.disabled ? 'disabled' : '') + '>' + esc(opts.confirmLabel || 'Confirm') + '</button>',
    });
    var cancelBtn = m.overlay.querySelector('[data-confirm-cancel]');
    var okBtn = m.overlay.querySelector('[data-confirm-ok]');
    cancelBtn.addEventListener('click', function () { m.close(); });
    okBtn.addEventListener('click', function () {
      if (opts.onConfirm) opts.onConfirm(m, okBtn);
    });
    setTimeout(function () { if (!okBtn.disabled) okBtn.focus(); }, 20);
    return m;
  }

  /* ---------- DataTable Component ---------- */
  function mountDataTable(container, config) {
    var state = {
      q: config.initialQuery || '',
      sort: config.initialSort ? Object.assign({}, config.initialSort) : null,
      page: 0,
      size: config.pageSize || 15,
      rows: config.rows || [],
    };

    function getFiltered() {
      var needle = state.q.trim().toLowerCase();
      var out = needle && config.search
        ? state.rows.filter(function (r) { return config.search(r).toLowerCase().includes(needle); })
        : state.rows;
      if (state.sort) {
        var col = config.columns.find(function (c) { return c.key === state.sort.key; });
        if (col && col.sort) {
          var f = col.sort;
          var dir = state.sort.dir;
          out = out.slice().sort(function (a, b) {
            var va = f(a), vb = f(b);
            if (va === vb) return 0;
            if (va === null || va === undefined) return 1;
            if (vb === null || vb === undefined) return -1;
            var c = va < vb ? -1 : 1;
            return dir === 'asc' ? c : -c;
          });
        }
      }
      return out;
    }

    function render(restoreSearchFocus) {
      var activeSelection = null;
      var searchInputEl = container.querySelector('[data-dt-search]');
      if (restoreSearchFocus && searchInputEl && document.activeElement === searchInputEl) {
        activeSelection = { start: searchInputEl.selectionStart, end: searchInputEl.selectionEnd };
      }

      var filtered = getFiltered();
      var pages = Math.max(1, Math.ceil(filtered.length / state.size));
      var p = Math.min(state.page, pages - 1);
      state.page = p;
      var visible = filtered.slice(p * state.size, p * state.size + state.size);

      var html = '';
      if (config.search || config.toolbarHtml) {
        html += '<div class="table-tools">';
        if (config.search) {
          html +=
            '<div class="search">' +
              icon('search', 15) +
              '<input class="input" data-dt-search placeholder="' + esc(config.searchPlaceholder || 'Search…') + '" value="' + esc(state.q) + '" />' +
            '</div>';
        }
        if (config.toolbarHtml) html += config.toolbarHtml;
        html += '</div>';
      }

      if (filtered.length === 0) {
        html += emptyHtml(state.q ? 'No matches' : (config.emptyTitle || 'Nothing here yet'), state.q ? 'Try a different search.' : (config.emptyBody || ''));
      } else {
        html += '<div class="table-wrap"><table class="table"><thead><tr>';
        config.columns.forEach(function (c) {
          var cls = [c.num ? 'num' : '', c.sort ? 'sortable' : '', c.className || ''].filter(Boolean).join(' ');
          var ariaSort = state.sort && state.sort.key === c.key ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : '';
          var sortArrow = state.sort && state.sort.key === c.key ? icon(state.sort.dir === 'asc' ? 'arrowUp' : 'arrowDown', 12) : '';
          html +=
            '<th class="' + cls + '"' + (c.sort ? ' data-dt-sort="' + esc(c.key) + '"' : '') + (ariaSort ? ' aria-sort="' + ariaSort + '"' : '') + '>' +
              '<span class="row" style="gap:4px;display:inline-flex;justify-content:' + (c.num ? 'flex-end' : 'flex-start') + '">' +
                c.header + sortArrow +
              '</span>' +
            '</th>';
        });
        html += '</tr></thead><tbody>';

        visible.forEach(function (r, idx) {
          var rKey = config.rowKey(r);
          var rCls = [config.onRowClick ? 'clickable' : '', config.rowClassName ? config.rowClassName(r) : ''].filter(Boolean).join(' ');
          html += '<tr class="' + rCls + '" data-dt-row="' + idx + '" data-row-key="' + esc(rKey) + '">';
          config.columns.forEach(function (c) {
            var tdCls = [c.num ? 'num' : '', c.className || ''].filter(Boolean).join(' ');
            html += '<td' + (tdCls ? ' class="' + tdCls + '"' : '') + '>' + c.render(r) + '</td>';
          });
          html += '</tr>';
        });

        html += '</tbody>';
        if (config.footer) {
          html += '<tfoot>' + config.footer(filtered) + '</tfoot>';
        }
        html += '</table></div>';
      }

      if (filtered.length > 0) {
        html +=
          '<div class="pager">' +
            '<span>Showing ' + (p * state.size + 1) + '–' + Math.min(filtered.length, (p + 1) * state.size) + ' of ' + filtered.length + '</span>' +
            '<div class="row">' +
              '<select class="select" data-dt-size style="height:30px;width:auto" aria-label="Rows per page">' +
                [10, 15, 25, 50, 100].map(function (n) {
                  return '<option value="' + n + '"' + (n === state.size ? ' selected' : '') + '>' + n + ' / page</option>';
                }).join('') +
              '</select>' +
              '<button type="button" class="btn sm icon-btn" data-dt-prev ' + (p === 0 ? 'disabled' : '') + ' aria-label="Previous page">' + icon('chevronLeft', 16) + '</button>' +
              '<span>' + (p + 1) + ' / ' + pages + '</span>' +
              '<button type="button" class="btn sm icon-btn" data-dt-next ' + (p >= pages - 1 ? 'disabled' : '') + ' aria-label="Next page">' + icon('chevronRight', 16) + '</button>' +
            '</div>' +
          '</div>';
      }

      container.innerHTML = html;

      var newSearch = container.querySelector('[data-dt-search]');
      if (newSearch) {
        if (activeSelection) {
          newSearch.focus();
          try { newSearch.setSelectionRange(activeSelection.start, activeSelection.end); } catch (_e) {}
        }
        newSearch.addEventListener('input', function (e) {
          state.q = e.target.value;
          state.page = 0;
          render(true);
        });
      }

      container.querySelectorAll('[data-dt-sort]').forEach(function (th) {
        th.addEventListener('click', function () {
          var key = th.getAttribute('data-dt-sort');
          if (state.sort && state.sort.key === key) {
            state.sort = state.sort.dir === 'asc' ? { key: key, dir: 'desc' } : null;
          } else {
            state.sort = { key: key, dir: 'asc' };
          }
          render(false);
        });
      });

      if (config.onRowClick) {
        container.querySelectorAll('tbody tr[data-dt-row]').forEach(function (tr) {
          tr.addEventListener('click', function () {
            var i = Number(tr.getAttribute('data-dt-row'));
            if (visible[i]) config.onRowClick(visible[i]);
          });
        });
      }

      var sizeEl = container.querySelector('[data-dt-size]');
      if (sizeEl) {
        sizeEl.addEventListener('change', function (e) {
          state.size = Number(e.target.value);
          state.page = 0;
          render(false);
        });
      }
      var prevEl = container.querySelector('[data-dt-prev]');
      if (prevEl) prevEl.addEventListener('click', function () { state.page = Math.max(0, state.page - 1); render(false); });
      var nextEl = container.querySelector('[data-dt-next]');
      if (nextEl) nextEl.addEventListener('click', function () { state.page = Math.min(pages - 1, state.page + 1); render(false); });

      if (config.onAfterRender) config.onAfterRender(container);
    }

    render(false);
    return {
      updateRows: function (newRows, toolbarHtml) {
        state.rows = newRows || [];
        if (toolbarHtml !== undefined) config.toolbarHtml = toolbarHtml;
        render(false);
      },
    };
  }

  /* ---------- Ledger Table & Export Spec ---------- */
  var CAT_BADGE = {
    GOODS_RECEIVED: 'received',
    OPENING: 'received',
    MONETARY: 'paid',
    METAL: 'info',
    REVERSAL: 'outstanding',
    VOID: 'outstanding',
    DEPOSIT: 'paid',
    TUNCH: 'received',
  };

  /* Ledger row helpers: cash deposits have no metal; a tunch-pending receipt has no fine change. */
  function rowMetal(r) { return r.metal ? metalBadge(r.metal) : '<span class="badge paid">Cash</span>'; }
  function fineDeltaText(r) { return r.fineDeltaMg === 0 ? '' : esc(C.signedGrams(r.fineDeltaMg)); }
  function rowBalFine(r) { return r.metal ? esc(C.formatGrams(r.balanceMg)) : ''; }
  function rowBalBook(r) { return r.metal ? esc(C.formatINR(r.balanceBookPaise)) : ''; }
  function depositNote(r) {
    return r.depositBalancePaise != null ? '<div class="small muted">Cash deposit left: ' + esc(C.formatINR(r.depositBalancePaise)) + '</div>' : '';
  }

  function renderLedgerTableHtml(data, showCreditor) {
    var metals = ['GOLD', 'SILVER'].filter(function (m) {
      return data.opening[m].mg !== 0 || data.closing[m].mg !== 0 || data.rows.some(function (r) { return r.metal === m; });
    });
    if (data.rows.length === 0 && metals.length === 0) {
      return emptyHtml('No transactions in this view');
    }

    var h = '<div class="table-wrap"><table class="table compact"><thead><tr>' +
      '<th>Date</th><th>Txn ID</th><th>Type</th>' +
      (showCreditor ? '<th>Creditor</th>' : '') +
      '<th>Metal</th><th>Details</th>' +
      '<th class="num">Kaccha</th><th class="num">Purity</th><th class="num">Fine ±</th>' +
      '<th class="num">Rate</th><th class="num">Goods value</th><th class="num">Paid</th>' +
      '<th class="num">Balance fine</th><th class="num">Balance (book)</th>' +
      '</tr></thead><tbody>';

    if (data.from) {
      metals.forEach(function (m) {
        h += '<tr class="subtle">' +
          '<td>' + esc(C.fmtDateTime(data.from)) + '</td>' +
          '<td>—</td>' +
          '<td colspan="' + (showCreditor ? 2 : 1) + '">Opening balance</td>' +
          '<td>' + metalBadge(m) + '</td>' +
          '<td colspan="7">Brought forward from before ' + esc(C.fmtDateTime(data.from)) + '</td>' +
          '<td class="num">' + esc(C.formatGrams(data.opening[m].mg)) + '</td>' +
          '<td class="num">' + esc(C.formatINR(data.opening[m].bookPaise)) + '</td>' +
          '</tr>';
      });
    }

    data.rows.forEach(function (r) {
      h += '<tr class="clickable ' + (r.reversedByCode ? 'is-void' : '') + '" data-ledger-ref="' + esc(r.refType) + ':' + r.refId + '">' +
        '<td class="nowrap">' + esc(C.fmtDateTime(r.txnAt)) + '</td>' +
        '<td class="mono nowrap"><span class="' + (r.reversedByCode ? 'strike' : '') + '">' + esc(r.code) + '</span></td>' +
        '<td><span class="badge ' + CAT_BADGE[r.category] + '">' + esc(C.CATEGORY_LABEL[r.category]) + '</span>' +
          (r.reversedByCode ? '<div class="small muted">reversed by ' + esc(r.reversedByCode) + '</div>' : '') + '</td>' +
        (showCreditor ? '<td>' + esc(r.creditorNickname) + '</td>' : '') +
        '<td>' + rowMetal(r) + '</td>' +
        '<td style="min-width:200px"><div class="small">' + esc(r.description) + '</div>' + depositNote(r) +
          (r.allocations.length > 0
            ? '<div class="small muted">' + r.allocations.map(function (a) { return esc(a.code) + ': ' + esc(C.formatGrams(Math.abs(a.fineMg))); }).join(' · ') + '</div>'
            : '') +
        '</td>' +
        '<td class="num">' + (r.kacchaMg !== null ? esc(C.formatGrams(r.kacchaMg)) : '') + '</td>' +
        '<td class="num">' + (r.purityE4 !== null ? esc(C.formatPurity(r.purityE4)) : '') + '</td>' +
        '<td class="num ' + (r.fineDeltaMg > 0 ? 'c-received' : 'c-paid') + '" style="font-weight:600">' + fineDeltaText(r) + '</td>' +
        '<td class="num">' + (r.ratePaise ? esc(C.formatRate(r.ratePaise)) : '') + '</td>' +
        '<td class="num c-received">' + (r.receivedValuePaise !== null ? esc(C.formatINR(r.receivedValuePaise)) : '') + '</td>' +
        '<td class="num c-paid">' + (r.paidPaise !== null ? esc(C.formatINR(r.paidPaise)) : '') + '</td>' +
        '<td class="num" style="font-weight:600">' + rowBalFine(r) + '</td>' +
        '<td class="num c-outstanding">' + rowBalBook(r) + '</td>' +
        '</tr>';
    });

    h += '</tbody><tfoot>';
    metals.forEach(function (m, i) {
      h += '<tr>' +
        '<td colspan="' + (showCreditor ? 4 : 3) + '">' + (i === 0 ? 'Closing balance' + (data.to ? ' as of ' + esc(C.fmtDateTime(data.to)) : '') : '') + '</td>' +
        '<td>' + metalBadge(m) + '</td>' +
        '<td colspan="5"></td>' +
        '<td class="num">' + (i === 0 ? esc(C.formatINR(data.totals.receivedValuePaise)) : '') + '</td>' +
        '<td class="num">' + (i === 0 ? esc(C.formatINR(data.totals.paidPaise)) : '') + '</td>' +
        '<td class="num">' + esc(C.formatGrams(data.closing[m].mg)) + '</td>' +
        '<td class="num">' + esc(C.formatINR(data.closing[m].bookPaise)) + '</td>' +
        '</tr>';
    });
    h += '</tfoot></table></div>';
    return h;
  }

  function bindLedgerRowClicks(container, onChanged) {
    container.querySelectorAll('tr[data-ledger-ref]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var parts = tr.getAttribute('data-ledger-ref').split(':');
        var id = Number(parts[1]);
        if (parts[0] === 'GOODS_RECEIVED') openGRDetailModal(id, onChanged);
        else if (parts[0] === 'DEPOSIT') openDepositDetailModal(id, onChanged);
        else openSettlementDetailModal(id, onChanged);
      });
    });
  }

  function ledgerExportSpec(data, title, meta, showCreditor) {
    var cols = [
      { header: 'Date', value: function (r) { return C.fmtDateTime(r.txnAt); }, width: 20 },
      { header: 'Txn ID', value: function (r) { return r.code; } },
      { header: 'Type', value: function (r) { return C.CATEGORY_LABEL[r.category] + (r.reversedByCode ? ' (reversed by ' + r.reversedByCode + ')' : ''); }, width: 22 },
    ];
    if (showCreditor) cols.push({ header: 'Creditor', value: function (r) { return r.creditorNickname; } });
    cols.push(
      { header: 'Metal', value: function (r) { return r.metal === 'GOLD' ? 'Gold' : r.metal === 'SILVER' ? 'Silver' : 'Cash'; } },
      {
        header: 'Details',
        value: function (r) {
          return r.description + (r.allocations.length
            ? ' [' + r.allocations.map(function (a) { return a.code + ': ' + C.formatGrams(Math.abs(a.fineMg)); }).join(', ') + ']'
            : '');
        },
        width: 40,
      },
      { header: 'Kaccha (g)', value: function (r) { return E.g(r.kacchaMg); }, align: 'right' },
      { header: 'Purity %', value: function (r) { return E.pct(r.purityE4); }, align: 'right' },
      { header: 'Fine ± (g)', value: function (r) { return E.g(r.fineDeltaMg); }, align: 'right' },
      { header: 'Rate (₹/g)', value: function (r) { return E.rs(r.ratePaise); }, align: 'right' },
      { header: 'Goods value (₹)', value: function (r) { return E.rs(r.receivedValuePaise); }, align: 'right', width: 16 },
      { header: 'Paid (₹)', value: function (r) { return E.rs(r.paidPaise); }, align: 'right', width: 14 },
      { header: 'Balance fine (g)', value: function (r) { return r.metal ? E.g(r.balanceMg) : ''; }, align: 'right', width: 16 },
      { header: 'Balance book (₹)', value: function (r) { return r.metal ? E.rs(r.balanceBookPaise) : ''; }, align: 'right', width: 16 },
      { header: 'Cash deposit left (₹)', value: function (r) { return r.depositBalancePaise != null ? E.rs(r.depositBalancePaise) : ''; }, align: 'right', width: 18 }
    );
    var closing = ['GOLD', 'SILVER'].map(function (m) {
      return (m === 'GOLD' ? 'Gold' : 'Silver') + ' ' + C.formatGrams(data.closing[m].mg) + ' / ' + C.formatINR(data.closing[m].bookPaise);
    }).join('   ');
    var fullMeta = meta.slice();
    if (data.from) {
      fullMeta.push(['Opening', ['GOLD', 'SILVER'].map(function (m) {
        return (m === 'GOLD' ? 'Gold' : 'Silver') + ' ' + C.formatGrams(data.opening[m].mg) + ' / ' + C.formatINR(data.opening[m].bookPaise);
      }).join('   ')]);
    }
    fullMeta.push(['Closing', closing]);
    return {
      filename: title.replace(/[^\w-]+/g, '_'),
      title: title,
      meta: fullMeta,
      columns: cols,
      rows: data.rows,
    };
  }

  /* ---------- Detail Modals (GR & Settlement) ---------- */
  function openReasonDialog(opts) {
    var body =
      '<div class="stack">' +
        opts.description +
        fieldHtml({
          label: 'Reason',
          required: true,
          hint: 'Recorded permanently in the ledger and audit log.',
          control: '<textarea class="textarea" data-reason-text maxlength="300"></textarea>',
        }) +
        fieldHtml({
          label: 'Reversal date & time',
          required: true,
          control: '<input type="datetime-local" class="input" data-reason-date value="' + esc(C.localNowInput()) + '" min="' + esc(opts.minDate) + '" />',
        }) +
        '<span class="error-text" data-reason-err style="display:none">Cannot be before the original transaction</span>' +
      '</div>';

    var m = openConfirmDialog({
      title: opts.title,
      confirmLabel: opts.confirmLabel,
      danger: true,
      disabled: true,
      body: body,
      onConfirm: function (dlg) {
        var rEl = dlg.overlay.querySelector('[data-reason-text]');
        var dEl = dlg.overlay.querySelector('[data-reason-date]');
        try {
          opts.onSubmit(rEl.value.trim(), dEl.value, dlg);
        } catch (err) {
          toast('error', err.message);
        }
      },
    });

    var rEl = m.overlay.querySelector('[data-reason-text]');
    var dEl = m.overlay.querySelector('[data-reason-date]');
    var errEl = m.overlay.querySelector('[data-reason-err]');
    var okBtn = m.overlay.querySelector('[data-confirm-ok]');

    function sync() {
      var tooEarly = dEl.value < opts.minDate;
      errEl.style.display = tooEarly ? 'block' : 'none';
      okBtn.disabled = !rEl.value.trim() || !dEl.value || tooEarly;
    }
    rEl.addEventListener('input', sync);
    dEl.addEventListener('input', sync);
    setTimeout(function () { rEl.focus(); }, 20);
  }

  function openEditNotesModal(gr, onSaved) {
    var body =
      '<div class="stack">' +
        noticeHtml('info', 'Weights, purity and rate are locked. To correct them, void this entry and record a new one.') +
        '<div class="form-grid">' +
          fieldHtml({ label: 'Pieces', control: '<input class="input" data-ed-pieces inputmode="numeric" value="' + esc(gr.pieces != null ? gr.pieces : '') + '" />' }) +
          (gr.metal === 'GOLD'
            ? fieldHtml({ label: 'Karat (reference)', control: '<input class="input" data-ed-karat value="' + esc(gr.karat || '') + '" />' })
            : '') +
          fieldHtml({ label: 'Remarks', className: 'full', control: '<textarea class="textarea" data-ed-remarks>' + esc(gr.remarks || '') + '</textarea>' }) +
          fieldHtml({ label: 'Reason for edit', required: true, className: 'full', control: '<input class="input" data-ed-reason />' }) +
        '</div>' +
      '</div>';

    var m = openConfirmDialog({
      title: 'Edit notes · ' + gr.code,
      confirmLabel: 'Save changes',
      disabled: true,
      body: body,
      onConfirm: function (dlg) {
        try {
          S.updateGRNotes(gr.id, {
            pieces: dlg.overlay.querySelector('[data-ed-pieces]').value,
            karat: dlg.overlay.querySelector('[data-ed-karat]') ? dlg.overlay.querySelector('[data-ed-karat]').value : gr.karat,
            remarks: dlg.overlay.querySelector('[data-ed-remarks]').value,
            reason: dlg.overlay.querySelector('[data-ed-reason]').value,
          });
          toast('success', 'Notes updated');
          dlg.close();
          if (onSaved) onSaved();
        } catch (err) {
          toast('error', err.message);
        }
      },
    });
    var reasonEl = m.overlay.querySelector('[data-ed-reason]');
    var okBtn = m.overlay.querySelector('[data-confirm-ok]');
    reasonEl.addEventListener('input', function () { okBtn.disabled = !reasonEl.value.trim(); });
  }

  function openGRDetailModal(id, onChanged) {
    var m = openModal({ title: 'Goods Received', wide: true, body: '' });

    function renderContent() {
      var gr = S.getGRDetail(id);
      m.overlay.querySelector('.modal-head h2').textContent = gr.code + ' · Goods Received';
      var html = '<div class="stack">';
      if (gr.status === 'VOID') {
        html += noticeHtml(
          'err',
          'This entry was voided' +
            (gr.reversal ? ' by ' + esc(gr.reversal.code) + ' on ' + esc(C.fmtDateTime(gr.reversal.txnAt)) + ' — ' + esc(gr.reversal.reason) : '') +
            '. It no longer counts towards any balance.'
        );
      }
      html += '<div class="grid g2"><div><dl class="dl">' +
        '<dt>Creditor</dt><dd><a href="#/creditors/' + gr.creditorId + '" data-gr-link>' + esc(gr.creditorNickname) + '</a> <span class="muted">· ' + esc(gr.creditorName) + '</span></dd>' +
        '<dt>Metal</dt><dd>' + metalBadge(gr.metal) + (gr.entryKind === 'OPENING' ? ' <span class="badge info">Opening balance</span>' : '') + '</dd>' +
        '<dt>Received on</dt><dd>' + esc(C.fmtDateTime(gr.txnAt)) + '</dd>' +
        '<dt>Pieces</dt><dd>' + (gr.pieces != null ? esc(gr.pieces) : '—') + '</dd>' +
        '<dt>Karat (declared)</dt><dd>' + (gr.karat ? esc(gr.karat) + ' KT' : '—') + '</dd>' +
        '<dt>Remarks</dt><dd>' + (gr.remarks ? esc(gr.remarks) : '—') + '</dd>' +
        '</dl></div>' +
        '<div class="summary">' +
          summaryRowHtml('Kaccha weight', esc(C.formatGrams(gr.kacchaMg))) +
          summaryRowHtml('Tunch', gr.purityE4 !== null
            ? esc(C.formatPurity(gr.purityE4)) + (gr.tunchAt ? ' <span class="small muted">· added ' + esc(C.fmtDateTime(gr.tunchAt)) + '</span>' : '')
            : '<span class="badge pending">Pending</span>') +
          summaryRowHtml('Fine weight', gr.fineMg !== null ? esc(C.formatGrams(gr.fineMg)) : 'After tunch', { vClass: 'c-received' }) +
          summaryRowHtml('Rate at receipt', gr.ratePaise ? esc(C.formatRate(gr.ratePaise)) : 'Not recorded') +
          summaryRowHtml('Goods value', gr.valuePaise !== null ? esc(C.formatINR(gr.valuePaise)) : '—') +
          summaryRowHtml('Settled fine weight', esc(C.formatGrams(gr.settledMg)), { vClass: 'c-paid' }) +
          (gr.tunchPending
            ? summaryRowHtml('Payable (kaccha)', esc(C.formatGrams(gr.kacchaMg)), { vClass: 'c-outstanding', className: 'total' })
            : summaryRowHtml('Outstanding fine weight', esc(C.formatGrams(gr.outstandingMg)), { vClass: 'c-outstanding', className: 'total' })) +
          (gr.outstandingValuePaise !== null ? summaryRowHtml('Outstanding at receipt rate', esc(C.formatINR(gr.outstandingValuePaise)), { vClass: 'c-outstanding' }) : '') +
        '</div></div>';

      html += '<div><h4 style="margin:4px 0 8px">Settlements against this entry</h4>';
      if (gr.allocations.length === 0) {
        html += '<div class="muted small">No settlements yet.</div>';
      } else {
        html += '<table class="table"><thead><tr><th>Settlement</th><th class="num">Fine settled</th><th class="num">Payment share</th><th class="num">Book value</th></tr></thead><tbody>';
        gr.allocations.forEach(function (a) {
          html += '<tr>' +
            '<td class="mono">' + esc(a.settlementCode) + '</td>' +
            '<td class="num">' + esc(C.formatGrams(a.fineMg)) + '</td>' +
            '<td class="num">' + (a.amountPaise !== null ? esc(C.formatINR(a.amountPaise)) : 'Metal') + '</td>' +
            '<td class="num">' + (a.bookValuePaise !== null ? esc(C.formatINR(a.bookValuePaise)) : '—') + '</td>' +
            '</tr>';
        });
        html += '</tbody></table>';
      }
      html += '<div class="hint" style="margin-top:6px">Reversed settlements remain listed for traceability but no longer reduce the outstanding balance.</div></div>';

      if (gr.status === 'ACTIVE') {
        if (gr.tunchPending) {
          html += noticeHtml('warn', 'Tunch not added yet. This ' + esc(C.formatGrams(gr.kacchaMg)) +
            ' is counted as <strong>kaccha payable</strong>. Add the tunch to turn it into fine weight; rate can be cut only after that.');
        }
        html += '<div class="row" style="justify-content:flex-end">' +
          (gr.tunchPending ? '<button type="button" class="btn sm gold" data-gr-tunch>' + icon('calculator', 14) + ' Add tunch</button>' : '') +
          '<button type="button" class="btn sm" data-gr-edit>' + icon('pencil', 14) + ' Edit notes</button>' +
          '<button type="button" class="btn sm danger" data-gr-void ' + (gr.settledMg > 0 ? 'disabled title="Reverse the settlements against this entry first"' : '') + '>' + icon('rotateCcw', 14) + ' Void entry</button>' +
          '</div>';
        if (gr.settledMg > 0) {
          html += '<div class="hint" style="text-align:right">To void this entry, first reverse its active settlements.</div>';
        }
      }
      html += '</div>';
      m.body.innerHTML = html;

      var lnk = m.body.querySelector('[data-gr-link]');
      if (lnk) lnk.addEventListener('click', function () { m.close(); });

      var tunchBtn = m.body.querySelector('[data-gr-tunch]');
      if (tunchBtn) {
        tunchBtn.addEventListener('click', function () {
          openAddTunchDialog(gr, function () {
            renderContent();
            if (onChanged) onChanged();
          });
        });
      }

      var editBtn = m.body.querySelector('[data-gr-edit]');
      if (editBtn) {
        editBtn.addEventListener('click', function () {
          openEditNotesModal(gr, function () {
            renderContent();
            if (onChanged) onChanged();
          });
        });
      }

      var voidBtn = m.body.querySelector('[data-gr-void]');
      if (voidBtn) {
        voidBtn.addEventListener('click', function () {
          openReasonDialog({
            title: 'Void ' + gr.code + '?',
            confirmLabel: 'Void entry',
            minDate: gr.txnAt,
            description: noticeHtml(
              'warn',
              'The original entry stays in the ledger, marked void, and a reversal record is added. Its ' +
                (gr.fineMg !== null ? esc(C.formatGrams(gr.fineMg)) + ' fine weight' : esc(C.formatGrams(gr.kacchaMg)) + ' kaccha weight') +
                ' will no longer be payable. This cannot be undone.'
            ),
            onSubmit: function (reason, txnAt, dlg) {
              S.voidGR(gr.id, { reason: reason, txnAt: txnAt });
              toast('success', gr.code + ' voided');
              dlg.close();
              renderContent();
              if (onChanged) onChanged();
            },
          });
        });
      }
    }

    renderContent();
    return m;
  }

  /** Add the tunch to an entry saved without it (once). Kaccha then becomes fine weight. */
  function openAddTunchDialog(gr, onSaved) {
    var body =
      '<div class="stack">' +
        '<div class="form-grid">' +
          fieldHtml({ label: 'Tunch', required: true, control: '<div class="input-wrap suffix"><input class="input num" data-tn-purity inputmode="decimal" autocomplete="off" placeholder="e.g. 91.67" /><span class="input-affix">%</span></div>' }) +
          fieldHtml({ label: 'Date', required: true, control: '<input type="datetime-local" class="input" data-tn-date value="' + esc(C.localNowInput()) + '" min="' + esc(gr.txnAt) + '" />' }) +
        '</div>' +
        '<span class="error-text" data-tn-err style="display:none"></span>' +
        '<div class="summary">' +
          summaryRowHtml('Kaccha weight', esc(C.formatGrams(gr.kacchaMg))) +
          summaryRowHtml('× Tunch', '<span data-tn-p>—</span>') +
          summaryRowHtml('= Fine weight', '<span data-tn-f>—</span>', { vClass: 'c-received', className: 'total' }) +
        '</div>' +
        noticeHtml('info', 'Is this correct? The tunch can be added only once. After saving, the ' + esc(C.formatGrams(gr.kacchaMg)) + ' kaccha moves to fine payable.') +
      '</div>';
    var m = openConfirmDialog({
      title: 'Add tunch · ' + gr.code,
      confirmLabel: 'Yes, save tunch',
      disabled: true,
      body: body,
      onConfirm: function (dlg) {
        try {
          var after = S.addTunch(gr.id, { purity: dlg.overlay.querySelector('[data-tn-purity]').value, txnAt: dlg.overlay.querySelector('[data-tn-date]').value });
          toast('success', gr.code + ': ' + C.formatGrams(after.fineMg) + ' fine added');
          dlg.close();
          if (onSaved) onSaved();
        } catch (err) {
          toast('error', err.message);
        }
      },
    });
    var pEl = m.overlay.querySelector('[data-tn-purity]');
    var dEl = m.overlay.querySelector('[data-tn-date]');
    var errEl = m.overlay.querySelector('[data-tn-err]');
    var okBtn = m.overlay.querySelector('[data-confirm-ok]');
    function sync() {
      var p = C.parsePurity(pEl.value, 'Tunch');
      var fine = p.ok ? C.fineFromKaccha(gr.kacchaMg, p.value, gr.rounding) : null;
      m.overlay.querySelector('[data-tn-p]').textContent = p.ok ? C.formatPurity(p.value) : '—';
      m.overlay.querySelector('[data-tn-f]').textContent = fine !== null ? C.formatGrams(fine) : '—';
      var msg = pEl.value.trim() && !p.ok ? p.error : dEl.value < gr.txnAt ? 'Cannot be before the goods were received' : '';
      errEl.textContent = msg;
      errEl.style.display = msg ? 'block' : 'none';
      okBtn.disabled = !p.ok || !fine || !dEl.value || dEl.value < gr.txnAt;
    }
    pEl.addEventListener('input', sync);
    dEl.addEventListener('input', sync);
    setTimeout(function () { pEl.focus(); }, 20);
  }

  function openDepositDetailModal(id, onChanged) {
    var m = openModal({ title: 'Cash deposit', body: '', footer: ' ' });
    function renderContent() {
      var d = S.getDeposit(id);
      m.overlay.querySelector('.modal-head h2').textContent = d.code + ' · Cash deposit';
      var html = '<div class="stack">';
      if (d.status === 'REVERSED' && d.reversal) {
        html += noticeHtml('err', 'Reversed by ' + esc(d.reversal.code) + ' on ' + esc(C.fmtDateTime(d.reversal.txnAt)) + ' — ' + esc(d.reversal.reason) + '.');
      }
      html += '<dl class="dl">' +
        '<dt>Firm</dt><dd><a href="#/creditors/' + d.creditorId + '" data-cd-link>' + esc(d.creditorNickname) + '</a> <span class="muted">· ' + esc(d.creditorName) + '</span></dd>' +
        '<dt>Date</dt><dd>' + esc(C.fmtDateTime(d.txnAt)) + '</dd>' +
        '<dt>Amount</dt><dd><strong class="c-paid">' + esc(C.formatINR(d.amountPaise)) + '</strong></dd>' +
        '<dt>Paid by</dt><dd>' + esc(d.paymentMode) + '</dd>' +
        '<dt>Reference</dt><dd>' + (d.reference ? esc(d.reference) : '—') + '</dd>' +
        '<dt>Note</dt><dd>' + (d.remarks ? esc(d.remarks) : '—') + '</dd>' +
        '</dl>' +
        '<div class="hint">Money paid now, rate not cut yet. Use it later in Rate Cutting → Money → "Use cash deposit".</div></div>';
      m.body.innerHTML = html;
      var lnk = m.body.querySelector('[data-cd-link]');
      if (lnk) lnk.addEventListener('click', function () { m.close(); });
      if (d.status === 'ACTIVE') {
        m.footer.style.display = 'flex';
        m.footer.innerHTML = '<button type="button" class="btn danger" data-cd-reverse>' + icon('rotateCcw', 14) + ' Reverse deposit</button>';
        m.footer.querySelector('[data-cd-reverse]').addEventListener('click', function () {
          openReasonDialog({
            title: 'Reverse ' + d.code + '?',
            confirmLabel: 'Reverse deposit',
            minDate: d.txnAt,
            description: noticeHtml('warn', 'The ' + esc(C.formatINR(d.amountPaise)) + ' deposit will no longer count as paid. Only unused deposit can be reversed. This cannot be undone.'),
            onSubmit: function (reason, txnAt, dlg) {
              S.reverseDeposit(d.id, { reason: reason, txnAt: txnAt });
              toast('success', d.code + ' reversed');
              dlg.close();
              renderContent();
              if (onChanged) onChanged();
            },
          });
        });
      } else {
        m.footer.style.display = 'none';
      }
    }
    renderContent();
    return m;
  }

  function settlementViewHtml(st) {
    var monetary = st.method === 'MONETARY';
    var book = st.allocations.reduce(function (s, a) { return s + (a.bookValuePaise || 0); }, 0);
    var allBooked = st.allocations.every(function (a) { return a.bookValuePaise !== null; });

    var html = '<div class="stack">';
    if (st.status === 'REVERSED' && st.reversal) {
      html += noticeHtml(
        'err',
        'Reversed by ' + esc(st.reversal.code) + ' on ' + esc(C.fmtDateTime(st.reversal.txnAt)) + ' — ' +
          esc(st.reversal.reason) + '. Its weights have been restored to the entries below.'
      );
    }
    html += '<div class="grid g2"><dl class="dl">' +
      '<dt>Creditor</dt><dd><a href="#/creditors/' + st.creditorId + '" data-st-link>' + esc(st.creditorNickname) + '</a> <span class="muted">· ' + esc(st.creditorName) + '</span></dd>' +
      '<dt>Metal</dt><dd>' + metalBadge(st.metal) + '</dd>' +
      '<dt>Method</dt><dd>' + (monetary ? '<span class="badge paid">Monetary payment</span>' : '<span class="badge info">Metal adjustment</span>') + '</dd>' +
      '<dt>Date</dt><dd>' + esc(C.fmtDateTime(st.txnAt)) + '</dd>' +
      (monetary ? '<dt>Payment mode</dt><dd>' + (st.fromDeposit ? 'From cash deposit (paid earlier)' : esc(st.paymentMode)) + '</dd><dt>Reference</dt><dd>' + (st.reference ? esc(st.reference) : '—') + '</dd>' : '') +
      '<dt>Remarks</dt><dd>' + (st.remarks ? esc(st.remarks) : '—') + '</dd>' +
      '</dl><div class="summary">';

    if (monetary) {
      var diff = st.amountPaise - book;
      html +=
        summaryRowHtml(st.fromDeposit ? 'Amount used from deposit' : 'Amount paid', esc(C.formatINR(st.amountPaise)), { vClass: 'c-paid' }) +
        summaryRowHtml('Applied rate (fixed)', esc(C.formatRate(st.ratePaise))) +
        summaryRowHtml('Fine settled <span class="formula">= amount ÷ rate</span>', esc(C.formatGrams(st.totalFineMg)), { className: 'total' }) +
        (allBooked ? summaryRowHtml('Book value at receipt rates', esc(C.formatINR(book))) : '') +
        (allBooked ? summaryRowHtml('Rate difference (paid − book)', esc(C.formatINR(diff)), { vClass: diff > 0 ? 'c-outstanding' : 'c-paid' }) : '');
    } else {
      html +=
        summaryRowHtml('Metal returned (kaccha)', esc(C.formatGrams(st.adjKacchaMg))) +
        summaryRowHtml('Purity (entered)', esc(C.formatPurity(st.adjPurityE4))) +
        summaryRowHtml('Fine adjusted <span class="formula">= kaccha × purity</span>', esc(C.formatGrams(st.totalFineMg)), { className: 'total' }) +
        (allBooked ? summaryRowHtml('Book value cleared', esc(C.formatINR(book))) : '');
    }
    html += '</div></div>';

    html += '<div><h4 style="margin:4px 0 8px">Allocation to Goods Received entries</h4>' +
      '<table class="table"><thead><tr><th>Entry</th><th>Received</th><th class="num">Fine settled</th>' +
      (monetary ? '<th class="num">Payment share</th>' : '') +
      '<th class="num">Receipt rate</th><th class="num">Book value</th></tr></thead><tbody>';

    st.allocations.forEach(function (a) {
      html += '<tr>' +
        '<td class="mono">' + esc(a.goodsReceivedCode) + '</td>' +
        '<td>' + esc(C.fmtDateTime(a.grTxnAt)) + '</td>' +
        '<td class="num">' + esc(C.formatGrams(a.fineMg)) + '</td>' +
        (monetary ? '<td class="num">' + esc(C.formatINR(a.amountPaise || 0)) + '</td>' : '') +
        '<td class="num">' + (a.grRatePaise ? esc(C.formatRate(a.grRatePaise)) : '—') + '</td>' +
        '<td class="num">' + (a.bookValuePaise !== null ? esc(C.formatINR(a.bookValuePaise)) : '—') + '</td>' +
        '</tr>';
    });

    html += '</tbody></table></div>' +
      '<div class="hint">Rounding: fine weight ' + (st.rounding === 'DOWN' ? 'rounded down' : 'rounded half-up') +
      ' to the milligram. Recorded ' + esc(C.fmtDateTime(st.createdAt.slice(0, 16))) + ' (UTC).</div>' +
      '</div>';
    return html;
  }

  function openSettlementDetailModal(id, onChanged) {
    var m = openModal({ title: 'Settlement', wide: true, body: '', footer: ' ' });

    function renderContent() {
      var st = S.getSettlement(id);
      m.overlay.querySelector('.modal-head h2').textContent =
        st.code + ' · ' + (st.method === 'MONETARY' ? 'Rate Cutting (monetary)' : 'Metal adjustment');
      m.body.innerHTML = settlementViewHtml(st);
      var lnk = m.body.querySelector('[data-st-link]');
      if (lnk) lnk.addEventListener('click', function () { m.close(); });

      if (st.status === 'ACTIVE') {
        m.footer.style.display = 'flex';
        m.footer.innerHTML = '<button type="button" class="btn danger" data-st-reverse>' + icon('rotateCcw', 14) + ' Reverse settlement</button>';
        m.footer.querySelector('[data-st-reverse]').addEventListener('click', function () {
          openReasonDialog({
            title: 'Reverse ' + st.code + '?',
            confirmLabel: 'Reverse settlement',
            minDate: st.txnAt,
            description: noticeHtml(
              'warn',
              'A reversal record is added and ' + esc(C.formatGrams(st.totalFineMg)) + ' of ' + esc(C.metalLabel(st.metal).toLowerCase()) +
                ' fine weight is restored to the allocated entries' +
                (st.method === 'MONETARY'
                  ? (st.fromDeposit
                    ? '; the ' + esc(C.formatINR(st.amountPaise)) + " goes back to the firm's cash deposit"
                    : '; the ' + esc(C.formatINR(st.amountPaise)) + ' payment will no longer count as paid')
                  : '') +
                '. The original record stays in the ledger. This cannot be undone.'
            ),
            onSubmit: function (reason, txnAt, dlg) {
              S.reverseSettlement(st.id, { reason: reason, txnAt: txnAt });
              toast('success', st.code + ' reversed');
              dlg.close();
              renderContent();
              if (onChanged) onChanged();
            },
          });
        });
      } else {
        m.footer.style.display = 'none';
      }
    }

    renderContent();
    return m;
  }

  /* ---------- Interactive SVG Horizontal Bar Chart ---------- */
  function renderPaidBarChart(container, rows, onBarClick) {
    var data = rows.slice(0, 12);
    if (!data.length) { container.innerHTML = ''; return; }
    var maxVal = Math.max.apply(null, data.map(function (d) { return d.paidPaise; }).concat([1]));
    // Compute nice upper tick bound
    var mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
    var norm = maxVal / mag;
    var niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    var axisMax = niceNorm * mag;
    var ticks = [0, 0.25, 0.5, 0.75, 1].map(function (t) { return Math.round(axisMax * t); });

    var rowH = 36;
    var topPad = 8;
    var bottomPad = 26;
    var leftPad = 148;
    var rightPad = 24;
    var W = Math.max(container.clientWidth || 640, 480);
    var H = Math.max(160, data.length * rowH + topPad + bottomPad);
    var plotW = W - leftPad - rightPad;

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" style="display:block;overflow:visible">';
    // Grid lines & X ticks
    ticks.forEach(function (val) {
      var x = leftPad + (val / axisMax) * plotW;
      svg += '<line x1="' + x + '" y1="' + topPad + '" x2="' + x + '" y2="' + (H - bottomPad) + '" stroke="#ebe5d6" stroke-width="1" />';
      svg += '<text x="' + x + '" y="' + (H - 8) + '" text-anchor="middle" fill="#8f8778" font-size="11">' + esc(C.formatINRCompact(val)) + '</text>';
    });

    // Bars & Y labels
    data.forEach(function (d, i) {
      var cy = topPad + i * rowH + rowH / 2;
      var barH = 22;
      var by = cy - barH / 2;
      var bw = Math.max(0, (d.paidPaise / axisMax) * plotW);
      var label = d.name.length > 20 ? d.name.slice(0, 19) + '…' : d.name;
      svg += '<rect class="chart-hover-bg" data-bar-idx="' + i + '" x="' + leftPad + '" y="' + (topPad + i * rowH) + '" width="' + plotW + '" height="' + rowH + '" fill="transparent" style="cursor:pointer" />';
      svg += '<text x="' + (leftPad - 10) + '" y="' + (cy + 4) + '" text-anchor="end" fill="#24221e" font-size="12">' + esc(label) + '</text>';
      if (bw > 0) {
        var r = Math.min(5, bw / 2);
        var pathD = 'M' + leftPad + ',' + by +
          ' h' + Math.max(0, bw - r) +
          ' a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
          ' v' + (barH - 2 * r) +
          ' a' + r + ',' + r + ' 0 0 1 -' + r + ',' + r +
          ' h-' + Math.max(0, bw - r) + ' z';
        svg += '<path d="' + pathD + '" fill="#2e7553" data-bar-idx="' + i + '" style="cursor:pointer" />';
      }
    });
    svg += '</svg>';

    container.style.position = 'relative';
    container.innerHTML = svg + '<div class="card" data-chart-tip style="display:none;position:fixed;z-index:150;padding:8px 10px;font-size:12px;pointer-events:none"></div>';
    var tip = container.querySelector('[data-chart-tip]');

    container.querySelectorAll('[data-bar-idx]').forEach(function (el) {
      var idx = Number(el.getAttribute('data-bar-idx'));
      var item = data[idx];
      el.addEventListener('mouseenter', function () {
        var bg = container.querySelector('rect[data-bar-idx="' + idx + '"]');
        if (bg) bg.setAttribute('fill', '#f3efe5');
        tip.innerHTML = '<strong>' + esc(item.name) + '</strong><div>Paid till date: <strong class="tnum">' + esc(C.formatINR(item.paidPaise)) + '</strong></div>';
        tip.style.display = 'block';
      });
      el.addEventListener('mousemove', function (ev) {
        tip.style.left = (ev.clientX + 14) + 'px';
        tip.style.top = (ev.clientY - 24) + 'px';
      });
      el.addEventListener('mouseleave', function () {
        var bg = container.querySelector('rect[data-bar-idx="' + idx + '"]');
        if (bg) bg.setAttribute('fill', 'transparent');
        tip.style.display = 'none';
      });
      el.addEventListener('click', function () {
        if (onBarClick) onBarClick(item);
      });
    });
  }

  global.SuhaganUI = {
    toast: toast,
    metalBadge: metalBadge,
    pageHeaderHtml: pageHeaderHtml,
    kpiHtml: kpiHtml,
    noticeHtml: noticeHtml,
    summaryRowHtml: summaryRowHtml,
    emptyHtml: emptyHtml,
    fieldHtml: fieldHtml,
    openModal: openModal,
    openConfirmDialog: openConfirmDialog,
    mountDataTable: mountDataTable,
    renderLedgerTableHtml: renderLedgerTableHtml,
    bindLedgerRowClicks: bindLedgerRowClicks,
    ledgerExportSpec: ledgerExportSpec,
    settlementViewHtml: settlementViewHtml,
    openGRDetailModal: openGRDetailModal,
    openSettlementDetailModal: openSettlementDetailModal,
    openDepositDetailModal: openDepositDetailModal,
    openAddTunchDialog: openAddTunchDialog,
    renderPaidBarChart: renderPaidBarChart,
  };
})(window);
