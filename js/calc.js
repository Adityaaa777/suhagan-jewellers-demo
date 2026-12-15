/**
 * Suhagan Jewellers – calculation & formatting core (pure browser JS).
 * Exact 1:1 port of v3/shared/calc.ts and v3/client/lib/format.ts.
 *
 * Every quantity is held as an INTEGER in its smallest unit so that storage,
 * sums and comparisons are exact. Decimal.js is used only for multiply/divide,
 * then rounded back to an integer exactly once.
 *
 *   weight  -> milligrams (mg)             1 g       = 1,000 mg
 *   purity  -> percent x 10,000 (e4)       97.5 %    = 975,000
 *   money   -> paise                       ₹1        = 100 paise
 *   rate    -> paise per gram              ₹10,000/g = 1,000,000
 */
(function (global) {
  'use strict';

  var D = global.Decimal.clone({ precision: 50, rounding: global.Decimal.ROUND_HALF_UP });

  var MG_PER_G = 1000;
  var PURITY_SCALE = 10000;
  var PURITY_MAX_E4 = 100 * PURITY_SCALE;

  function toInt(d, mode) {
    var r = mode === 'DOWN'
      ? d.toDecimalPlaces(0, global.Decimal.ROUND_DOWN)
      : d.toDecimalPlaces(0, global.Decimal.ROUND_HALF_UP);
    var n = r.toNumber();
    if (!Number.isSafeInteger(n)) throw new Error('Value is outside the supported range');
    return n;
  }

  /** Fine Weight = Kaccha Weight × Purity% / 100 */
  function fineFromKaccha(kacchaMg, purityE4, rounding) {
    return toInt(new D(kacchaMg).mul(purityE4).div(100 * PURITY_SCALE), rounding);
  }

  /** Settled Fine Weight = Settlement Amount / Applied Rate */
  function fineFromAmount(amountPaise, ratePaisePerG, rounding) {
    if (ratePaisePerG <= 0) throw new Error('Rate must be greater than zero');
    return toInt(new D(amountPaise).mul(MG_PER_G).div(ratePaisePerG), rounding);
  }

  /** Value = Fine Weight × Rate (money always rounds half-up to the paisa) */
  function valueOf(fineMg, ratePaisePerG) {
    return toInt(new D(fineMg).mul(ratePaisePerG).div(MG_PER_G), 'MONEY');
  }

  /**
   * Split an amount across weights so the parts are proportional and sum EXACTLY
   * to the total (largest-remainder method, ties go to the earlier row).
   */
  function splitProportional(totalPaise, weights) {
    var W = weights.reduce(function (a, b) { return a + BigInt(b); }, 0n);
    if (W === 0n) return weights.map(function () { return 0; });
    var T = BigInt(totalPaise);
    var base = weights.map(function (w) { return (T * BigInt(w)) / W; });
    var rem = weights.map(function (w, i) { return { i: i, r: (T * BigInt(w)) % W }; });
    var left = T - base.reduce(function (a, b) { return a + b; }, 0n);
    rem.sort(function (a, b) { return b.r > a.r ? 1 : b.r < a.r ? -1 : a.i - b.i; });
    for (var k = 0; k < rem.length; k++) {
      if (left <= 0n) break;
      base[rem[k].i] += 1n;
      left -= 1n;
    }
    return base.map(function (b) { return Number(b); });
  }

  /* ------------------------------------------------------------------ */
  /* Parsing user input (strings) into integer units. Never uses floats. */
  /* ------------------------------------------------------------------ */

  var DEC_RE = /^\d+(\.\d+)?$/;

  function parseScaled(raw, decimals, label) {
    var s = String(raw == null ? '' : raw).trim().replace(/,/g, '');
    if (s === '') return { ok: false, error: label + ' is required' };
    if (!DEC_RE.test(s)) return { ok: false, error: label + ' must be a positive number' };
    var parts = s.split('.');
    var frac = parts[1] || '';
    if (frac.length > decimals) {
      return { ok: false, error: label + ' allows at most ' + decimals + ' decimal place' + (decimals === 1 ? '' : 's') };
    }
    var n = new D(s).mul(new D(10).pow(decimals));
    if (!n.isInteger() || !Number.isSafeInteger(n.toNumber())) {
      return { ok: false, error: label + ' is too large' };
    }
    return { ok: true, value: n.toNumber() };
  }

  function parseWeight(raw, label) {
    var r = parseScaled(raw, 3, label || 'Weight');
    if (r.ok && r.value <= 0) return { ok: false, error: (label || 'Weight') + ' must be greater than zero' };
    return r;
  }

  function parsePurity(raw, label) {
    var lbl = label || 'Purity';
    var r = parseScaled(raw, 4, lbl);
    if (!r.ok) return r;
    if (r.value <= 0) return { ok: false, error: lbl + ' must be greater than 0%' };
    if (r.value > PURITY_MAX_E4) return { ok: false, error: lbl + ' cannot exceed 100%' };
    return r;
  }

  function parseMoney(raw, label) {
    var lbl = label || 'Amount';
    var r = parseScaled(raw, 2, lbl);
    if (r.ok && r.value <= 0) return { ok: false, error: lbl + ' must be greater than zero' };
    return r;
  }

  /* ------------------------------------------------------------------ */
  /* Formatting integer units back to display strings (exact).          */
  /* ------------------------------------------------------------------ */

  function fixed(n, decimals) {
    var neg = n < 0;
    var s = Math.abs(n).toString().padStart(decimals + 1, '0');
    var intPart = s.slice(0, s.length - decimals);
    var frac = s.slice(s.length - decimals);
    return (neg ? '-' : '') + intPart + (decimals ? '.' + frac : '');
  }

  function groupIndian(intPart) {
    if (intPart.length <= 3) return intPart;
    var last3 = intPart.slice(-3);
    var rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return rest + ',' + last3;
  }

  function grouped(n, decimals) {
    var s = fixed(n, decimals);
    var neg = s.charAt(0) === '-';
    var parts = (neg ? s.slice(1) : s).split('.');
    return (neg ? '-' : '') + groupIndian(parts[0]) + (parts[1] !== undefined ? '.' + parts[1] : '');
  }

  function gramsPlain(mg) { return fixed(mg, 3); }
  function formatGrams(mg) { return grouped(mg, 3) + ' g'; }
  function formatKg(mg) { return grouped(Math.round(mg / 1000), 3) + ' kg'; }
  function purityPlain(e4) { return fixed(e4, 4).replace(/\.?0+$/, ''); }
  function formatPurity(e4) { return purityPlain(e4) + '%'; }
  function rupeesPlain(paise) { return fixed(paise, 2); }
  function formatINR(paise) { return (paise < 0 ? '-₹' : '₹') + grouped(Math.abs(paise), 2); }
  function formatRate(paise) { return formatINR(paise) + '/g'; }

  function formatINRCompact(paise) {
    var rupees = new D(paise).div(100);
    var abs = rupees.abs();
    var sign = rupees.isNeg() ? '-' : '';
    if (abs.gte(1e7)) return sign + '₹' + abs.div(1e7).toDecimalPlaces(2).toFixed(2) + ' Cr';
    if (abs.gte(1e5)) return sign + '₹' + abs.div(1e5).toDecimalPlaces(2).toFixed(2) + ' L';
    return formatINR(paise);
  }

  var KARAT_NOMINAL_E4 = {
    '24': 999000,
    '23': 958300,
    '22': 916700,
    '20': 833300,
    '18': 750000,
    '14': 585000,
  };

  /* ------------------------------------------------------------------ */
  /* Date, label & HTML helpers                                         */
  /* ------------------------------------------------------------------ */

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function fmtDateTime(s) {
    if (!s) return '—';
    var parts = String(s).split('T');
    var d = parts[0].split('-');
    var out = d[2] + ' ' + MONTHS[Number(d[1]) - 1] + ' ' + d[0];
    if (parts[1]) {
      var hm = parts[1].split(':').map(Number);
      var hh = hm[0];
      var mm = hm[1];
      var h12 = hh % 12 === 0 ? 12 : hh % 12;
      out += ', ' + h12 + ':' + String(mm).padStart(2, '0') + ' ' + (hh < 12 ? 'AM' : 'PM');
    }
    return out;
  }

  function fmtDate(s) {
    if (!s) return '—';
    return fmtDateTime(String(s).slice(0, 10));
  }

  function fmtMonth(key) {
    var parts = key.split('-');
    return MONTHS[Number(parts[1]) - 1] + ' ' + parts[0].slice(2);
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return fmtDateTime(d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()));
  }

  function localNowInput() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function todayInput() { return localNowInput().slice(0, 10); }
  function metalLabel(m) { return m === 'GOLD' ? 'Gold' : 'Silver'; }

  var CATEGORY_LABEL = {
    GOODS_RECEIVED: 'Goods received',
    OPENING: 'Opening balance',
    MONETARY: 'Monetary payment',
    METAL: 'Metal adjustment',
    REVERSAL: 'Reversal',
    VOID: 'Entry voided',
    DEPOSIT: 'Cash deposit',
    TUNCH: 'Tunch added',
  };

  function signedGrams(mg) {
    if (mg === 0) return formatGrams(0);
    return (mg > 0 ? '+' : '−') + formatGrams(Math.abs(mg));
  }

  function escapeHtml(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function newIdempotencyKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return Date.now() + '-' + Math.random().toString(36).slice(2);
  }

  global.SuhaganCalc = {
    MG_PER_G: MG_PER_G,
    PURITY_SCALE: PURITY_SCALE,
    PURITY_MAX_E4: PURITY_MAX_E4,
    KARAT_NOMINAL_E4: KARAT_NOMINAL_E4,
    CATEGORY_LABEL: CATEGORY_LABEL,
    fineFromKaccha: fineFromKaccha,
    fineFromAmount: fineFromAmount,
    valueOf: valueOf,
    splitProportional: splitProportional,
    parseWeight: parseWeight,
    parsePurity: parsePurity,
    parseMoney: parseMoney,
    gramsPlain: gramsPlain,
    formatGrams: formatGrams,
    formatKg: formatKg,
    purityPlain: purityPlain,
    formatPurity: formatPurity,
    rupeesPlain: rupeesPlain,
    formatINR: formatINR,
    formatRate: formatRate,
    formatINRCompact: formatINRCompact,
    fmtDateTime: fmtDateTime,
    fmtDate: fmtDate,
    fmtMonth: fmtMonth,
    fmtStamp: fmtStamp,
    localNowInput: localNowInput,
    todayInput: todayInput,
    metalLabel: metalLabel,
    signedGrams: signedGrams,
    escapeHtml: escapeHtml,
    newIdempotencyKey: newIdempotencyKey,
  };
})(window);
