/**
 * Suhagan Jewellers – in-browser session store & business engine.
 * Exact 1:1 port of v3/server/db.ts + v3/server/services/*.ts + v3/server/errors.ts.
 *
 * All data lives for the current browser session only (sessionStorage with
 * automatic in-memory fallback if storage is unavailable).
 */
(function (global) {
  'use strict';

  var C = global.SuhaganCalc;
  var STORAGE_KEY = 'suhagan_v3_demo_session_v2';

  /* ---------- Errors & validation ---------- */
  function AppError(status, message, fields) {
    var err = new Error(message);
    err.name = 'AppError';
    err.status = status;
    err.fields = fields || null;
    return err;
  }

  function badRequest(message, fields) { return AppError(400, message, fields); }
  function notFound(what) { return AppError(404, what + ' not found'); }
  function conflict(message) { return AppError(409, message); }

  function Validator() {
    this.errors = {};
  }
  Validator.prototype.add = function (field, message) {
    if (!this.errors[field]) this.errors[field] = message;
  };
  Validator.prototype.isOk = function () {
    return Object.keys(this.errors).length === 0;
  };
  Validator.prototype.throwIfInvalid = function (message) {
    if (!this.isOk()) throw badRequest(message || 'Please correct the highlighted fields', this.errors);
  };

  function str(v, max) {
    if (v === undefined || v === null) return null;
    var s = String(v).trim();
    return s === '' ? null : s.slice(0, max || 500);
  }

  var DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
  function parseTxnAt(v) {
    var s = str(v, 40);
    if (!s || !DT_RE.test(s)) return null;
    var d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    return s.slice(0, 16);
  }

  function nowIso() { return new Date().toISOString(); }

  /* ---------- Session persistence ---------- */
  var DEFAULT_SETTINGS = {
    businessName: 'Suhagan Jewellers',
    tagline: 'Bullion & Creditor Ledger',
    address: '',
    phone: '',
    gstNumber: '',
    ownerName: 'Owner',
    paymentModes: ['Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Other'],
    weightRounding: 'HALF_UP',
    karatOptions: ['24', '23', '22', '20', '18', '14'],
  };

  function createEmptyState() {
    return {
      schemaVersion: 2,
      settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      counters: {},
      nextIds: {
        creditors: 1,
        goods_received: 1,
        settlements: 1,
        settlement_allocations: 1,
        reversals: 1,
        audit_logs: 1,
        cash_deposits: 1,
      },
      creditors: [],
      goods_received: [],
      settlements: [],
      monetary_payments: [],
      metal_adjustments: [],
      settlement_allocations: [],
      reversals: [],
      audit_logs: [],
      // money paid before the rate is cut (Dec 2026)
      cash_deposits: [],
    };
  }

  /** Older saved sessions (schema 1) have no cash deposits: add the empty table. */
  function upgradeState(st) {
    if (!st) return st;
    if (!Array.isArray(st.cash_deposits)) st.cash_deposits = [];
    if (!st.nextIds) st.nextIds = {};
    if (!st.nextIds.cash_deposits) st.nextIds.cash_deposits = 1;
    st.schemaVersion = 2;
    return st;
  }

  var memState = null;

  function loadRawState() {
    try {
      var raw = global.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        memState = upgradeState(JSON.parse(raw));
        return memState;
      }
    } catch (_e) {
      /* ignore sessionStorage errors */
    }
    return memState;
  }

  function persistState(st) {
    memState = st;
    try {
      global.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch (_e) {
      /* ignore sessionStorage errors */
    }
  }

  function cloneState(st) {
    return JSON.parse(JSON.stringify(st));
  }

  function ensureInitialized() {
    var st = loadRawState();
    if (!st) {
      st = createEmptyState();
      persistState(st);
    }
    return st;
  }

  /** Run fn inside an atomic session transaction. Rolls back automatically on throw. */
  var activeDraft = null;
  function tx(fn) {
    if (activeDraft) return fn(activeDraft);
    var base = loadRawState() || createEmptyState();
    return txWithState(base, fn);
  }

  function txWithState(base, fn) {
    var draft = cloneState(base);
    activeDraft = draft;
    try {
      var res = fn(draft);
      persistState(draft);
      return res;
    } finally {
      activeDraft = null;
    }
  }

  function getState() {
    return activeDraft || ensureInitialized();
  }

  function nextId(st, table) {
    var id = st.nextIds[table] || 1;
    st.nextIds[table] = id + 1;
    return id;
  }

  function nextCode(st, prefix, width) {
    var w = width || 4;
    st.counters[prefix] = (st.counters[prefix] || 0) + 1;
    return prefix + '-' + String(st.counters[prefix]).padStart(w, '0');
  }

  function addAudit(st, entry) {
    st.audit_logs.push({
      id: nextId(st, 'audit_logs'),
      at: nowIso(),
      entityType: entry.entityType,
      entityId: entry.entityId,
      entityCode: entry.entityCode || null,
      action: entry.action,
      reason: entry.reason || null,
      before: entry.before === undefined ? null : JSON.parse(JSON.stringify(entry.before)),
      after: entry.after === undefined ? null : JSON.parse(JSON.stringify(entry.after)),
    });
  }

  /* ---------- Settings ---------- */
  function getSettings() {
    var st = getState();
    return Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), JSON.parse(JSON.stringify(st.settings || {})));
  }

  function updateSettings(input) {
    return tx(function (st) {
      var before = Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), st.settings);
      var next = Object.assign({}, before);
      ['businessName', 'tagline', 'address', 'phone', 'gstNumber', 'ownerName'].forEach(function (k) {
        if (input[k] !== undefined) next[k] = String(input[k] == null ? '' : input[k]).trim().slice(0, 200);
      });
      if (!next.businessName) throw badRequest('Business name is required', { businessName: 'Required' });
      if (input.paymentModes !== undefined) {
        var seenM = {};
        var modes = (input.paymentModes || []).map(function (m) { return String(m).trim(); }).filter(function (m) {
          if (!m || seenM[m]) return false;
          seenM[m] = true;
          return true;
        });
        if (modes.length === 0) throw badRequest('At least one payment mode is required', { paymentModes: 'Required' });
        next.paymentModes = modes.slice(0, 20);
      }
      if (input.karatOptions !== undefined) {
        var seenK = {};
        next.karatOptions = (input.karatOptions || []).map(function (k) { return String(k).trim(); }).filter(function (k) {
          if (!k || seenK[k]) return false;
          seenK[k] = true;
          return true;
        }).slice(0, 20);
      }
      if (input.weightRounding !== undefined) {
        if (input.weightRounding !== 'HALF_UP' && input.weightRounding !== 'DOWN') throw badRequest('Invalid rounding mode');
        next.weightRounding = input.weightRounding;
      }
      st.settings = next;
      addAudit(st, { entityType: 'SETTINGS', entityId: 0, action: 'UPDATE', before: before, after: next });
      return JSON.parse(JSON.stringify(next));
    });
  }

  /* ---------- Creditors ---------- */
  function mapCreditor(r) {
    return {
      id: r.id,
      code: r.code,
      businessName: r.business_name,
      nickname: r.nickname,
      city: r.city,
      contactPerson: r.contact_person,
      mobile: r.mobile,
      address: r.address,
      gstNumber: r.gst_number,
      notes: r.notes,
      isActive: !!r.is_active,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function validateCreditor(input, st, excludeId) {
    var v = new Validator();
    var data = {
      business_name: str(input.businessName, 120),
      nickname: str(input.nickname, 40),
      city: str(input.city, 60),
      contact_person: str(input.contactPerson, 80),
      mobile: str(input.mobile, 20),
      address: str(input.address, 300),
      gst_number: (function () { var g = str(input.gstNumber, 15); return g ? g.toUpperCase() : null; })(),
      notes: str(input.notes, 1000),
    };
    if (!data.business_name) v.add('businessName', 'Business name is required');
    if (!data.nickname) v.add('nickname', 'Nickname is required');
    if (!data.city) v.add('city', 'City is required');
    if (data.mobile && !/^[+\d][\d\s-]{6,18}$/.test(data.mobile)) v.add('mobile', 'Enter a valid mobile number');
    if (data.gst_number && !/^[0-9A-Z]{15}$/.test(data.gst_number)) v.add('gstNumber', 'GSTIN must be 15 letters/digits');
    if (data.nickname) {
      var low = data.nickname.toLowerCase();
      var dup = st.creditors.find(function (c) { return c.nickname.toLowerCase() === low && c.id !== (excludeId || -1); });
      if (dup) v.add('nickname', 'Another creditor already uses this nickname');
    }
    v.throwIfInvalid();
    return data;
  }

  function findCreditorRow(st, id) {
    var r = st.creditors.find(function (c) { return c.id === id; });
    if (!r) throw notFound('Creditor');
    return r;
  }

  function getCreditor(id) {
    return mapCreditor(findCreditorRow(getState(), id));
  }

  function listCreditors() {
    var st = getState();
    return st.creditors.slice().sort(function (a, b) {
      return a.nickname.toLowerCase().localeCompare(b.nickname.toLowerCase());
    }).map(mapCreditor);
  }

  function createCreditor(input) {
    return tx(function (st) {
      var d = validateCreditor(input, st);
      var code = nextCode(st, 'CR', 3);
      var now = nowIso();
      var row = {
        id: nextId(st, 'creditors'),
        code: code,
        business_name: d.business_name,
        nickname: d.nickname,
        city: d.city,
        contact_person: d.contact_person,
        mobile: d.mobile,
        address: d.address,
        gst_number: d.gst_number,
        notes: d.notes,
        is_active: 1,
        created_at: now,
        updated_at: now,
      };
      st.creditors.push(row);
      var c = mapCreditor(row);
      addAudit(st, { entityType: 'CREDITOR', entityId: c.id, entityCode: c.code, action: 'CREATE', after: c });
      return c;
    });
  }

  function updateCreditor(id, input) {
    return tx(function (st) {
      var row = findCreditorRow(st, id);
      var before = mapCreditor(row);
      var d = validateCreditor(input, st, id);
      var isActive = input.isActive === undefined ? before.isActive : !!input.isActive;
      row.business_name = d.business_name;
      row.nickname = d.nickname;
      row.city = d.city;
      row.contact_person = d.contact_person;
      row.mobile = d.mobile;
      row.address = d.address;
      row.gst_number = d.gst_number;
      row.notes = d.notes;
      row.is_active = isActive ? 1 : 0;
      row.updated_at = nowIso();
      var after = mapCreditor(row);
      addAudit(st, { entityType: 'CREDITOR', entityId: id, entityCode: after.code, action: 'UPDATE', before: before, after: after });
      return after;
    });
  }

  function assertCreditorUsable(st, id) {
    var c = mapCreditor(findCreditorRow(st, id));
    if (!c.isActive) throw conflict('Creditor ' + c.nickname + ' is inactive');
    return c;
  }

  /* ---------- Goods Received ---------- */
  function mapReversal(r) {
    return {
      id: r.id,
      code: r.code,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      txnAt: r.txn_at,
      createdAt: r.created_at,
    };
  }

  function settledMgForGR(st, grId) {
    var activeStIds = new Set(st.settlements.filter(function (s) { return s.status === 'ACTIVE'; }).map(function (s) { return s.id; }));
    var sum = 0;
    for (var i = 0; i < st.settlement_allocations.length; i++) {
      var a = st.settlement_allocations[i];
      if (a.goods_received_id === grId && activeStIds.has(a.settlement_id)) sum += a.fine_mg;
    }
    return sum;
  }

  function mapGR(st, g) {
    var c = st.creditors.find(function (x) { return x.id === g.creditor_id; });
    var settledMg = settledMgForGR(st, g.id);
    var pending = g.purity_e4 == null; // tunch not known yet
    var outstanding = g.status === 'ACTIVE' && !pending ? g.fine_mg - settledMg : 0;
    return {
      id: g.id,
      code: g.code,
      creditorId: g.creditor_id,
      creditorNickname: c ? c.nickname : '?',
      creditorName: c ? c.business_name : '?',
      metal: g.metal,
      entryKind: g.entry_kind,
      txnAt: g.txn_at,
      pieces: g.pieces,
      kacchaMg: g.kaccha_mg,
      purityE4: g.purity_e4,
      karat: g.karat,
      fineMg: pending ? null : g.fine_mg,
      tunchPending: pending,
      tunchAt: g.tunch_at || null,
      ratePaise: g.rate_paise,
      valuePaise: g.value_paise,
      rounding: g.rounding,
      remarks: g.remarks,
      status: g.status,
      settledMg: settledMg,
      outstandingMg: outstanding,
      outstandingValuePaise: g.rate_paise ? C.valueOf(outstanding, g.rate_paise) : null,
      createdAt: g.created_at,
    };
  }

  function allocationsFor(st, where, id) {
    return st.settlement_allocations
      .filter(function (a) { return (where === 'gr' ? a.goods_received_id : a.settlement_id) === id; })
      .slice()
      .sort(function (a, b) { return a.id - b.id; })
      .map(function (r) {
        var s = st.settlements.find(function (x) { return x.id === r.settlement_id; });
        var g = st.goods_received.find(function (x) { return x.id === r.goods_received_id; });
        return {
          id: r.id,
          settlementId: r.settlement_id,
          settlementCode: s ? s.code : '?',
          goodsReceivedId: r.goods_received_id,
          goodsReceivedCode: g ? g.code : '?',
          fineMg: r.fine_mg,
          amountPaise: r.amount_paise,
          bookValuePaise: r.book_value_paise,
          grRatePaise: g ? g.rate_paise : null,
          grTxnAt: g ? g.txn_at : '',
        };
      });
  }

  function getGR(id) {
    var st = getState();
    var r = st.goods_received.find(function (g) { return g.id === id; });
    if (!r) throw notFound('Goods Received entry');
    return mapGR(st, r);
  }

  function getGRDetail(id) {
    var st = getState();
    var gr = getGR(id);
    var rev = st.reversals.find(function (rv) { return rv.target_type === 'GOODS_RECEIVED' && rv.target_id === id; });
    return Object.assign({}, gr, {
      allocations: allocationsFor(st, 'gr', id),
      reversal: rev ? mapReversal(rev) : null,
    });
  }

  function listGR(f) {
    var st = getState();
    f = f || {};
    var rows = st.goods_received
      .filter(function (g) {
        if (f.creditorId && g.creditor_id !== f.creditorId) return false;
        if (f.metal && g.metal !== f.metal) return false;
        if (f.status && g.status !== f.status) return false;
        if (f.from && g.txn_at < f.from) return false;
        if (f.to && g.txn_at > f.to + 'T23:59') return false;
        return true;
      })
      .slice()
      .sort(function (a, b) {
        if (a.txn_at !== b.txn_at) return a.txn_at < b.txn_at ? 1 : -1;
        return b.id - a.id;
      })
      .map(function (g) { return mapGR(st, g); });
    if (f.outstandingOnly) rows = rows.filter(function (r) { return r.outstandingMg > 0; });
    return rows;
  }

  function eligibleGR(creditorId, metal) {
    return listGR({ creditorId: creditorId, metal: metal, status: 'ACTIVE', outstandingOnly: true }).sort(function (a, b) {
      return a.txnAt === b.txnAt ? a.id - b.id : (a.txnAt < b.txnAt ? -1 : 1);
    });
  }

  function createGR(input) {
    return tx(function (st) {
      var key = str(input.idempotencyKey, 80);
      if (key) {
        var existing = st.goods_received.find(function (g) { return g.idempotency_key === key; });
        if (existing) return mapGR(st, existing);
      }
      var v = new Validator();
      var creditorId = Number(input.creditorId);
      if (!Number.isInteger(creditorId) || creditorId <= 0) v.add('creditorId', 'Select a creditor');
      var metal = input.metal;
      if (metal !== 'GOLD' && metal !== 'SILVER') v.add('metal', 'Select Gold or Silver');
      var entryKind = input.entryKind === 'OPENING' ? 'OPENING' : 'PURCHASE';
      var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
      if (!txnAt) v.add('txnAt', 'Enter a valid date and time');
      var pieces = null;
      if (input.pieces !== undefined && input.pieces !== null && String(input.pieces).trim() !== '') {
        var ps = String(input.pieces).trim();
        if (!/^\d+$/.test(ps)) v.add('pieces', 'Pieces must be a whole number');
        else pieces = Number(ps);
      }
      var kaccha = C.parseWeight(input.kacchaWeight, 'Kaccha weight');
      if (!kaccha.ok) v.add('kacchaWeight', kaccha.error);
      // Tunch is optional: leave it empty when it is not known yet ("tunch pending").
      var tunchGiven = input.purity !== undefined && input.purity !== null && String(input.purity).trim() !== '';
      var purity = tunchGiven ? C.parsePurity(input.purity, 'Purity') : null;
      if (purity && !purity.ok) v.add('purity', purity.error);
      var ratePaise = null;
      if (input.rate !== undefined && input.rate !== null && String(input.rate).trim() !== '') {
        var r = C.parseMoney(input.rate, 'Rate');
        if (!r.ok) v.add('rate', r.error);
        else ratePaise = r.value;
      }
      var karat = metal === 'GOLD' ? str(input.karat, 10) : null;
      var remarks = str(input.remarks, 1000);
      v.throwIfInvalid();

      var weightRounding = (st.settings && st.settings.weightRounding) || 'HALF_UP';
      var kacchaMg = kaccha.value;
      var purityE4 = purity ? purity.value : null;
      var fineMg = purityE4 !== null ? C.fineFromKaccha(kacchaMg, purityE4, weightRounding) : null;
      if (fineMg !== null && fineMg <= 0) throw badRequest('Fine weight rounds to zero – check weight and purity', { kacchaWeight: 'Too small' });
      var valuePaise = ratePaise && fineMg !== null ? C.valueOf(fineMg, ratePaise) : null;

      assertCreditorUsable(st, creditorId);
      var code = nextCode(st, 'GR');
      var row = {
        id: nextId(st, 'goods_received'),
        code: code,
        creditor_id: creditorId,
        metal: metal,
        entry_kind: entryKind,
        txn_at: txnAt,
        pieces: pieces,
        kaccha_mg: kacchaMg,
        purity_e4: purityE4,
        karat: karat,
        fine_mg: fineMg,
        rate_paise: ratePaise,
        value_paise: valuePaise,
        rounding: weightRounding,
        remarks: remarks,
        status: 'ACTIVE',
        idempotency_key: key,
        created_at: nowIso(),
        tunch_at: null,
      };
      st.goods_received.push(row);
      var gr = mapGR(st, row);
      addAudit(st, { entityType: 'GOODS_RECEIVED', entityId: gr.id, entityCode: gr.code, action: 'CREATE', after: gr });
      return gr;
    });
  }

  function updateGRNotes(id, input) {
    return tx(function (st) {
      var row = st.goods_received.find(function (g) { return g.id === id; });
      if (!row) throw notFound('Goods Received entry');
      var before = mapGR(st, row);
      var v = new Validator();
      var pieces = before.pieces;
      if (input.pieces !== undefined) {
        var s = String(input.pieces == null ? '' : input.pieces).trim();
        if (s === '') pieces = null;
        else if (!/^\d+$/.test(s)) v.add('pieces', 'Pieces must be a whole number');
        else pieces = Number(s);
      }
      var karat = input.karat !== undefined ? (before.metal === 'GOLD' ? str(input.karat, 10) : null) : before.karat;
      var remarks = input.remarks !== undefined ? str(input.remarks, 1000) : before.remarks;
      var reason = str(input.reason, 300);
      if (!reason) v.add('reason', 'A reason is required for edits');
      v.throwIfInvalid();

      row.pieces = pieces;
      row.karat = karat;
      row.remarks = remarks;
      var after = mapGR(st, row);
      addAudit(st, {
        entityType: 'GOODS_RECEIVED',
        entityId: id,
        entityCode: after.code,
        action: 'EDIT_NOTES',
        reason: reason,
        before: { pieces: before.pieces, karat: before.karat, remarks: before.remarks },
        after: { pieces: after.pieces, karat: after.karat, remarks: after.remarks },
      });
      return after;
    });
  }

  function voidGR(id, input) {
    var reason = str(input.reason, 300);
    if (!reason) throw badRequest('A reason is required', { reason: 'Required' });
    var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
    if (!txnAt) throw badRequest('Enter a valid date', { txnAt: 'Invalid' });
    return tx(function (st) {
      var row = st.goods_received.find(function (g) { return g.id === id; });
      if (!row) throw notFound('Goods Received entry');
      var gr = mapGR(st, row);
      if (gr.status !== 'ACTIVE') throw conflict(gr.code + ' is already void');
      if (gr.settledMg > 0) throw conflict(gr.code + ' has active settlements against it. Reverse those settlements first.');
      if (txnAt < gr.txnAt) throw badRequest('Reversal date cannot be before the entry date', { txnAt: 'Too early' });
      if (gr.tunchAt && txnAt < gr.tunchAt) throw badRequest('Reversal date cannot be before the tunch was added', { txnAt: 'Too early' });
      var code = nextCode(st, 'RV');
      st.reversals.push({
        id: nextId(st, 'reversals'),
        code: code,
        target_type: 'GOODS_RECEIVED',
        target_id: id,
        reason: reason,
        txn_at: txnAt,
        created_at: nowIso(),
      });
      row.status = 'VOID';
      var after = mapGR(st, row);
      addAudit(st, {
        entityType: 'GOODS_RECEIVED',
        entityId: id,
        entityCode: gr.code,
        action: 'VOID',
        reason: reason,
        before: gr,
        after: Object.assign({}, after, { reversalCode: code }),
      });
      return after;
    });
  }

  /**
   * Add the tunch to an entry saved without it. Allowed once; the kaccha weight then becomes
   * fine weight, payable from the tunch date (shown as its own ledger line).
   */
  function addTunch(id, input) {
    var v = new Validator();
    var purity = C.parsePurity(input.purity, 'Tunch');
    if (!purity.ok) v.add('purity', purity.error);
    var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
    if (!txnAt) v.add('txnAt', 'Enter a valid date and time');
    v.throwIfInvalid();
    return tx(function (st) {
      var row = st.goods_received.find(function (g) { return g.id === id; });
      if (!row) throw notFound('Goods Received entry');
      var gr = mapGR(st, row);
      if (gr.status !== 'ACTIVE') throw conflict(gr.code + ' is void');
      if (!gr.tunchPending) throw conflict(gr.code + ' already has its tunch (' + C.formatPurity(gr.purityE4) + '). Tunch can be added only once.');
      if (txnAt < gr.txnAt) throw badRequest('Tunch date cannot be before the goods were received', { txnAt: 'Too early' });
      var fineMg = C.fineFromKaccha(row.kaccha_mg, purity.value, row.rounding);
      if (fineMg <= 0) throw badRequest('Fine weight rounds to zero – check the tunch', { purity: 'Too small' });
      row.purity_e4 = purity.value;
      row.fine_mg = fineMg;
      row.value_paise = row.rate_paise ? C.valueOf(fineMg, row.rate_paise) : null;
      row.tunch_at = txnAt;
      var after = mapGR(st, row);
      addAudit(st, {
        entityType: 'GOODS_RECEIVED', entityId: id, entityCode: gr.code, action: 'ADD_TUNCH',
        before: { purityE4: null, fineMg: null },
        after: { purityE4: row.purity_e4, fineMg: fineMg, valuePaise: row.value_paise, tunchAt: txnAt },
      });
      return after;
    });
  }

  /* ---------- Cash deposits: money paid now, rate cut later ---------- */
  var DEPOSIT_MODE = 'Cash deposit';

  function mapDeposit(st, d) {
    var c = st.creditors.find(function (x) { return x.id === d.creditor_id; });
    var rev = st.reversals.find(function (rv) { return rv.target_type === 'DEPOSIT' && rv.target_id === d.id; });
    return {
      id: d.id,
      code: d.code,
      creditorId: d.creditor_id,
      creditorNickname: c ? c.nickname : '?',
      creditorName: c ? c.business_name : '?',
      txnAt: d.txn_at,
      amountPaise: d.amount_paise,
      paymentMode: d.payment_mode,
      reference: d.reference,
      remarks: d.remarks,
      status: d.status,
      createdAt: d.created_at,
      reversal: rev ? mapReversal(rev) : null,
    };
  }

  function getDeposit(id) {
    var st = getState();
    var d = st.cash_deposits.find(function (x) { return x.id === id; });
    if (!d) throw notFound('Cash deposit');
    return mapDeposit(st, d);
  }

  function listDeposits(f) {
    var st = getState();
    f = f || {};
    return st.cash_deposits
      .filter(function (d) {
        if (f.creditorId && d.creditor_id !== f.creditorId) return false;
        if (f.status && d.status !== f.status) return false;
        if (f.from && d.txn_at < f.from) return false;
        if (f.to && d.txn_at > f.to + 'T23:59') return false;
        return true;
      })
      .slice()
      .sort(function (a, b) {
        if (a.txn_at !== b.txn_at) return a.txn_at < b.txn_at ? 1 : -1;
        return b.id - a.id;
      })
      .map(function (d) { return mapDeposit(st, d); });
  }

  /** Money used from the deposit by active rate cuts. */
  function depositUsed(st, creditorId) {
    var used = 0;
    st.settlements.forEach(function (s) {
      if (s.creditor_id !== creditorId || s.status !== 'ACTIVE') return;
      var mp = st.monetary_payments.find(function (m) { return m.settlement_id === s.id; });
      if (mp && mp.from_deposit) used += mp.amount_paise;
    });
    return used;
  }

  /** deposit balance = active deposits (optionally only those on/before a date) − money already used from them */
  function depositBalanceIn(st, creditorId, asOf) {
    var dep = 0;
    st.cash_deposits.forEach(function (d) {
      if (d.creditor_id === creditorId && d.status === 'ACTIVE' && (!asOf || d.txn_at <= asOf)) dep += d.amount_paise;
    });
    return dep - depositUsed(st, creditorId);
  }

  function createDeposit(input) {
    return tx(function (st) {
      var key = str(input.idempotencyKey, 80);
      if (key) {
        var existing = st.cash_deposits.find(function (d) { return d.idempotency_key === key; });
        if (existing) return mapDeposit(st, existing);
      }
      var settings = Object.assign({}, DEFAULT_SETTINGS, st.settings);
      var v = new Validator();
      var creditorId = Number(input.creditorId);
      if (!Number.isInteger(creditorId) || creditorId <= 0) v.add('creditorId', 'Select a firm');
      var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
      if (!txnAt) v.add('txnAt', 'Enter a valid date and time');
      var a = C.parseMoney(input.amount, 'Amount');
      if (!a.ok) v.add('amount', a.error);
      var paymentMode = str(input.paymentMode, 40);
      if (!paymentMode) v.add('paymentMode', 'Select a payment mode');
      else if (settings.paymentModes.indexOf(paymentMode) === -1) v.add('paymentMode', 'Unknown payment mode');
      var reference = str(input.reference, 80);
      var remarks = str(input.remarks, 1000);
      v.throwIfInvalid();
      assertCreditorUsable(st, creditorId);
      var row = {
        id: nextId(st, 'cash_deposits'),
        code: nextCode(st, 'CD'),
        creditor_id: creditorId,
        txn_at: txnAt,
        amount_paise: a.value,
        payment_mode: paymentMode,
        reference: reference,
        remarks: remarks,
        status: 'ACTIVE',
        idempotency_key: key,
        created_at: nowIso(),
      };
      st.cash_deposits.push(row);
      var d = mapDeposit(st, row);
      addAudit(st, { entityType: 'DEPOSIT', entityId: d.id, entityCode: d.code, action: 'CREATE', after: d });
      return d;
    });
  }

  /** Only the part of the deposit not yet used in rate cutting can be reversed. */
  function reverseDeposit(id, input) {
    var reason = str(input.reason, 300);
    if (!reason) throw badRequest('A reason is required', { reason: 'Required' });
    var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
    if (!txnAt) throw badRequest('Enter a valid date', { txnAt: 'Invalid' });
    return tx(function (st) {
      var row = st.cash_deposits.find(function (d) { return d.id === id; });
      if (!row) throw notFound('Cash deposit');
      var d = mapDeposit(st, row);
      if (d.status !== 'ACTIVE') throw conflict(d.code + ' is already reversed');
      if (txnAt < d.txnAt) throw badRequest('Reversal date cannot be before the deposit date', { txnAt: 'Too early' });
      var bal = depositBalanceIn(st, d.creditorId, null);
      if (bal < d.amountPaise) {
        throw conflict(d.code + ' cannot be reversed: only ' + C.formatINR(bal) + " of this firm's deposit is unused. Reverse the rate cuts that used the deposit first.");
      }
      var code = nextCode(st, 'RV');
      st.reversals.push({ id: nextId(st, 'reversals'), code: code, target_type: 'DEPOSIT', target_id: id, reason: reason, txn_at: txnAt, created_at: nowIso() });
      row.status = 'REVERSED';
      var after = mapDeposit(st, row);
      addAudit(st, { entityType: 'DEPOSIT', entityId: id, entityCode: d.code, action: 'REVERSE', reason: reason, before: { status: d.status }, after: { status: after.status, reversalCode: code } });
      return after;
    });
  }

  /* ---------- Settlements / Rate Cutting ---------- */
  function mapSettlement(st, s) {
    var c = st.creditors.find(function (x) { return x.id === s.creditor_id; });
    var mp = st.monetary_payments.find(function (x) { return x.settlement_id === s.id; });
    var ma = st.metal_adjustments.find(function (x) { return x.settlement_id === s.id; });
    var rev = st.reversals.find(function (rv) { return rv.target_type === 'SETTLEMENT' && rv.target_id === s.id; });
    return {
      id: s.id,
      code: s.code,
      creditorId: s.creditor_id,
      creditorNickname: c ? c.nickname : '?',
      creditorName: c ? c.business_name : '?',
      metal: s.metal,
      method: s.method,
      txnAt: s.txn_at,
      totalFineMg: s.total_fine_mg,
      rounding: s.rounding,
      remarks: s.remarks,
      status: s.status,
      createdAt: s.created_at,
      amountPaise: mp ? mp.amount_paise : null,
      ratePaise: mp ? mp.rate_paise : null,
      paymentMode: mp ? mp.payment_mode : null,
      reference: mp ? mp.reference : null,
      fromDeposit: !!(mp && mp.from_deposit),
      adjKacchaMg: ma ? ma.kaccha_mg : null,
      adjPurityE4: ma ? ma.purity_e4 : null,
      allocations: allocationsFor(st, 'settlement', s.id),
      reversal: rev ? mapReversal(rev) : null,
    };
  }

  function getSettlement(id) {
    var st = getState();
    var r = st.settlements.find(function (s) { return s.id === id; });
    if (!r) throw notFound('Settlement');
    return mapSettlement(st, r);
  }

  function listSettlements(f) {
    var st = getState();
    f = f || {};
    return st.settlements
      .filter(function (s) {
        if (f.creditorId && s.creditor_id !== f.creditorId) return false;
        if (f.metal && s.metal !== f.metal) return false;
        if (f.method && s.method !== f.method) return false;
        if (f.status && s.status !== f.status) return false;
        if (f.from && s.txn_at < f.from) return false;
        if (f.to && s.txn_at > f.to + 'T23:59') return false;
        return true;
      })
      .slice()
      .sort(function (a, b) {
        if (a.txn_at !== b.txn_at) return a.txn_at < b.txn_at ? 1 : -1;
        return b.id - a.id;
      })
      .map(function (s) { return mapSettlement(st, s); });
  }

  function lastRates(creditorId, metal) {
    var st = getState();
    var findLast = function (cid) {
      var list = st.settlements
        .filter(function (s) { return s.status === 'ACTIVE' && s.metal === metal && s.method === 'MONETARY' && (!cid || s.creditor_id === cid); })
        .slice()
        .sort(function (a, b) {
          if (a.txn_at !== b.txn_at) return a.txn_at < b.txn_at ? 1 : -1;
          return b.id - a.id;
        });
      var s = list[0];
      if (!s) return null;
      var mp = st.monetary_payments.find(function (x) { return x.settlement_id === s.id; });
      var c = st.creditors.find(function (x) { return x.id === s.creditor_id; });
      if (!mp) return null;
      return { code: s.code, txnAt: s.txn_at, ratePaise: mp.rate_paise, nickname: c ? c.nickname : '?' };
    };
    return {
      creditor: creditorId ? findLast(creditorId) : null,
      any: findLast(null),
    };
  }

  function createSettlement(input) {
    return tx(function (st) {
      var key = str(input.idempotencyKey, 80);
      if (key) {
        var existing = st.settlements.find(function (s) { return s.idempotency_key === key; });
        if (existing) return mapSettlement(st, existing);
      }
      var settings = Object.assign({}, DEFAULT_SETTINGS, st.settings);
      var rounding = settings.weightRounding;
      var v = new Validator();
      var creditorId = Number(input.creditorId);
      if (!Number.isInteger(creditorId) || creditorId <= 0) v.add('creditorId', 'Select a creditor');
      var metal = input.metal;
      if (metal !== 'GOLD' && metal !== 'SILVER') v.add('metal', 'Select Gold or Silver');
      var method = input.method;
      if (method !== 'MONETARY' && method !== 'METAL') v.add('method', 'Select a settlement method');
      var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
      if (!txnAt) v.add('txnAt', 'Enter a valid date and time');
      var remarks = str(input.remarks, 1000);

      var totalFineMg = 0;
      var amountPaise = 0;
      var ratePaise = 0;
      var paymentMode = null;
      var reference = null;
      var adjKacchaMg = 0;
      var adjPurityE4 = 0;
      var fromDeposit = method === 'MONETARY' && (input.fromDeposit === true || input.fromDeposit === 1 || input.fromDeposit === '1');

      if (method === 'MONETARY') {
        var a = C.parseMoney(input.amount, 'Settlement amount');
        if (!a.ok) v.add('amount', a.error);
        else amountPaise = a.value;
        var r = C.parseMoney(input.rate, 'Metal rate');
        if (!r.ok) v.add('rate', r.error);
        else ratePaise = r.value;
        if (fromDeposit) {
          // The money was already paid as a cash deposit; this only cuts the rate on it.
          paymentMode = DEPOSIT_MODE;
        } else {
          paymentMode = str(input.paymentMode, 40);
          if (!paymentMode) v.add('paymentMode', 'Select a payment mode');
          else if (settings.paymentModes.indexOf(paymentMode) === -1) v.add('paymentMode', 'Unknown payment mode');
        }
        reference = str(input.reference, 80);
        if (a.ok && r.ok) {
          totalFineMg = C.fineFromAmount(amountPaise, ratePaise, rounding);
          if (totalFineMg <= 0) v.add('amount', 'Amount is too small to settle any fine weight at this rate');
        }
      } else if (method === 'METAL') {
        var k = C.parseWeight(input.adjKacchaWeight, 'Adjusted kaccha weight');
        if (!k.ok) v.add('adjKacchaWeight', k.error);
        else adjKacchaMg = k.value;
        var p = C.parsePurity(input.adjPurity, 'Purity');
        if (!p.ok) v.add('adjPurity', p.error);
        else adjPurityE4 = p.value;
        if (k.ok && p.ok) {
          totalFineMg = C.fineFromKaccha(adjKacchaMg, adjPurityE4, rounding);
          if (totalFineMg <= 0) v.add('adjKacchaWeight', 'Fine weight rounds to zero');
        }
      }

      var rawAllocs = Array.isArray(input.allocations) ? input.allocations : [];
      var allocs = [];
      var seen = {};
      rawAllocs.forEach(function (item, i) {
        var grId = Number(item.goodsReceivedId);
        if (!Number.isInteger(grId) || grId <= 0) { v.add('allocations.' + i, 'Invalid entry'); return; }
        if (seen[grId]) { v.add('allocations.' + i, 'Entry selected twice'); return; }
        seen[grId] = true;
        var w = C.parseWeight(item.fineWeight, 'Allocated weight');
        if (!w.ok) { v.add('alloc.' + grId, w.error); return; }
        allocs.push({ grId: grId, mg: w.value });
      });
      if (rawAllocs.length === 0) v.add('allocations', 'Select at least one Goods Received entry');
      v.throwIfInvalid();

      var allocatedMg = allocs.reduce(function (s, x) { return s + x.mg; }, 0);
      if (allocatedMg !== totalFineMg) {
        throw badRequest(
          'Allocated ' + C.formatGrams(allocatedMg) + ' must equal the settled fine weight of ' + C.formatGrams(totalFineMg),
          { allocations: 'Allocation does not match the settled weight' }
        );
      }

      assertCreditorUsable(st, creditorId);
      if (fromDeposit) {
        var available = depositBalanceIn(st, creditorId, txnAt);
        if (amountPaise > available) {
          throw badRequest(
            available <= 0
              ? 'This firm has no cash deposit to use on this date'
              : 'Only ' + C.formatINR(available) + ' of cash deposit is available for this firm on this date',
            { amount: 'More than the cash deposit' }
          );
        }
      }
      var prepared = allocs.map(function (item) {
        var grRow = st.goods_received.find(function (g) { return g.id === item.grId; });
        if (!grRow) throw notFound('Goods Received entry');
        var gr = mapGR(st, grRow);
        if (gr.creditorId !== creditorId) throw badRequest(gr.code + ' does not belong to the selected creditor');
        if (gr.metal !== metal) throw badRequest(gr.code + ' is ' + gr.metal.toLowerCase() + ', not ' + metal.toLowerCase());
        if (gr.status !== 'ACTIVE') throw conflict(gr.code + ' is void and cannot be settled');
        if (gr.tunchPending) {
          var tf = {};
          tf['alloc.' + gr.id] = 'Tunch pending';
          throw badRequest(gr.code + ': add the tunch first. Rate cannot be cut on kaccha weight.', tf);
        }
        if (gr.tunchAt && txnAt < gr.tunchAt) {
          throw badRequest('Settlement date cannot be before the tunch of ' + gr.code + ' was added (' + gr.tunchAt.replace('T', ' ') + ')', { txnAt: 'Too early' });
        }
        if (item.mg > gr.outstandingMg) {
          var f = {};
          f['alloc.' + gr.id] = 'Exceeds outstanding';
          throw badRequest(gr.code + ': allocating ' + C.formatGrams(item.mg) + ' exceeds its outstanding ' + C.formatGrams(gr.outstandingMg), f);
        }
        if (txnAt < gr.txnAt) {
          throw badRequest('Settlement date cannot be before ' + gr.code + ' was received (' + gr.txnAt.replace('T', ' ') + ')', { txnAt: 'Too early' });
        }
        var book = gr.ratePaise ? C.valueOf(gr.outstandingMg, gr.ratePaise) - C.valueOf(gr.outstandingMg - item.mg, gr.ratePaise) : null;
        return { gr: gr, mg: item.mg, book: book };
      });

      var shares = method === 'MONETARY'
        ? C.splitProportional(amountPaise, prepared.map(function (x) { return x.mg; }))
        : prepared.map(function () { return null; });

      var code = nextCode(st, 'RC');
      var sid = nextId(st, 'settlements');
      var sRow = {
        id: sid,
        code: code,
        creditor_id: creditorId,
        metal: metal,
        method: method,
        txn_at: txnAt,
        total_fine_mg: totalFineMg,
        rounding: rounding,
        remarks: remarks,
        status: 'ACTIVE',
        idempotency_key: key,
        created_at: nowIso(),
      };
      st.settlements.push(sRow);

      if (method === 'MONETARY') {
        st.monetary_payments.push({
          settlement_id: sid,
          amount_paise: amountPaise,
          rate_paise: ratePaise,
          payment_mode: paymentMode,
          reference: reference,
          from_deposit: fromDeposit ? 1 : 0,
        });
      } else {
        st.metal_adjustments.push({
          settlement_id: sid,
          kaccha_mg: adjKacchaMg,
          purity_e4: adjPurityE4,
          fine_mg: totalFineMg,
        });
      }

      prepared.forEach(function (pItem, i) {
        st.settlement_allocations.push({
          id: nextId(st, 'settlement_allocations'),
          settlement_id: sid,
          goods_received_id: pItem.gr.id,
          fine_mg: pItem.mg,
          amount_paise: shares[i],
          book_value_paise: pItem.book,
        });
      });

      var created = mapSettlement(st, sRow);
      addAudit(st, { entityType: 'SETTLEMENT', entityId: sid, entityCode: code, action: 'CREATE', after: created });
      return created;
    });
  }

  function reverseSettlement(id, input) {
    var reason = str(input.reason, 300);
    if (!reason) throw badRequest('A reason is required', { reason: 'Required' });
    var txnAt = parseTxnAt(input.txnAt != null ? input.txnAt : C.localNowInput());
    if (!txnAt) throw badRequest('Enter a valid date', { txnAt: 'Invalid' });
    return tx(function (st) {
      var sRow = st.settlements.find(function (s) { return s.id === id; });
      if (!sRow) throw notFound('Settlement');
      var existing = mapSettlement(st, sRow);
      if (existing.status !== 'ACTIVE') throw conflict(existing.code + ' is already reversed');
      if (txnAt < existing.txnAt) throw badRequest('Reversal date cannot be before the settlement date', { txnAt: 'Too early' });
      var code = nextCode(st, 'RV');
      st.reversals.push({
        id: nextId(st, 'reversals'),
        code: code,
        target_type: 'SETTLEMENT',
        target_id: id,
        reason: reason,
        txn_at: txnAt,
        created_at: nowIso(),
      });
      sRow.status = 'REVERSED';
      var after = mapSettlement(st, sRow);
      addAudit(st, {
        entityType: 'SETTLEMENT',
        entityId: id,
        entityCode: existing.code,
        action: 'REVERSE',
        reason: reason,
        before: { status: existing.status },
        after: { status: after.status, reversalCode: code },
      });
      return after;
    });
  }

  /* ---------- Ledger Replay Engine ---------- */
  function loadEvents(st, scope) {
    scope = scope || {};
    var cMap = {};
    st.creditors.forEach(function (c) { cMap[c.id] = c; });
    var grMap = {};
    st.goods_received.forEach(function (g) { grMap[g.id] = g; });
    var mpMap = {};
    st.monetary_payments.forEach(function (m) { mpMap[m.settlement_id] = m; });
    var maMap = {};
    st.metal_adjustments.forEach(function (m) { maMap[m.settlement_id] = m; });

    var allocBySt = {};
    st.settlement_allocations
      .slice()
      .sort(function (a, b) { return a.id - b.id; })
      .forEach(function (a) {
        if (!allocBySt[a.settlement_id]) allocBySt[a.settlement_id] = [];
        var g = grMap[a.goods_received_id];
        allocBySt[a.settlement_id].push(Object.assign({}, a, { gr_code: g ? g.code : '?' }));
      });

    var revFor = {};
    st.reversals.forEach(function (r) { revFor[r.target_type + ':' + r.target_id] = r; });

    var events = [];
    st.goods_received.forEach(function (g) {
      if (scope.creditorId && g.creditor_id !== scope.creditorId) return;
      if (scope.metal && g.metal !== scope.metal) return;
      var c = cMap[g.creditor_id];
      var nick = c ? c.nickname : '?';
      var rev = revFor['GOODS_RECEIVED:' + g.id];
      var pendingNow = g.purity_e4 == null; // tunch still not known
      var tunchLater = !pendingNow && !!g.tunch_at; // received kaccha-only, tunch added afterwards
      var kacchaOnly = pendingNow || tunchLater;
      var parts = [g.entry_kind === 'OPENING' ? 'Opening balance' : 'Goods received'];
      if (kacchaOnly) parts.push('tunch pending');
      if (g.karat) parts.push(g.karat + 'KT');
      if (g.pieces != null) parts.push(g.pieces + ' pcs');
      events.push({
        txnAt: g.txn_at, createdAt: g.created_at, order: 0, seq: g.id,
        category: g.entry_kind === 'OPENING' ? 'OPENING' : 'GOODS_RECEIVED',
        code: g.code, refType: 'GOODS_RECEIVED', refId: g.id,
        creditorId: g.creditor_id, creditorNickname: nick, metal: g.metal,
        description: parts.join(' · '), kacchaMg: g.kaccha_mg, purityE4: kacchaOnly ? null : g.purity_e4, ratePaise: g.rate_paise,
        receivedValuePaise: kacchaOnly ? null : g.value_paise, paidPaise: null, reversesCode: null, reversedByCode: rev ? rev.code : null,
        remarks: g.remarks,
        deltas: kacchaOnly ? [] : [{ grId: g.id, mg: g.fine_mg }],
        pending: kacchaOnly ? [{ grId: g.id, mg: g.kaccha_mg }] : [],
        allocations: [],
        register: { id: g.id, code: g.code, creditorId: g.creditor_id, metal: g.metal, ratePaise: g.rate_paise, outstandingMg: 0, pendingKacchaMg: 0 },
      });
      if (tunchLater) {
        // Kaccha becomes fine on the day the tunch is added.
        events.push({
          txnAt: g.tunch_at, createdAt: g.tunch_at, order: 0, seq: g.id,
          category: 'TUNCH', code: g.code, refType: 'GOODS_RECEIVED', refId: g.id,
          creditorId: g.creditor_id, creditorNickname: nick, metal: g.metal,
          description: 'Tunch added to ' + g.code + ' · ' + C.formatGrams(g.kaccha_mg) + ' kaccha @ ' + C.formatPurity(g.purity_e4),
          kacchaMg: g.kaccha_mg, purityE4: g.purity_e4, ratePaise: g.rate_paise, receivedValuePaise: g.value_paise, paidPaise: null,
          reversesCode: null, reversedByCode: rev ? rev.code : null, remarks: null,
          deltas: [{ grId: g.id, mg: g.fine_mg }], pending: [{ grId: g.id, mg: -g.kaccha_mg }], allocations: [],
        });
      }
      if (rev) {
        events.push({
          txnAt: rev.txn_at, createdAt: rev.created_at, order: 2, seq: rev.id,
          category: 'VOID', code: rev.code, refType: 'GOODS_RECEIVED', refId: g.id,
          creditorId: g.creditor_id, creditorNickname: nick, metal: g.metal,
          description: 'Void of ' + g.code + ' · ' + rev.reason, kacchaMg: null, purityE4: null, ratePaise: g.rate_paise,
          receivedValuePaise: g.value_paise != null ? -g.value_paise : null, paidPaise: null,
          reversesCode: g.code, reversedByCode: null, remarks: rev.reason,
          deltas: pendingNow ? [] : [{ grId: g.id, mg: -g.fine_mg }],
          pending: pendingNow ? [{ grId: g.id, mg: -g.kaccha_mg }] : [],
          allocations: [],
        });
      }
    });

    // Cash deposits belong to no metal: shown only when the view is not limited to one metal.
    if (!scope.metal) {
      (st.cash_deposits || []).forEach(function (d) {
        if (scope.creditorId && d.creditor_id !== scope.creditorId) return;
        var c = cMap[d.creditor_id];
        var nick = c ? c.nickname : '?';
        var rev = revFor['DEPOSIT:' + d.id];
        events.push({
          txnAt: d.txn_at, createdAt: d.created_at, order: 1, seq: d.id,
          category: 'DEPOSIT', code: d.code, refType: 'DEPOSIT', refId: d.id,
          creditorId: d.creditor_id, creditorNickname: nick, metal: null,
          description: 'Cash deposit · rate not cut yet · ' + d.payment_mode + (d.reference ? ' · Ref ' + d.reference : ''),
          kacchaMg: null, purityE4: null, ratePaise: null, receivedValuePaise: null, paidPaise: d.amount_paise,
          reversesCode: null, reversedByCode: rev ? rev.code : null, remarks: d.remarks, deltas: [], allocations: [],
          depositDelta: d.amount_paise,
        });
        if (rev) {
          events.push({
            txnAt: rev.txn_at, createdAt: rev.created_at, order: 2, seq: rev.id,
            category: 'REVERSAL', code: rev.code, refType: 'DEPOSIT', refId: d.id,
            creditorId: d.creditor_id, creditorNickname: nick, metal: null,
            description: 'Reversal of ' + d.code + ' · ' + rev.reason, kacchaMg: null, purityE4: null, ratePaise: null,
            receivedValuePaise: null, paidPaise: -d.amount_paise, reversesCode: d.code, reversedByCode: null, remarks: rev.reason,
            deltas: [], allocations: [], depositDelta: -d.amount_paise,
          });
        }
      });
    }

    st.settlements.forEach(function (s) {
      if (scope.creditorId && s.creditor_id !== scope.creditorId) return;
      if (scope.metal && s.metal !== scope.metal) return;
      var c = cMap[s.creditor_id];
      var nick = c ? c.nickname : '?';
      var rev = revFor['SETTLEMENT:' + s.id];
      var mp = mpMap[s.id];
      var ma = maMap[s.id];
      var al = allocBySt[s.id] || [];
      var allocations = al.map(function (a) { return { code: a.gr_code, fineMg: a.fine_mg, amountPaise: a.amount_paise }; });
      var monetary = s.method === 'MONETARY';
      // Money taken from a cash deposit was already counted as paid on the deposit day.
      var fromDep = monetary && !!mp.from_deposit;
      var depOk = fromDep && !scope.metal; // deposit balance is only tracked in all-metal views
      var description = monetary
        ? (fromDep
          ? 'Rate cut @ ' + C.formatRate(mp.rate_paise) + ' · from cash deposit ' + C.formatINR(mp.amount_paise)
          : 'Rate cut @ ' + C.formatRate(mp.rate_paise) + ' · ' + mp.payment_mode + (mp.reference ? ' · Ref ' + mp.reference : ''))
        : ('Metal adjustment · ' + C.formatGrams(ma.kaccha_mg) + ' @ ' + C.formatPurity(ma.purity_e4));
      events.push({
        txnAt: s.txn_at, createdAt: s.created_at, order: 1, seq: s.id,
        category: monetary ? 'MONETARY' : 'METAL', code: s.code, refType: 'SETTLEMENT', refId: s.id,
        creditorId: s.creditor_id, creditorNickname: nick, metal: s.metal, description: description,
        kacchaMg: monetary ? null : ma.kaccha_mg, purityE4: monetary ? null : ma.purity_e4,
        ratePaise: monetary ? mp.rate_paise : null,
        receivedValuePaise: null, paidPaise: monetary && !fromDep ? mp.amount_paise : null,
        reversesCode: null, reversedByCode: rev ? rev.code : null, remarks: s.remarks,
        deltas: al.map(function (a) { return { grId: a.goods_received_id, mg: -a.fine_mg }; }),
        allocations: allocations,
        depositDelta: depOk ? -mp.amount_paise : undefined,
      });
      if (rev) {
        events.push({
          txnAt: rev.txn_at, createdAt: rev.created_at, order: 2, seq: rev.id,
          category: 'REVERSAL', code: rev.code, refType: 'SETTLEMENT', refId: s.id,
          creditorId: s.creditor_id, creditorNickname: nick, metal: s.metal,
          description: 'Reversal of ' + s.code + ' · ' + rev.reason + (fromDep ? ' · money goes back to cash deposit' : ''), kacchaMg: null, purityE4: null,
          ratePaise: monetary ? mp.rate_paise : null,
          receivedValuePaise: null, paidPaise: monetary && !fromDep ? -mp.amount_paise : null,
          reversesCode: s.code, reversedByCode: null, remarks: rev.reason,
          deltas: al.map(function (a) { return { grId: a.goods_received_id, mg: a.fine_mg }; }),
          allocations: allocations.map(function (a) { return Object.assign({}, a, { amountPaise: a.amountPaise != null ? -a.amountPaise : null }); }),
          depositDelta: depOk ? mp.amount_paise : undefined,
        });
      }
    });

    events.sort(function (a, b) {
      if (a.txnAt !== b.txnAt) return a.txnAt < b.txnAt ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      if (a.order !== b.order) return a.order - b.order;
      return a.seq - b.seq;
    });
    return events;
  }

  function replay(events, until) {
    var state = new Map();
    var bal = { GOLD: { mg: 0, book: 0 }, SILVER: { mg: 0, book: 0 } };
    var deposit = {};
    var rows = [];
    var limit = until ? (until.length === 10 ? until + 'T23:59' : until) : null;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (limit && e.txnAt > limit) break;
      if (e.register) state.set(e.register.id, Object.assign({}, e.register));
      var fineDelta = 0;
      var bookDelta = 0;
      for (var j = 0; j < e.deltas.length; j++) {
        var d = e.deltas[j];
        var g = state.get(d.grId);
        if (!g) continue;
        var before = g.outstandingMg;
        g.outstandingMg += d.mg;
        fineDelta += d.mg;
        if (g.ratePaise) bookDelta += C.valueOf(g.outstandingMg, g.ratePaise) - C.valueOf(before, g.ratePaise);
      }
      (e.pending || []).forEach(function (pd) {
        var pg = state.get(pd.grId);
        if (pg) pg.pendingKacchaMg += pd.mg;
      });
      var depositBalance = null;
      if (e.depositDelta !== undefined) {
        depositBalance = (deposit[e.creditorId] || 0) + e.depositDelta;
        deposit[e.creditorId] = depositBalance;
      }
      if (e.metal) {
        bal[e.metal].mg += fineDelta;
        bal[e.metal].book += bookDelta;
      }
      rows.push({
        key: e.category + ':' + e.code,
        txnAt: e.txnAt, category: e.category, code: e.code, refType: e.refType, refId: e.refId,
        reversesCode: e.reversesCode, reversedByCode: e.reversedByCode,
        creditorId: e.creditorId, creditorNickname: e.creditorNickname,
        metal: e.metal, description: e.description, kacchaMg: e.kacchaMg, purityE4: e.purityE4,
        fineDeltaMg: fineDelta, ratePaise: e.ratePaise,
        receivedValuePaise: e.receivedValuePaise, paidPaise: e.paidPaise, bookDeltaPaise: bookDelta,
        balanceMg: e.metal ? bal[e.metal].mg : 0, balanceBookPaise: e.metal ? bal[e.metal].book : 0,
        depositBalancePaise: depositBalance,
        allocations: e.allocations, remarks: e.remarks,
      });
    }
    return { rows: rows, state: state };
  }

  function getLedger(q) {
    var st = getState();
    q = q || {};
    var events = loadEvents(st, { creditorId: q.creditorId, metal: q.metal });
    var rep = replay(events, q.to);
    var zero = function () { return { GOLD: { mg: 0, bookPaise: 0 }, SILVER: { mg: 0, bookPaise: 0 } }; };
    var opening = zero();
    var closing = zero();
    var shown = [];
    for (var i = 0; i < rep.rows.length; i++) {
      var r = rep.rows[i];
      if (r.metal) closing[r.metal] = { mg: r.balanceMg, bookPaise: r.balanceBookPaise };
      if (q.from && r.txnAt < q.from) {
        if (r.metal) opening[r.metal] = { mg: r.balanceMg, bookPaise: r.balanceBookPaise };
        continue;
      }
      if (q.categories && q.categories.length && q.categories.indexOf(r.category) === -1) continue;
      shown.push(r);
    }
    var totals = { receivedFineMg: 0, settledFineMg: 0, receivedValuePaise: 0, paidPaise: 0 };
    shown.forEach(function (row) {
      if (row.fineDeltaMg > 0) totals.receivedFineMg += row.category === 'REVERSAL' ? 0 : row.fineDeltaMg;
      if (row.category === 'MONETARY' || row.category === 'METAL') totals.settledFineMg += -row.fineDeltaMg;
      if (row.category === 'REVERSAL') totals.settledFineMg -= row.fineDeltaMg;
      if (row.category === 'VOID') totals.receivedFineMg += row.fineDeltaMg;
      totals.receivedValuePaise += row.receivedValuePaise || 0;
      totals.paidPaise += row.paidPaise || 0;
    });
    return {
      creditorId: q.creditorId || null,
      from: q.from || null,
      to: q.to || null,
      opening: opening,
      closing: closing,
      rows: shown,
      totals: totals,
    };
  }

  /* ---------- Analytics ---------- */
  function emptyBalance() { return { outstandingMg: 0, bookValuePaise: 0, unvaluedMg: 0, pendingKacchaMg: 0, pendingCount: 0 }; }

  function creditorsWithBalances() {
    var st = getState();
    var rep = replay(loadEvents(st, {}), null);
    var map = new Map();
    rep.state.forEach(function (g) {
      var entry = map.get(g.creditorId) || { GOLD: emptyBalance(), SILVER: emptyBalance() };
      var b = entry[g.metal];
      b.outstandingMg += g.outstandingMg;
      if (g.ratePaise) b.bookValuePaise += C.valueOf(g.outstandingMg, g.ratePaise);
      else b.unvaluedMg += g.outstandingMg;
      if (g.pendingKacchaMg > 0) {
        b.pendingKacchaMg += g.pendingKacchaMg;
        b.pendingCount++;
      }
      map.set(g.creditorId, entry);
    });

    // Money paid = cash deposits + direct rate-cut payments (money used from a deposit is not counted again).
    var mpBySt = {};
    st.monetary_payments.forEach(function (m) { if (!m.from_deposit) mpBySt[m.settlement_id] = m.amount_paise; });

    return listCreditors().map(function (c) {
      var b = map.get(c.id) || { GOLD: emptyBalance(), SILVER: emptyBalance() };
      var recVal = 0;
      var entryCount = 0;
      var lastAt = null;
      st.goods_received.forEach(function (g) {
        if (g.creditor_id === c.id) {
          if (g.status === 'ACTIVE') {
            recVal += g.value_paise || 0;
            entryCount++;
          }
          if (!lastAt || g.txn_at > lastAt) lastAt = g.txn_at;
        }
      });
      var paid = 0;
      st.settlements.forEach(function (s) {
        if (s.creditor_id === c.id) {
          if (s.status === 'ACTIVE' && mpBySt[s.id]) paid += mpBySt[s.id];
          if (!lastAt || s.txn_at > lastAt) lastAt = s.txn_at;
        }
      });
      (st.cash_deposits || []).forEach(function (d) {
        if (d.creditor_id === c.id) {
          if (d.status === 'ACTIVE') paid += d.amount_paise;
          if (!lastAt || d.txn_at > lastAt) lastAt = d.txn_at;
        }
      });
      return Object.assign({}, c, {
        gold: b.GOLD,
        silver: b.SILVER,
        totalReceivedValuePaise: recVal,
        totalPaidPaise: paid,
        depositBalancePaise: depositBalanceIn(st, c.id, null),
        entryCount: entryCount,
        lastActivityAt: lastAt,
      });
    });
  }

  function getCreditorWithBalances(id) {
    getCreditor(id);
    return creditorsWithBalances().find(function (c) { return c.id === id; });
  }

  /* ---------- Audit & Demo ---------- */
  function getAudit(limit) {
    var st = getState();
    var lim = Math.min(limit || 500, 2000);
    return st.audit_logs.slice().reverse().slice(0, lim);
  }

  function isEmptyState(st) {
    return st.creditors.length + st.goods_received.length + (st.cash_deposits || []).length === 0;
  }

  function isEmpty() {
    return isEmptyState(getState());
  }

  function demoAt(daysAgo, hh, mm) {
    var d = new Date();
    d.setDate(d.getDate() - daysAgo);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(hh || 11) + ':' + p(mm || 0);
  }

  function loadDemoInternal(st) {
    if (!isEmptyState(st)) throw conflict('Sample data can only be loaded into an empty database');
    var rounding = (st.settings && st.settings.weightRounding) || 'HALF_UP';

    var ganesh = createCreditor({ businessName: 'Shree Ganesh Bullion', nickname: 'Ganesh', city: 'Jaipur', contactPerson: 'Mahesh Agarwal', mobile: '9829012345', gstNumber: '08AABCS1234F1Z5' });
    var maha = createCreditor({ businessName: 'Mahalaxmi Gold House', nickname: 'Mahalaxmi', city: 'Mumbai', contactPerson: 'Ketan Shah', mobile: '9820054321' });
    var raj = createCreditor({ businessName: 'Raj Silver Traders', nickname: 'Raj Silver', city: 'Agra', contactPerson: 'Rajesh Gupta', mobile: '9412233445' });
    var kundan = createCreditor({ businessName: 'Kundan Refinery', nickname: 'Kundan', city: 'Ahmedabad', mobile: '9898011122' });
    var om = createCreditor({ businessName: 'Om Chains Pvt Ltd', nickname: 'Om Chains', city: 'Rajkot', contactPerson: 'Bhavesh Patel', notes: 'Chains and mangalsutra supplier' });

    var gr = function (creditorId, metal, daysAgo, kaccha, purity, rate, extra) {
      return createGR(Object.assign({ creditorId: creditorId, metal: metal, txnAt: demoAt(daysAgo, 11, daysAgo % 50), kacchaWeight: kaccha, purity: purity, rate: rate }, extra || {}));
    };

    var g1 = gr(ganesh.id, 'GOLD', 210, '1000', '97', '9450', { karat: '24', pieces: 1, remarks: 'Bar – tested 97%' });
    var g2 = gr(ganesh.id, 'GOLD', 150, '250.500', '91.67', '9600', { karat: '22', pieces: 18 });
    var g3 = gr(maha.id, 'GOLD', 185, '640.250', '92', '9500', { karat: '22', pieces: 42, remarks: 'Bangles lot' });
    var g4 = gr(maha.id, 'GOLD', 95, '420', '99.5', '9900', { karat: '24', pieces: 2 });
    var s1 = gr(raj.id, 'SILVER', 200, '12500', '92.5', '112', { pieces: 120, remarks: 'Payal & bichhiya' });
    var s2 = gr(raj.id, 'SILVER', 120, '8000', '99.9', '118', { pieces: 4 });
    var g5 = gr(kundan.id, 'GOLD', 170, '300', '99.5', null, { karat: '24', entryKind: 'OPENING', remarks: 'Opening balance carried forward' });
    var g6 = gr(om.id, 'GOLD', 60, '185.750', '91.6', '10150', { karat: '22', pieces: 26, remarks: 'Chains' });
    var s3 = gr(om.id, 'SILVER', 45, '3200', '80', '125', { pieces: 60 });
    var g7 = gr(ganesh.id, 'GOLD', 30, '500', '99.5', '10300', { karat: '24', pieces: 5 });
    gr(maha.id, 'GOLD', 12, '210.300', '91.8', '10450', { karat: '22', pieces: 14 });
    gr(raj.id, 'SILVER', 8, '5000', '92.5', '128', { pieces: 48 });

    var pay = function (creditorId, metal, daysAgo, amount, rate, grIds, mode, reference) {
      var a = C.parseMoney(amount);
      var r = C.parseMoney(rate);
      if (!a.ok || !r.ok) throw new Error('bad demo value');
      var left = C.fineFromAmount(a.value, r.value, rounding);
      var allocs = grIds.map(function (id) {
        var take = Math.min(left, getGR(id).outstandingMg);
        left -= take;
        return { goodsReceivedId: id, fineWeight: C.gramsPlain(take) };
      }).filter(function (x) { return x.fineWeight !== '0.000'; });
      return createSettlement({
        creditorId: creditorId, metal: metal, method: 'MONETARY', txnAt: demoAt(daysAgo, 16, 15),
        amount: amount, rate: rate, paymentMode: mode || 'Bank Transfer', reference: reference, allocations: allocs,
      });
    };

    pay(ganesh.id, 'GOLD', 200, '1000000', '9450', [g1.id], 'Bank Transfer', 'UTR2210045');
    pay(ganesh.id, 'GOLD', 140, '1500000', '9620', [g1.id, g2.id], 'Bank Transfer', 'UTR2290871');
    pay(maha.id, 'GOLD', 175, '2000000', '9480', [g3.id], 'Cheque', 'CHQ 004512');
    pay(raj.id, 'SILVER', 160, '500000', '114', [s1.id], 'UPI');
    pay(maha.id, 'GOLD', 80, '1200000', '9950', [g3.id, g4.id], 'Bank Transfer', 'UTR3301977');
    pay(raj.id, 'SILVER', 90, '400000', '120', [s1.id, s2.id], 'Cash');
    pay(om.id, 'GOLD', 40, '600000', '10200', [g6.id], 'UPI', 'UPI 8812');
    pay(ganesh.id, 'GOLD', 20, '2500000', '10350', [g7.id, g2.id], 'Bank Transfer', 'UTR4410021');
    var wrong = pay(om.id, 'SILVER', 30, '50000', '125', [s3.id], 'Cash');
    reverseSettlement(wrong.id, { reason: 'Entered against wrong creditor – re-entered', txnAt: demoAt(29, 10, 0) });
    pay(raj.id, 'SILVER', 6, '300000', '127.50', [s2.id], 'Bank Transfer', 'UTR5530012');

    var kAdjFine = C.fineFromKaccha(55000, 995000, rounding);
    createSettlement({
      creditorId: kundan.id, metal: 'GOLD', method: 'METAL', txnAt: demoAt(100, 13, 0), adjKacchaWeight: '55', adjPurity: '99.5',
      allocations: [{ goodsReceivedId: g5.id, fineWeight: C.gramsPlain(kAdjFine) }], remarks: 'Fine gold returned',
    });
    var sAdjFine = C.fineFromKaccha(1500000, 925000, rounding);
    createSettlement({
      creditorId: raj.id, metal: 'SILVER', method: 'METAL', txnAt: demoAt(50, 12, 30), adjKacchaWeight: '1500', adjPurity: '92.5',
      allocations: [{ goodsReceivedId: s2.id, fineWeight: C.gramsPlain(sAdjFine) }], remarks: 'Old silver ornaments exchanged',
    });

    // Dec 2026 features: goods received before the tunch is known, and cash paid before the rate is cut.
    createGR({ creditorId: ganesh.id, metal: 'GOLD', txnAt: demoAt(3, 11, 0), kacchaWeight: '58', remarks: 'Tunch report awaited' });
    createDeposit({ creditorId: ganesh.id, txnAt: demoAt(2, 12, 0), amount: '500000', paymentMode: 'Bank Transfer', reference: 'UTR6610045' });
    return { creditors: 5 };
  }

  function loadDemo() {
    return tx(function (st) {
      return loadDemoInternal(st);
    });
  }

  function clearAll() {
    var empty = createEmptyState();
    persistState(empty);
    return { cleared: true };
  }

  function resetDemo() {
    var fresh = createEmptyState();
    txWithState(fresh, function (draft) {
      loadDemoInternal(draft);
    });
    return { reset: true };
  }

  global.SuhaganStore = {
    getSettings: getSettings,
    updateSettings: updateSettings,
    listCreditors: listCreditors,
    getCreditor: getCreditor,
    createCreditor: createCreditor,
    updateCreditor: updateCreditor,
    creditorsWithBalances: creditorsWithBalances,
    getCreditorWithBalances: getCreditorWithBalances,
    listGR: listGR,
    getGR: getGR,
    getGRDetail: getGRDetail,
    eligibleGR: eligibleGR,
    createGR: createGR,
    updateGRNotes: updateGRNotes,
    voidGR: voidGR,
    addTunch: addTunch,
    listDeposits: listDeposits,
    getDeposit: getDeposit,
    createDeposit: createDeposit,
    reverseDeposit: reverseDeposit,
    listSettlements: listSettlements,
    getSettlement: getSettlement,
    lastRates: lastRates,
    createSettlement: createSettlement,
    reverseSettlement: reverseSettlement,
    getLedger: getLedger,
    getAudit: getAudit,
    isEmpty: isEmpty,
    loadDemo: loadDemo,
    clearAll: clearAll,
    resetDemo: resetDemo,
  };
})(window);
