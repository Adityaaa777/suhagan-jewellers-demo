/**
 * V3 Pages (Part 1): Dashboard, Creditors, Creditor Detail, Goods Received, New Entry.
 * Exact 1:1 port of v3/client/pages/{Dashboard,Creditors,CreditorDetail,GoodsReceived,GoodsReceivedNew}.tsx.
 */
(function (global) {
  'use strict';

  var C = global.SuhaganCalc;
  var S = global.SuhaganStore;
  var E = global.SuhaganExport;
  var UI = global.SuhaganUI;
  var icon = global.SuhaganIcon;
  var esc = C.escapeHtml;

  var CHART_COLORS = { gold: '#b08d3c', silver: '#8a949f' };

  /* ==================== DASHBOARD ==================== */
  function renderDashboard(root, ctx) {
    if (S.isEmpty()) {
      root.innerHTML =
        UI.pageHeaderHtml({
          title: 'Welcome to Suhagan Jewellers',
          subtitle: 'Your bullion and creditor ledger is ready. Start by registering a supplier.',
        }) +
        '<div class="card">' +
          UI.emptyHtml(
            'No data yet',
            '<p>Register your first creditor, then record goods received and rate cutting settlements.<br />Or load sample data to explore every screen first.</p>' +
              '<div class="row" style="justify-content:center;margin-top:14px">' +
                '<button type="button" class="btn primary" data-dash-reg>' + icon('plus', 16) + ' Register a creditor</button>' +
                '<button type="button" class="btn" data-dash-demo>' + icon('database', 16) + ' Load sample data</button>' +
              '</div>',
            'database'
          ) +
        '</div>';

      root.querySelector('[data-dash-reg]').addEventListener('click', function () { ctx.navigate('#/creditors'); });
      root.querySelector('[data-dash-demo]').addEventListener('click', function () {
        UI.openConfirmDialog({
          title: 'Load sample data?',
          confirmLabel: 'Load sample data',
          body: 'Five sample creditors with gold & silver entries, settlements at different rates, metal adjustments and a reversal will be added. These are real records (they can be reversed, not deleted) — use this only for evaluation.',
          onConfirm: function (dlg) {
            try {
              S.loadDemo();
              UI.toast('success', 'Sample data loaded');
              dlg.close();
              ctx.rerender();
            } catch (err) {
              UI.toast('error', err.message);
            }
          },
        });
      });
      return;
    }

    var firms = S.creditorsWithBalances();
    var sorted = firms.slice().sort(function (a, b) { return a.businessName.localeCompare(b.businessName); });
    var state = { payableFirm: null, paidFirm: null };

    function firmOptionsHtml(selectedId) {
      return '<option value="">All Firms</option>' + sorted.map(function (c) {
        var label = c.businessName + (c.nickname && c.nickname !== c.businessName ? ' (' + c.nickname + ')' : '');
        return '<option value="' + c.id + '"' + (selectedId === c.id ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');
    }

    function draw() {
      var payScope = state.payableFirm ? firms.filter(function (f) { return f.id === state.payableFirm; }) : firms;
      var payable = payScope.reduce(function (t, f) {
        return {
          goldMg: t.goldMg + f.gold.outstandingMg,
          silverMg: t.silverMg + f.silver.outstandingMg,
          goldKacchaMg: t.goldKacchaMg + (f.gold.pendingKacchaMg || 0),
          silverKacchaMg: t.silverKacchaMg + (f.silver.pendingKacchaMg || 0),
          depositPaise: t.depositPaise + (f.depositBalancePaise || 0),
          goldFirms: t.goldFirms + (f.gold.outstandingMg > 0 ? 1 : 0),
          silverFirms: t.silverFirms + (f.silver.outstandingMg > 0 ? 1 : 0),
        };
      }, { goldMg: 0, silverMg: 0, goldKacchaMg: 0, silverKacchaMg: 0, depositPaise: 0, goldFirms: 0, silverFirms: 0 });

      var paidTotal = (state.paidFirm ? firms.filter(function (f) { return f.id === state.paidFirm; }) : firms)
        .reduce(function (s, f) { return s + f.totalPaidPaise; }, 0);
      var paidByFirm = firms.map(function (f) {
        return { id: f.id, name: f.businessName, nickname: f.nickname, city: f.city, paidPaise: f.totalPaidPaise };
      }).sort(function (a, b) { return b.paidPaise - a.paidPaise; });
      var grandPaid = paidByFirm.reduce(function (s, f) { return s + f.paidPaise; }, 0);

      var payableName = state.payableFirm ? (sorted.find(function (f) { return f.id === state.payableFirm; }) || {}).businessName : 'All Firms';
      var paidName = state.paidFirm ? (sorted.find(function (f) { return f.id === state.paidFirm; }) || {}).businessName : 'All Firms';

      root.innerHTML =
        UI.pageHeaderHtml({
          title: 'Dashboard',
          subtitle: 'Payable metal and payments made, as of today.',
          actions:
            '<button type="button" class="btn" data-go="#/goods-received/new">' + icon('packagePlus', 15) + ' Receive goods</button>' +
            '<button type="button" class="btn gold" data-go="#/rate-cutting">' + icon('scissors', 15) + ' Rate cutting</button>',
        }) +
        '<section class="card mb">' +
          '<div class="card-head">' +
            '<div><h3>Total payable</h3><div class="sub">Outstanding fine weight · ' + esc(payableName) + '</div></div>' +
            '<div class="row"><div class="field"><label>Firm</label><select class="select" data-dash-payable-firm style="min-width:220px">' + firmOptionsHtml(state.payableFirm) + '</select></div></div>' +
          '</div>' +
          '<div class="card-body">' +
            '<div class="grid g2">' +
              UI.kpiHtml({
                accent: 'gold',
                label: '<span class="dot" style="background:' + CHART_COLORS.gold + '"></span> Total payable gold · fine',
                value: esc(C.formatGrams(payable.goldMg)),
                sub: esc(state.payableFirm ? payableName : payable.goldFirms + ' firm' + (payable.goldFirms === 1 ? '' : 's')) +
                  (payable.goldKacchaMg > 0 ? '<div class="kaccha-line">+ ' + esc(C.formatGrams(payable.goldKacchaMg)) + ' kaccha · tunch pending</div>' : ''),
              }) +
              UI.kpiHtml({
                accent: 'silver',
                label: '<span class="dot" style="background:' + CHART_COLORS.silver + '"></span> Total payable silver · fine',
                value: esc(C.formatGrams(payable.silverMg)),
                sub: esc(state.payableFirm ? payableName : payable.silverFirms + ' firm' + (payable.silverFirms === 1 ? '' : 's')) +
                  (payable.silverKacchaMg > 0 ? '<div class="kaccha-line">+ ' + esc(C.formatGrams(payable.silverKacchaMg)) + ' kaccha · tunch pending</div>' : ''),
              }) +
            '</div>' +
            (payable.depositPaise > 0
              ? '<div class="row wrap mt" style="justify-content:space-between;padding:0 4px"><span class="muted">Cash deposit given · rate not cut yet</span>' +
                '<strong class="c-paid tnum" style="font-size:18px">' + esc(C.formatINR(payable.depositPaise)) + '</strong></div>'
              : '') +
          '</div>' +
        '</section>' +

        '<section class="card mb">' +
          '<div class="card-head">' +
            '<div><h3>Total amount paid till date</h3><div class="sub">Money paid, including cash deposits · ' + esc(paidName) + '</div></div>' +
            '<div class="row"><div class="field"><label>Firm</label><select class="select" data-dash-paid-firm style="min-width:220px">' + firmOptionsHtml(state.paidFirm) + '</select></div></div>' +
          '</div>' +
          '<div class="card-body">' +
            UI.kpiHtml({
              accent: 'paid',
              label: 'Total amount paid till date',
              value: esc(C.formatINR(paidTotal)),
              valueClass: 'c-paid',
              sub: esc(paidName),
            }) +
          '</div>' +
        '</section>' +

        '<section class="card">' +
          '<div class="card-head"><div><h3>Total amount paid till date · firm wise</h3><div class="sub">Monetary payments per firm</div></div></div>' +
          '<div class="card-body flush">' +
            (paidByFirm.length === 0
              ? UI.emptyHtml('No firms yet')
              : (grandPaid > 0 ? '<div class="chart-box" data-dash-chart style="padding:12px 16px 0;height:auto"></div>' : '') +
                '<div class="table-wrap"><table class="table">' +
                  '<thead><tr><th>Firm</th><th>City</th><th class="num">Amount paid till date</th><th class="num">Share</th></tr></thead>' +
                  '<tbody>' +
                    paidByFirm.map(function (f) {
                      return '<tr>' +
                        '<td><a href="#/creditors/' + f.id + '">' + esc(f.name) + '</a>' +
                          (f.nickname && f.nickname !== f.name ? '<span class="small muted"> · ' + esc(f.nickname) + '</span>' : '') + '</td>' +
                        '<td>' + esc(f.city) + '</td>' +
                        '<td class="num c-paid">' + esc(C.formatINR(f.paidPaise)) + '</td>' +
                        '<td class="num">' + (grandPaid ? ((f.paidPaise / grandPaid) * 100).toFixed(1) + '%' : '—') + '</td>' +
                        '</tr>';
                    }).join('') +
                  '</tbody>' +
                  '<tfoot><tr><td colspan="2"><strong>All Firms</strong></td><td class="num c-paid"><strong>' + esc(C.formatINR(grandPaid)) + '</strong></td><td class="num"><strong>' + (grandPaid ? '100%' : '—') + '</strong></td></tr></tfoot>' +
                '</table></div>') +
          '</div>' +
        '</section>';

      root.querySelectorAll('[data-go]').forEach(function (b) {
        b.addEventListener('click', function () { ctx.navigate(b.getAttribute('data-go')); });
      });
      root.querySelector('[data-dash-payable-firm]').addEventListener('change', function (e) {
        state.payableFirm = e.target.value ? Number(e.target.value) : null;
        draw();
      });
      root.querySelector('[data-dash-paid-firm]').addEventListener('change', function (e) {
        state.paidFirm = e.target.value ? Number(e.target.value) : null;
        draw();
      });

      var chartEl = root.querySelector('[data-dash-chart]');
      if (chartEl && grandPaid > 0) {
        var drawChart = function () {
          UI.renderPaidBarChart(chartEl, paidByFirm, function (item) { ctx.navigate('#/creditors/' + item.id); });
        };
        drawChart();
        ctx.onResize(drawChart);
      }
    }

    draw();
  }

  /* ==================== CREDITORS & FORM MODAL ==================== */
  function openCreditorFormModal(creditor, onSaved) {
    var f = {
      businessName: creditor ? (creditor.businessName || '') : '',
      nickname: creditor ? (creditor.nickname || '') : '',
      city: creditor ? (creditor.city || '') : '',
      contactPerson: creditor ? (creditor.contactPerson || '') : '',
      mobile: creditor ? (creditor.mobile || '') : '',
      gstNumber: creditor ? (creditor.gstNumber || '') : '',
      address: creditor ? (creditor.address || '') : '',
      notes: creditor ? (creditor.notes || '') : '',
      isActive: creditor ? creditor.isActive : true,
    };
    var errors = {};

    var m = UI.openModal({
      title: creditor ? 'Edit ' + esc(creditor.nickname) : 'Register creditor',
      body: '<form id="creditor-form" class="form-grid" novalidate></form>',
      footer:
        '<button type="button" class="btn" data-cr-cancel>Cancel</button>' +
        '<button type="submit" class="btn primary" form="creditor-form">' + (creditor ? 'Save changes' : 'Register creditor') + '</button>',
    });

    var form = m.overlay.querySelector('#creditor-form');
    m.overlay.querySelector('[data-cr-cancel]').addEventListener('click', function () { m.close(); });

    function renderFields() {
      form.innerHTML =
        UI.fieldHtml({
          label: 'Business name', required: true, error: errors.businessName, className: 'full',
          control: '<input class="input ' + (errors.businessName ? 'invalid' : '') + '" name="businessName" value="' + esc(f.businessName) + '" maxlength="120" />',
        }) +
        UI.fieldHtml({
          label: 'Nickname', required: true, error: errors.nickname, hint: 'Short name shown in lists. Must be unique.',
          control: '<input class="input ' + (errors.nickname ? 'invalid' : '') + '" name="nickname" value="' + esc(f.nickname) + '" maxlength="40" />',
        }) +
        UI.fieldHtml({
          label: 'City', required: true, error: errors.city,
          control: '<input class="input ' + (errors.city ? 'invalid' : '') + '" name="city" value="' + esc(f.city) + '" maxlength="60" />',
        }) +
        UI.fieldHtml({ label: 'Contact person', control: '<input class="input" name="contactPerson" value="' + esc(f.contactPerson) + '" maxlength="80" />' }) +
        UI.fieldHtml({
          label: 'Mobile number', error: errors.mobile,
          control: '<input class="input ' + (errors.mobile ? 'invalid' : '') + '" name="mobile" inputmode="tel" value="' + esc(f.mobile) + '" maxlength="20" />',
        }) +
        UI.fieldHtml({
          label: 'GST number', error: errors.gstNumber, className: 'full',
          control: '<input class="input ' + (errors.gstNumber ? 'invalid' : '') + '" name="gstNumber" value="' + esc(f.gstNumber) + '" maxlength="15" style="text-transform:uppercase" />',
        }) +
        UI.fieldHtml({
          label: 'Address', className: 'full',
          control: '<textarea class="textarea" name="address" rows="2" maxlength="300">' + esc(f.address) + '</textarea>',
        }) +
        UI.fieldHtml({
          label: 'Notes', className: 'full',
          control: '<textarea class="textarea" name="notes" rows="2" maxlength="1000">' + esc(f.notes) + '</textarea>',
        }) +
        (creditor
          ? '<label class="checkbox full"><input type="checkbox" name="isActive"' + (f.isActive ? ' checked' : '') + ' /> Active (inactive creditors cannot receive new transactions)</label>'
          : '');
    }

    renderFields();
    setTimeout(function () {
      var bn = form.querySelector('[name="businessName"]');
      if (bn) bn.focus();
    }, 20);

    function syncInputs() {
      ['businessName', 'nickname', 'city', 'contactPerson', 'mobile', 'gstNumber', 'address', 'notes'].forEach(function (k) {
        var el = form.querySelector('[name="' + k + '"]');
        if (el) f[k] = el.value;
      });
      var actEl = form.querySelector('[name="isActive"]');
      if (actEl) f.isActive = actEl.checked;
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      syncInputs();
      errors = {};
      if (!f.businessName.trim()) errors.businessName = 'Business name is required';
      if (!f.nickname.trim()) errors.nickname = 'Nickname is required';
      if (!f.city.trim()) errors.city = 'City is required';
      if (Object.keys(errors).length) {
        renderFields();
        return;
      }
      try {
        var saved = creditor ? S.updateCreditor(creditor.id, f) : S.createCreditor(f);
        UI.toast('success', creditor ? saved.nickname + ' updated' : saved.nickname + ' added as ' + saved.code);
        m.close();
        if (onSaved) onSaved(saved);
      } catch (err) {
        if (err.fields) { errors = err.fields; renderFields(); }
        UI.toast('error', err.message);
      }
    });
  }

  function renderCreditors(root, ctx) {
    var city = '';
    var onlyOutstanding = false;
    var dt = null;

    function getRows() {
      return S.creditorsWithBalances().filter(function (c) {
        return (!city || c.city === city) && (!onlyOutstanding || c.gold.outstandingMg > 0 || c.silver.outstandingMg > 0 || c.gold.pendingKacchaMg > 0 || c.silver.pendingKacchaMg > 0);
      });
    }

    function toolbarHtml(allData) {
      var cities = [];
      var seen = {};
      allData.forEach(function (c) { if (!seen[c.city]) { seen[c.city] = true; cities.push(c.city); } });
      cities.sort();
      return (
        '<select class="select" data-cr-city aria-label="Filter by city">' +
          '<option value="">All cities</option>' +
          cities.map(function (c) { return '<option value="' + esc(c) + '"' + (city === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
        '</select>' +
        '<label class="checkbox"><input type="checkbox" data-cr-out' + (onlyOutstanding ? ' checked' : '') + ' /> With outstanding only</label>'
      );
    }

    var all = S.creditorsWithBalances();
    root.innerHTML =
      UI.pageHeaderHtml({
        title: 'Creditors',
        subtitle: 'Suppliers you purchase gold and silver from, with live outstanding balances.',
        actions: '<button type="button" class="btn primary" data-cr-add>' + icon('plus', 16) + ' Register creditor</button>',
      }) +
      '<div class="card" data-cr-table></div>' +
      (all.length > 0
        ? '<p class="hint mt">' + icon('users', 12) + ' Outstanding (book) = outstanding fine weight × each entry\'s own rate at receipt. It never uses today\'s rate.</p>'
        : '');

    function openAdd() {
      openCreditorFormModal(null, function (c) { ctx.navigate('#/creditors/' + c.id); });
    }
    root.querySelector('[data-cr-add]').addEventListener('click', openAdd);

    var tableEl = root.querySelector('[data-cr-table]');
    dt = UI.mountDataTable(tableEl, {
      rows: getRows(),
      rowKey: function (c) { return c.id; },
      onRowClick: function (c) { ctx.navigate('#/creditors/' + c.id); },
      rowClassName: function (c) { return c.isActive ? '' : 'is-void'; },
      search: function (c) { return [c.businessName, c.nickname, c.city, c.code, c.contactPerson || '', c.mobile || ''].join(' '); },
      searchPlaceholder: 'Search by business name, nickname or city',
      initialSort: { key: 'nickname', dir: 'asc' },
      emptyTitle: 'No creditors yet',
      emptyBody: '<button type="button" class="btn primary mt" data-cr-empty-add>' + icon('plus', 16) + ' Register your first creditor</button>',
      toolbarHtml: toolbarHtml(all),
      columns: [
        { key: 'code', header: 'ID', render: function (c) { return '<span class="mono">' + esc(c.code) + '</span>'; }, sort: function (c) { return c.code; }, className: 'tight' },
        {
          key: 'nickname', header: 'Creditor', sort: function (c) { return c.nickname.toLowerCase(); },
          render: function (c) {
            return '<div><div style="font-weight:600">' + esc(c.nickname) + (!c.isActive ? ' <span class="badge">Inactive</span>' : '') + '</div>' +
              '<div class="small muted">' + esc(c.businessName) + (c.mobile ? ' · ' + esc(c.mobile) : '') + '</div></div>';
          },
        },
        { key: 'city', header: 'City', render: function (c) { return esc(c.city); }, sort: function (c) { return c.city; } },
        { key: 'received', header: 'Received value', num: true, render: function (c) { return '<span class="c-received">' + esc(C.formatINR(c.totalReceivedValuePaise)) + '</span>'; }, sort: function (c) { return c.totalReceivedValuePaise; } },
        { key: 'paid', header: 'Paid', num: true, render: function (c) { return '<span class="c-paid">' + esc(C.formatINR(c.totalPaidPaise)) + '</span>'; }, sort: function (c) { return c.totalPaidPaise; } },
        { key: 'gold', header: 'Gold due (fine)', num: true, render: function (c) { return dueHtml(c.gold); }, sort: function (c) { return c.gold.outstandingMg; } },
        { key: 'silver', header: 'Silver due (fine)', num: true, render: function (c) { return dueHtml(c.silver); }, sort: function (c) { return c.silver.outstandingMg; } },
        {
          key: 'book', header: 'Outstanding (book)', num: true,
          sort: function (c) { return c.gold.bookValuePaise + c.silver.bookValuePaise; },
          render: function (c) {
            var unv = [c.gold.unvaluedMg && (C.formatGrams(c.gold.unvaluedMg) + ' Au'), c.silver.unvaluedMg && (C.formatGrams(c.silver.unvaluedMg) + ' Ag')].filter(Boolean).join(', ');
            return '<strong class="c-outstanding">' + esc(C.formatINR(c.gold.bookValuePaise + c.silver.bookValuePaise)) + '</strong>' +
              (unv ? '<div class="small muted" title="Entries recorded without a rate cannot be valued in ₹">+ ' + esc(unv) + ' unvalued</div>' : '');
          },
        },
        { key: 'last', header: 'Last activity', render: function (c) { return '<span class="small muted">' + esc(C.fmtDate(c.lastActivityAt)) + '</span>'; }, sort: function (c) { return c.lastActivityAt || ''; } },
      ],
      onAfterRender: function (el) {
        var cSel = el.querySelector('[data-cr-city]');
        if (cSel) cSel.addEventListener('change', function (e) { city = e.target.value; dt.updateRows(getRows(), toolbarHtml(S.creditorsWithBalances())); });
        var oChk = el.querySelector('[data-cr-out]');
        if (oChk) oChk.addEventListener('change', function (e) { onlyOutstanding = e.target.checked; dt.updateRows(getRows(), toolbarHtml(S.creditorsWithBalances())); });
        var empBtn = el.querySelector('[data-cr-empty-add]');
        if (empBtn) empBtn.addEventListener('click', openAdd);
      },
    });
  }

  /** Fine due, with tunch-pending kaccha underneath when there is any. */
  function dueHtml(b) {
    if (!b.outstandingMg && !b.pendingKacchaMg) return '<span class="muted">—</span>';
    return '<div>' + (b.outstandingMg ? esc(C.formatGrams(b.outstandingMg)) : '<span class="muted">—</span>') +
      (b.pendingKacchaMg > 0 ? '<div class="small" style="color:#9a6500">+ ' + esc(C.formatGrams(b.pendingKacchaMg)) + ' kaccha</div>' : '') + '</div>';
  }

  /** Firm page "Payable" box: fine, kaccha (tunch pending) and cash deposit – few lines, big numbers. */
  function payableBoxHtml(c) {
    var rows = '';
    ['gold', 'silver'].forEach(function (m) {
      var b = c[m];
      if (m === 'silver' && !b.outstandingMg && !b.pendingKacchaMg) return;
      var dot = '<span class="dot" style="background:' + (m === 'gold' ? '#b08d3c' : '#8a949f') + '"></span>';
      rows += '<div class="payable-row"><span class="payable-k">' + dot + ' Fine ' + m + '</span>' +
        '<span class="payable-v c-outstanding">' + esc(C.formatGrams(b.outstandingMg)) +
        (b.bookValuePaise > 0 ? '<span class="small muted">' + esc(C.formatINR(b.bookValuePaise)) + ' at receipt rates</span>' : '') + '</span></div>';
      if (b.pendingKacchaMg > 0) {
        rows += '<div class="payable-row"><span class="payable-k">' + dot + ' Kaccha ' + m +
          ' <span class="badge pending">tunch pending · ' + b.pendingCount + ' ' + (b.pendingCount === 1 ? 'entry' : 'entries') + '</span></span>' +
          '<span class="payable-v">' + esc(C.formatGrams(b.pendingKacchaMg)) + '</span></div>';
      }
    });
    rows += '<div class="payable-row"><span class="payable-k">Cash deposit <span class="small muted">paid, rate not cut yet</span></span>' +
      '<span class="payable-v c-paid">' + esc(C.formatINR(c.depositBalancePaise || 0)) + '</span></div>';
    return '<section class="card mb"><div class="card-head"><div><h3>Payable</h3><div class="sub">What you owe this firm today</div></div></div>' +
      '<div class="payable-list">' + rows + '</div></section>';
  }

  /* ==================== CREDITOR DETAIL ==================== */
  function renderCreditorDetail(root, ctx, id) {
    var tab = 'ledger';

    function draw() {
      var c;
      try { c = S.getCreditorWithBalances(id); } catch (_e) { c = null; }
      if (!c) {
        root.innerHTML = UI.emptyHtml('Creditor not found', '<a href="#/creditors">Back to creditors</a>');
        return;
      }
      var ledgerData = S.getLedger({ creditorId: id });
      var goodsRows = S.listGR({ creditorId: id });

      root.innerHTML =
        UI.pageHeaderHtml({
          crumbs: '<a href="#/creditors">Creditors</a> / ' + esc(c.code),
          title: esc(c.nickname) + (!c.isActive ? ' <span class="badge">Inactive</span>' : ''),
          subtitle: esc(c.businessName + ' · ' + c.city),
          actions:
            '<button type="button" class="btn" data-cd-edit>' + icon('pencil', 15) + ' Edit</button>' +
            '<button type="button" class="btn" data-go="#/ledger?creditor=' + c.id + '">' + icon('bookOpen', 15) + ' Full ledger</button>' +
            '<button type="button" class="btn" data-go="#/goods-received/new?creditor=' + c.id + '" ' + (!c.isActive ? 'disabled' : '') + '>' + icon('packagePlus', 15) + ' Receive goods</button>' +
            '<button type="button" class="btn" data-go="#/rate-cutting?creditor=' + c.id + '&deposit=1" ' + (!c.isActive ? 'disabled' : '') + '>' + icon('plus', 15) + ' Give cash</button>' +
            '<button type="button" class="btn gold" data-go="#/rate-cutting?creditor=' + c.id + '" ' + (!c.isActive ? 'disabled' : '') + '>' + icon('scissors', 15) + ' Rate cutting</button>',
        }) +
        payableBoxHtml(c) +
        '<div class="card mb" style="padding:12px 18px">' +
          '<div class="row wrap" style="justify-content:space-between"><span class="muted">Total received value (' + c.entryCount + ' active ' + (c.entryCount === 1 ? 'entry' : 'entries') + ')</span><span class="big-figure c-received" style="font-size:20px">' + esc(C.formatINR(c.totalReceivedValuePaise)) + '</span></div>' +
          '<div class="row wrap" style="justify-content:space-between;margin-top:6px"><span class="muted">Total amount paid till date (incl. cash deposits)</span><span class="big-figure c-paid" style="font-size:20px">' + esc(C.formatINR(c.totalPaidPaise)) + '</span></div>' +
        '</div>' +
        '<div class="tabs">' +
          '<button type="button" class="tab ' + (tab === 'ledger' ? 'on' : '') + '" data-cd-tab="ledger">Transaction history</button>' +
          '<button type="button" class="tab ' + (tab === 'entries' ? 'on' : '') + '" data-cd-tab="entries">Goods received (' + goodsRows.length + ')</button>' +
          '<button type="button" class="tab ' + (tab === 'profile' ? 'on' : '') + '" data-cd-tab="profile">Profile</button>' +
        '</div>' +
        '<div data-cd-panel></div>';

      root.querySelectorAll('[data-go]').forEach(function (b) {
        b.addEventListener('click', function () { ctx.navigate(b.getAttribute('data-go')); });
      });
      root.querySelector('[data-cd-edit]').addEventListener('click', function () {
        openCreditorFormModal(c, function () { draw(); });
      });
      root.querySelectorAll('[data-cd-tab]').forEach(function (b) {
        b.addEventListener('click', function () {
          tab = b.getAttribute('data-cd-tab');
          draw();
        });
      });

      var panel = root.querySelector('[data-cd-panel]');
      if (tab === 'ledger') {
        panel.className = 'card';
        panel.innerHTML = UI.renderLedgerTableHtml(ledgerData, false);
        UI.bindLedgerRowClicks(panel, draw);
      } else if (tab === 'entries') {
        panel.className = 'card';
        mountGRTable(panel, goodsRows, { hideCreditor: true, onChanged: draw });
      } else {
        panel.className = '';
        panel.innerHTML =
          '<section class="card"><div class="card-head"><div><h3>Profile</h3></div></div><div class="card-body"><dl class="dl">' +
            '<dt>Creditor ID</dt><dd class="mono">' + esc(c.code) + '</dd>' +
            '<dt>Business name</dt><dd>' + esc(c.businessName) + '</dd>' +
            '<dt>Nickname</dt><dd>' + esc(c.nickname) + '</dd>' +
            '<dt>City</dt><dd>' + esc(c.city) + '</dd>' +
            '<dt>Contact person</dt><dd>' + esc(c.contactPerson || '—') + '</dd>' +
            '<dt>Mobile</dt><dd>' + esc(c.mobile || '—') + '</dd>' +
            '<dt>GST number</dt><dd>' + esc(c.gstNumber || '—') + '</dd>' +
            '<dt>Address</dt><dd style="white-space:pre-wrap">' + esc(c.address || '—') + '</dd>' +
            '<dt>Notes</dt><dd style="white-space:pre-wrap">' + esc(c.notes || '—') + '</dd>' +
          '</dl></div></section>';
      }
    }

    draw();
  }

  /* ==================== GOODS RECEIVED TABLE & PAGE ==================== */
  function mountGRTable(container, rows, opts) {
    opts = opts || {};
    var cols = [
      { key: 'code', header: 'Entry', render: function (r) { return '<span class="mono"><span class="' + (r.status === 'VOID' ? 'strike' : '') + '">' + esc(r.code) + '</span></span>'; }, sort: function (r) { return r.code; } },
      { key: 'date', header: 'Received', render: function (r) { return '<span class="nowrap">' + esc(C.fmtDateTime(r.txnAt)) + '</span>'; }, sort: function (r) { return r.txnAt + r.code; } },
    ];
    if (!opts.hideCreditor) {
      cols.push({ key: 'creditor', header: 'Creditor', render: function (r) { return esc(r.creditorNickname); }, sort: function (r) { return r.creditorNickname.toLowerCase(); } });
    }
    cols.push(
      {
        key: 'metal', header: 'Metal', sort: function (r) { return r.metal; },
        render: function (r) {
          return '<span class="row" style="gap:4px">' + UI.metalBadge(r.metal) +
            (r.entryKind === 'OPENING' ? '<span class="badge info" title="Opening balance">OB</span>' : '') +
            (r.status === 'VOID' ? '<span class="badge void">Void</span>' : '') + '</span>';
        },
      },
      { key: 'kaccha', header: 'Kaccha', num: true, render: function (r) { return esc(C.formatGrams(r.kacchaMg)); }, sort: function (r) { return r.kacchaMg; } },
      {
        key: 'purity', header: 'Purity', num: true, sort: function (r) { return r.purityE4 !== null ? r.purityE4 : -1; },
        render: function (r) {
          return (r.purityE4 !== null ? esc(C.formatPurity(r.purityE4)) : '<span class="badge pending">Tunch pending</span>') +
            (r.karat ? '<div class="small muted">' + esc(r.karat) + ' KT</div>' : '');
        },
      },
      {
        key: 'fine', header: 'Fine', num: true, sort: function (r) { return r.fineMg !== null ? r.fineMg : -1; },
        render: function (r) { return r.fineMg !== null ? '<strong class="c-received">' + esc(C.formatGrams(r.fineMg)) + '</strong>' : '<span class="muted">—</span>'; },
      },
      { key: 'rate', header: 'Rate', num: true, render: function (r) { return r.ratePaise ? esc(C.formatRate(r.ratePaise)) : '<span class="muted">—</span>'; }, sort: function (r) { return r.ratePaise || 0; } },
      { key: 'value', header: 'Value', num: true, render: function (r) { return r.valuePaise !== null ? esc(C.formatINR(r.valuePaise)) : '<span class="muted">—</span>'; }, sort: function (r) { return r.valuePaise || 0; } },
      { key: 'settled', header: 'Settled', num: true, render: function (r) { return '<span class="c-paid">' + esc(C.formatGrams(r.settledMg)) + '</span>'; }, sort: function (r) { return r.settledMg; } },
      {
        key: 'outstanding', header: 'Outstanding fine', num: true, sort: function (r) { return r.outstandingMg; },
        render: function (r) {
          if (r.status === 'VOID') return '<span class="muted">—</span>';
          if (r.tunchPending) return '<div><strong class="c-outstanding">' + esc(C.formatGrams(r.kacchaMg)) + '</strong><div class="small muted">kaccha</div></div>';
          if (r.outstandingMg === 0) return '<span class="badge paid">Settled</span>';
          return '<div><strong class="c-outstanding">' + esc(C.formatGrams(r.outstandingMg)) + '</strong>' +
            '<div class="progress" style="margin-top:4px;width:90px;margin-left:auto"><span style="width:' + ((r.settledMg / r.fineMg) * 100) + '%"></span></div></div>';
        },
      }
    );

    return UI.mountDataTable(container, {
      rows: rows,
      rowKey: function (r) { return r.id; },
      onRowClick: function (r) { UI.openGRDetailModal(r.id, opts.onChanged); },
      rowClassName: function (r) { return r.status === 'VOID' ? 'is-void' : ''; },
      search: function (r) { return [r.code, r.creditorNickname, r.creditorName, r.remarks || '', r.karat || ''].join(' '); },
      searchPlaceholder: 'Search entry ID, creditor, remarks',
      initialSort: { key: 'date', dir: 'desc' },
      toolbarHtml: opts.toolbarHtml,
      emptyTitle: 'No goods received entries',
      columns: cols,
      footer: function (vis) {
        var act = vis.filter(function (r) { return r.status === 'ACTIVE'; });
        var sum = function (fn) { return act.reduce(function (s, r) { return s + fn(r); }, 0); };
        var metals = {};
        act.forEach(function (r) { metals[r.metal] = true; });
        var mixed = Object.keys(metals).length > 1;
        return '<tr>' +
          '<td colspan="' + (opts.hideCreditor ? 3 : 4) + '">Total (active entries' + (mixed ? ', mixed metals' : '') + ')</td>' +
          '<td class="num">' + (mixed ? '' : esc(C.formatGrams(sum(function (r) { return r.kacchaMg; })))) + '</td>' +
          '<td></td>' +
          '<td class="num">' + (mixed ? '' : esc(C.formatGrams(sum(function (r) { return r.fineMg || 0; })))) + '</td>' +
          '<td></td>' +
          '<td class="num">' + esc(C.formatINR(sum(function (r) { return r.valuePaise || 0; }))) + '</td>' +
          '<td class="num">' + (mixed ? '' : esc(C.formatGrams(sum(function (r) { return r.settledMg; })))) + '</td>' +
          '<td class="num">' + (mixed ? '' : esc(C.formatGrams(sum(function (r) { return r.outstandingMg; })))) + '</td>' +
          '</tr>';
      },
      onAfterRender: opts.onAfterRender,
    });
  }

  function grExportSpec(rows, title, meta) {
    return {
      filename: title.replace(/[^\w-]+/g, '_'),
      title: title,
      meta: meta,
      rows: rows,
      columns: [
        { header: 'Entry', value: function (r) { return r.code; } },
        { header: 'Date', value: function (r) { return C.fmtDateTime(r.txnAt); }, width: 20 },
        { header: 'Creditor', value: function (r) { return r.creditorNickname; } },
        { header: 'Metal', value: function (r) { return (r.metal === 'GOLD' ? 'Gold' : 'Silver') + (r.entryKind === 'OPENING' ? ' (OB)' : ''); } },
        { header: 'Status', value: function (r) { return r.status; } },
        { header: 'Pieces', value: function (r) { return r.pieces; }, align: 'right' },
        { header: 'Kaccha (g)', value: function (r) { return E.g(r.kacchaMg); }, align: 'right' },
        { header: 'Purity %', value: function (r) { return r.purityE4 !== null ? E.pct(r.purityE4) : 'Tunch pending'; }, align: 'right' },
        { header: 'Karat', value: function (r) { return r.karat; } },
        { header: 'Fine (g)', value: function (r) { return E.g(r.fineMg); }, align: 'right' },
        { header: 'Rate (₹/g)', value: function (r) { return E.rs(r.ratePaise); }, align: 'right' },
        { header: 'Value (₹)', value: function (r) { return E.rs(r.valuePaise); }, align: 'right', width: 16 },
        { header: 'Settled (g)', value: function (r) { return E.g(r.settledMg); }, align: 'right' },
        { header: 'Outstanding (g)', value: function (r) { return E.g(r.outstandingMg); }, align: 'right', width: 16 },
      ],
    };
  }

  function renderGoodsReceived(root, ctx) {
    var f = { creditorId: null, metal: null, status: 'ACTIVE', from: '', to: '', outstandingOnly: false };
    var creditors = S.listCreditors();
    var settings = S.getSettings();
    var dt = null;

    function getRows() {
      return S.listGR({
        creditorId: f.creditorId || undefined,
        metal: f.metal || undefined,
        status: f.status || undefined,
        from: f.from || undefined,
        to: f.to || undefined,
        outstandingOnly: f.outstandingOnly,
      });
    }

    function toolbarHtml() {
      return (
        '<select class="select" data-gr-cr aria-label="Creditor"><option value="">All creditors</option>' +
          creditors.map(function (c) { return '<option value="' + c.id + '"' + (f.creditorId === c.id ? ' selected' : '') + '>' + esc(c.nickname) + '</option>'; }).join('') +
        '</select>' +
        '<select class="select" data-gr-metal aria-label="Metal">' +
          '<option value="">Gold & silver</option>' +
          '<option value="GOLD"' + (f.metal === 'GOLD' ? ' selected' : '') + '>Gold</option>' +
          '<option value="SILVER"' + (f.metal === 'SILVER' ? ' selected' : '') + '>Silver</option>' +
        '</select>' +
        '<select class="select" data-gr-status aria-label="Status">' +
          '<option value="ACTIVE"' + (f.status === 'ACTIVE' ? ' selected' : '') + '>Active</option>' +
          '<option value="VOID"' + (f.status === 'VOID' ? ' selected' : '') + '>Voided</option>' +
          '<option value=""' + (f.status === '' ? ' selected' : '') + '>All statuses</option>' +
        '</select>' +
        '<input type="date" class="input" data-gr-from value="' + esc(f.from) + '" aria-label="From date" />' +
        '<span class="muted">to</span>' +
        '<input type="date" class="input" data-gr-to value="' + esc(f.to) + '" aria-label="To date" />' +
        '<label class="checkbox"><input type="checkbox" data-gr-out' + (f.outstandingOnly ? ' checked' : '') + ' /> Outstanding only</label>'
      );
    }

    root.innerHTML =
      UI.pageHeaderHtml({
        title: 'Goods Received',
        subtitle: 'Gold and silver received from creditors. Kaccha weight is converted to fine weight using the tested purity.',
        actions:
          '<button type="button" class="btn" data-gr-xlsx>' + icon('fileSpreadsheet', 15) + ' Excel</button>' +
          '<button type="button" class="btn" data-gr-pdf>' + icon('fileText', 15) + ' PDF</button>' +
          '<button type="button" class="btn primary" data-gr-new>' + icon('plus', 16) + ' New entry</button>',
      }) +
      '<div class="card" data-gr-card></div>';

    var xlsxBtn = root.querySelector('[data-gr-xlsx]');
    var pdfBtn = root.querySelector('[data-gr-pdf]');
    root.querySelector('[data-gr-new]').addEventListener('click', function () { ctx.navigate('#/goods-received/new'); });

    function refresh() {
      var rows = getRows();
      xlsxBtn.disabled = !rows.length;
      pdfBtn.disabled = !rows.length;
      dt.updateRows(rows, toolbarHtml());
    }

    var doExport = function (kind) {
      var rows = getRows();
      var cr = creditors.find(function (c) { return c.id === f.creditorId; });
      var meta = [
        ['Creditor', cr ? cr.nickname : 'All'],
        ['Metal', f.metal || 'All'],
        ['Period', (f.from || 'start') + ' to ' + (f.to || 'today')],
      ];
      var spec = Object.assign({}, grExportSpec(rows, 'Goods Received Register', meta), { businessName: settings.businessName });
      (kind === 'xlsx' ? E.exportExcel(spec) : E.exportPdf(spec)).catch(function (err) { UI.toast('error', err.message); });
    };
    xlsxBtn.addEventListener('click', function () { doExport('xlsx'); });
    pdfBtn.addEventListener('click', function () { doExport('pdf'); });

    var initRows = getRows();
    xlsxBtn.disabled = !initRows.length;
    pdfBtn.disabled = !initRows.length;

    dt = mountGRTable(root.querySelector('[data-gr-card]'), initRows, {
      toolbarHtml: toolbarHtml(),
      onChanged: refresh,
      onAfterRender: function (el) {
        el.querySelector('[data-gr-cr]').addEventListener('change', function (e) { f.creditorId = e.target.value ? Number(e.target.value) : null; refresh(); });
        el.querySelector('[data-gr-metal]').addEventListener('change', function (e) { f.metal = e.target.value || null; refresh(); });
        el.querySelector('[data-gr-status]').addEventListener('change', function (e) { f.status = e.target.value; refresh(); });
        el.querySelector('[data-gr-from]').addEventListener('change', function (e) { f.from = e.target.value; refresh(); });
        el.querySelector('[data-gr-to]').addEventListener('change', function (e) { f.to = e.target.value; refresh(); });
        el.querySelector('[data-gr-out]').addEventListener('change', function (e) { f.outstandingOnly = e.target.checked; refresh(); });
      },
    });
  }

  /* ==================== NEW GOODS RECEIVED ==================== */
  function renderGoodsReceivedNew(root, ctx) {
    var creditors = S.listCreditors();
    var active = creditors.filter(function (c) { return c.isActive; });
    var settings = S.getSettings();
    var rounding = settings.weightRounding || 'HALF_UP';

    function blank() {
      return {
        creditorId: ctx.params.get('creditor') || '',
        metal: 'GOLD',
        opening: false,
        txnAt: C.localNowInput(),
        pieces: '',
        kacchaWeight: '',
        purity: '',
        karat: '',
        rate: '',
        remarks: '',
      };
    }

    var f = blank();
    var key = C.newIdempotencyKey();
    var touched = false;
    var serverErrors = {};

    root.innerHTML =
      UI.pageHeaderHtml({
        crumbs: '<a href="#/goods-received">Goods Received</a> / New entry',
        title: 'Record goods received',
        subtitle: 'Enter the kaccha (raw) weight and the tunch. Fine weight is calculated automatically. If the tunch is not known yet, leave it empty and add it later.',
      }) +
      '<form class="grid split" id="gr-new-form" novalidate>' +
        '<div class="card">' +
          '<div class="form-section">' +
            '<h3 class="section-title"><span class="section-badge">1</span> Supplier & metal</h3>' +
            '<div class="form-grid">' +
              '<div class="field full">' +
                '<label>Creditor<span class="req">*</span></label>' +
                '<select class="select" name="creditorId" autofocus>' +
                  '<option value="">Select creditor…</option>' +
                  active.map(function (c) { return '<option value="' + c.id + '"' + (String(c.id) === String(f.creditorId) ? ' selected' : '') + '>' + esc(c.nickname + ' — ' + c.businessName + ', ' + c.city) + '</option>'; }).join('') +
                '</select>' +
                '<span class="error-text" data-err="creditorId" style="display:none"></span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Metal<span class="req">*</span></label>' +
                '<div class="segmented lg" role="radiogroup" data-seg-metal>' +
                  '<button type="button" data-val="GOLD" class="on">Gold</button>' +
                  '<button type="button" data-val="SILVER">Silver</button>' +
                '</div>' +
              '</div>' +
              '<div class="field">' +
                '<label>Entry date & time<span class="req">*</span></label>' +
                '<input type="datetime-local" class="input" name="txnAt" value="' + esc(f.txnAt) + '" />' +
                '<span class="error-text" data-err="txnAt" style="display:none"></span>' +
              '</div>' +
              '<label class="checkbox full"><input type="checkbox" name="opening" /> This is an opening balance carried forward (not a new purchase)</label>' +
            '</div>' +
          '</div>' +

          '<div class="form-section">' +
            '<h3 class="section-title"><span class="section-badge">2</span> Weight & purity</h3>' +
            '<div class="form-grid cols3">' +
              '<div class="field">' +
                '<label>Number of pieces</label>' +
                '<input class="input num" inputmode="numeric" name="pieces" placeholder="Optional" />' +
                '<span class="error-text" data-err="pieces" style="display:none"></span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Kaccha weight<span class="req">*</span></label>' +
                '<div class="input-wrap suffix"><input class="input num" inputmode="decimal" autocomplete="off" name="kacchaWeight" placeholder="0.000" /><span class="input-affix">g</span></div>' +
                '<span class="hint" data-kaccha-hint>Grams, up to 3 decimals</span>' +
                '<span class="error-text" data-err="kacchaWeight" style="display:none"></span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Tunch</label>' +
                '<div class="input-wrap suffix"><input class="input num" inputmode="decimal" autocomplete="off" name="purity" placeholder="e.g. 91.67" /><span class="input-affix">%</span></div>' +
                '<span class="hint" data-purity-hint>Not known yet? Leave empty – add it later</span>' +
                '<span class="error-text" data-err="purity" style="display:none"></span>' +
              '</div>' +
              '<div class="field" data-karat-field>' +
                '<label>Karat (declared)</label>' +
                '<select class="select" name="karat"><option value="">Not specified</option>' +
                  settings.karatOptions.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + ' KT</option>'; }).join('') +
                '</select>' +
                '<span class="hint">Reference only – never overrides purity</span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Fine weight</label>' +
                '<div class="input-wrap suffix"><input class="input num" readonly data-fine-out placeholder="Calculated" tabindex="-1" /><span class="input-affix">g</span></div>' +
                '<span class="hint"><span class="formula">kaccha × purity ÷ 100</span></span>' +
              '</div>' +
            '</div>' +
            '<div class="mt" data-karat-warn style="display:none"></div>' +
            '<div class="mt" data-pending-note style="display:none"></div>' +
          '</div>' +

          '<div class="form-section">' +
            '<h3 class="section-title"><span class="section-badge">3</span> Rate & remarks</h3>' +
            '<div class="form-grid">' +
              '<div class="field">' +
                '<label>Rate at receipt</label>' +
                '<div class="input-wrap prefix"><span class="input-affix start">₹</span><input class="input num" inputmode="decimal" autocomplete="off" name="rate" placeholder="Optional" /></div>' +
                '<span class="hint" data-rate-hint>₹ per gram of fine metal. Optional – needed to value this entry.</span>' +
                '<span class="error-text" data-err="rate" style="display:none"></span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Goods value</label>' +
                '<input class="input num" readonly data-value-out placeholder="—" tabindex="-1" />' +
                '<span class="hint"><span class="formula">fine × rate</span></span>' +
              '</div>' +
              '<div class="field full">' +
                '<label>Remarks</label>' +
                '<textarea class="textarea" name="remarks" rows="2" maxlength="1000" placeholder="Optional notes (lot, tunch report no., etc.)"></textarea>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="form-section row" style="justify-content:flex-end;background:var(--surface-2);border-radius:0 0 10px 10px">' +
            '<button type="button" class="btn" data-gr-cancel>Cancel</button>' +
            '<button type="submit" class="btn primary">Review & save</button>' +
          '</div>' +
        '</div>' +

        '<section class="card sticky">' +
          '<div class="card-head"><div><h3><span class="row" style="gap:8px">' + icon('calculator', 16) + ' Live calculation</span></h3></div></div>' +
          '<div class="card-body">' +
            '<div class="summary" data-gr-live></div>' +
            '<p class="hint" style="margin-top:12px">Fine weight is rounded ' + (rounding === 'DOWN' ? 'down' : 'half-up') +
              ' to the milligram (change in Settings). All later settlements use fine weight; the kaccha weight is kept unchanged as the original record.</p>' +
          '</div>' +
        '</section>' +
      '</form>';

    var form = root.querySelector('#gr-new-form');

    function compute() {
      var kaccha = C.parseWeight(f.kacchaWeight, 'Kaccha weight');
      // Tunch may be left empty when it is not known yet; it can be added to the entry later.
      var pending = f.purity.trim() === '';
      var purity = C.parsePurity(f.purity, 'Tunch');
      var rate = f.rate.trim() ? C.parseMoney(f.rate, 'Rate') : null;
      var fine = kaccha.ok && purity.ok ? C.fineFromKaccha(kaccha.value, purity.value, rounding) : null;
      var value = fine !== null && rate && rate.ok ? C.valueOf(fine, rate.value) : null;

      var e = {};
      if (!f.creditorId) e.creditorId = 'Select a creditor';
      if (!f.txnAt) e.txnAt = 'Enter date and time';
      if (f.pieces && !/^\d+$/.test(f.pieces.trim())) e.pieces = 'Whole number';
      if (!kaccha.ok) e.kacchaWeight = kaccha.error;
      if (!pending && !purity.ok) e.purity = purity.error;
      if (rate && !rate.ok) e.rate = rate.error;
      if (fine === 0) e.kacchaWeight = 'Fine weight rounds to zero';
      Object.assign(e, serverErrors);

      return { kaccha: kaccha, purity: purity, pending: pending, rate: rate, fine: fine, value: value, errors: e };
    }

    function updateComputedUI() {
      var c = compute();
      var creditor = creditors.find(function (x) { return String(x.id) === String(f.creditorId); });

      form.querySelector('[data-karat-field]').style.display = f.metal === 'GOLD' ? '' : 'none';
      form.querySelector('[data-fine-out]').value = c.fine !== null ? (c.fine / 1000).toFixed(3) : '';
      form.querySelector('[data-fine-out]').placeholder = c.pending ? 'Tunch pending' : 'Calculated';
      var pNote = form.querySelector('[data-pending-note]');
      if (c.pending && c.kaccha.ok) {
        pNote.style.display = '';
        pNote.innerHTML = UI.noticeHtml('info', 'Saving without tunch: ' + esc(C.formatGrams(c.kaccha.value)) +
          ' will show as <strong>kaccha payable</strong>. Add the tunch to this entry later and it becomes fine weight. Rate cannot be cut on it until then.');
      } else {
        pNote.style.display = 'none';
      }
      form.querySelector('[data-value-out]').value = c.value !== null ? C.formatINR(c.value) : '';

      var kHint = form.querySelector('[data-kaccha-hint]');
      var kErr = touched && c.errors.kacchaWeight;
      kHint.style.display = kErr ? 'none' : '';
      kHint.textContent = c.kaccha.ok
        ? '= ' + (c.kaccha.value / 1000000).toFixed(6).replace(/0+$/, '').replace(/\.$/, '') + ' kg'
        : 'Grams, up to 3 decimals';

      var pHint = form.querySelector('[data-purity-hint]');
      pHint.style.display = (touched && c.errors.purity) ? 'none' : '';
      var rHint = form.querySelector('[data-rate-hint]');
      rHint.style.display = (touched && c.errors.rate) ? 'none' : '';

      ['creditorId', 'txnAt', 'pieces', 'kacchaWeight', 'purity', 'rate'].forEach(function (field) {
        var msg = touched ? c.errors[field] : null;
        var errEl = form.querySelector('[data-err="' + field + '"]');
        var inpEl = form.querySelector('[name="' + field + '"]');
        if (errEl) {
          errEl.textContent = msg || '';
          errEl.style.display = msg ? '' : 'none';
        }
        if (inpEl) inpEl.classList.toggle('invalid', !!msg);
      });

      var karatNominal = f.metal === 'GOLD' && f.karat ? C.KARAT_NOMINAL_E4[f.karat] : undefined;
      var karatGap = karatNominal && c.purity.ok ? Math.abs(karatNominal - c.purity.value) : 0;
      var warnEl = form.querySelector('[data-karat-warn]');
      if (karatGap > 20000) {
        warnEl.style.display = '';
        warnEl.innerHTML = UI.noticeHtml(
          'warn',
          'Declared ' + esc(f.karat) + ' KT is nominally ' + esc(C.formatPurity(karatNominal)) +
            ', but the tested purity entered is ' + esc(C.formatPurity(c.purity.ok ? c.purity.value : 0)) +
            '. The fine weight will be calculated from the tested purity (' + esc(C.formatPurity(c.purity.ok ? c.purity.value : 0)) + ').'
        );
      } else {
        warnEl.style.display = 'none';
      }

      form.querySelector('[data-gr-live]').innerHTML =
        UI.summaryRowHtml('Creditor', esc(creditor ? creditor.nickname : '—')) +
        UI.summaryRowHtml('Metal', UI.metalBadge(f.metal)) +
        UI.summaryRowHtml('Kaccha weight', c.kaccha.ok ? esc(C.formatGrams(c.kaccha.value)) : '—') +
        UI.summaryRowHtml('× Tunch', c.purity.ok ? esc(C.formatPurity(c.purity.value)) : c.pending ? 'Pending' : '—') +
        UI.summaryRowHtml('= Fine weight', c.fine !== null ? esc(C.formatGrams(c.fine)) : c.pending ? 'After tunch' : '—', { vClass: 'c-received', className: 'total' }) +
        UI.summaryRowHtml('× Rate', c.rate && c.rate.ok ? esc(C.formatRate(c.rate.value)) : 'Not entered') +
        UI.summaryRowHtml('= Goods value', c.value !== null ? esc(C.formatINR(c.value)) : '—', { vClass: 'c-received' });
    }

    function applyFormValues() {
      ['creditorId', 'txnAt', 'pieces', 'kacchaWeight', 'purity', 'karat', 'rate', 'remarks'].forEach(function (k) {
        var el = form.querySelector('[name="' + k + '"]');
        if (el) el.value = f[k];
      });
      form.querySelector('[name="opening"]').checked = f.opening;
      form.querySelectorAll('[data-seg-metal] button').forEach(function (b) {
        b.classList.toggle('on', b.getAttribute('data-val') === f.metal);
      });
    }

    ['creditorId', 'txnAt', 'pieces', 'kacchaWeight', 'purity', 'karat', 'rate', 'remarks'].forEach(function (k) {
      var el = form.querySelector('[name="' + k + '"]');
      var evt = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, function (e) {
        serverErrors = {};
        f[k] = e.target.value;
        updateComputedUI();
      });
    });
    form.querySelector('[name="opening"]').addEventListener('change', function (e) {
      f.opening = e.target.checked;
      updateComputedUI();
    });
    form.querySelectorAll('[data-seg-metal] button').forEach(function (b) {
      b.addEventListener('click', function () {
        f.metal = b.getAttribute('data-val');
        form.querySelectorAll('[data-seg-metal] button').forEach(function (x) { x.classList.toggle('on', x === b); });
        updateComputedUI();
      });
    });
    form.querySelector('[data-gr-cancel]').addEventListener('click', function () { ctx.navigate('#/goods-received'); });

    function submit(another, dlg) {
      try {
        var gr = S.createGR(Object.assign({}, f, {
          entryKind: f.opening ? 'OPENING' : 'PURCHASE',
          karat: f.metal === 'GOLD' ? f.karat : null,
          idempotencyKey: key,
        }));
        UI.toast('success', gr.fineMg !== null
          ? gr.code + ' saved · ' + C.formatGrams(gr.fineMg) + ' fine ' + (gr.metal === 'GOLD' ? 'gold' : 'silver')
          : gr.code + ' saved · ' + C.formatGrams(gr.kacchaMg) + ' kaccha, tunch pending');
        dlg.close();
        if (another) {
          var prevCr = f.creditorId;
          var prevMetal = f.metal;
          f = blank();
          f.creditorId = prevCr;
          f.metal = prevMetal;
          key = C.newIdempotencyKey();
          touched = false;
          applyFormValues();
          updateComputedUI();
        } else {
          ctx.navigate('#/goods-received');
        }
      } catch (err) {
        dlg.close();
        if (err.fields) serverErrors = err.fields;
        updateComputedUI();
        UI.toast('error', err.message);
      }
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      touched = true;
      var c = compute();
      updateComputedUI();
      if (Object.keys(c.errors).length || (c.fine === null && !c.pending)) return;
      var creditor = creditors.find(function (x) { return String(x.id) === String(f.creditorId); });

      var body =
        '<div class="summary">' +
          UI.summaryRowHtml('Creditor', esc((creditor ? creditor.nickname : '') + ' · ' + (creditor ? creditor.city : ''))) +
          UI.summaryRowHtml('Type', UI.metalBadge(f.metal) + ' ' + (f.opening ? '<span class="badge info">Opening balance</span>' : 'Purchase')) +
          UI.summaryRowHtml('Date & time', esc(C.fmtDateTime(f.txnAt))) +
          (f.pieces ? UI.summaryRowHtml('Pieces', esc(f.pieces)) : '') +
          UI.summaryRowHtml('Kaccha weight', esc(C.formatGrams(c.kaccha.value))) +
          (c.fine !== null
            ? UI.summaryRowHtml('Tunch', esc(C.formatPurity(c.purity.value) + (f.karat && f.metal === 'GOLD' ? ' (declared ' + f.karat + ' KT)' : ''))) +
              UI.summaryRowHtml('Fine weight', esc(C.formatGrams(c.fine)), { className: 'total', vClass: 'c-received' })
            : UI.summaryRowHtml('Tunch', '<span class="badge pending">Pending – add later</span>', { className: 'total' })) +
          UI.summaryRowHtml('Rate', c.rate && c.rate.ok ? esc(C.formatRate(c.rate.value)) : 'Not recorded') +
          (c.value !== null ? UI.summaryRowHtml('Goods value', esc(C.formatINR(c.value))) : '') +
        '</div>' +
        '<div class="mt">' + UI.noticeHtml('info', 'Once saved, weight, tunch and rate cannot be edited' + (c.fine === null ? ' (the tunch can be added once, later)' : '') + '. Mistakes are corrected by voiding the entry and recording it again.') + '</div>' +
        '<div class="row mt" style="justify-content:flex-end"><button type="button" class="btn sm" data-save-another>Save & add another</button></div>';

      var dlg = UI.openConfirmDialog({
        title: 'Confirm goods received',
        confirmLabel: 'Save entry',
        body: body,
        onConfirm: function (d) { submit(false, d); },
      });
      dlg.overlay.querySelector('[data-save-another]').addEventListener('click', function () { submit(true, dlg); });
    });

    updateComputedUI();
  }

  global.SuhaganPagesMain = {
    renderDashboard: renderDashboard,
    renderCreditors: renderCreditors,
    renderCreditorDetail: renderCreditorDetail,
    renderGoodsReceived: renderGoodsReceived,
    renderGoodsReceivedNew: renderGoodsReceivedNew,
    grExportSpec: grExportSpec,
    mountGRTable: mountGRTable,
  };
})(window);
