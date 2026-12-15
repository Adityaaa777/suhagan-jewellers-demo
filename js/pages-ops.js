/**
 * V3 Pages (Part 2): Rate Cutting, Payments & Settlements, Transaction Ledger, Reports, Settings.
 * Exact 1:1 port of v3/client/pages/{RateCutting,Settlements,Ledger,Reports,Settings}.tsx.
 */
(function (global) {
  'use strict';

  var C = global.SuhaganCalc;
  var S = global.SuhaganStore;
  var E = global.SuhaganExport;
  var UI = global.SuhaganUI;
  var PM = global.SuhaganPagesMain;
  var icon = global.SuhaganIcon;
  var esc = C.escapeHtml;

  /* ==================== RATE CUTTING ==================== */
  function renderRateCutting(root, ctx) {
    var creditors = S.listCreditors();
    var settings = S.getSettings();
    var rounding = settings.weightRounding || 'HALF_UP';

    var st = {
      creditorId: ctx.params.get('creditor') ? Number(ctx.params.get('creditor')) : null,
      metal: ctx.params.get('metal') === 'SILVER' ? 'SILVER' : 'GOLD',
      method: 'MONETARY',
      // Money only: NOW = pay & cut rate now; USE_DEPOSIT = cut rate on cash given earlier; DEPOSIT_ONLY = give cash, cut rate later
      moneyKind: ctx.params.get('deposit') === '1' ? 'DEPOSIT_ONLY' : 'NOW',
      txnAt: C.localNowInput(),
      amount: '',
      rate: '',
      mode: settings.paymentModes[0] || '',
      reference: '',
      adjKaccha: '',
      adjPurity: '',
      remarks: '',
      selected: [],
      fromTotal: false,
      manual: false,
      alloc: {},
      key: C.newIdempotencyKey(),
      touched: false,
    };

    root.innerHTML =
      UI.pageHeaderHtml({
        title: 'Rate Cutting',
        subtitle: 'Settle what you owe a firm — by paying money or by giving metal.',
        actions: '<a class="btn" href="#/settlements">View all settlements</a>',
      }) +
      '<div class="grid split">' +
        '<div class="stack">' +
          /* Step 1 */
          '<div class="card"><div class="form-section">' +
            '<h3 class="section-title"><span class="section-badge">1</span> Firm and metal</h3>' +
            '<div class="form-grid">' +
              '<div class="field">' +
                '<label>Firm<span class="req">*</span></label>' +
                '<select class="select" data-rc-creditor>' +
                  '<option value="">Choose firm…</option>' +
                  creditors.filter(function (c) { return c.isActive; }).map(function (c) {
                    return '<option value="' + c.id + '"' + (st.creditorId === c.id ? ' selected' : '') + '>' +
                      esc(c.businessName + (c.nickname !== c.businessName ? ' (' + c.nickname + ')' : '')) + '</option>';
                  }).join('') +
                '</select>' +
                '<span class="error-text" data-rc-err="creditor" style="display:none"></span>' +
              '</div>' +
              '<div class="field">' +
                '<label>Metal<span class="req">*</span></label>' +
                '<div class="segmented lg" role="radiogroup" data-rc-metal>' +
                  '<button type="button" data-val="GOLD"' + (st.metal === 'GOLD' ? ' class="on"' : '') + '>Gold</button>' +
                  '<button type="button" data-val="SILVER"' + (st.metal === 'SILVER' ? ' class="on"' : '') + '>Silver</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="rc-owed mt" data-rc-owed style="display:none"></div>' +
          '</div></div>' +

          /* Step 2 */
          '<div class="card"><div class="form-section">' +
            '<h3 class="section-title"><span class="section-badge">2</span> What are you giving?</h3>' +
            '<div class="segmented lg" role="radiogroup" data-rc-method>' +
              '<button type="button" data-val="MONETARY" class="on">Money</button>' +
              '<button type="button" data-val="METAL">Metal</button>' +
            '</div>' +
            '<div data-rc-pay-fields></div>' +
            '<div class="rc-result mt">' +
              '<div class="l" data-rc-settled-label>This settles</div>' +
              '<div class="v c-paid" data-rc-settled-val>—</div>' +
              '<div class="small muted" data-rc-settled-formula>Amount ÷ rate</div>' +
            '</div>' +
            '<div class="err-box mt" data-rc-err-box style="display:none"></div>' +
          '</div></div>' +

          /* Step 3 (not needed when only giving cash) */
          '<div class="card" data-rc-dep-note style="display:none"><div class="card-body">' +
            UI.noticeHtml('info', 'Step 3 is not needed: no entries are settled now. The cash is saved as a deposit for this firm and shows on the firm page as "Cash deposit".') +
          '</div></div>' +
          '<div class="card" data-rc-step3>' +
            '<div class="card-head"><div>' +
              '<h3><span class="section-badge" style="display:inline-grid;margin-right:8px">3</span>Which entries does this settle?</h3>' +
              '<div class="sub">Choose "Adjust from total", or tick the entries. The weight is used up oldest first.</div>' +
            '</div></div>' +
            '<div data-rc-entries></div>' +
            '<div class="err-box" data-rc-sel-err style="display:none;margin:0 14px 14px"></div>' +
            '<div class="diff-bar" data-rc-diff-bar style="display:none"></div>' +
          '</div>' +
        '</div>' +

        /* Summary */
        '<div class="card sticky">' +
          '<div class="card-head"><div><h3>Summary</h3></div></div>' +
          '<div class="card-body">' +
            '<div class="summary" data-rc-summary></div>' +
            '<div class="field mt">' +
              '<label>Date</label>' +
              '<input type="datetime-local" class="input" data-rc-txnat value="' + esc(st.txnAt) + '" />' +
              '<span class="error-text" data-rc-err="txnAt" style="display:none"></span>' +
            '</div>' +
            '<details class="rc-more mt">' +
              '<summary>Add note / reference (optional)</summary>' +
              '<div class="field mt" data-rc-ref-wrap>' +
                '<label>Reference / UTR / cheque no.</label>' +
                '<input class="input" data-rc-ref maxlength="80" />' +
              '</div>' +
              '<div class="field mt">' +
                '<label>Note</label>' +
                '<textarea class="textarea" data-rc-remarks rows="2" maxlength="1000"></textarea>' +
              '</div>' +
            '</details>' +
            '<button type="button" class="btn gold mt" data-rc-submit style="width:100%;height:46px;font-size:15px">Check & save</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    function getEntries() {
      if (!st.creditorId) return [];
      return S.eligibleGR(st.creditorId, st.metal);
    }

    /** Firm balances (cash deposit left, tunch-pending kaccha). */
    function firmBalances() {
      if (!st.creditorId) return null;
      try { return S.getCreditorWithBalances(st.creditorId); } catch (_e) { return null; }
    }

    function computeState() {
      var firm = firmBalances();
      var depBal = firm ? firm.depositBalancePaise || 0 : 0;
      // "Use cash deposit" makes no sense once the firm has none left.
      if (st.moneyKind === 'USE_DEPOSIT' && depBal <= 0) st.moneyKind = 'NOW';
      var depositOnly = st.method === 'MONETARY' && st.moneyKind === 'DEPOSIT_ONLY';
      var useDep = st.method === 'MONETARY' && st.moneyKind === 'USE_DEPOSIT';
      var pendingKaccha = firm ? firm[st.metal === 'GOLD' ? 'gold' : 'silver'].pendingKacchaMg || 0 : 0;
      var entries = getEntries();
      var selEntries = st.fromTotal ? entries : entries.filter(function (e) { return st.selected.indexOf(e.id) !== -1; });
      var selectedOutstanding = selEntries.reduce(function (s, e) { return s + e.outstandingMg; }, 0);
      var creditorOutstanding = entries.reduce(function (s, e) { return s + e.outstandingMg; }, 0);

      var amountP = C.parseMoney(st.amount, 'Amount');
      var rateP = C.parseMoney(st.rate, 'Rate');
      var kacchaP = C.parseWeight(st.adjKaccha, 'Metal given');
      var purityP = C.parsePurity(st.adjPurity, 'Purity');

      var settledMg = depositOnly
        ? null
        : st.method === 'MONETARY'
          ? (amountP.ok && rateP.ok ? C.fineFromAmount(amountP.value, rateP.value, rounding) : null)
          : (kacchaP.ok && purityP.ok ? C.fineFromKaccha(kacchaP.value, purityP.value, rounding) : null);

      var left = settledMg != null ? settledMg : 0;
      var allocParsed = selEntries.map(function (e) {
        if (!st.manual || st.fromTotal) {
          var mg = Math.max(0, Math.min(e.outstandingMg, left));
          left -= mg;
          return { e: e, mg: mg, error: null, remaining: e.outstandingMg - mg };
        }
        var raw = st.alloc[e.id] || '';
        var p = raw.trim() === '' ? null : C.parseWeight(raw, 'Weight');
        var mVal = p && p.ok ? p.value : 0;
        var err = p && !p.ok ? p.error : mVal > e.outstandingMg ? 'More than remaining' : null;
        return { e: e, mg: mVal, error: err, remaining: e.outstandingMg - mVal };
      });

      var used = allocParsed.filter(function (a) { return a.mg > 0; });
      var allocatedMg = allocParsed.reduce(function (s, a) { return s + a.mg; }, 0);
      var diffMg = settledMg !== null ? settledMg - allocatedMg : null;

      var errors = {};
      if (!st.creditorId) errors.creditor = 'Choose a firm';
      if (!st.txnAt) errors.txnAt = 'Enter the date';
      if (depositOnly) {
        // Only giving cash: no rate, no entries.
        if (!amountP.ok) errors.amount = amountP.error;
        if (!st.mode) errors.mode = 'Choose how it was paid';
      } else if (st.method === 'MONETARY') {
        if (!amountP.ok) errors.amount = amountP.error;
        else if (useDep && amountP.value > depBal) errors.amount = 'Only ' + C.formatINR(depBal) + ' cash deposit is left for this firm';
        if (!rateP.ok) errors.rate = rateP.error;
        if (!useDep && !st.mode) errors.mode = 'Choose how it was paid';
      } else {
        if (!kacchaP.ok) errors.adjKaccha = kacchaP.error;
        if (!purityP.ok) errors.adjPurity = purityP.error;
      }
      if (depositOnly) {
        // nothing to settle or allocate
      } else if (settledMg === 0) errors.settled = 'This settles 0 g — check the numbers';
      if (depositOnly) {
        // no entries needed
      } else if (selEntries.length === 0) errors.selection = 'In step 3, choose "Adjust from total" or tick at least one entry';
      else if (settledMg !== null && settledMg > selectedOutstanding) {
        errors.settled = st.fromTotal
          ? 'This settles ' + C.formatGrams(settledMg) + ', but only ' + C.formatGrams(selectedOutstanding) + ' is pending in total.'
          : 'This settles ' + C.formatGrams(settledMg) + ', but the ticked entries only have ' + C.formatGrams(selectedOutstanding) + ' left. Tick more entries or choose "Adjust from total".';
      }
      var latest = depositOnly ? '' : selEntries.reduce(function (m, x) { var t = x.tunchAt && x.tunchAt > x.txnAt ? x.tunchAt : x.txnAt; return t > m ? t : m; }, '');
      if (latest && st.txnAt && st.txnAt < latest) errors.txnAt = 'Date cannot be before the ticked entries (' + C.fmtDateTime(latest) + ')';
      if (!depositOnly && st.manual && !st.fromTotal) {
        allocParsed.forEach(function (a) { if (a.error) errors['alloc.' + a.e.id] = a.error; });
        if (diffMg !== null && diffMg !== 0 && !errors.settled) {
          errors.allocation = diffMg > 0 ? C.formatGrams(diffMg) + ' still to split' : 'Split is ' + C.formatGrams(-diffMg) + ' too much';
        }
      }

      return {
        entries: entries,
        selEntries: selEntries,
        creditorOutstanding: creditorOutstanding,
        amountP: amountP,
        rateP: rateP,
        kacchaP: kacchaP,
        purityP: purityP,
        settledMg: settledMg,
        allocParsed: allocParsed,
        used: used,
        diffMg: diffMg,
        errors: errors,
        depBal: depBal,
        depositOnly: depositOnly,
        useDep: useDep,
        pendingKaccha: pendingKaccha,
      };
    }

    function renderPayFields() {
      var wrap = root.querySelector('[data-rc-pay-fields]');
      var lr = st.method === 'MONETARY' ? S.lastRates(st.creditorId, st.metal) : { creditor: null, any: null };
      var last = lr.creditor || lr.any;
      var mLbl = C.metalLabel(st.metal);

      if (st.method === 'MONETARY') {
        var firm = firmBalances();
        var depBal = firm ? firm.depositBalancePaise || 0 : 0;
        if (st.moneyKind === 'USE_DEPOSIT' && depBal <= 0) st.moneyKind = 'NOW';
        var kinds = [['NOW', 'Pay & cut rate now']];
        if (depBal > 0) kinds.push(['USE_DEPOSIT', 'Use cash deposit (' + C.formatINR(depBal) + ')']);
        kinds.push(['DEPOSIT_ONLY', 'Only give cash – cut rate later']);
        var depOnly = st.moneyKind === 'DEPOSIT_ONLY';
        var useDep = st.moneyKind === 'USE_DEPOSIT';
        wrap.innerHTML =
          '<div class="segmented mt rc-kind" role="radiogroup" data-rc-kind>' +
            kinds.map(function (k) { return '<button type="button" data-val="' + k[0] + '"' + (st.moneyKind === k[0] ? ' class="on"' : '') + '>' + esc(k[1]) + '</button>'; }).join('') +
          '</div>' +
          '<div class="form-grid mt">' +
            '<div class="field">' +
              '<label>' + (useDep ? 'Amount to use from deposit' : depOnly ? 'Cash given' : 'Amount paid') + '<span class="req">*</span></label>' +
              '<div class="input-wrap prefix"><span class="input-affix start">₹</span><input class="input num" inputmode="decimal" autocomplete="off" data-rc-in="amount" value="' + esc(st.amount) + '" placeholder="0" /></div>' +
              (useDep ? '<span class="hint">Deposit left: ' + esc(C.formatINR(depBal)) + ' <button type="button" class="btn xs ghost" data-rc-use-all>Use all</button></span>' : '') +
              '<span class="error-text" data-rc-err="amount" style="display:none"></span>' +
            '</div>' +
            (depOnly ? '' :
            '<div class="field">' +
              '<label>' + esc(mLbl) + ' rate (per gram)<span class="req">*</span></label>' +
              '<div class="input-wrap prefix suffix"><span class="input-affix start">₹</span><input class="input num" inputmode="decimal" autocomplete="off" data-rc-in="rate" value="' + esc(st.rate) + '" placeholder="Today\'s rate" /><span class="input-affix">/g</span></div>' +
              (last ? '<span class="hint" data-rc-rate-hint>Last rate: ' + esc(C.formatRate(last.ratePaise)) + ' on ' + esc(C.fmtDate(last.txnAt)) + ' <button type="button" class="btn xs ghost" data-rc-use-rate>Use</button></span>' : '') +
              '<span class="error-text" data-rc-err="rate" style="display:none"></span>' +
            '</div>') +
            (useDep ? '' :
            '<div class="field">' +
              '<label>Paid by<span class="req">*</span></label>' +
              '<select class="select" data-rc-in="mode">' +
                settings.paymentModes.map(function (m) { return '<option value="' + esc(m) + '"' + (st.mode === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') +
              '</select>' +
              '<span class="error-text" data-rc-err="mode" style="display:none"></span>' +
            '</div>') +
          '</div>';

        wrap.querySelectorAll('[data-rc-kind] button').forEach(function (b) {
          b.addEventListener('click', function () {
            st.moneyKind = b.getAttribute('data-val');
            st.touched = false;
            renderPayFields();
            updateDynamic(true);
          });
        });
        var useAll = wrap.querySelector('[data-rc-use-all]');
        if (useAll) {
          useAll.addEventListener('click', function () {
            st.amount = C.rupeesPlain(depBal);
            wrap.querySelector('[data-rc-in="amount"]').value = st.amount;
            updateDynamic(true);
          });
        }

        var useBtn = wrap.querySelector('[data-rc-use-rate]');
        if (useBtn && last) {
          useBtn.addEventListener('click', function () {
            st.rate = String(last.ratePaise / 100);
            wrap.querySelector('[data-rc-in="rate"]').value = st.rate;
            updateDynamic(true);
          });
        }
      } else {
        wrap.innerHTML =
          '<div class="form-grid mt">' +
            '<div class="field">' +
              '<label>' + esc(mLbl) + ' given (weight)<span class="req">*</span></label>' +
              '<div class="input-wrap suffix"><input class="input num" inputmode="decimal" autocomplete="off" data-rc-in="adjKaccha" value="' + esc(st.adjKaccha) + '" placeholder="0.000" /><span class="input-affix">g</span></div>' +
              '<span class="error-text" data-rc-err="adjKaccha" style="display:none"></span>' +
            '</div>' +
            '<div class="field">' +
              '<label>Purity<span class="req">*</span></label>' +
              '<div class="input-wrap suffix"><input class="input num" inputmode="decimal" autocomplete="off" data-rc-in="adjPurity" value="' + esc(st.adjPurity) + '" placeholder="e.g. 99.5" /><span class="input-affix">%</span></div>' +
              '<span class="hint" data-rc-purity-hint>Write 100 if it is already fine</span>' +
              '<span class="error-text" data-rc-err="adjPurity" style="display:none"></span>' +
            '</div>' +
          '</div>';
      }

      wrap.querySelectorAll('[data-rc-in]').forEach(function (el) {
        var key = el.getAttribute('data-rc-in');
        el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function (e) {
          st[key] = e.target.value;
          updateDynamic(true);
        });
      });

      root.querySelector('[data-rc-ref-wrap]').style.display = st.method === 'MONETARY' ? '' : 'none';
      root.querySelector('[data-rc-settled-formula]').textContent = st.method === 'MONETARY' ? 'Amount ÷ rate' : 'Weight × purity ÷ 100';
    }

    function renderEntriesList() {
      var listWrap = root.querySelector('[data-rc-entries]');
      var creditor = creditors.find(function (c) { return c.id === st.creditorId; });
      var metalName = C.metalLabel(st.metal).toLowerCase();
      var entries = getEntries();

      if (!st.creditorId) {
        listWrap.innerHTML = UI.emptyHtml('Choose a firm first');
        return;
      }
      if (entries.length === 0) {
        var fb = firmBalances();
        var pk = fb ? fb[st.metal === 'GOLD' ? 'gold' : 'silver'].pendingKacchaMg || 0 : 0;
        listWrap.innerHTML = UI.emptyHtml('Nothing pending', pk > 0
          ? esc(C.formatGrams(pk)) + ' kaccha ' + esc(metalName) + ' is waiting for its tunch. Add the tunch in Goods Received first, then cut the rate.'
          : 'All ' + esc(metalName) + ' from ' + esc(creditor ? creditor.businessName : '') + ' is already settled.');
        return;
      }

      var creditorOutstanding = entries.reduce(function (s, e) { return s + e.outstandingMg; }, 0);
      var h = '<div class="rc-list">' +
        '<label class="rc-item rc-total ' + (st.fromTotal ? 'on' : '') + '">' +
          '<input type="checkbox" data-rc-total' + (st.fromTotal ? ' checked' : '') + ' />' +
          '<div class="rc-item-main">' +
            '<div class="rc-item-date">Adjust from total</div>' +
            '<div class="small muted">All ' + entries.length + ' pending ' + (entries.length === 1 ? 'entry' : 'entries') + ', oldest first</div>' +
          '</div>' +
          '<div class="rc-item-num"><div class="small muted">Total pending</div><strong class="c-outstanding">' + esc(C.formatGrams(creditorOutstanding)) + '</strong></div>' +
          '<div class="rc-item-num" data-rc-total-after></div>' +
        '</label>' +
        '<div class="rc-or">or choose entries</div>';

      entries.forEach(function (e) {
        var on = st.fromTotal || st.selected.indexOf(e.id) !== -1;
        h +=
          '<label class="rc-item ' + (on ? 'on' : '') + ' ' + (st.fromTotal ? 'via-total' : '') + '" data-rc-item="' + e.id + '">' +
            '<input type="checkbox" data-rc-pick="' + e.id + '"' + (on ? ' checked' : '') + ' />' +
            '<div class="rc-item-main">' +
              '<div class="rc-item-date">' + esc(C.fmtDate(e.txnAt)) + (e.entryKind === 'OPENING' ? '<span class="badge info" style="margin-left:6px">Old balance</span>' : '') + '</div>' +
              '<div class="small muted">' + esc(e.code) + '</div>' +
            '</div>' +
            '<div class="rc-item-num"><div class="small muted">Pending</div><strong class="c-outstanding">' + esc(C.formatGrams(e.outstandingMg)) + '</strong></div>' +
            '<div class="rc-item-num" data-rc-item-right="' + e.id + '">' +
              (on && st.manual && !st.fromTotal
                ? '<div data-rc-manual-box style="width:130px">' +
                    '<div class="input-wrap suffix"><input class="input num" inputmode="decimal" autocomplete="off" data-rc-alloc="' + e.id + '" value="' + esc(st.alloc[e.id] || '') + '" placeholder="0.000" /><span class="input-affix">g</span></div>' +
                    '<div class="error-text" data-rc-alloc-err="' + e.id + '" style="display:none"></div>' +
                  '</div>'
                : '') +
            '</div>' +
          '</label>';
      });
      h += '</div>';
      listWrap.innerHTML = h;

      listWrap.querySelector('[data-rc-total]').addEventListener('change', function () {
        st.fromTotal = !st.fromTotal;
        st.selected = [];
        st.alloc = {};
        st.manual = false;
        renderEntriesList();
        updateDynamic(true);
      });

      listWrap.querySelectorAll('[data-rc-pick]').forEach(function (chk) {
        chk.addEventListener('change', function () {
          var id = Number(chk.getAttribute('data-rc-pick'));
          if (st.fromTotal) {
            st.fromTotal = false;
            st.selected = [id];
            st.alloc = {};
          } else {
            var idx = st.selected.indexOf(id);
            if (idx === -1) st.selected.push(id);
            else st.selected.splice(idx, 1);
            delete st.alloc[id];
          }
          renderEntriesList();
          updateDynamic(true);
        });
      });

      listWrap.querySelectorAll('[data-rc-manual-box]').forEach(function (box) {
        box.addEventListener('click', function (ev) { ev.preventDefault(); });
      });

      listWrap.querySelectorAll('[data-rc-alloc]').forEach(function (inp) {
        inp.addEventListener('input', function (e) {
          var id = Number(inp.getAttribute('data-rc-alloc'));
          st.alloc[id] = e.target.value;
          updateDynamic(true);
        });
      });
    }

    function updateDynamic(skipListRebuild) {
      if (!skipListRebuild) renderEntriesList();
      var c = computeState();
      var creditor = creditors.find(function (x) { return x.id === st.creditorId; });
      var metalName = C.metalLabel(st.metal).toLowerCase();

      var owedEl = root.querySelector('[data-rc-owed]');
      if (creditor) {
        owedEl.style.display = '';
        owedEl.innerHTML = 'You owe ' + esc(creditor.businessName) + ': <strong class="c-outstanding">' + esc(C.formatGrams(c.creditorOutstanding)) + '</strong> fine ' + esc(metalName) +
          (c.pendingKaccha > 0 ? '<div class="small muted">+ ' + esc(C.formatGrams(c.pendingKaccha)) + ' kaccha ' + esc(metalName) + ' with tunch pending (add tunch in Goods Received before cutting rate)</div>' : '') +
          (c.depBal > 0 ? '<div class="small">Cash deposit with them (rate not cut yet): <strong class="c-paid">' + esc(C.formatINR(c.depBal)) + '</strong></div>' : '');
      } else {
        owedEl.style.display = 'none';
      }

      root.querySelector('[data-rc-step3]').style.display = c.depositOnly ? 'none' : '';
      root.querySelector('[data-rc-dep-note]').style.display = c.depositOnly ? '' : 'none';
      root.querySelector('[data-rc-settled-label]').textContent = c.depositOnly ? 'Kept as cash deposit' : 'This settles';
      root.querySelector('[data-rc-settled-formula]').textContent = c.depositOnly
        ? 'No rate is cut now. Later choose "Use cash deposit" to cut the rate on it.'
        : st.method === 'MONETARY' ? 'Amount ÷ rate' : 'Weight × purity ÷ 100';
      root.querySelector('[data-rc-settled-val]').textContent = c.depositOnly
        ? (c.amountP.ok ? C.formatINR(c.amountP.value) : '—')
        : c.settledMg !== null ? C.formatGrams(c.settledMg) + ' fine ' + metalName : '—';

      // Update errors
      ['creditor', 'txnAt', 'amount', 'rate', 'mode', 'adjKaccha', 'adjPurity'].forEach(function (k) {
        var msg = st.touched ? c.errors[k] : null;
        var errEl = root.querySelector('[data-rc-err="' + k + '"]');
        if (errEl) {
          errEl.textContent = msg || '';
          errEl.style.display = msg ? '' : 'none';
        }
        var inp = root.querySelector('[data-rc-in="' + k + '"]') || (k === 'txnAt' ? root.querySelector('[data-rc-txnat]') : null);
        if (inp) inp.classList.toggle('invalid', !!msg);
      });

      var rateHint = root.querySelector('[data-rc-rate-hint]');
      if (rateHint) rateHint.style.display = (st.touched && c.errors.rate) ? 'none' : '';
      var purHint = root.querySelector('[data-rc-purity-hint]');
      if (purHint) purHint.style.display = (st.touched && c.errors.adjPurity) ? 'none' : '';

      var errBox = root.querySelector('[data-rc-err-box]');
      if (st.touched && c.errors.settled) {
        errBox.style.display = '';
        errBox.textContent = c.errors.settled;
      } else {
        errBox.style.display = 'none';
      }

      var selErr = root.querySelector('[data-rc-sel-err]');
      if (st.touched && c.errors.selection) {
        selErr.style.display = '';
        selErr.textContent = c.errors.selection;
      } else {
        selErr.style.display = 'none';
      }

      // Update entry right-hand columns in place (never destroys manual inputs!)
      var totalAfterEl = root.querySelector('[data-rc-total-after]');
      if (totalAfterEl) {
        if (st.fromTotal && c.settledMg !== null) {
          var remTotal = c.creditorOutstanding - c.settledMg;
          totalAfterEl.innerHTML =
            '<div class="small muted">' + (remTotal === 0 ? 'Fully cleared' : 'Left after') + '</div>' +
            '<strong>' + (remTotal === 0 ? '<span class="c-paid">' + icon('checkCircle', 16) + '</span>' : esc(C.formatGrams(remTotal))) + '</strong>';
        } else {
          totalAfterEl.innerHTML = '';
        }
      }

      c.entries.forEach(function (e) {
        var on = st.fromTotal || st.selected.indexOf(e.id) !== -1;
        var a = c.allocParsed.find(function (x) { return x.e.id === e.id; });
        var rightEl = root.querySelector('[data-rc-item-right="' + e.id + '"]');
        if (!rightEl) return;
        if (on && (!st.manual || st.fromTotal) && a && c.settledMg !== null) {
          rightEl.innerHTML =
            '<div class="small muted">' + (a.mg === 0 ? 'Not needed' : a.remaining === 0 ? 'Fully cleared' : 'Left after') + '</div>' +
            (a.mg > 0 ? '<strong>' + (a.remaining === 0 ? '<span class="c-paid">' + icon('checkCircle', 16) + '</span>' : esc(C.formatGrams(a.remaining))) + '</strong>' : '');
        } else if (on && st.manual && !st.fromTotal) {
          var inp = rightEl.querySelector('[data-rc-alloc="' + e.id + '"]');
          var errText = rightEl.querySelector('[data-rc-alloc-err="' + e.id + '"]');
          var hasVal = !!(st.alloc[e.id] && a && a.error);
          if (inp) inp.classList.toggle('invalid', hasVal);
          if (errText) {
            errText.textContent = hasVal ? a.error : '';
            errText.style.display = hasVal ? '' : 'none';
          }
        } else if (!on) {
          rightEl.innerHTML = '';
        }
      });

      // Diff bar
      var diffBar = root.querySelector('[data-rc-diff-bar]');
      if (c.selEntries.length > 0 && !st.fromTotal) {
        diffBar.style.display = 'flex';
        var statusHtml = '';
        if (st.manual && c.settledMg !== null) {
          statusHtml = c.diffMg === 0
            ? '<span class="c-paid small">Split matches ✓</span>'
            : '<span class="c-outstanding small">' + esc(c.errors.allocation || '') + '</span>';
        }
        diffBar.innerHTML =
          '<label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-rc-manual' + (st.manual ? ' checked' : '') + ' /> I want to split the weight myself</label>' +
          statusHtml;
        diffBar.querySelector('[data-rc-manual]').addEventListener('change', function (e) {
          st.manual = e.target.checked;
          st.alloc = {};
          renderEntriesList();
          updateDynamic(true);
        });
      } else {
        diffBar.style.display = 'none';
      }

      // Sticky Summary
      var leftAfter = st.creditorId ? c.creditorOutstanding - (c.settledMg != null ? c.settledMg : 0) : null;
      root.querySelector('[data-rc-summary]').innerHTML = c.depositOnly
        ? UI.summaryRowHtml('Firm', esc(creditor ? creditor.businessName : '—')) +
          UI.summaryRowHtml('Cash given', c.amountP.ok ? esc(C.formatINR(c.amountP.value)) : '—', { vClass: 'c-paid', className: 'total' }) +
          UI.summaryRowHtml('Cash deposit after this', creditor && c.amountP.ok ? esc(C.formatINR(c.depBal + c.amountP.value)) : '—') +
          UI.summaryRowHtml('Rate cut', 'Later')
        : UI.summaryRowHtml('Firm', esc(creditor ? creditor.businessName : '—')) +
          UI.summaryRowHtml('Metal', UI.metalBadge(st.metal)) +
          (st.method === 'MONETARY'
            ? UI.summaryRowHtml(c.useDep ? 'From cash deposit' : 'Money paid', c.amountP.ok ? esc(C.formatINR(c.amountP.value)) : '—', { vClass: 'c-paid' })
            : UI.summaryRowHtml('Metal given', c.kacchaP.ok && c.purityP.ok ? esc(C.formatGrams(c.kacchaP.value) + ' @ ' + C.formatPurity(c.purityP.value)) : '—')) +
          UI.summaryRowHtml('Settled', c.settledMg !== null ? esc(C.formatGrams(c.settledMg)) : '—', { vClass: 'c-paid', className: 'total' }) +
          UI.summaryRowHtml('Still owed (' + esc(metalName) + ')', leftAfter !== null ? esc(C.formatGrams(leftAfter)) : '—', { vClass: 'c-outstanding' }) +
          (c.useDep ? UI.summaryRowHtml('Cash deposit left', esc(C.formatINR(c.depBal - (c.amountP.ok ? c.amountP.value : 0)))) : '');
    }

    // Bind Step 1, Step 2 toggle, Date, Ref, Remarks, Submit
    root.querySelector('[data-rc-creditor]').addEventListener('change', function (e) {
      st.creditorId = e.target.value ? Number(e.target.value) : null;
      st.selected = [];
      st.fromTotal = false;
      st.alloc = {};
      renderPayFields();
      renderEntriesList();
      updateDynamic(true);
    });
    root.querySelectorAll('[data-rc-metal] button').forEach(function (b) {
      b.addEventListener('click', function () {
        st.metal = b.getAttribute('data-val');
        root.querySelectorAll('[data-rc-metal] button').forEach(function (x) { x.classList.toggle('on', x === b); });
        st.selected = [];
        st.fromTotal = false;
        st.alloc = {};
        renderPayFields();
        renderEntriesList();
        updateDynamic(true);
      });
    });
    root.querySelectorAll('[data-rc-method] button').forEach(function (b) {
      b.addEventListener('click', function () {
        st.method = b.getAttribute('data-val');
        root.querySelectorAll('[data-rc-method] button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderPayFields();
        updateDynamic(true);
      });
    });
    root.querySelector('[data-rc-txnat]').addEventListener('input', function (e) { st.txnAt = e.target.value; updateDynamic(true); });
    root.querySelector('[data-rc-ref]').addEventListener('input', function (e) { st.reference = e.target.value; });
    root.querySelector('[data-rc-remarks]').addEventListener('input', function (e) { st.remarks = e.target.value; });

    root.querySelector('[data-rc-submit]').addEventListener('click', function () {
      st.touched = true;
      var c = computeState();
      updateDynamic(true);
      var firstErr = Object.values(c.errors)[0];
      if (firstErr || (c.settledMg === null && !c.depositOnly)) {
        UI.toast('error', firstErr || 'Check the form fields');
        return;
      }

      var creditor = creditors.find(function (x) { return x.id === st.creditorId; });

      function resetForm() {
        st.amount = ''; st.rate = ''; st.reference = ''; st.adjKaccha = ''; st.adjPurity = ''; st.remarks = '';
        st.selected = []; st.fromTotal = false; st.alloc = {}; st.manual = false; st.touched = false;
        st.txnAt = C.localNowInput();
        st.key = C.newIdempotencyKey();
        root.querySelector('[data-rc-txnat]').value = st.txnAt;
        root.querySelector('[data-rc-ref]').value = '';
        root.querySelector('[data-rc-remarks]').value = '';
        renderPayFields();
        renderEntriesList();
        updateDynamic(true);
      }

      if (c.depositOnly) {
        UI.openConfirmDialog({
          title: 'Is this correct?',
          confirmLabel: 'Yes, save',
          body:
            '<div class="summary">' +
              UI.summaryRowHtml('Firm', esc(creditor ? creditor.businessName : '')) +
              UI.summaryRowHtml('Date', esc(C.fmtDateTime(st.txnAt))) +
              UI.summaryRowHtml('Cash given', esc(C.formatINR(c.amountP.value) + ' · ' + st.mode), { vClass: 'c-paid', className: 'total' }) +
              UI.summaryRowHtml('Rate cut', 'Not now – later, from Rate Cutting') +
              UI.summaryRowHtml('Cash deposit after this', esc(C.formatINR(c.depBal + c.amountP.value))) +
            '</div>' +
            '<div class="mt">' + UI.noticeHtml('info', 'Once saved it can\'t be edited. If it\'s wrong, open it from the firm\'s history and reverse it.') + '</div>',
          onConfirm: function (dlg) {
            try {
              var d = S.createDeposit({
                creditorId: st.creditorId, txnAt: st.txnAt, amount: st.amount, paymentMode: st.mode,
                reference: st.reference, remarks: st.remarks, idempotencyKey: st.key,
              });
              dlg.close();
              UI.toast('success', d.code + ' saved · ' + C.formatINR(d.amountPaise) + ' cash deposit');
              resetForm();
              UI.openDepositDetailModal(d.id);
            } catch (err) {
              dlg.close();
              UI.toast('error', err.message);
            }
          },
        });
        return;
      }
      var metalName = C.metalLabel(st.metal).toLowerCase();
      var leftAfter = st.creditorId ? c.creditorOutstanding - c.settledMg : null;

      var dlgBody =
        '<div class="summary">' +
          UI.summaryRowHtml('Firm', esc(creditor ? creditor.businessName : '')) +
          UI.summaryRowHtml('Date', esc(C.fmtDateTime(st.txnAt))) +
          (st.method === 'MONETARY'
            ? (c.useDep
              ? UI.summaryRowHtml('From cash deposit', esc(C.formatINR(c.amountP.ok ? c.amountP.value : 0)) + ' (paid earlier)', { vClass: 'c-paid' })
              : UI.summaryRowHtml('Money paid', esc(C.formatINR(c.amountP.ok ? c.amountP.value : 0) + ' · ' + st.mode), { vClass: 'c-paid' })) +
              UI.summaryRowHtml('Rate', esc(C.formatRate(c.rateP.ok ? c.rateP.value : 0)))
            : UI.summaryRowHtml('Metal given', esc(C.formatGrams(c.kacchaP.ok ? c.kacchaP.value : 0) + ' @ ' + C.formatPurity(c.purityP.ok ? c.purityP.value : 0)))) +
          UI.summaryRowHtml('Fine ' + esc(metalName) + ' settled', esc(C.formatGrams(c.settledMg)), { className: 'total', vClass: 'c-paid' }) +
          UI.summaryRowHtml('Still owed after this', leftAfter !== null ? esc(C.formatGrams(leftAfter)) : '—', { vClass: 'c-outstanding' }) +
        '</div>' +
        '<table class="table mt"><thead><tr><th>Entry date</th><th class="num">Pending</th><th class="num">Settled now</th><th class="num">Left</th></tr></thead><tbody>' +
          c.used.map(function (a) {
            return '<tr><td>' + esc(C.fmtDate(a.e.txnAt)) + '</td><td class="num">' + esc(C.formatGrams(a.e.outstandingMg)) + '</td><td class="num c-paid">' + esc(C.formatGrams(a.mg)) + '</td><td class="num">' + esc(C.formatGrams(a.remaining)) + '</td></tr>';
          }).join('') +
        '</tbody></table>' +
        '<div class="mt">' + UI.noticeHtml('info', 'Once saved it can\'t be edited. If it\'s wrong, reverse it from Payments & Settlements.') + '</div>';

      UI.openConfirmDialog({
        title: 'Is this correct?',
        confirmLabel: 'Yes, save',
        body: dlgBody,
        onConfirm: function (dlg) {
          try {
            var payload = Object.assign({
              creditorId: st.creditorId,
              metal: st.metal,
              method: st.method,
              txnAt: st.txnAt,
              remarks: st.remarks,
              idempotencyKey: st.key,
              allocations: c.used.map(function (a) { return { goodsReceivedId: a.e.id, fineWeight: C.gramsPlain(a.mg) }; }),
            }, st.method === 'MONETARY'
              ? (c.useDep
                ? { amount: st.amount, rate: st.rate, fromDeposit: true, reference: st.reference }
                : { amount: st.amount, rate: st.rate, paymentMode: st.mode, reference: st.reference })
              : { adjKacchaWeight: st.adjKaccha, adjPurity: st.adjPurity });

            var saved = S.createSettlement(payload);
            dlg.close();
            UI.toast('success', saved.code + ' saved · ' + C.formatGrams(saved.totalFineMg) + ' settled');

            resetForm();

            var doneDlg = UI.openModal({
              title: esc(saved.code) + ' saved',
              wide: true,
              body: UI.settlementViewHtml(saved),
              footer:
                '<a class="btn" href="#/creditors/' + saved.creditorId + '" data-rc-open-firm>Open firm</a>' +
                '<button type="button" class="btn primary" data-rc-again>New rate cutting</button>',
            });
            doneDlg.overlay.querySelector('[data-rc-open-firm]').addEventListener('click', function () { doneDlg.close(); });
            doneDlg.overlay.querySelector('[data-rc-again]').addEventListener('click', function () { doneDlg.close(); });
          } catch (err) {
            dlg.close();
            UI.toast('error', err.message);
          }
        },
      });
    });

    renderPayFields();
    renderEntriesList();
    updateDynamic(true);
  }

  /* ==================== PAYMENTS & SETTLEMENTS ==================== */
  function settlementExportSpec(rows, title, meta) {
    return {
      filename: title.replace(/[^\w-]+/g, '_'),
      title: title,
      meta: meta,
      rows: rows,
      columns: [
        { header: 'Txn ID', value: function (s) { return s.code; } },
        { header: 'Date', value: function (s) { return C.fmtDateTime(s.txnAt); }, width: 20 },
        { header: 'Creditor', value: function (s) { return s.creditorNickname; } },
        { header: 'Metal', value: function (s) { return s.metal === 'GOLD' ? 'Gold' : 'Silver'; } },
        { header: 'Method', value: function (s) { return s.method === 'MONETARY' ? 'Monetary' : 'Metal adjustment'; }, width: 16 },
        {
          header: 'Mode / metal',
          value: function (s) {
            return s.method === 'MONETARY'
              ? s.paymentMode + (s.reference ? ' ' + s.reference : '')
              : C.formatGrams(s.adjKacchaMg) + ' @ ' + C.formatPurity(s.adjPurityE4);
          },
          width: 22,
        },
        { header: 'Amount (₹)', value: function (s) { return E.rs(s.amountPaise); }, align: 'right', width: 14 },
        { header: 'Rate (₹/g)', value: function (s) { return E.rs(s.ratePaise); }, align: 'right' },
        { header: 'Fine settled (g)', value: function (s) { return E.g(s.totalFineMg); }, align: 'right', width: 16 },
        { header: 'Entries', value: function (s) { return s.allocations.map(function (a) { return a.goodsReceivedCode + ': ' + C.formatGrams(a.fineMg); }).join(', '); }, width: 34 },
        { header: 'Status', value: function (s) { return s.status === 'REVERSED' ? 'Reversed (' + (s.reversal ? s.reversal.code : '') + ')' : 'Active'; } },
      ],
    };
  }

  function renderSettlements(root, ctx) {
    var f = { creditorId: null, metal: null, method: '', status: '', mode: '', from: '', to: '' };
    var creditors = S.listCreditors();
    var settings = S.getSettings();
    var dt = null;

    function getRows() {
      var data = S.listSettlements({
        creditorId: f.creditorId || undefined,
        metal: f.metal || undefined,
        method: f.method || undefined,
        status: f.status || undefined,
        from: f.from || undefined,
        to: f.to || undefined,
      });
      return f.mode ? data.filter(function (s) { return s.paymentMode === f.mode; }) : data;
    }

    function toolbarHtml() {
      return (
        '<select class="select" data-st-cr aria-label="Creditor"><option value="">All creditors</option>' +
          creditors.map(function (c) { return '<option value="' + c.id + '"' + (f.creditorId === c.id ? ' selected' : '') + '>' + esc(c.nickname) + '</option>'; }).join('') +
        '</select>' +
        '<select class="select" data-st-metal aria-label="Metal">' +
          '<option value="">Gold & silver</option>' +
          '<option value="GOLD"' + (f.metal === 'GOLD' ? ' selected' : '') + '>Gold</option>' +
          '<option value="SILVER"' + (f.metal === 'SILVER' ? ' selected' : '') + '>Silver</option>' +
        '</select>' +
        '<select class="select" data-st-method aria-label="Method">' +
          '<option value="">All methods</option>' +
          '<option value="MONETARY"' + (f.method === 'MONETARY' ? ' selected' : '') + '>Monetary payment</option>' +
          '<option value="METAL"' + (f.method === 'METAL' ? ' selected' : '') + '>Metal adjustment</option>' +
        '</select>' +
        '<select class="select" data-st-mode aria-label="Payment mode"><option value="">Any payment mode</option>' +
          settings.paymentModes.map(function (m) { return '<option value="' + esc(m) + '"' + (f.mode === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') +
        '</select>' +
        '<select class="select" data-st-status aria-label="Status">' +
          '<option value="">Active & reversed</option>' +
          '<option value="ACTIVE"' + (f.status === 'ACTIVE' ? ' selected' : '') + '>Active</option>' +
          '<option value="REVERSED"' + (f.status === 'REVERSED' ? ' selected' : '') + '>Reversed</option>' +
        '</select>' +
        '<input type="date" class="input" data-st-from value="' + esc(f.from) + '" aria-label="From" />' +
        '<span class="muted">to</span>' +
        '<input type="date" class="input" data-st-to value="' + esc(f.to) + '" aria-label="To" />'
      );
    }

    root.innerHTML =
      UI.pageHeaderHtml({
        title: 'Payments & Settlements',
        subtitle: 'Every rate cutting transaction — monetary payments and metal adjustments — with its allocation and status.',
        actions:
          '<button type="button" class="btn" data-st-xlsx>' + icon('fileSpreadsheet', 15) + ' Excel</button>' +
          '<button type="button" class="btn" data-st-pdf>' + icon('fileText', 15) + ' PDF</button>' +
          '<button type="button" class="btn gold" data-st-new>' + icon('scissors', 15) + ' New rate cutting</button>',
      }) +
      '<div class="grid g4 mb" data-st-kpis></div>' +
      '<div class="card" data-st-table></div>' +
      '<div data-st-deps></div>';

    /** Cash deposits shown with the filters that make sense for money without a metal. */
    function getDepRows() {
      if (f.metal || f.method === 'METAL' || f.mode) return [];
      return S.listDeposits({ creditorId: f.creditorId || undefined, from: f.from || undefined, to: f.to || undefined })
        .filter(function (d) { return !f.status || d.status === f.status; });
    }

    function renderDeposits() {
      var deps = getDepRows();
      var box = root.querySelector('[data-st-deps]');
      if (!deps.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="card mt"><div class="card-head"><div><h3>Cash deposits</h3>' +
        '<div class="sub">Money given before cutting the rate. Use it later in Rate Cutting → "Use cash deposit".</div></div></div>' +
        '<div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>Date</th><th>Firm</th><th>Paid by</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>' +
        deps.map(function (d) {
          return '<tr class="clickable ' + (d.status === 'REVERSED' ? 'is-void' : '') + '" data-dep-id="' + d.id + '">' +
            '<td class="mono"><span class="' + (d.status === 'REVERSED' ? 'strike' : '') + '">' + esc(d.code) + '</span></td>' +
            '<td class="nowrap">' + esc(C.fmtDateTime(d.txnAt)) + '</td>' +
            '<td>' + esc(d.creditorNickname) + '</td>' +
            '<td>' + esc(d.paymentMode) + (d.reference ? '<div class="small muted">' + esc(d.reference) + '</div>' : '') + '</td>' +
            '<td class="num c-paid">' + esc(C.formatINR(d.amountPaise)) + '</td>' +
            '<td>' + (d.status === 'REVERSED' ? '<span class="badge outstanding">Reversed</span>' : '<span class="badge paid">Active</span>') + '</td>' +
            '</tr>';
        }).join('') +
        '</tbody></table></div></div>';
      box.querySelectorAll('[data-dep-id]').forEach(function (tr) {
        tr.addEventListener('click', function () { UI.openDepositDetailModal(Number(tr.getAttribute('data-dep-id')), refresh); });
      });
    }

    var xlsxBtn = root.querySelector('[data-st-xlsx]');
    var pdfBtn = root.querySelector('[data-st-pdf]');
    root.querySelector('[data-st-new]').addEventListener('click', function () { ctx.navigate('#/rate-cutting'); });

    function renderKpis(rows) {
      var act = rows.filter(function (s) { return s.status === 'ACTIVE'; });
      var depAct = getDepRows().filter(function (d) { return d.status === 'ACTIVE'; });
      // Money paid = direct rate-cut payments + cash deposits (rate cuts from a deposit are not new money).
      var paid = act.reduce(function (s, x) { return s + (x.fromDeposit ? 0 : x.amountPaise || 0); }, 0) +
        depAct.reduce(function (s, d) { return s + d.amountPaise; }, 0);
      var goldMg = act.filter(function (s) { return s.metal === 'GOLD'; }).reduce(function (s, x) { return s + x.totalFineMg; }, 0);
      var silverMg = act.filter(function (s) { return s.metal === 'SILVER'; }).reduce(function (s, x) { return s + x.totalFineMg; }, 0);
      root.querySelector('[data-st-kpis]').innerHTML =
        UI.kpiHtml({ accent: 'paid', label: 'Payments made (filtered)', value: esc(C.formatINR(paid)), valueClass: 'c-paid', sub: act.filter(function (s) { return s.method === 'MONETARY'; }).length + ' monetary settlements · ' + depAct.length + ' cash deposit' + (depAct.length === 1 ? '' : 's') }) +
        UI.kpiHtml({ accent: 'gold', label: 'Gold fine settled', value: esc(C.formatGrams(goldMg)) }) +
        UI.kpiHtml({ accent: 'silver', label: 'Silver fine settled', value: esc(C.formatGrams(silverMg)) }) +
        UI.kpiHtml({ accent: 'outstanding', label: 'Reversed', value: esc(rows.length - act.length), sub: 'Kept for audit, excluded from totals' });
      xlsxBtn.disabled = !rows.length;
      pdfBtn.disabled = !rows.length;
      return paid;
    }

    function refresh() {
      var rows = getRows();
      renderKpis(rows);
      dt.updateRows(rows, toolbarHtml());
      renderDeposits();
    }

    var doExport = function (kind) {
      var rows = getRows();
      var paid = rows.filter(function (s) { return s.status === 'ACTIVE'; }).reduce(function (s, x) { return s + (x.fromDeposit ? 0 : x.amountPaise || 0); }, 0) +
        getDepRows().filter(function (d) { return d.status === 'ACTIVE'; }).reduce(function (s, d) { return s + d.amountPaise; }, 0);
      var cr = creditors.find(function (c) { return c.id === f.creditorId; });
      var spec = Object.assign({}, settlementExportSpec(rows, 'Payments and Settlements Register', [
        ['Creditor', cr ? cr.nickname : 'All'],
        ['Period', (f.from || 'start') + ' to ' + (f.to || 'today')],
        ['Total paid (active)', C.formatINR(paid)],
      ]), { businessName: settings.businessName });
      (kind === 'xlsx' ? E.exportExcel(spec) : E.exportPdf(spec)).catch(function (err) { UI.toast('error', err.message); });
    };
    xlsxBtn.addEventListener('click', function () { doExport('xlsx'); });
    pdfBtn.addEventListener('click', function () { doExport('pdf'); });

    var initRows = getRows();
    renderKpis(initRows);
    renderDeposits();

    dt = UI.mountDataTable(root.querySelector('[data-st-table]'), {
      rows: initRows,
      rowKey: function (s) { return s.id; },
      onRowClick: function (s) { UI.openSettlementDetailModal(s.id, refresh); },
      rowClassName: function (s) { return s.status === 'REVERSED' ? 'is-void' : ''; },
      search: function (s) {
        return [s.code, s.creditorNickname, s.creditorName, s.reference || '', s.remarks || '', s.allocations.map(function (a) { return a.goodsReceivedCode; }).join(' ')].join(' ');
      },
      searchPlaceholder: 'Search ID, creditor, reference, entry',
      initialSort: { key: 'date', dir: 'desc' },
      emptyTitle: 'No settlements yet',
      toolbarHtml: toolbarHtml(),
      columns: [
        { key: 'code', header: 'Txn ID', render: function (s) { return '<span class="mono"><span class="' + (s.status === 'REVERSED' ? 'strike' : '') + '">' + esc(s.code) + '</span></span>'; }, sort: function (s) { return s.code; } },
        { key: 'date', header: 'Date', render: function (s) { return '<span class="nowrap">' + esc(C.fmtDateTime(s.txnAt)) + '</span>'; }, sort: function (s) { return s.txnAt + s.code; } },
        { key: 'creditor', header: 'Creditor', render: function (s) { return esc(s.creditorNickname); }, sort: function (s) { return s.creditorNickname.toLowerCase(); } },
        { key: 'metal', header: 'Metal', render: function (s) { return UI.metalBadge(s.metal); }, sort: function (s) { return s.metal; } },
        {
          key: 'method', header: 'Method', sort: function (s) { return s.method; },
          render: function (s) {
            return '<div>' +
              (s.method === 'MONETARY' ? '<span class="badge paid">' + esc(s.fromDeposit ? 'From cash deposit' : s.paymentMode) + '</span>' : '<span class="badge info">Metal adj.</span>') +
              (s.status === 'REVERSED' ? ' <span class="badge outstanding" style="margin-left:4px">Reversed</span>' : '') +
              (s.reference ? '<div class="small muted">' + esc(s.reference) + '</div>' : '') +
              '</div>';
          },
        },
        { key: 'entries', header: 'Against entries', render: function (s) { return '<span class="small mono">' + esc(s.allocations.map(function (a) { return a.goodsReceivedCode; }).join(', ')) + '</span>'; } },
        {
          key: 'amount', header: 'Amount', num: true, sort: function (s) { return s.amountPaise || 0; },
          render: function (s) {
            return s.amountPaise !== null
              ? '<span class="c-paid">' + esc(C.formatINR(s.amountPaise)) + '</span>'
              : '<span class="small muted">' + esc(C.formatGrams(s.adjKacchaMg) + ' @ ' + C.formatPurity(s.adjPurityE4)) + '</span>';
          },
        },
        { key: 'rate', header: 'Rate', num: true, render: function (s) { return s.ratePaise ? esc(C.formatRate(s.ratePaise)) : '—'; }, sort: function (s) { return s.ratePaise || 0; } },
        { key: 'fine', header: 'Fine settled', num: true, render: function (s) { return '<strong>' + esc(C.formatGrams(s.totalFineMg)) + '</strong>'; }, sort: function (s) { return s.totalFineMg; } },
      ],
      onAfterRender: function (el) {
        el.querySelector('[data-st-cr]').addEventListener('change', function (e) { f.creditorId = e.target.value ? Number(e.target.value) : null; refresh(); });
        el.querySelector('[data-st-metal]').addEventListener('change', function (e) { f.metal = e.target.value || null; refresh(); });
        el.querySelector('[data-st-method]').addEventListener('change', function (e) { f.method = e.target.value; refresh(); });
        el.querySelector('[data-st-mode]').addEventListener('change', function (e) { f.mode = e.target.value; refresh(); });
        el.querySelector('[data-st-status]').addEventListener('change', function (e) { f.status = e.target.value; refresh(); });
        el.querySelector('[data-st-from]').addEventListener('change', function (e) { f.from = e.target.value; refresh(); });
        el.querySelector('[data-st-to]').addEventListener('change', function (e) { f.to = e.target.value; refresh(); });
      },
    });
  }

  /* ==================== TRANSACTION LEDGER ==================== */
  var CATS = ['GOODS_RECEIVED', 'OPENING', 'TUNCH', 'MONETARY', 'DEPOSIT', 'METAL', 'REVERSAL', 'VOID'];

  function renderLedger(root, ctx) {
    var creditors = S.listCreditors();
    var settings = S.getSettings();
    var f = {
      creditorId: ctx.params.get('creditor') ? Number(ctx.params.get('creditor')) : null,
      metal: null,
      from: '',
      to: '',
      cats: [],
    };

    function draw() {
      var data = S.getLedger({
        creditorId: f.creditorId,
        metal: f.metal,
        from: f.from || null,
        to: f.to || null,
        categories: f.cats.length ? f.cats : null,
      });
      var creditor = creditors.find(function (c) { return c.id === f.creditorId; });
      var hasFilters = !!(f.from || f.to || f.metal || f.cats.length > 0);

      root.innerHTML =
        UI.pageHeaderHtml({
          title: 'Transaction Ledger',
          subtitle: 'Chronological history with running fine-weight and book-value balances. Click any row for its full record.',
          actions:
            '<button type="button" class="btn" data-lg-xlsx ' + (!data.rows.length ? 'disabled' : '') + '>' + icon('fileSpreadsheet', 15) + ' Excel</button>' +
            '<button type="button" class="btn" data-lg-pdf ' + (!data.rows.length ? 'disabled' : '') + '>' + icon('fileText', 15) + ' PDF</button>',
        }) +
        '<div class="card mb" style="padding:14px"><div class="filters">' +
          '<div class="field"><label>Creditor</label><select class="select" data-lg-cr><option value="">All creditors</option>' +
            creditors.map(function (c) { return '<option value="' + c.id + '"' + (f.creditorId === c.id ? ' selected' : '') + '>' + esc(c.nickname + ' — ' + c.city) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="field"><label>Metal</label><select class="select" data-lg-metal>' +
            '<option value="">Gold & silver</option>' +
            '<option value="GOLD"' + (f.metal === 'GOLD' ? ' selected' : '') + '>Gold</option>' +
            '<option value="SILVER"' + (f.metal === 'SILVER' ? ' selected' : '') + '>Silver</option>' +
          '</select></div>' +
          '<div class="field"><label>From</label><input type="date" class="input" data-lg-from value="' + esc(f.from) + '" /></div>' +
          '<div class="field"><label>To</label><input type="date" class="input" data-lg-to value="' + esc(f.to) + '" /></div>' +
          '<div class="field"><label>Transaction category</label><div class="row wrap" style="gap:6px;min-height:34px">' +
            CATS.map(function (c) {
              return '<label class="checkbox small" style="font-size:12px"><input type="checkbox" data-lg-cat="' + c + '"' + (f.cats.indexOf(c) !== -1 ? ' checked' : '') + ' /> ' + esc(C.CATEGORY_LABEL[c]) + '</label>';
            }).join('') +
          '</div></div>' +
          (hasFilters ? '<button type="button" class="btn sm ghost" data-lg-clear>Clear filters</button>' : '') +
        '</div></div>' +

        '<div class="grid g4 mb">' +
          UI.kpiHtml({ accent: 'received', label: 'Goods value (period)', value: esc(C.formatINR(data.totals.receivedValuePaise)), valueClass: 'c-received', sub: esc(C.formatGrams(data.totals.receivedFineMg)) + ' fine received' }) +
          UI.kpiHtml({ accent: 'paid', label: 'Paid (period)', value: esc(C.formatINR(data.totals.paidPaise)), valueClass: 'c-paid', sub: esc(C.formatGrams(data.totals.settledFineMg)) + ' fine settled' }) +
          UI.kpiHtml({ accent: 'gold', label: 'Gold balance (closing)', value: esc(C.formatGrams(data.closing.GOLD.mg)), sub: esc(C.formatINR(data.closing.GOLD.bookPaise)) + ' book value' }) +
          UI.kpiHtml({ accent: 'silver', label: 'Silver balance (closing)', value: esc(C.formatGrams(data.closing.SILVER.mg)), sub: esc(C.formatINR(data.closing.SILVER.bookPaise)) + ' book value' }) +
        '</div>' +

        '<div class="card" data-lg-table>' + UI.renderLedgerTableHtml(data, !f.creditorId) + '</div>' +
        '<p class="hint mt">Balance columns are running balances for the row\'s metal' + (creditor ? '' : ' across all creditors') + '. Category filters hide rows but never change balances. Reversed and voided records stay visible (struck through) next to their reversal.</p>';

      UI.bindLedgerRowClicks(root.querySelector('[data-lg-table]'), draw);

      root.querySelector('[data-lg-cr]').addEventListener('change', function (e) {
        f.creditorId = e.target.value ? Number(e.target.value) : null;
        var hash = f.creditorId ? '#/ledger?creditor=' + f.creditorId : '#/ledger';
        try { history.replaceState(null, '', hash); } catch (_e) {}
        draw();
      });
      root.querySelector('[data-lg-metal]').addEventListener('change', function (e) { f.metal = e.target.value || null; draw(); });
      root.querySelector('[data-lg-from]').addEventListener('change', function (e) { f.from = e.target.value; draw(); });
      root.querySelector('[data-lg-to]').addEventListener('change', function (e) { f.to = e.target.value; draw(); });
      root.querySelectorAll('[data-lg-cat]').forEach(function (chk) {
        chk.addEventListener('change', function () {
          var cat = chk.getAttribute('data-lg-cat');
          if (chk.checked) { if (f.cats.indexOf(cat) === -1) f.cats.push(cat); }
          else f.cats = f.cats.filter(function (x) { return x !== cat; });
          draw();
        });
      });
      var clr = root.querySelector('[data-lg-clear]');
      if (clr) clr.addEventListener('click', function () { f.from = ''; f.to = ''; f.metal = null; f.cats = []; draw(); });

      var doExport = function (kind) {
        var title = creditor ? 'Ledger - ' + creditor.nickname : 'Ledger - All creditors';
        var meta = [
          ['Creditor', creditor ? creditor.businessName + ' (' + creditor.code + '), ' + creditor.city : 'All creditors'],
          ['Metal', f.metal || 'Gold & silver'],
          ['Period', (f.from || 'beginning') + ' to ' + (f.to || 'today')],
        ];
        if (f.cats.length) meta.push(['Categories', f.cats.map(function (c) { return C.CATEGORY_LABEL[c]; }).join(', ')]);
        var spec = Object.assign({}, UI.ledgerExportSpec(data, title, meta, !f.creditorId), { businessName: settings.businessName });
        (kind === 'xlsx' ? E.exportExcel(spec) : E.exportPdf(spec)).catch(function (err) { UI.toast('error', err.message); });
      };
      root.querySelector('[data-lg-xlsx]').addEventListener('click', function () { doExport('xlsx'); });
      root.querySelector('[data-lg-pdf]').addEventListener('click', function () { doExport('pdf'); });
    }

    draw();
  }

  /* ==================== REPORTS ==================== */
  var REPORTS = [
    { key: 'outstanding', title: 'Creditor-wise outstanding', desc: 'Gold and silver fine due per creditor, valued at each entry’s receipt rate.' },
    { key: 'goods', title: 'Goods received register', desc: 'Every receipt with kaccha, purity, fine weight and settlement status.' },
    { key: 'settlements', title: 'Settlement register', desc: 'All rate cutting transactions with rates, modes and allocations.' },
    { key: 'monthly', title: 'Monthly summary', desc: 'Fine received, fine settled and money paid, month by month.' },
  ];

  function renderReports(root) {
    var report = 'outstanding';
    var from = '';
    var to = '';
    var metal = null;

    function draw() {
      var settings = S.getSettings();
      var creditors = S.creditorsWithBalances();
      var goods = S.listGR({ from: from || undefined, to: to || undefined, metal: metal || undefined, status: 'ACTIVE' });
      var sts = S.listSettlements({ from: from || undefined, to: to || undefined, metal: metal || undefined, status: 'ACTIVE' });
      var period = (from || 'beginning') + ' to ' + (to || 'today');
      var outstandingRows = creditors.filter(function (c) { return c.gold.outstandingMg || c.silver.outstandingMg; });

      var mMap = {};
      var mRow = function (t) {
        var k = t.slice(0, 7);
        if (!mMap[k]) mMap[k] = { month: k, goldIn: 0, silverIn: 0, goldOut: 0, silverOut: 0, valueIn: 0, paid: 0 };
        return mMap[k];
      };
      goods.forEach(function (gr) {
        var r = mRow(gr.txnAt);
        var fine = gr.fineMg || 0; // tunch-pending entries have no fine weight yet
        if (gr.metal === 'GOLD') r.goldIn += fine; else r.silverIn += fine;
        r.valueIn += gr.valuePaise || 0;
      });
      sts.forEach(function (s) {
        var r = mRow(s.txnAt);
        if (s.metal === 'GOLD') r.goldOut += s.totalFineMg; else r.silverOut += s.totalFineMg;
        // Money used from a cash deposit was already counted when it was deposited.
        if (!s.fromDeposit) r.paid += s.amountPaise || 0;
      });
      if (!metal) {
        S.listDeposits({ from: from || undefined, to: to || undefined, status: 'ACTIVE' }).forEach(function (d) { mRow(d.txnAt).paid += d.amountPaise; });
      }
      var monthly = Object.values(mMap).sort(function (a, b) { return a.month < b.month ? 1 : -1; });

      root.innerHTML =
        UI.pageHeaderHtml({
          title: 'Reports',
          subtitle: 'Printable and exportable summaries, always computed from the transaction records.',
          actions:
            '<button type="button" class="btn" data-rp-xlsx>' + icon('fileSpreadsheet', 15) + ' Export Excel</button>' +
            '<button type="button" class="btn" data-rp-pdf>' + icon('fileText', 15) + ' Export PDF</button>',
        }) +
        '<div class="grid g4 mb">' +
          REPORTS.map(function (r) {
            var on = report === r.key;
            return '<button type="button" class="card" data-rp-tab="' + r.key + '" style="text-align:left;padding:14px;cursor:pointer;' +
              (on ? 'border-color:var(--gold);box-shadow:0 0 0 2px var(--gold-soft)' : '') + '">' +
              '<div style="font-weight:600">' + esc(r.title) + '</div>' +
              '<div class="small muted" style="margin-top:4px">' + esc(r.desc) + '</div>' +
              '</button>';
          }).join('') +
        '</div>' +
        (report !== 'outstanding'
          ? '<div class="card mb" style="padding:14px"><div class="filters">' +
              '<div class="field"><label>From</label><input type="date" class="input" data-rp-from value="' + esc(from) + '" /></div>' +
              '<div class="field"><label>To</label><input type="date" class="input" data-rp-to value="' + esc(to) + '" /></div>' +
              '<div class="field"><label>Metal</label><select class="select" data-rp-metal>' +
                '<option value="">Gold & silver</option>' +
                '<option value="GOLD"' + (metal === 'GOLD' ? ' selected' : '') + '>Gold</option>' +
                '<option value="SILVER"' + (metal === 'SILVER' ? ' selected' : '') + '>Silver</option>' +
              '</select></div>' +
            '</div></div>'
          : '') +
        '<div data-rp-body></div>';

      root.querySelectorAll('[data-rp-tab]').forEach(function (b) {
        b.addEventListener('click', function () { report = b.getAttribute('data-rp-tab'); draw(); });
      });
      if (report !== 'outstanding') {
        root.querySelector('[data-rp-from]').addEventListener('change', function (e) { from = e.target.value; draw(); });
        root.querySelector('[data-rp-to]').addEventListener('change', function (e) { to = e.target.value; draw(); });
        root.querySelector('[data-rp-metal]').addEventListener('change', function (e) { metal = e.target.value || null; draw(); });
      }

      var bodyEl = root.querySelector('[data-rp-body]');
      if (report === 'outstanding') {
        bodyEl.innerHTML = '<section class="card"><div class="card-head"><div><h3>Creditor-wise outstanding</h3><div class="sub">Current balances. Book value uses each entry\'s own receipt rate.</div></div></div><div class="card-body flush" data-rp-dt></div></section>';
        UI.mountDataTable(bodyEl.querySelector('[data-rp-dt]'), {
          rows: outstandingRows,
          rowKey: function (c) { return c.id; },
          search: function (c) { return [c.nickname, c.businessName, c.city].join(' '); },
          initialSort: { key: 'book', dir: 'desc' },
          emptyTitle: 'No outstanding balances',
          columns: [
            { key: 'nick', header: 'Creditor', render: function (c) { return '<strong>' + esc(c.nickname) + '</strong><div class="small muted">' + esc(c.businessName + ', ' + c.city) + '</div>'; }, sort: function (c) { return c.nickname; } },
            { key: 'gold', header: 'Gold due (fine)', num: true, render: function (c) { return esc(C.formatGrams(c.gold.outstandingMg)); }, sort: function (c) { return c.gold.outstandingMg; } },
            { key: 'silver', header: 'Silver due (fine)', num: true, render: function (c) { return esc(C.formatGrams(c.silver.outstandingMg)); }, sort: function (c) { return c.silver.outstandingMg; } },
            { key: 'recv', header: 'Received value', num: true, render: function (c) { return '<span class="c-received">' + esc(C.formatINR(c.totalReceivedValuePaise)) + '</span>'; }, sort: function (c) { return c.totalReceivedValuePaise; } },
            { key: 'paid', header: 'Paid', num: true, render: function (c) { return '<span class="c-paid">' + esc(C.formatINR(c.totalPaidPaise)) + '</span>'; }, sort: function (c) { return c.totalPaidPaise; } },
            { key: 'book', header: 'Outstanding (book)', num: true, render: function (c) { return '<strong class="c-outstanding">' + esc(C.formatINR(c.gold.bookValuePaise + c.silver.bookValuePaise)) + '</strong>'; }, sort: function (c) { return c.gold.bookValuePaise + c.silver.bookValuePaise; } },
          ],
          footer: function (rows) {
            return '<tr><td>Total (' + rows.length + ')</td>' +
              '<td class="num">' + esc(C.formatGrams(rows.reduce(function (s, c) { return s + c.gold.outstandingMg; }, 0))) + '</td>' +
              '<td class="num">' + esc(C.formatGrams(rows.reduce(function (s, c) { return s + c.silver.outstandingMg; }, 0))) + '</td>' +
              '<td class="num">' + esc(C.formatINR(rows.reduce(function (s, c) { return s + c.totalReceivedValuePaise; }, 0))) + '</td>' +
              '<td class="num">' + esc(C.formatINR(rows.reduce(function (s, c) { return s + c.totalPaidPaise; }, 0))) + '</td>' +
              '<td class="num">' + esc(C.formatINR(rows.reduce(function (s, c) { return s + c.gold.bookValuePaise + c.silver.bookValuePaise; }, 0))) + '</td></tr>';
          },
        });
      } else if (report === 'goods') {
        bodyEl.innerHTML = '<div class="card" data-rp-dt></div>';
        PM.mountGRTable(bodyEl.querySelector('[data-rp-dt]'), goods, { onChanged: draw });
      } else if (report === 'settlements') {
        bodyEl.innerHTML = '<section class="card"><div class="card-head"><div><h3>Settlement register</h3><div class="sub">Active settlements in the period (reversed ones are excluded).</div></div></div><div class="card-body flush" data-rp-dt></div></section>';
        UI.mountDataTable(bodyEl.querySelector('[data-rp-dt]'), {
          rows: sts,
          rowKey: function (s) { return s.id; },
          initialSort: { key: 'date', dir: 'desc' },
          search: function (s) { return s.code + ' ' + s.creditorNickname; },
          columns: [
            { key: 'code', header: 'Txn ID', render: function (s) { return '<span class="mono">' + esc(s.code) + '</span>'; }, sort: function (s) { return s.code; } },
            { key: 'date', header: 'Date', render: function (s) { return esc(s.txnAt.replace('T', ' ')); }, sort: function (s) { return s.txnAt; } },
            { key: 'cr', header: 'Creditor', render: function (s) { return esc(s.creditorNickname); }, sort: function (s) { return s.creditorNickname; } },
            { key: 'metal', header: 'Metal', render: function (s) { return s.metal === 'GOLD' ? 'Gold' : 'Silver'; } },
            { key: 'method', header: 'Method', render: function (s) { return s.method === 'MONETARY' ? esc(s.paymentMode) : 'Metal adj.'; } },
            { key: 'amt', header: 'Amount', num: true, render: function (s) { return s.amountPaise !== null ? esc(C.formatINR(s.amountPaise)) : '—'; }, sort: function (s) { return s.amountPaise || 0; } },
            { key: 'fine', header: 'Fine settled', num: true, render: function (s) { return esc(C.formatGrams(s.totalFineMg)); }, sort: function (s) { return s.totalFineMg; } },
          ],
          footer: function (rows) {
            return '<tr><td colspan="5">Total</td><td class="num">' + esc(C.formatINR(rows.reduce(function (a, s) { return a + (s.amountPaise || 0); }, 0))) + '</td><td></td></tr>';
          },
        });
      } else {
        bodyEl.innerHTML = '<section class="card"><div class="card-head"><div><h3>Monthly summary</h3></div></div><div class="card-body flush" data-rp-dt></div></section>';
        UI.mountDataTable(bodyEl.querySelector('[data-rp-dt]'), {
          rows: monthly,
          rowKey: function (r) { return r.month; },
          initialSort: { key: 'month', dir: 'desc' },
          columns: [
            { key: 'month', header: 'Month', render: function (r) { return esc(C.fmtMonth(r.month)); }, sort: function (r) { return r.month; } },
            { key: 'gi', header: 'Gold fine in', num: true, render: function (r) { return esc(C.formatGrams(r.goldIn)); }, sort: function (r) { return r.goldIn; } },
            { key: 'go', header: 'Gold settled', num: true, render: function (r) { return esc(C.formatGrams(r.goldOut)); }, sort: function (r) { return r.goldOut; } },
            { key: 'si', header: 'Silver fine in', num: true, render: function (r) { return esc(C.formatGrams(r.silverIn)); }, sort: function (r) { return r.silverIn; } },
            { key: 'so', header: 'Silver settled', num: true, render: function (r) { return esc(C.formatGrams(r.silverOut)); }, sort: function (r) { return r.silverOut; } },
            { key: 'v', header: 'Goods value', num: true, render: function (r) { return '<span class="c-received">' + esc(C.formatINR(r.valueIn)) + '</span>'; }, sort: function (r) { return r.valueIn; } },
            { key: 'p', header: 'Paid', num: true, render: function (r) { return '<span class="c-paid">' + esc(C.formatINR(r.paid)) + '</span>'; }, sort: function (r) { return r.paid; } },
          ],
        });
      }

      function buildSpec() {
        var base = { businessName: settings.businessName };
        if (report === 'outstanding') {
          var t = outstandingRows.reduce(function (s, c) {
            return { g: s.g + c.gold.outstandingMg, s: s.s + c.silver.outstandingMg, b: s.b + c.gold.bookValuePaise + c.silver.bookValuePaise };
          }, { g: 0, s: 0, b: 0 });
          return Object.assign({}, base, {
            filename: 'Creditor_outstanding',
            title: 'Creditor-wise Outstanding',
            meta: [['As of', new Date().toLocaleDateString('en-IN')]],
            rows: outstandingRows,
            columns: [
              { header: 'ID', value: function (c) { return c.code; } },
              { header: 'Creditor', value: function (c) { return c.nickname; } },
              { header: 'Business name', value: function (c) { return c.businessName; }, width: 26 },
              { header: 'City', value: function (c) { return c.city; } },
              { header: 'Gold due (g)', value: function (c) { return E.g(c.gold.outstandingMg); }, align: 'right' },
              { header: 'Silver due (g)', value: function (c) { return E.g(c.silver.outstandingMg); }, align: 'right' },
              { header: 'Received value (₹)', value: function (c) { return E.rs(c.totalReceivedValuePaise); }, align: 'right', width: 18 },
              { header: 'Paid (₹)', value: function (c) { return E.rs(c.totalPaidPaise); }, align: 'right', width: 16 },
              { header: 'Outstanding book (₹)', value: function (c) { return E.rs(c.gold.bookValuePaise + c.silver.bookValuePaise); }, align: 'right', width: 20 },
            ],
            totals: ['Total', '', '', '', E.g(t.g), E.g(t.s), null, null, E.rs(t.b)],
          });
        }
        if (report === 'goods') return Object.assign({}, base, PM.grExportSpec(goods, 'Goods Received Register', [['Period', period], ['Metal', metal || 'All']]));
        if (report === 'settlements') return Object.assign({}, base, settlementExportSpec(sts, 'Settlement Register', [['Period', period], ['Metal', metal || 'All']]));
        return Object.assign({}, base, {
          filename: 'Monthly_summary',
          title: 'Monthly Summary',
          meta: [['Period', period]],
          rows: monthly,
          columns: [
            { header: 'Month', value: function (r) { return C.fmtMonth(r.month); } },
            { header: 'Gold fine in (g)', value: function (r) { return E.g(r.goldIn); }, align: 'right', width: 16 },
            { header: 'Gold fine settled (g)', value: function (r) { return E.g(r.goldOut); }, align: 'right', width: 18 },
            { header: 'Silver fine in (g)', value: function (r) { return E.g(r.silverIn); }, align: 'right', width: 16 },
            { header: 'Silver fine settled (g)', value: function (r) { return E.g(r.silverOut); }, align: 'right', width: 18 },
            { header: 'Goods value (₹)', value: function (r) { return E.rs(r.valueIn); }, align: 'right', width: 16 },
            { header: 'Paid (₹)', value: function (r) { return E.rs(r.paid); }, align: 'right', width: 16 },
          ],
        });
      }

      root.querySelector('[data-rp-xlsx]').addEventListener('click', function () {
        E.exportExcel(buildSpec()).catch(function (err) { UI.toast('error', err.message); });
      });
      root.querySelector('[data-rp-pdf]').addEventListener('click', function () {
        E.exportPdf(buildSpec()).catch(function (err) { UI.toast('error', err.message); });
      });
    }

    draw();
  }

  /* ==================== SETTINGS ==================== */
  function renderSettings(root, ctx) {
    var tab = 'business';
    var saved = S.getSettings();
    var f = JSON.parse(JSON.stringify(saved));

    function isDirty() {
      return JSON.stringify(f) !== JSON.stringify(saved);
    }

    function listEditorHtml(id, label, values, placeholder) {
      return '<div class="field" data-le="' + id + '">' +
        '<label>' + esc(label) + '</label>' +
        '<div class="row wrap" style="gap:6px">' +
          values.map(function (v) {
            return '<span class="badge" style="height:28px;padding-right:4px">' + esc(v) +
              '<button type="button" class="btn ghost xs icon-btn" style="width:20px;height:20px" data-le-rm="' + esc(v) + '" aria-label="Remove ' + esc(v) + '">' + icon('x', 12) + '</button></span>';
          }).join('') +
        '</div>' +
        '<div class="row" style="margin-top:6px">' +
          '<input class="input" style="max-width:220px" data-le-draft placeholder="' + esc(placeholder) + '" />' +
          '<button type="button" class="btn sm" data-le-add>' + icon('plus', 14) + ' Add</button>' +
        '</div>' +
      '</div>';
    }

    function bindListEditor(id, getArr, setArr) {
      var wrap = root.querySelector('[data-le="' + id + '"]');
      if (!wrap) return;
      wrap.querySelectorAll('[data-le-rm]').forEach(function (b) {
        b.addEventListener('click', function () {
          var val = b.getAttribute('data-le-rm');
          setArr(getArr().filter(function (x) { return x !== val; }));
          draw();
        });
      });
      var draft = wrap.querySelector('[data-le-draft]');
      var addFn = function () {
        var v = draft.value.trim();
        var cur = getArr();
        if (v && cur.indexOf(v) === -1) setArr(cur.concat([v]));
        draw();
      };
      wrap.querySelector('[data-le-add]').addEventListener('click', addFn);
      draft.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addFn(); } });
    }

    function syncSaveBtn() {
      var btn = root.querySelector('[data-set-save]');
      if (btn) btn.disabled = !isDirty();
    }

    function draw() {
      var empty = S.isEmpty();

      root.innerHTML =
        UI.pageHeaderHtml({
          title: 'Settings',
          subtitle: 'Business details, calculation rules, payment modes, sample data and the audit trail.',
          actions: (tab !== 'audit' && tab !== 'data')
            ? '<button type="button" class="btn primary" data-set-save ' + (!isDirty() ? 'disabled' : '') + '>Save changes</button>'
            : '',
        }) +
        '<div class="tabs">' +
          [['business', 'Business profile'], ['calc', 'Calculation & lists'], ['data', 'Demo data'], ['audit', 'Audit log']].map(function (t) {
            return '<button type="button" class="tab ' + (tab === t[0] ? 'on' : '') + '" data-set-tab="' + t[0] + '">' + t[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div data-set-panel></div>';

      root.querySelectorAll('[data-set-tab]').forEach(function (b) {
        b.addEventListener('click', function () { tab = b.getAttribute('data-set-tab'); draw(); });
      });

      var saveBtn = root.querySelector('[data-set-save]');
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          try {
            saved = S.updateSettings(f);
            f = JSON.parse(JSON.stringify(saved));
            UI.toast('success', 'Settings saved');
            ctx.updateShellBrand();
            draw();
          } catch (err) {
            UI.toast('error', err.message);
          }
        });
      }

      var panel = root.querySelector('[data-set-panel]');
      if (tab === 'business') {
        panel.innerHTML =
          '<section class="card">' +
            '<div class="card-head"><div><h3>Business profile</h3><div class="sub">Shown in the header and on exported reports.</div></div></div>' +
            '<div class="card-body"><div class="form-grid">' +
              UI.fieldHtml({ label: 'Business name', required: true, control: '<input class="input" data-sf="businessName" value="' + esc(f.businessName) + '" />' }) +
              UI.fieldHtml({ label: 'Tagline', control: '<input class="input" data-sf="tagline" value="' + esc(f.tagline) + '" />' }) +
              UI.fieldHtml({ label: 'Owner / user name', control: '<input class="input" data-sf="ownerName" value="' + esc(f.ownerName) + '" />' }) +
              UI.fieldHtml({ label: 'Phone', control: '<input class="input" data-sf="phone" value="' + esc(f.phone) + '" />' }) +
              UI.fieldHtml({ label: 'GST number', control: '<input class="input" data-sf="gstNumber" value="' + esc(f.gstNumber) + '" />' }) +
              UI.fieldHtml({ label: 'Address', className: 'full', control: '<textarea class="textarea" data-sf="address">' + esc(f.address) + '</textarea>' }) +
            '</div></div>' +
          '</section>';
        panel.querySelectorAll('[data-sf]').forEach(function (el) {
          el.addEventListener('input', function () {
            f[el.getAttribute('data-sf')] = el.value;
            syncSaveBtn();
          });
        });
      } else if (tab === 'calc') {
        panel.innerHTML =
          '<div class="stack">' +
            '<section class="card">' +
              '<div class="card-head"><div><h3>Fine weight rounding</h3><div class="sub">How fine weight is rounded to the milligram (0.001 g) for new transactions.</div></div></div>' +
              '<div class="card-body">' +
                '<div class="segmented" role="radiogroup" data-set-round>' +
                  '<button type="button" data-val="HALF_UP"' + (f.weightRounding === 'HALF_UP' ? ' class="on"' : '') + '>Round half-up (standard)</button>' +
                  '<button type="button" data-val="DOWN"' + (f.weightRounding === 'DOWN' ? ' class="on"' : '') + '>Round down (truncate)</button>' +
                '</div>' +
                '<div class="mt">' +
                  UI.noticeHtml('info',
                    'Example: 51.546 g × 97% = 49.99962 g → ' +
                      (f.weightRounding === 'DOWN' ? '49.999 g (round down)' : '50.000 g (half-up)') +
                      '; ₹10,00,000 ÷ ₹10,200/g = 98.0392… g → 98.039 g. Changing this never alters saved transactions — each record keeps the rule it was calculated with. Money is always rounded half-up to the paisa.'
                  ) +
                '</div>' +
              '</div>' +
            '</section>' +
            '<section class="card"><div class="card-head"><div><h3>Lists</h3></div></div><div class="card-body"><div class="stack">' +
              listEditorHtml('modes', 'Payment modes', f.paymentModes, 'e.g. RTGS') +
              listEditorHtml('karats', 'Karat options (reference only)', f.karatOptions, 'e.g. 21') +
            '</div></div></section>' +
          '</div>';
        panel.querySelectorAll('[data-set-round] button').forEach(function (b) {
          b.addEventListener('click', function () {
            f.weightRounding = b.getAttribute('data-val');
            draw();
          });
        });
        bindListEditor('modes', function () { return f.paymentModes; }, function (v) { f.paymentModes = v; });
        bindListEditor('karats', function () { return f.karatOptions; }, function (v) { f.karatOptions = v; });
      } else if (tab === 'data') {
        panel.innerHTML =
          '<div class="grid g2">' +
            '<section class="card">' +
              '<div class="card-head"><div><h3><span class="row" style="gap:8px">' + icon('refresh', 16) + ' Browser session</span></h3><div class="sub">Session-only storage (clears when tab closes).</div></div></div>' +
              '<div class="card-body">' +
                '<p class="muted" style="margin-top:0">All entries created here live only in your current browser session.</p>' +
                '<button type="button" class="btn danger" data-set-clear ' + (empty ? 'disabled' : '') + '>Clear all data</button>' +
              '</div>' +
            '</section>' +
            '<section class="card">' +
              '<div class="card-head"><div><h3><span class="row" style="gap:8px">' + icon('database', 16) + ' Sample data</span></h3><div class="sub">For trying the application.</div></div></div>' +
              '<div class="card-body">' +
                (empty
                  ? '<p class="muted" style="margin-top:0">Loads 5 creditors with realistic gold & silver entries, rate cuttings at different rates, metal adjustments and one reversal.</p>' +
                    '<button type="button" class="btn" data-set-load-demo>Load sample data</button>'
                  : '<p class="muted" style="margin-top:0">Sample data can only be loaded into an empty database. Your session already contains records.</p>') +
              '</div>' +
            '</section>' +
          '</div>';

        panel.querySelector('[data-set-clear]').addEventListener('click', function () {
          UI.openConfirmDialog({
            title: 'Clear all session data?',
            confirmLabel: 'Clear all data',
            danger: true,
            body: 'All creditors, entries, settlements and audit logs in this browser session will be cleared so you can preview the empty welcome screen.',
            onConfirm: function (dlg) {
              S.clearAll();
              saved = S.getSettings();
              f = JSON.parse(JSON.stringify(saved));
              ctx.updateShellBrand();
              dlg.close();
              UI.toast('success', 'Session data cleared');
              draw();
            },
          });
        });
        var loadBtn = panel.querySelector('[data-set-load-demo]');
        if (loadBtn) {
          loadBtn.addEventListener('click', function () {
            UI.openConfirmDialog({
              title: 'Load sample data?',
              confirmLabel: 'Load sample data',
              body: 'Sample creditors and transactions will be added. They are real records in this session and cannot be deleted later (only reversed), so use this on a practice copy.',
              onConfirm: function (dlg) {
                S.loadDemo();
                UI.toast('success', 'Sample data loaded');
                dlg.close();
                draw();
              },
            });
          });
        }
      } else {
        panel.innerHTML = '<div class="card" data-audit-dt></div>';
        var auditRows = S.getAudit(500);
        UI.mountDataTable(panel.querySelector('[data-audit-dt]'), {
          rows: auditRows,
          rowKey: function (a) { return a.id; },
          search: function (a) { return [a.entityType, a.entityCode || '', a.action, a.reason || ''].join(' '); },
          searchPlaceholder: 'Search entity, code, action',
          initialSort: { key: 'at', dir: 'desc' },
          emptyTitle: 'No audit entries',
          onRowClick: function (a) {
            UI.openModal({
              title: 'Audit #' + a.id + ' · ' + esc(a.action),
              wide: true,
              body:
                '<div class="grid g2">' +
                  '<div><h4 style="margin-top:0">Before</h4><pre class="mono" style="white-space:pre-wrap;background:var(--surface-2);padding:10px;border-radius:8px;max-height:400px;overflow:auto">' + esc(a.before ? JSON.stringify(a.before, null, 2) : '—') + '</pre></div>' +
                  '<div><h4 style="margin-top:0">After</h4><pre class="mono" style="white-space:pre-wrap;background:var(--surface-2);padding:10px;border-radius:8px;max-height:400px;overflow:auto">' + esc(a.after ? JSON.stringify(a.after, null, 2) : '—') + '</pre></div>' +
                '</div>',
            });
          },
          columns: [
            { key: 'at', header: 'When', render: function (a) { return esc(C.fmtStamp(a.at)); }, sort: function (a) { return a.id; } },
            { key: 'type', header: 'Record', render: function (a) { return esc(a.entityType.replace('_', ' ').toLowerCase()); }, sort: function (a) { return a.entityType; } },
            { key: 'code', header: 'ID', render: function (a) { return '<span class="mono">' + esc(a.entityCode || '—') + '</span>'; }, sort: function (a) { return a.entityCode || ''; } },
            {
              key: 'action', header: 'Action', sort: function (a) { return a.action; },
              render: function (a) {
                var cls = (a.action === 'REVERSE' || a.action === 'VOID') ? 'outstanding' : a.action === 'CREATE' ? 'paid' : 'info';
                return '<span class="badge ' + cls + '">' + esc(a.action) + '</span>';
              },
            },
            { key: 'reason', header: 'Reason', render: function (a) { return '<span class="small">' + esc(a.reason || '') + '</span>'; } },
          ],
        });
      }
    }

    draw();
  }

  global.SuhaganPagesOps = {
    renderRateCutting: renderRateCutting,
    renderSettlements: renderSettlements,
    renderLedger: renderLedger,
    renderReports: renderReports,
    renderSettings: renderSettings,
  };
})(window);
