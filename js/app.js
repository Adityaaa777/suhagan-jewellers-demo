/**
 * App shell & hash router for Suhagan Jewellers v3 (GitHub Pages / session demo).
 */
(function (global) {
  'use strict';

  var S = global.SuhaganStore;
  var UI = global.SuhaganUI;
  var PM = global.SuhaganPagesMain;
  var PO = global.SuhaganPagesOps;
  var icon = global.SuhaganIcon;

  var NAV = [
    { group: 'Overview', items: [{ path: '/', label: 'Dashboard', icon: 'dashboard', exact: true }] },
    {
      group: 'Operations',
      items: [
        { path: '/creditors', label: 'Creditors', icon: 'users' },
        { path: '/goods-received', label: 'Goods Received', icon: 'packagePlus' },
        { path: '/rate-cutting', label: 'Rate Cutting', icon: 'scissors' },
        { path: '/settlements', label: 'Payments & Settlements', icon: 'arrowLeftRight' },
      ],
    },
    {
      group: 'Accounts',
      items: [
        { path: '/ledger', label: 'Transaction Ledger', icon: 'bookOpen' },
        { path: '/reports', label: 'Reports', icon: 'barChart' },
      ],
    },
    { group: 'System', items: [{ path: '/settings', label: 'Settings', icon: 'settings' }] },
  ];

  var TITLES = [
    [/^\/$/, 'Dashboard'],
    [/^\/creditors/, 'Creditors'],
    [/^\/goods-received/, 'Goods Received'],
    [/^\/rate-cutting/, 'Rate Cutting'],
    [/^\/settlements/, 'Payments & Settlements'],
    [/^\/ledger/, 'Transaction Ledger'],
    [/^\/reports/, 'Reports'],
    [/^\/settings/, 'Settings'],
  ];

  var resizeHandlers = [];
  global.addEventListener('resize', function () {
    resizeHandlers.forEach(function (fn) { fn(); });
  });

  function parseRoute() {
    var raw = global.location.hash || '#/';
    if (raw.charAt(0) === '#') raw = raw.slice(1);
    if (!raw || raw.charAt(0) !== '/') raw = '/' + raw;
    var qIdx = raw.indexOf('?');
    var path = qIdx === -1 ? raw : raw.slice(0, qIdx);
    var search = qIdx === -1 ? '' : raw.slice(qIdx + 1);
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    return { path: path, params: new URLSearchParams(search) };
  }

  function buildSidebar() {
    var navEl = document.getElementById('sidebar-nav');
    navEl.innerHTML = NAV.map(function (g) {
      return (
        '<nav class="nav-group" aria-label="' + g.group + '">' +
          '<div class="nav-label">' + g.group + '</div>' +
          g.items.map(function (it) {
            return '<a class="nav-link" href="#' + it.path + '" data-nav-path="' + it.path + '"' + (it.exact ? ' data-nav-exact="1"' : '') + '>' +
              icon(it.icon, 17) + ' ' + it.label + '</a>';
          }).join('') +
        '</nav>'
      );
    }).join('');
    document.getElementById('sidebar-foot-icon').innerHTML = icon('fileText', 12);
    document.getElementById('menu-btn').innerHTML = icon('menu', 18);
    document.getElementById('top-cal-icon').innerHTML = icon('calendarDays', 15);
  }

  function updateShellBrand() {
    var settings = S.getSettings();
    var biz = settings.businessName || 'Suhagan Jewellers';
    var sub = settings.tagline || 'Bullion & Creditor Ledger';
    var owner = settings.ownerName || 'Owner';
    var initials = owner.split(/\s+/).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase() || 'O';

    document.getElementById('brand-name').textContent = biz;
    document.getElementById('brand-sub').textContent = sub;
    document.getElementById('top-biz').textContent = biz;
    document.getElementById('top-owner').textContent = owner;
    document.getElementById('top-initials').textContent = initials;
    document.getElementById('top-date').textContent = new Date().toLocaleDateString('en-IN', {
      weekday: 'long', day: '2-digit', month: 'short', year: 'numeric',
    });
    document.title = biz;
  }

  function setDrawerOpen(open) {
    document.getElementById('sidebar').classList.toggle('open', open);
    document.getElementById('drawer-backdrop').style.display = open ? 'grid' : 'none';
  }

  function renderCurrentRoute() {
    resizeHandlers = [];
    setDrawerOpen(false);
    updateShellBrand();

    var r = parseRoute();
    var titleMatch = TITLES.find(function (t) { return t[0].test(r.path); });
    document.getElementById('top-page').textContent = ' / ' + (titleMatch ? titleMatch[1] : '');

    document.querySelectorAll('[data-nav-path]').forEach(function (a) {
      var p = a.getAttribute('data-nav-path');
      var exact = a.getAttribute('data-nav-exact') === '1';
      var active = exact ? r.path === p : (r.path === p || r.path.indexOf(p + '/') === 0);
      a.classList.toggle('active', active);
    });

    var content = document.getElementById('content');
    var ctx = {
      path: r.path,
      params: r.params,
      navigate: function (to) {
        var target = to.charAt(0) === '#' ? to : '#' + to;
        if (global.location.hash === target) renderCurrentRoute();
        else global.location.hash = target;
      },
      rerender: renderCurrentRoute,
      updateShellBrand: updateShellBrand,
      onResize: function (fn) { resizeHandlers.push(fn); },
    };

    var crDetail = r.path.match(/^\/creditors\/(\d+)$/);
    if (r.path === '/') PM.renderDashboard(content, ctx);
    else if (r.path === '/creditors') PM.renderCreditors(content, ctx);
    else if (crDetail) PM.renderCreditorDetail(content, ctx, Number(crDetail[1]));
    else if (r.path === '/goods-received') PM.renderGoodsReceived(content, ctx);
    else if (r.path === '/goods-received/new') PM.renderGoodsReceivedNew(content, ctx);
    else if (r.path === '/rate-cutting') PO.renderRateCutting(content, ctx);
    else if (r.path === '/settlements') PO.renderSettlements(content, ctx);
    else if (r.path === '/ledger') PO.renderLedger(content, ctx);
    else if (r.path === '/reports') PO.renderReports(content, ctx);
    else if (r.path === '/settings') PO.renderSettings(content, ctx);
    else content.innerHTML = UI.emptyHtml('Page not found');
  }

  document.addEventListener('DOMContentLoaded', function () {
    buildSidebar();
    document.getElementById('menu-btn').addEventListener('click', function () { setDrawerOpen(true); });
    document.getElementById('drawer-backdrop').addEventListener('click', function () { setDrawerOpen(false); });
    if (!global.location.hash) {
      try { history.replaceState(null, '', '#/'); } catch (_e) { global.location.hash = '#/'; }
    }
    global.addEventListener('hashchange', renderCurrentRoute);
    renderCurrentRoute();
  });
})(window);
