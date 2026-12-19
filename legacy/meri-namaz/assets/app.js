/* Public source reference only. No live service, accounts or records are connected. */
const app = document.getElementById("app");

const PRAYER_STATUS = {
  jamaat: "باجماعت",
  late: "تنہا",
  qaza: "قضا",
  no: "فوت شدہ",
};

const TAKBIR_STATUS = {
  met: "تکبیر اولی ملی",
  missed: "تکبیر رہ گئی",
};

const SUNNAH_STATUS = {
  yes: "ادا کیں",
  no: "نہیں کیں",
};

const ADHKAR_STATUS = {
  yes: "ادا کیے",
  no: "نہیں کیے",
};

const WITR_STATUS = {
  yes: "ادا کیا",
  no: "نہیں کیا",
};

const DATE_PRESETS = [
  { key: "today", label: "آج", offset: 0 },
  { key: "yesterday", label: "گزشتہ کل", offset: -1 },
  { key: "dayBefore", label: "پرسوں", offset: -2 },
];

const DEFAULT_APP_TITLE = "میری نماز";
const AVATAR_MAX_BYTES = 100 * 1024;
const BANNER_MAX_BYTES = 400 * 1024;
const AVATAR_ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

let authenticated = false;
let store = null;
let activeView = "today";
let currentDate = todayString();
let dayDraft = {};
let dirty = false;
let reportFilters = { from: monthStartString(), to: todayString() };
let reportUserId = "";
let authMode = "login";
let homeProgressExpanded = {};
let reportFormulaExpanded = {};
let bannerIndex = 0;
let adminBannerDrafts = null;
let bannerClickTimer = null;

window.addEventListener("beforeunload", (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = "";
});

// Archive only: no automatic startup.

async function init() {
  try {
    const data = await api("state");
    applyState(data, true);
  } catch (error) {
    renderFatal(error.message);
  }
}

async function api() {
  // Public reference only: authentication, network requests and record access are disabled.
  throw new Error("یہ صرف سورس کا حوالہ ہے؛ سرور سے رابطہ بند ہے۔");
}

function applyState(data, reloadDraft = false) {
  authenticated = Boolean(data.authenticated);
  store = data.store || store;
  if (authenticated && store) {
    const availableIds = (store.accessibleUsers || []).map((user) => user.id);
    if (!reportUserId || !availableIds.includes(reportUserId)) {
      reportUserId = store.viewer?.id || availableIds[0] || "";
    }
  }
  if (authenticated && store && reloadDraft) loadDayDraft();
  render();
}

function render() {
  if (!authenticated) {
    renderLogin();
    return;
  }

  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <div class="profile-block">
            ${renderAvatar(store.viewer)}
            <button class="logout-link" data-action="logout">لاگ آؤٹ</button>
          </div>
          <div class="brand-copy">
            <div class="brand-title">${escapeHtml(store.settings.title)}</div>
            <div class="brand-subline">
              <span class="badge">${escapeHtml(store.viewer?.name || "")}</span>
            </div>
          </div>
        </div>
        ${renderBannerSlot()}
      </div>
    </header>
    <main class="layout">
      <nav class="side-nav" aria-label="Main">
        ${navButton("today", "درج کریں")}
        ${navButton("reports", "رپورٹس")}
        ${navButton("settings", "ترتیبات")}
        ${store.viewer?.isAdmin ? navButton("admin", "ایڈمن") : ""}
      </nav>
      <section class="content">
        ${activeView === "today" ? renderTodayView() : ""}
        ${activeView === "reports" ? renderReportsView() : ""}
        ${activeView === "settings" ? renderSettingsView() : ""}
        ${activeView === "admin" ? renderAdminView() : ""}
      </section>
    </main>
  `;
  bindEvents();
}

function renderLogin() {
  const title = store?.settings?.title || DEFAULT_APP_TITLE;
  const retentionMessage = store?.settings?.retentionMessage || "ایک ماہ تک کوئی ڈیٹا انٹر نہ کرنے کی صورت میں اکاونٹ خود حذف ہو جائے گا۔";
  app.innerHTML = `
    <div class="login-wrap">
      <section class="login-panel">
        <div class="brand-mark">ن</div>
        <h1>${escapeHtml(title)}</h1>
        <p>اپنی نماز کا روزانہ مختصر ریکارڈ</p>
        <div class="auth-tabs" role="tablist">
          <button class="auth-tab ${authMode === "login" ? "is-active" : ""}" data-auth-mode="login" type="button">لاگ اِن</button>
          <button class="auth-tab ${authMode === "register" ? "is-active" : ""}" data-auth-mode="register" type="button">نیا اکاونٹ</button>
        </div>
        ${authMode === "login" ? `
          <form id="loginForm" autocomplete="off">
            <label class="field">
              <span>نام</span>
              <input id="loginName" autocomplete="username" required autofocus>
            </label>
            <label class="field">
              <span>پاس ورڈ</span>
              <input id="loginPassword" type="password" autocomplete="current-password" required>
            </label>
            <button class="btn primary" type="submit">داخل ہوں</button>
            <div id="loginMessage" class="message"></div>
          </form>
        ` : `
          <form id="registerForm" autocomplete="off">
            <label class="field">
              <span>نام</span>
              <input id="registerName" autocomplete="username" required autofocus>
            </label>
            <label class="field">
              <span>پاس ورڈ</span>
              <input id="registerPassword" type="password" minlength="4" autocomplete="new-password" required>
            </label>
            <div class="notice warn">${escapeHtml(retentionMessage)}</div>
            <button class="btn primary" type="submit">اکاونٹ بنائیں</button>
            <div id="registerMessage" class="message"></div>
          </form>
        `}
      </section>
    </div>
  `;

  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      authMode = button.dataset.authMode || "login";
      renderLogin();
    });
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("loginMessage");
    message.textContent = "چیک ہو رہا ہے...";
    message.className = "message";
    try {
      const data = await api("login", {
        name: document.getElementById("loginName").value,
        password: document.getElementById("loginPassword").value,
      });
      authMode = "login";
      applyState(data, true);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });

  document.getElementById("registerForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("registerMessage");
    message.textContent = "اکاونٹ بن رہا ہے...";
    message.className = "message";
    try {
      const data = await api("register", {
        name: document.getElementById("registerName").value,
        password: document.getElementById("registerPassword").value,
      });
      authMode = "login";
      applyState(data, true);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });
}

function navButton(id, label) {
  return `<button class="nav-btn ${activeView === id ? "is-active" : ""}" data-view="${id}">${label}</button>`;
}

function renderBannerSlot() {
  const banners = getActiveBanners();
  if (!banners.length) return `<div class="topbar-banner-slot" aria-label="بینر جگہ"></div>`;
  if (bannerIndex >= banners.length) bannerIndex = 0;
  const banner = banners[bannerIndex] || banners[0];
  const bannerText = [banner.title, banner.body].filter(Boolean).join(" ").trim();
  const inner = banner.kind === "image"
    ? `<img class="banner-image" src="${escapeAttr(banner.image)}" alt="${escapeAttr(banner.title || "بینر")}">`
    : `<div class="banner-text">
        <div class="banner-marquee" title="${escapeAttr(bannerText)}">
          <span class="banner-marquee-track">
            <span class="banner-marquee-item">${escapeHtml(bannerText)}</span>
            <span class="banner-marquee-item" aria-hidden="true">${escapeHtml(bannerText)}</span>
          </span>
        </div>
      </div>`;
  const content = banner.url
    ? `<a class="banner-content" href="${escapeAttr(banner.url)}" target="_blank" rel="noopener" data-banner-text="${escapeAttr(bannerText)}">${inner}</a>`
    : `<button class="banner-content banner-content-button" type="button" data-action="show-banner-text" data-banner-text="${escapeAttr(bannerText)}">${inner}</button>`;
  const bannerTools = banners.length > 1
    ? `<div class="banner-tools">
        <span class="banner-count">${Number(bannerIndex + 1).toLocaleString("ur-PK")} / ${Number(banners.length).toLocaleString("ur-PK")}</span>
      </div>`
    : "";
  return `
    <div class="topbar-banner-slot has-banner ${banners.length > 1 ? "has-banner-controls" : ""}" aria-label="بینر">
      ${banners.length > 1 ? `<button class="banner-arrow" type="button" data-action="banner-prev" aria-label="پچھلا">‹</button>` : ""}
      ${content}
      ${bannerTools}
      ${banners.length > 1 ? `<button class="banner-arrow" type="button" data-action="banner-next" aria-label="اگلا">›</button>` : ""}
    </div>
  `;
}

function renderProgressSummaryBlock(title, summary, options = {}) {
  const metrics = progressMetrics(summary);
  const detailLine = [
    { label: "مجموعی رپورٹ", value: metrics.overallReport, type: "percent", primary: true, formula: Boolean(options.showFormula), key: options.key || "" },
    { label: "تکبیر اولی", value: metrics.takbirPercent, type: "percent" },
    { label: "باجماعت", value: metrics.jamaatPercent, type: "percent" },
    { label: "تنہا", value: metrics.latePercent, type: "percent" },
    { label: "ماقبل سنتیں", value: metrics.preSunnahPercent, type: "percent" },
    { label: "مابعد سنتیں", value: metrics.postSunnahPercent, type: "percent" },
    { label: "وتر", value: metrics.witrPercent, type: "percent" },
    { label: "صبح شام اذکار", value: metrics.adhkarPercent, type: "percent" },
  ];
  const redLine = [
    { label: "قضا", value: summary.qaza, type: "count", tone: "danger" },
    { label: "فوت شدہ", value: summary.missed, type: "count", tone: "danger" },
    { label: "غیر محفوظ", value: summary.unsaved, type: "count", tone: "danger" },
  ];
  const totalLine = options.showPossible ? [
    { label: "کل نمازیں", value: summary.possible, type: "count", tone: "lime" },
  ] : [];
  const collapsed = Boolean(options.collapsible && !options.expanded);
  const blockAttrs = options.action
    ? ` data-action="${escapeAttr(options.action)}" data-progress-key="${escapeAttr(options.key || "")}" role="button" tabindex="0" aria-expanded="${options.expanded ? "true" : "false"}"`
    : "";
  const classes = [
    "weekly-summary-block",
    options.collapsible ? "is-collapsible" : "",
    collapsed ? "is-collapsed" : "",
  ].filter(Boolean).join(" ");
  const secondLineClasses = [
    "weekly-detail-line",
    options.offsetSecondLine ? "weekly-detail-line-offset" : "",
    collapsed ? "hidden" : "",
  ].filter(Boolean).join(" ");

  return `
    <div class="${classes}"${blockAttrs}>
      <div class="weekly-report-title">
        <span>${escapeHtml(title)}</span>
        ${renderReportStar(metrics.reportStarArmCount)}
        ${collapsed ? `<span class="weekly-more-cue" aria-label="مزید تفصیل">...</span>` : ""}
      </div>
      <div class="weekly-stats">
        <div class="weekly-detail-line weekly-main-line">
          ${(collapsed ? [detailLine[0], ...redLine] : detailLine).map(renderProgressCard).join("")}
        </div>
        <div class="${secondLineClasses}">
          ${[...redLine, ...totalLine].map(renderProgressCard).join("")}
        </div>
        ${options.showFormula && options.formulaExpanded ? renderReportFormula(summary, metrics) : ""}
      </div>
    </div>
  `;
}

function renderProgressCard(item) {
  const classes = [
    "weekly-stat",
    "weekly-stat-detail",
    item.primary ? "weekly-stat-primary" : "",
    item.tone === "danger" ? "weekly-stat-danger" : "",
    item.tone === "lime" ? "weekly-stat-lime" : "",
    item.formula ? "weekly-stat-clickable" : "",
  ].filter(Boolean).join(" ");
  const attrs = item.formula
    ? ` role="button" tabindex="0" data-action="toggle-report-formula" data-progress-key="${escapeAttr(item.key)}" title="فارمولا دیکھیں"`
    : "";
  return `
    <div class="${classes}"${attrs}>
      <strong>${item.type === "percent" ? formatPercent(item.value) : Number(item.value || 0).toLocaleString("ur-PK")}</strong>
      <span>${escapeHtml(item.label)}</span>
    </div>
  `;
}

function renderReportStar(armCount) {
  const totalArms = 5;
  const filledArms = Math.max(0, Math.min(totalArms, Number(armCount || 0)));
  const arms = [
    "50,52 39,35 50,4 61,35",
    "50,52 61,35 95,36 68,57",
    "50,52 68,57 78,90 50,71",
    "50,52 50,71 22,90 32,57",
    "50,52 32,57 5,36 39,35",
  ];
  return `
    <span class="report-star" data-filled-arms="${filledArms}" aria-label="report star ${filledArms} arms of ${totalArms}" title="ستارہ: ${filledArms} / ${totalArms} بازو">
      <svg class="report-star-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <polygon class="report-star-base-shape" points="50,4 61,35 95,36 68,57 78,90 50,71 22,90 32,57 5,36 39,35"></polygon>
        ${arms.map((points, index) => `<polygon class="report-star-arm ${index < filledArms ? "is-filled" : ""}" points="${points}"></polygon>`).join("")}
        <polygon class="report-star-outline" points="50,4 61,35 95,36 68,57 78,90 50,71 22,90 32,57 5,36 39,35"></polygon>
      </svg>
    </span>
  `;
}

function renderReportFormula(summary, metrics) {
  const activeStep = metrics.stageSteps.find((step) => step.active) || metrics.stageSteps[metrics.stageSteps.length - 1];
  return `
    <div class="report-formula-box">
      <strong>فارمولا: ${escapeHtml(activeStep?.label || "مجموعی رپورٹ")}</strong>
      <div class="formula-steps">
        ${metrics.stageSteps.map((step, index) => `
          <div class="formula-step ${step.active ? "is-active" : ""}">
            <span>${Number(index + 1).toLocaleString("ur-PK")}. ${escapeHtml(step.label)}</span>
            <strong>${formatPercent(step.value)}</strong>
          </div>
        `).join("")}
      </div>
      <p>درجہ اس وقت اگلے مرحلے پر تب جاتا ہے جب موجودہ مرحلہ 80٪ یا اس سے زیادہ ہو۔ اس دورانیے میں کل نمازیں ${Number(summary.possible || 0).toLocaleString("ur-PK")}، محفوظ ریکارڈ ${Number(summary.total || 0).toLocaleString("ur-PK")}، فوت شدہ ${Number(summary.missed || 0).toLocaleString("ur-PK")}، قضا ${Number(summary.qaza || 0).toLocaleString("ur-PK")}، تنہا ${Number(summary.late || 0).toLocaleString("ur-PK")} ہیں۔</p>
    </div>
  `;
}

function renderTodayView() {
  return `
    ${renderHomeProgressSummaries()}

    <section class="panel date-panel">
      <div class="date-pills">
        ${DATE_PRESETS.map((preset) => {
          const date = shiftDate(todayString(), preset.offset);
          return `<button class="date-pill ${date === currentDate ? "is-active" : ""}" data-date-value="${date}">${preset.label}</button>`;
        }).join("")}
      </div>
      <label class="date-picker">
        <span>کیلنڈر</span>
        <input id="currentDatePicker" type="date" value="${escapeAttr(currentDate)}">
      </label>
    </section>

    <section class="panel">
      ${renderPrayerList()}
      <div class="save-bar">
        <button class="btn soft" data-action="save-day">${dirty ? "محفوظ کریں *" : "محفوظ کریں"}</button>
      </div>
    </section>

    ${renderSavedRecordsPanel()}
  `;
}

function renderHomeProgressSummaries() {
  return `
    <section class="panel home-progress-panel">
      ${renderProgressPeriodBlocks(getOwnRecords(), {
        className: "home-progress-report",
        collapsible: true,
        expandedByKey: homeProgressExpanded,
      })}
    </section>
  `;
}

function renderPrayerList() {
  return `
    <div class="prayer-list">
      ${getPrayers().map((prayer) => {
        const record = dayDraft[prayer.id] || blankRecord();
        const showDetails = hasPrayerDetails(record.status);
        return `
          <div class="prayer-row">
            <div class="prayer-name">${escapeHtml(prayer.name)}</div>
            <div class="status-group prayer-options" data-prayer="${escapeAttr(prayer.id)}">
              ${Object.entries(PRAYER_STATUS).map(([key, label]) => `
                <button class="status-btn ${record.status === key ? "is-selected" : ""}" data-status="${key}">${label}</button>
              `).join("")}
              <input class="note-input" data-note-prayer="${escapeAttr(prayer.id)}" value="${escapeAttr(record.note || "")}" placeholder="نوٹ">
            </div>
            ${showDetails ? renderDetailChecks(prayer, record) : ""}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderDetailChecks(prayer, record) {
  const prayerId = escapeAttr(prayer.id);
  const checks = [];
  if (record.status === "jamaat") {
    checks.unshift({ label: "تکبیر اولی", field: "takbirStatus", checkedValue: "met", uncheckedValue: "missed", checked: record.takbirStatus === "met" });
  }
  if (supportsPreSunnah(prayer.id)) {
    checks.push({ label: "ماقبل سنتیں", field: "preSunnah", checkedValue: "yes", uncheckedValue: "no", checked: record.preSunnah === "yes" });
  }
  if (supportsPostSunnah(prayer.id)) {
    checks.push({ label: "مابعد سنتیں", field: "postSunnah", checkedValue: "yes", uncheckedValue: "no", checked: record.postSunnah === "yes" });
  }
  if (supportsWitr(prayer.id)) {
    checks.push({ label: "وتر", field: "witr", checkedValue: "yes", uncheckedValue: "no", checked: record.witr === "yes" });
  }
  if (supportsAdhkar(prayer.id)) {
    checks.push({ label: "اذکار", field: "adhkar", checkedValue: "yes", uncheckedValue: "no", checked: record.adhkar === "yes" });
  }
  if (!checks.length) return "";

  return `
    <div class="details-line">
      ${checks.map((check) => `
        <label class="check-option">
          <span>${check.label}</span>
          <input
            class="detail-check"
            type="checkbox"
            data-prayer="${prayerId}"
            data-field="${escapeAttr(check.field)}"
            data-checked-value="${escapeAttr(check.checkedValue)}"
            data-unchecked-value="${escapeAttr(check.uncheckedValue)}"
            ${check.checked ? "checked" : ""}
          >
        </label>
      `).join("")}
    </div>
  `;
}

function renderSavedRecordsPanel() {
  const rows = buildRowsForDate(currentDate);
  if (!rows.length) return "";

  return `
    <section class="panel saved-records">
      <div class="saved-records-head">
        <h3>محفوظ شدہ ریکارڈ</h3>
      </div>
      ${renderReportTable(rows, { showDate: false, showActions: false })}
    </section>
  `;
}

function renderReportsView() {
  const rows = buildReportRows();
  const reportUser = getReportUser();
  const canManageRows = getReportUserId() === getViewerId();

  return `
    <div class="page-head">
      <div class="page-title">
        <h2>رپورٹس${reportUser ? ` - ${escapeHtml(reportUser.name)}` : ""}</h2>
        <p>${formatDateLong(reportFilters.from)} سے ${formatDateLong(reportFilters.to)} تک</p>
      </div>
      <div class="btn-row">
        <button class="btn soft" data-action="export-report">CSV export</button>
      </div>
    </div>

    <section class="panel">
      <div class="report-grid">
        ${renderReportUserSelect()}
        <label class="field">
          <span>شروع تاریخ</span>
          <input id="reportFrom" type="date" value="${escapeAttr(reportFilters.from)}">
        </label>
        <label class="field">
          <span>آخری تاریخ</span>
          <input id="reportTo" type="date" value="${escapeAttr(reportFilters.to)}">
        </label>
        <button class="btn primary" data-action="apply-report">رپورٹ دیکھیں</button>
      </div>
    </section>

    <section class="panel">
      ${renderReportProgressSummaries()}
    </section>

    <section class="panel">
      ${rows.length ? renderReportTable(rows, { showActions: canManageRows }) : `<div class="empty-state">اس مدت میں کوئی ریکارڈ نہیں۔</div>`}
    </section>
  `;
}

function renderReportProgressSummaries() {
  const records = getReportRecords();
  const to = parseDate(reportFilters.to) ? reportFilters.to : todayString();
  const from = parseDate(reportFilters.from) ? reportFilters.from : monthStartString();

  return renderProgressPeriodBlocks(records, {
    className: "report-progress-report",
    selectedRange: { from, to },
    showPossible: true,
    showFormula: true,
    formulaExpandedByKey: reportFormulaExpanded,
  });
}

function renderProgressPeriodBlocks(records, options = {}) {
  const periods = progressPeriods(options.selectedRange);
  const className = ["weekly-report", options.className || ""].filter(Boolean).join(" ");
  return `
    <div class="${className}" aria-label="نماز رپورٹ">
      ${periods.map((period) => renderProgressSummaryBlock(period.title, summarizeProgressRange(period.from, period.to, records), {
        collapsible: Boolean(options.collapsible),
        expanded: options.collapsible ? Boolean(options.expandedByKey?.[period.key]) : true,
        action: options.collapsible ? "toggle-progress-summary" : "",
        key: period.key,
        showPossible: Boolean(options.showPossible),
        showFormula: Boolean(options.showFormula),
        formulaExpanded: Boolean(options.formulaExpandedByKey?.[period.key]),
      })).join("")}
    </div>
  `;
}

function progressPeriods(selectedRange = null) {
  const today = todayString();
  const weekStart = weekStartString(today);
  const previousWeekStart = shiftDate(weekStart, -7);
  const currentMonthStart = monthStartString(today);
  const previousMonthStartValue = previousMonthStartString(today);
  const periods = [
    { key: "current-week", title: "اس ہفتے کی رپورٹ", from: weekStart, to: today },
    { key: "previous-week", title: "گزشتہ ہفتے کی رپورٹ", from: previousWeekStart, to: shiftDate(weekStart, -1) },
    { key: "current-month", title: "اس ماہ کی رپورٹ", from: currentMonthStart, to: today },
    { key: "previous-month", title: "گزشتہ ماہ کی رپورٹ", from: previousMonthStartValue, to: shiftDate(currentMonthStart, -1) },
  ];
  if (selectedRange) {
    periods.push({ key: "selected-range", title: "منتخب دورانیہ", from: selectedRange.from, to: selectedRange.to });
  }
  return periods;
}

function renderReportUserSelect() {
  const users = store?.accessibleUsers || [];
  if (users.length <= 1) return "";
  return `
    <label class="field">
      <span>رپورٹ کس کی؟</span>
      <select id="reportUserSelect">
        ${users.map((user) => `
          <option value="${escapeAttr(user.id)}" ${user.id === getReportUserId() ? "selected" : ""}>${escapeHtml(user.name)}</option>
        `).join("")}
      </select>
    </label>
  `;
}

function renderReportTable(rows, options = {}) {
  const showDate = options.showDate !== false;
  const showActions = options.showActions !== false;
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            ${showDate ? "<th>تاریخ</th>" : ""}
            <th>نماز</th>
            <th>حالت</th>
            <th>تکبیر</th>
            <th>ماقبل سنتیں</th>
            <th>مابعد سنتیں</th>
            <th>وتر</th>
            <th>اذکار</th>
            <th>نوٹ</th>
            ${showActions ? "<th>عمل</th>" : ""}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => `
            <tr>
              ${showDate ? `<td>${escapeHtml(formatDateShort(row.date))}</td>` : ""}
              <td>${escapeHtml(row.prayerName)}</td>
              <td>${escapeHtml(PRAYER_STATUS[row.status] || "-")}</td>
              <td>${escapeHtml(TAKBIR_STATUS[row.takbirStatus] || "-")}</td>
              <td>${escapeHtml(SUNNAH_STATUS[row.preSunnah] || "-")}</td>
              <td>${escapeHtml(SUNNAH_STATUS[row.postSunnah] || "-")}</td>
              <td>${escapeHtml(WITR_STATUS[row.witr] || "-")}</td>
              <td>${escapeHtml(ADHKAR_STATUS[row.adhkar] || "-")}</td>
              <td>${escapeHtml(row.note || "")}</td>
              ${showActions ? `<td>
                <div class="record-actions">
                  <button class="btn small" data-action="edit-record" data-date="${escapeAttr(row.date)}">ترمیم</button>
                  <button class="btn small danger" data-action="delete-record" data-date="${escapeAttr(row.date)}" data-prayer="${escapeAttr(row.prayerId)}">حذف</button>
                </div>
              </td>` : ""}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderSettingsView() {
  const children = (store?.accessibleUsers || []).filter((user) => user.guardianId === getViewerId());
  return `
    <div class="page-head">
      <div class="page-title">
        <h2>ترتیبات</h2>
        <p>ڈی پی، عنوان، پاس ورڈ، ماتحت افراد</p>
      </div>
    </div>

    <section class="panel">
      <h3>ڈی پی</h3>
      <div class="avatar-settings">
        ${renderAvatar(store.viewer, "brand-mark avatar-large")}
        <div class="avatar-actions">
          <div class="btn-row">
            <button class="btn soft" type="button" id="avatarChoose">تصویر منتخب کریں</button>
            <button class="btn danger" type="button" id="avatarRemove" ${store.viewer?.avatar ? "" : "disabled"}>تصویر ہٹائیں</button>
          </div>
          <input class="visually-hidden" id="avatarFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
          <p class="avatar-note">تصویر 100KB سے کم ہونی چاہیے۔</p>
          <div id="avatarMessage" class="message"></div>
        </div>
      </div>
    </section>

    <section class="panel">
      <h3>عنوان</h3>
      <form id="settingsForm">
        <label class="field">
          <span>ایپ کا نام</span>
          <input id="appTitle" value="${escapeAttr(store.settings.title)}" required>
        </label>
        <button class="btn primary" type="submit">محفوظ کریں</button>
        <div id="settingsMessage" class="message"></div>
      </form>
    </section>

    <section class="panel">
      <h3>پاس ورڈ تبدیل کریں</h3>
      <form id="passwordForm">
        <div class="form-grid">
          <label class="field">
            <span>موجودہ پاس ورڈ</span>
            <input id="currentPassword" type="password" autocomplete="current-password" required>
          </label>
          <label class="field">
            <span>نیا پاس ورڈ</span>
            <input id="newPassword" type="password" minlength="4" autocomplete="new-password" required>
          </label>
          <label class="field">
            <span>نیا پاس ورڈ دوبارہ</span>
            <input id="newPassword2" type="password" minlength="4" autocomplete="new-password" required>
          </label>
        </div>
        <button class="btn primary" type="submit">پاس ورڈ محفوظ کریں</button>
        <div id="passwordMessage" class="message"></div>
      </form>
    </section>

    <section class="panel">
      <h3>زیر کفالت / ماتحت افراد</h3>
      <form id="childForm">
        <div class="form-grid">
          <label class="field">
            <span>نام</span>
            <input id="childName" autocomplete="off" required>
          </label>
          <label class="field">
            <span>پاس ورڈ</span>
            <input id="childPassword" type="password" minlength="4" autocomplete="new-password" required>
          </label>
        </div>
        <button class="btn primary" type="submit">ماتحت اکاونٹ بنائیں</button>
        <div id="childMessage" class="message"></div>
      </form>
      <div class="child-list">
        ${children.length ? children.map((child) => `
          <div class="child-item">
            <strong>${escapeHtml(child.name)}</strong>
            <span>اس کی رپورٹ Reports میں نام منتخب کر کے دیکھی جا سکتی ہے۔</span>
          </div>
        `).join("") : `<div class="empty-state">ابھی کوئی ماتحت اکاونٹ نہیں۔</div>`}
      </div>
    </section>

    <section class="panel">
      <h3>Backup</h3>
      <div class="btn-row">
        <button class="btn soft" data-action="download-backup">اپنا JSON backup</button>
        <label class="btn">
          اپنا Backup import
          <input id="backupFile" type="file" accept="application/json,.json" class="hidden">
        </label>
      </div>
      <div id="backupMessage" class="message"></div>
    </section>
  `;
}

function renderAdminView() {
  if (!store.viewer?.isAdmin) {
    return `<section class="panel"><div class="empty-state">یہ حصہ صرف ایڈمن کے لیے ہے۔</div></section>`;
  }
  const users = store.admin?.users || [];
  const banners = getAdminBannerDrafts();
  const inactiveUsers = store.admin?.inactiveUsers || [];
  return `
    <div class="page-head">
      <div class="page-title">
        <h2>ایڈمن پورٹل</h2>
        <p>اکاونٹس، رپورٹس، اختیارات، export، اور banner controls</p>
      </div>
    </div>

    <section class="panel">
      <div class="panel-head-row">
        <h3>ایڈمن اختیارات</h3>
        <div class="btn-row">
          <button class="btn soft" type="button" data-action="admin-export-csv">Users CSV</button>
          <button class="btn soft" type="button" data-action="admin-export-json">Full JSON</button>
        </div>
      </div>
      <div id="adminMessage" class="message"></div>
      <div class="admin-overview-grid">
        <div class="admin-overview-item">
          <strong>${Number(users.length || 0).toLocaleString("ur-PK")}</strong>
          <span>کل اکاونٹس</span>
        </div>
        <div class="admin-overview-item">
          <strong>${Number(users.filter((user) => user.role === "admin").length).toLocaleString("ur-PK")}</strong>
          <span>ایڈمن</span>
        </div>
        <div class="admin-overview-item">
          <strong>${Number(users.filter((user) => user.status === "suspended").length).toLocaleString("ur-PK")}</strong>
          <span>بند اکاونٹس</span>
        </div>
        <div class="admin-overview-item">
          <strong>${Number(inactiveUsers.length || 0).toLocaleString("ur-PK")}</strong>
          <span>غیر فعال / قریب الحذف</span>
        </div>
      </div>
    </section>

    <section class="panel">
      <h3>غیر فعال اکاونٹس</h3>
      <div class="admin-inactive-list">
        ${inactiveUsers.length ? inactiveUsers.map((user) => `
          <div class="admin-inactive-item">
            <div>
              <strong>${escapeHtml(user.name)}</strong>
              <span>${Number(user.inactiveDays || 0).toLocaleString("ur-PK")} دن غیر فعال، حذف میں ${Number(user.daysUntilDelete || 0).toLocaleString("ur-PK")} دن</span>
            </div>
            <div class="btn-row">
              <button class="btn small" type="button" data-action="admin-view-report" data-user-id="${escapeAttr(user.id)}">رپورٹ</button>
              <button class="btn small warning" type="button" data-action="admin-reminder" data-user-id="${escapeAttr(user.id)}">یاددہانی</button>
            </div>
          </div>
        `).join("") : `<div class="empty-state">اس وقت کوئی account قریب الحذف نہیں۔</div>`}
      </div>
    </section>

    <section class="panel">
      <h3>تمام اکاونٹس</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>نام</th>
              <th>کردار</th>
              <th>Status</th>
              <th>سرپرست</th>
              <th>ماتحت</th>
              <th>ریکارڈ</th>
              <th>غیر فعال دن</th>
              <th>آخری اندراج</th>
              <th>لاگ اِن</th>
              <th>عمل</th>
            </tr>
          </thead>
          <tbody>
            ${users.map((user) => `
              <tr>
                <td>${escapeHtml(user.name)}</td>
                <td>${user.role === "admin" ? `<span class="badge good">ایڈمن</span>` : `<span class="badge">یوزر</span>`}</td>
                <td>${user.status === "suspended" ? `<span class="badge off">بند</span>` : `<span class="badge good">فعال</span>`}</td>
                <td>${escapeHtml(user.guardianName || "-")}</td>
                <td>${Number(user.childCount || 0).toLocaleString("ur-PK")}</td>
                <td>${Number(user.recordCount || 0).toLocaleString("ur-PK")}</td>
                <td>${Number(user.inactiveDays || 0).toLocaleString("ur-PK")}</td>
                <td>${escapeHtml(user.lastEntryAt ? formatDateShort(user.lastEntryAt.slice(0, 10)) : "-")}</td>
                <td>${escapeHtml(user.lastLoginAt ? formatDateShort(user.lastLoginAt.slice(0, 10)) : "-")}</td>
                <td><button class="btn small" type="button" data-action="admin-view-report" data-user-id="${escapeAttr(user.id)}">رپورٹ</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <div class="admin-user-grid">
        ${users.map((user) => renderAdminUserCard(user, users)).join("")}
      </div>
    </section>

    <section class="panel">
      <div class="panel-head-row">
        <h3>بینرز / اشتہارات</h3>
        <div class="btn-row">
          <button class="btn soft" type="button" data-action="add-text-banner">عبارت بینر</button>
          <button class="btn soft" type="button" data-action="add-image-banner">تصویری بینر</button>
          <button class="btn primary" type="button" data-action="save-banners">بینرز محفوظ کریں</button>
        </div>
      </div>
      <p class="muted">ایک سے زیادہ banners user کو slides میں دکھیں گے۔ عبارت والا banner copy بھی ہو سکے گا، link ہو تو click بھی ہو گا۔</p>
      <div id="bannerMessage" class="message"></div>
      <div class="banner-editor-list">
        ${banners.length ? banners.map((banner, index) => renderBannerEditor(banner, index)).join("") : `<div class="empty-state">ابھی کوئی banner نہیں۔</div>`}
      </div>
    </section>
  `;
}

function renderAdminUserCard(user, users) {
  const isCurrent = user.id === getViewerId();
  const guardianOptions = [
    `<option value="">کوئی سرپرست نہیں</option>`,
    ...users
      .filter((item) => item.id !== user.id)
      .map((item) => `<option value="${escapeAttr(item.id)}" ${item.id === user.guardianId ? "selected" : ""}>${escapeHtml(item.name)}</option>`),
  ].join("");
  return `
    <div class="admin-user-card" data-admin-card="${escapeAttr(user.id)}">
      <div class="admin-user-card-head">
        <div>
          <strong>${escapeHtml(user.name)}</strong>
          <span>${user.role === "admin" ? "ایڈمن" : "یوزر"}، ${user.status === "suspended" ? "بند" : "فعال"}</span>
        </div>
        <div class="btn-row">
          <button class="btn small" type="button" data-action="admin-view-report" data-user-id="${escapeAttr(user.id)}">رپورٹ دیکھیں</button>
          <button class="btn small warning" type="button" data-action="admin-reminder" data-user-id="${escapeAttr(user.id)}">یاددہانی</button>
          <button class="btn small danger" type="button" data-action="admin-delete-user" data-user-id="${escapeAttr(user.id)}" ${isCurrent ? "disabled" : ""}>حذف</button>
        </div>
      </div>
      <div class="admin-control-grid">
        <label class="field">
          <span>Role</span>
          <select data-admin-field="role" ${isCurrent ? "disabled" : ""}>
            <option value="user" ${user.role !== "admin" ? "selected" : ""}>یوزر</option>
            <option value="admin" ${user.role === "admin" ? "selected" : ""}>ایڈمن</option>
          </select>
        </label>
        <label class="field">
          <span>Status</span>
          <select data-admin-field="status" ${isCurrent ? "disabled" : ""}>
            <option value="active" ${user.status !== "suspended" ? "selected" : ""}>فعال</option>
            <option value="suspended" ${user.status === "suspended" ? "selected" : ""}>بند</option>
          </select>
        </label>
        <label class="field">
          <span>سرپرست</span>
          <select data-admin-field="guardianId" ${user.role === "admin" ? "disabled" : ""}>
            ${guardianOptions}
          </select>
        </label>
        <div class="field admin-password-field">
          <span>نیا پاس ورڈ</span>
          <div class="inline-field-row">
            <input type="password" data-admin-field="password" placeholder="کم از کم 4">
            <button class="btn small" type="button" data-action="admin-reset-password" data-user-id="${escapeAttr(user.id)}">Reset</button>
          </div>
        </div>
      </div>
      <div class="admin-card-meta">
        <span>ریکارڈ: ${Number(user.recordCount || 0).toLocaleString("ur-PK")}</span>
        <span>ماتحت: ${Number(user.childCount || 0).toLocaleString("ur-PK")}</span>
        <span>غیر فعال: ${Number(user.inactiveDays || 0).toLocaleString("ur-PK")} دن</span>
        <span>آخری reminder: ${escapeHtml(user.lastReminderAt ? formatDateShort(user.lastReminderAt.slice(0, 10)) : "-")}</span>
      </div>
      <div class="admin-card-save">
        <button class="btn primary" type="button" data-action="admin-save-user" data-user-id="${escapeAttr(user.id)}" ${isCurrent ? "disabled" : ""}>تبدیلی محفوظ کریں</button>
      </div>
    </div>
  `;
}

function renderBannerEditor(banner, index) {
  return `
    <div class="banner-editor" data-banner-index="${index}">
      <div class="banner-editor-head">
        <strong>${banner.kind === "image" ? "تصویری بینر" : "عبارت بینر"}</strong>
        <label class="check-option">
          <span>فعال</span>
          <input type="checkbox" data-banner-field="active" ${banner.active !== false ? "checked" : ""}>
        </label>
        <button class="btn small danger" type="button" data-action="remove-banner" data-banner-index="${index}">حذف</button>
      </div>
      <div class="form-grid banner-form-grid">
        ${banner.kind === "image" ? `
          <label class="field">
            <span>عنوان</span>
            <input value="${escapeAttr(banner.title || "")}" data-banner-field="title">
          </label>
        ` : ""}
        <label class="field">
          <span>لنک</span>
          <input value="${escapeAttr(banner.url || "")}" data-banner-field="url" placeholder="رابطہ درج کریں">
        </label>
        <label class="field">
          <span>شروع تاریخ</span>
          <input type="date" value="${escapeAttr(banner.startDate || "")}" data-banner-field="startDate">
        </label>
        <label class="field">
          <span>اختتام تاریخ</span>
          <input type="date" value="${escapeAttr(banner.endDate || "")}" data-banner-field="endDate">
        </label>
        <label class="field">
          <span>Priority</span>
          <input type="number" min="0" max="999" value="${escapeAttr(banner.priority || 0)}" data-banner-field="priority">
        </label>
        ${banner.kind === "image" ? `
          <label class="field">
            <span>تصویر</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-banner-file="${index}">
          </label>
          <div class="banner-preview">${banner.image ? `<img src="${escapeAttr(banner.image)}" alt="">` : `<span>تصویر منتخب نہیں</span>`}</div>
        ` : `
          <label class="field banner-body-field">
            <span>عبارت</span>
            <textarea data-banner-field="body" rows="3">${escapeHtml(banner.body || "")}</textarea>
          </label>
        `}
      </div>
    </div>
  `;
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    input.remove();
    return copied;
  }
}

function bindEvents() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!leaveSafely()) return;
      activeView = button.dataset.view;
      render();
    });
  });

  document.querySelector("[data-action='refresh']")?.addEventListener("click", refreshState);
  document.querySelector("[data-action='logout']")?.addEventListener("click", logout);
  document.querySelector("[data-action='banner-prev']")?.addEventListener("click", () => {
    const banners = getActiveBanners();
    if (!banners.length) return;
    bannerIndex = (bannerIndex - 1 + banners.length) % banners.length;
    render();
  });
  document.querySelector("[data-action='banner-next']")?.addEventListener("click", () => {
    const banners = getActiveBanners();
    if (!banners.length) return;
    bannerIndex = (bannerIndex + 1) % banners.length;
    render();
  });
  document.querySelectorAll(".banner-content[data-banner-text]").forEach((bannerContent) => {
    bannerContent.addEventListener("dblclick", async (event) => {
      const text = bannerContent.dataset.bannerText || "";
      if (!text) return;
      event.preventDefault();
      event.stopPropagation();
      if (bannerClickTimer) {
        clearTimeout(bannerClickTimer);
        bannerClickTimer = null;
      }
      await copyTextToClipboard(text);
      alert(text);
    });
  });
  document.querySelector("[data-action='show-banner-text']")?.addEventListener("click", (event) => {
    const text = event.currentTarget.dataset.bannerText || "";
    if (!text || event.detail > 1) return;
    if (bannerClickTimer) clearTimeout(bannerClickTimer);
    bannerClickTimer = setTimeout(() => {
      alert(text);
      bannerClickTimer = null;
    }, 240);
  });
  document.querySelectorAll("[data-action='toggle-progress-summary']").forEach((block) => {
    const toggle = () => {
      const key = block.dataset.progressKey || "";
      if (!key) return;
      homeProgressExpanded[key] = !homeProgressExpanded[key];
      render();
    };
    block.addEventListener("click", toggle);
    block.addEventListener("keydown", (event) => {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      toggle();
    });
  });
  document.querySelectorAll("[data-action='toggle-report-formula']").forEach((card) => {
    const toggle = (event) => {
      event.stopPropagation();
      const key = card.dataset.progressKey || "";
      if (!key) return;
      reportFormulaExpanded[key] = !reportFormulaExpanded[key];
      render();
    };
    card.addEventListener("click", toggle);
    card.addEventListener("keydown", (event) => {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      toggle(event);
    });
  });

  if (activeView === "today") bindTodayEvents();
  if (activeView === "reports") bindReportEvents();
  if (activeView === "settings") bindSettingsEvents();
  if (activeView === "admin") bindAdminEvents();
}

function bindTodayEvents() {
  document.querySelectorAll("[data-date-value]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!leaveSafely()) return;
      currentDate = button.dataset.dateValue;
      loadDayDraft();
      render();
    });
  });

  document.getElementById("currentDatePicker")?.addEventListener("change", (event) => {
    const selectedDate = event.target.value;
    if (!selectedDate || selectedDate === currentDate) return;
    if (!leaveSafely()) {
      event.target.value = currentDate;
      return;
    }
    currentDate = selectedDate;
    loadDayDraft();
    render();
  });

  document.querySelectorAll(".prayer-options .status-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const prayerId = button.closest(".prayer-options")?.dataset.prayer;
      if (!prayerId) return;
      dayDraft[prayerId] = dayDraft[prayerId] || blankRecord();
      const current = dayDraft[prayerId].status || "";
      dayDraft[prayerId].status = current === button.dataset.status ? "" : button.dataset.status;
      if (hasPrayerDetails(dayDraft[prayerId].status)) {
        ensureDetailDefaults(dayDraft[prayerId], dayDraft[prayerId].status, prayerId);
      } else {
        clearPrayerDetails(dayDraft[prayerId]);
      }
      dirty = true;
      render();
    });
  });

  document.querySelectorAll(".detail-check").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const prayerId = checkbox.dataset.prayer;
      const field = checkbox.dataset.field;
      if (!prayerId || !field) return;
      dayDraft[prayerId] = dayDraft[prayerId] || blankRecord();
      dayDraft[prayerId][field] = checkbox.checked
        ? checkbox.dataset.checkedValue
        : checkbox.dataset.uncheckedValue;
      dirty = true;
      updateSaveButton();
    });
  });

  document.querySelectorAll(".note-input").forEach((input) => {
    input.addEventListener("input", () => {
      const prayerId = input.dataset.notePrayer;
      if (!prayerId) return;
      dayDraft[prayerId] = dayDraft[prayerId] || blankRecord();
      dayDraft[prayerId].note = input.value;
      dirty = true;
      updateSaveButton();
    });
  });

  document.querySelector("[data-action='save-day']")?.addEventListener("click", saveDay);
  bindRecordActionEvents();
}

function bindReportEvents() {
  document.getElementById("reportUserSelect")?.addEventListener("change", (event) => {
    reportUserId = event.target.value;
    render();
  });

  document.querySelector("[data-action='apply-report']")?.addEventListener("click", () => {
    reportFilters.from = document.getElementById("reportFrom").value || monthStartString();
    reportFilters.to = document.getElementById("reportTo").value || todayString();
    render();
  });

  document.querySelector("[data-action='export-report']")?.addEventListener("click", () => {
    const rows = buildReportRows();
    const csvRows = rows.map((row) => ({
      "تاریخ": row.date,
      "نماز": row.prayerName,
      "حالت": PRAYER_STATUS[row.status] || "",
      "تکبیر": TAKBIR_STATUS[row.takbirStatus] || "",
      "ماقبل سنتیں": SUNNAH_STATUS[row.preSunnah] || "",
      "مابعد سنتیں": SUNNAH_STATUS[row.postSunnah] || "",
      "وتر": WITR_STATUS[row.witr] || "",
      "اذکار": ADHKAR_STATUS[row.adhkar] || "",
      "نوٹ": row.note || "",
    }));
    const userPart = (getReportUser()?.name || "user").replace(/[\\/:*?"<>|]+/g, "-");
    downloadText(`personal-namaz-report-${userPart}-${reportFilters.from}-to-${reportFilters.to}.csv`, toCsv(csvRows), "text/csv;charset=utf-8");
  });

  bindRecordActionEvents();
}

function bindRecordActionEvents() {
  document.querySelectorAll("[data-action='edit-record']").forEach((button) => {
    button.addEventListener("click", () => {
      if (!leaveSafely()) return;
      currentDate = button.dataset.date;
      activeView = "today";
      loadDayDraft();
      render();
    });
  });

  document.querySelectorAll("[data-action='delete-record']").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!leaveSafely()) return;
      if (!confirm("یہ نماز کا ریکارڈ حذف کرنا ہے؟")) return;
      try {
        const data = await api("delete_record", {
          date: button.dataset.date,
          prayer: button.dataset.prayer,
        });
        applyState(data, true);
      } catch (error) {
        alert(error.message);
      }
    });
  });
}

function bindSettingsEvents() {
  const avatarChoose = document.getElementById("avatarChoose");
  const avatarFile = document.getElementById("avatarFile");
  const avatarRemove = document.getElementById("avatarRemove");
  const avatarMessage = document.getElementById("avatarMessage");

  avatarChoose?.addEventListener("click", () => avatarFile?.click());

  avatarFile?.addEventListener("change", async () => {
    const file = avatarFile.files?.[0];
    if (!file) return;

    if (!AVATAR_ACCEPTED_TYPES.includes(file.type)) {
      avatarMessage.textContent = "صرف JPG، PNG، WebP یا GIF تصویر لگائیں۔";
      avatarMessage.className = "message error";
      avatarFile.value = "";
      return;
    }

    if (file.size > AVATAR_MAX_BYTES) {
      avatarMessage.textContent = "تصویر 100KB سے کم ہونی چاہیے۔";
      avatarMessage.className = "message error";
      avatarFile.value = "";
      return;
    }

    avatarMessage.textContent = "تصویر محفوظ ہو رہی ہے...";
    avatarMessage.className = "message";
    try {
      const avatar = await readFileAsDataUrl(file);
      const data = await api("save_avatar", { avatar });
      applyState(data, false);
    } catch (error) {
      avatarMessage.textContent = error.message;
      avatarMessage.className = "message error";
    } finally {
      avatarFile.value = "";
    }
  });

  avatarRemove?.addEventListener("click", async () => {
    avatarMessage.textContent = "تصویر ہٹائی جا رہی ہے...";
    avatarMessage.className = "message";
    try {
      const data = await api("save_avatar", { avatar: "" });
      applyState(data, false);
    } catch (error) {
      avatarMessage.textContent = error.message;
      avatarMessage.className = "message error";
    }
  });

  document.getElementById("settingsForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("settingsMessage");
    message.textContent = "محفوظ ہو رہا ہے...";
    message.className = "message";
    try {
      const data = await api("save_settings", { title: document.getElementById("appTitle").value });
      message.textContent = "محفوظ ہو گیا۔";
      message.className = "message success";
      applyState(data, false);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });

  document.getElementById("passwordForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("passwordMessage");
    const newPassword = document.getElementById("newPassword").value;
    const newPassword2 = document.getElementById("newPassword2").value;
    if (newPassword !== newPassword2) {
      message.textContent = "نیا پاس ورڈ match نہیں ہو رہا۔";
      message.className = "message error";
      return;
    }
    try {
      const data = await api("change_pin", {
        currentPassword: document.getElementById("currentPassword").value,
        newPassword,
      });
      message.textContent = "پاس ورڈ بدل گیا۔";
      message.className = "message success";
      applyState(data, false);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });

  document.getElementById("childForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = document.getElementById("childMessage");
    message.textContent = "اکاونٹ بن رہا ہے...";
    message.className = "message";
    try {
      const data = await api("create_child", {
        name: document.getElementById("childName").value,
        password: document.getElementById("childPassword").value,
      });
      message.textContent = "ماتحت اکاونٹ بن گیا۔";
      message.className = "message success";
      applyState(data, false);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });

  document.querySelector("[data-action='download-backup']")?.addEventListener("click", () => {
    // Archive only: direct backup download is disabled.
  });

  document.getElementById("backupFile")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const message = document.getElementById("backupMessage");
    try {
      const backup = JSON.parse(await file.text());
      const data = await api("import_json", { store: backup });
      message.textContent = "Backup import ہو گیا۔";
      message.className = "message success";
      applyState(data, true);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });
}

function bindAdminEvents() {
  document.querySelectorAll("[data-action='admin-view-report']").forEach((button) => {
    button.addEventListener("click", () => {
      reportUserId = button.dataset.userId || "";
      activeView = "reports";
      render();
    });
  });

  document.querySelectorAll("[data-action='admin-save-user']").forEach((button) => {
    button.addEventListener("click", async () => {
      const card = button.closest(".admin-user-card");
      const message = document.getElementById("adminMessage");
      if (!card || !message) return;
      message.textContent = "User تبدیلی محفوظ ہو رہی ہے...";
      message.className = "message";
      try {
        const data = await api("admin_update_user", {
          userId: button.dataset.userId,
          role: card.querySelector("[data-admin-field='role']")?.value || "user",
          status: card.querySelector("[data-admin-field='status']")?.value || "active",
          guardianId: card.querySelector("[data-admin-field='guardianId']")?.value || "",
        });
        message.textContent = "User تبدیلی محفوظ ہو گئی۔";
        message.className = "message success";
        applyState(data, false);
      } catch (error) {
        message.textContent = error.message;
        message.className = "message error";
      }
    });
  });

  document.querySelectorAll("[data-action='admin-reset-password']").forEach((button) => {
    button.addEventListener("click", async () => {
      const card = button.closest(".admin-user-card");
      const message = document.getElementById("adminMessage");
      const password = card?.querySelector("[data-admin-field='password']")?.value || "";
      if (!message) return;
      if (password.length < 4) {
        message.textContent = "نیا پاس ورڈ کم از کم 4 حروف/اعداد کا ہونا چاہیے۔";
        message.className = "message error";
        return;
      }
      message.textContent = "پاس ورڈ reset ہو رہا ہے...";
      message.className = "message";
      try {
        const data = await api("admin_reset_password", { userId: button.dataset.userId, password });
        message.textContent = "پاس ورڈ reset ہو گیا۔";
        message.className = "message success";
        applyState(data, false);
      } catch (error) {
        message.textContent = error.message;
        message.className = "message error";
      }
    });
  });

  document.querySelectorAll("[data-action='admin-reminder']").forEach((button) => {
    button.addEventListener("click", async () => {
      const message = document.getElementById("adminMessage");
      if (!message) return;
      message.textContent = "یاددہانی نشان زد ہو رہی ہے...";
      message.className = "message";
      try {
        const data = await api("admin_mark_reminder", { userId: button.dataset.userId });
        message.textContent = "یاددہانی نشان زد ہو گئی۔";
        message.className = "message success";
        applyState(data, false);
      } catch (error) {
        message.textContent = error.message;
        message.className = "message error";
      }
    });
  });

  document.querySelectorAll("[data-action='admin-delete-user']").forEach((button) => {
    button.addEventListener("click", async () => {
      const user = getAdminUser(button.dataset.userId);
      if (!confirm(`${user?.name || "یہ account"} حذف کرنا ہے؟ اس کا نماز data بھی حذف ہو جائے گا۔`)) return;
      const message = document.getElementById("adminMessage");
      if (!message) return;
      message.textContent = "Account حذف ہو رہا ہے...";
      message.className = "message";
      try {
        const data = await api("admin_delete_user", { userId: button.dataset.userId });
        message.textContent = "Account حذف ہو گیا۔";
        message.className = "message success";
        applyState(data, false);
      } catch (error) {
        message.textContent = error.message;
        message.className = "message error";
      }
    });
  });

  document.querySelector("[data-action='admin-export-json']")?.addEventListener("click", () => {
    downloadText(`personal-namaz-admin-export-${todayString()}.json`, JSON.stringify(buildAdminExportPayload(), null, 2), "application/json;charset=utf-8");
  });

  document.querySelector("[data-action='admin-export-csv']")?.addEventListener("click", () => {
    downloadText(`personal-namaz-admin-users-${todayString()}.csv`, toCsv(buildAdminUserCsvRows()), "text/csv;charset=utf-8");
  });

  document.querySelector("[data-action='add-text-banner']")?.addEventListener("click", () => {
    collectBannerDraftsFromDom();
    adminBannerDrafts.push(blankBanner("text"));
    render();
  });

  document.querySelector("[data-action='add-image-banner']")?.addEventListener("click", () => {
    collectBannerDraftsFromDom();
    adminBannerDrafts.push(blankBanner("image"));
    render();
  });

  document.querySelectorAll("[data-action='remove-banner']").forEach((button) => {
    button.addEventListener("click", () => {
      collectBannerDraftsFromDom();
      adminBannerDrafts.splice(Number(button.dataset.bannerIndex || 0), 1);
      render();
    });
  });

  document.querySelectorAll("[data-banner-file]").forEach((input) => {
    input.addEventListener("change", async () => {
      const index = Number(input.dataset.bannerFile || 0);
      const file = input.files?.[0];
      if (!file) return;
      const message = document.getElementById("bannerMessage");
      if (!AVATAR_ACCEPTED_TYPES.includes(file.type)) {
        message.textContent = "صرف JPG، PNG، WebP یا GIF تصویر لگائیں۔";
        message.className = "message error";
        return;
      }
      if (file.size > BANNER_MAX_BYTES) {
        message.textContent = "بینر تصویر 400KB سے کم رکھیں۔";
        message.className = "message error";
        return;
      }
      collectBannerDraftsFromDom();
      adminBannerDrafts[index].image = await readFileAsDataUrl(file);
      render();
    });
  });

  document.querySelector("[data-action='save-banners']")?.addEventListener("click", async () => {
    const message = document.getElementById("bannerMessage");
    collectBannerDraftsFromDom();
    message.textContent = "بینرز محفوظ ہو رہے ہیں...";
    message.className = "message";
    try {
      const data = await api("save_banners", { banners: adminBannerDrafts });
      adminBannerDrafts = null;
      bannerIndex = 0;
      message.textContent = "بینرز محفوظ ہو گئے۔";
      message.className = "message success";
      applyState(data, false);
    } catch (error) {
      message.textContent = error.message;
      message.className = "message error";
    }
  });
}

async function saveDay() {
  try {
    const data = await api("save_day", { date: currentDate, records: dayDraft });
    dirty = false;
    applyState(data, true);
  } catch (error) {
    alert(error.message);
  }
}

async function refreshState() {
  if (!leaveSafely()) return;
  try {
    const data = await api("state");
    applyState(data, true);
  } catch (error) {
    alert(error.message);
  }
}

async function logout() {
  if (!leaveSafely()) return;
  try {
    await api("logout", {});
  } catch {
    // Continue locally.
  }
  authenticated = false;
  store = null;
  reportUserId = "";
  authMode = "login";
  renderLogin();
}

function leaveSafely() {
  if (!dirty) return true;
  return confirm("غیر محفوظ تبدیلی موجود ہے۔ آگے بڑھنا ہے؟");
}

function loadDayDraft() {
  const saved = getOwnRecords()?.[currentDate] || {};
  dayDraft = {};
  getPrayers().forEach((prayer) => {
    const record = saved[prayer.id] || {};
    dayDraft[prayer.id] = normalizePrayerRecord(record, prayer.id);
  });
  dirty = false;
}

function blankRecord() {
  return { status: "", takbirStatus: "", preSunnah: "", postSunnah: "", witr: "", adhkar: "", note: "" };
}

function hasPrayerDetails(status) {
  return status === "jamaat" || status === "late" || status === "qaza";
}

function ensureDetailDefaults(record, status = record.status, prayerId = "") {
  if (status === "jamaat") {
    if (!record.takbirStatus) record.takbirStatus = "missed";
  } else {
    record.takbirStatus = "";
  }
  if (supportsPreSunnah(prayerId)) {
    if (!record.preSunnah) record.preSunnah = "no";
  } else {
    record.preSunnah = "";
  }
  if (supportsPostSunnah(prayerId)) {
    if (!record.postSunnah) record.postSunnah = "no";
  } else {
    record.postSunnah = "";
  }
  if (supportsWitr(prayerId)) {
    if (!record.witr) record.witr = "no";
  } else {
    record.witr = "";
  }
  if (supportsAdhkar(prayerId)) {
    if (!record.adhkar) record.adhkar = "no";
  } else {
    record.adhkar = "";
  }
}

function clearPrayerDetails(record) {
  record.takbirStatus = "";
  record.preSunnah = "";
  record.postSunnah = "";
  record.witr = "";
  record.adhkar = "";
}

function normalizeStatus(status) {
  if (status === "jamaat") return "jamaat";
  if (status === "late" || status === "alone") return "late";
  if (status === "qaza") return "qaza";
  if (status === "no" || status === "missed") return "no";
  return "";
}

function normalizeTakbir(value) {
  return value === "met" || value === "missed" ? value : "";
}

function normalizeSunnah(value) {
  return value === "yes" || value === "no" ? value : "";
}

function normalizePrayerRecord(record = {}, prayerId = "") {
  const status = normalizeStatus(record.status || record.fardStatus || "");
  const normalized = {
    status,
    takbirStatus: status === "jamaat" ? normalizeTakbir(record.takbirStatus || "") : "",
    preSunnah: hasPrayerDetails(status) && supportsPreSunnah(prayerId) ? normalizeSunnah(record.preSunnah || "") : "",
    postSunnah: hasPrayerDetails(status) && supportsPostSunnah(prayerId) ? normalizeSunnah(record.postSunnah || "") : "",
    witr: hasPrayerDetails(status) && supportsWitr(prayerId) ? normalizeSunnah(record.witr || "") : "",
    adhkar: hasPrayerDetails(status) && supportsAdhkar(prayerId) ? normalizeSunnah(record.adhkar || "") : "",
    note: record.note || "",
  };
  return normalized;
}

function supportsPreSunnah(prayerId) {
  return prayerId !== "asr";
}

function supportsPostSunnah(prayerId) {
  return prayerId !== "fajr" && prayerId !== "asr";
}

function supportsWitr(prayerId) {
  return prayerId === "isha";
}

function supportsAdhkar(prayerId) {
  return prayerId === "fajr" || prayerId === "maghrib";
}

function updateSaveButton() {
  const button = document.querySelector("[data-action='save-day']");
  if (button) button.textContent = dirty ? "محفوظ کریں *" : "محفوظ کریں";
}

function summarizeDate(date) {
  const records = date === currentDate ? dayDraft : getOwnRecords()?.[date] || {};
  return summarizeRecords(records);
}

function summarizeRange(from, to) {
  const totals = emptySummary();
  const records = getReportRecords();
  enumerateDates(from, to).forEach((date) => {
    const summary = summarizeRecords(records?.[date] || {});
    Object.keys(totals).forEach((key) => {
      totals[key] += summary[key] || 0;
    });
  });
  return totals;
}

function summarizeRecords(records) {
  const summary = emptySummary();
  getPrayers().forEach((prayer) => {
    const record = records[prayer.id] || {};
    const status = normalizeStatus(record.status || record.fardStatus || "");
    if (summary[status] !== undefined) summary[status] += 1;
  });
  return summary;
}

function emptySummary() {
  return { jamaat: 0, late: 0, qaza: 0, no: 0 };
}

function summarizeProgressRange(from, to, recordsSource = getOwnRecords()) {
  const summary = {
    total: 0,
    possible: 0,
    unsaved: 0,
    takbirMet: 0,
    takbirTotal: 0,
    preSunnah: 0,
    preSunnahTotal: 0,
    postSunnah: 0,
    postSunnahTotal: 0,
    witr: 0,
    witrTotal: 0,
    adhkar: 0,
    adhkarTotal: 0,
    jamaat: 0,
    late: 0,
    qaza: 0,
    missed: 0,
  };

  enumerateDates(from, to).forEach((date) => {
    const day = recordsSource?.[date] || {};
    getPrayers().forEach((prayer) => {
      summary.possible += 1;
      if (supportsAdhkar(prayer.id)) summary.adhkarTotal += 1;
      const record = day[prayer.id];
      if (!record) {
        return;
      }
      const normalized = normalizePrayerRecord(record, prayer.id);
      if (!normalized.status) {
        return;
      }
      summary.total += 1;
      if (normalized.status === "jamaat") {
        summary.jamaat += 1;
        summary.takbirTotal += 1;
      }
      if (normalized.takbirStatus === "met") summary.takbirMet += 1;
      if (hasPrayerDetails(normalized.status) && supportsPreSunnah(prayer.id)) {
        summary.preSunnahTotal += 1;
        if (normalized.preSunnah === "yes") summary.preSunnah += 1;
      }
      if (hasPrayerDetails(normalized.status) && supportsPostSunnah(prayer.id)) {
        summary.postSunnahTotal += 1;
        if (normalized.postSunnah === "yes") summary.postSunnah += 1;
      }
      if (hasPrayerDetails(normalized.status) && supportsWitr(prayer.id)) {
        summary.witrTotal += 1;
        if (normalized.witr === "yes") summary.witr += 1;
      }
      if (supportsAdhkar(prayer.id)) {
        if (normalized.adhkar === "yes") summary.adhkar += 1;
      }
      if (normalized.status === "late") summary.late += 1;
      if (normalized.status === "qaza") summary.qaza += 1;
      if (normalized.status === "no") summary.missed += 1;
    });
  });

  summary.unsaved = Math.max(0, summary.possible - summary.total);
  return summary;
}

function progressMetrics(summary) {
  const basisTotal = summary.total || 0;
  const jamaatPercent = percentOf(summary.jamaat, summary.total);
  const latePercent = percentOf(summary.late, summary.total);
  const takbirPercent = percentOf(summary.takbirMet, summary.takbirTotal);
  const preSunnahPercent = percentOf(summary.preSunnah, summary.preSunnahTotal);
  const postSunnahPercent = percentOf(summary.postSunnah, summary.postSunnahTotal);
  const witrPercent = percentOf(summary.witr, summary.witrTotal);
  const adhkarPercent = percentOf(summary.adhkar, summary.adhkarTotal);
  const missedStage = Math.max(0, 100 - percentOf(summary.missed, basisTotal));
  const qazaStage = Math.max(0, 100 - percentOf(summary.missed + summary.qaza, basisTotal));
  const aloneStage = Math.max(0, 100 - percentOf(summary.missed + summary.qaza + summary.late, basisTotal));
  const finalStageValues = [jamaatPercent];
  if (summary.takbirTotal) finalStageValues.push(takbirPercent);
  if (summary.preSunnahTotal) finalStageValues.push(preSunnahPercent);
  if (summary.postSunnahTotal) finalStageValues.push(postSunnahPercent);
  if (summary.witrTotal) finalStageValues.push(witrPercent);
  if (summary.adhkarTotal) finalStageValues.push(adhkarPercent);
  const finalStage = averagePercent(finalStageValues);
  const stageSteps = [
    { key: "missed", label: "درجہ 1: فوت شدہ نماز کم کرنا", value: missedStage },
    { key: "qaza", label: "درجہ 2: فوت شدہ + قضا", value: qazaStage },
    { key: "alone", label: "درجہ 3: فوت شدہ + قضا + تنہا", value: aloneStage },
    { key: "jamaat", label: "درجہ 4: باجماعت", value: jamaatPercent },
    { key: "complete", label: "درجہ 5: تکبیر اولی، سنتیں، وتر، اذکار", value: finalStage },
  ];
  const stageResult = stagedProgress(stageSteps, basisTotal);
  const reportStageLevel = basisTotal ? stageResult.index + 1 : 0;
  const reportStarArmCount = basisTotal ? (stageResult.completed ? stageSteps.length : stageResult.index) : 0;
  return {
    jamaatPercent,
    latePercent,
    takbirPercent,
    preSunnahPercent,
    postSunnahPercent,
    witrPercent,
    adhkarPercent,
    overallReport: stageResult.value,
    reportStageLevel,
    reportStarArmCount,
    stageSteps: stageSteps.map((step, index) => ({ ...step, active: index === stageResult.index })),
  };
}

function stagedProgress(stages, total) {
  if (!total) return { value: 0, index: 0, completed: false };
  for (let index = 0; index < stages.length; index += 1) {
    if (stages[index].value < 80) return { value: stages[index].value, index, completed: false };
  }
  return { value: stages[stages.length - 1]?.value || 0, index: stages.length - 1, completed: true };
}

function buildReportRows() {
  const rows = [];
  const records = getReportRecords();
  enumerateDates(reportFilters.from, reportFilters.to).forEach((date) => {
    rows.push(...buildRowsForDate(date, records));
  });
  return rows.reverse();
}

function buildRowsForDate(date, recordsSource = getOwnRecords()) {
  const rows = [];
  const day = recordsSource?.[date] || {};
  getPrayers().forEach((prayer) => {
    const record = day[prayer.id];
    if (!record) return;
    const normalized = normalizePrayerRecord(record, prayer.id);
    if (!normalized.status && !normalized.takbirStatus && !normalized.preSunnah && !normalized.postSunnah && !normalized.witr && !normalized.adhkar && !normalized.note) return;
    rows.push({
      date,
      prayerId: prayer.id,
      prayerName: prayer.name,
      ...normalized,
    });
  });
  return rows;
}

function getViewerId() {
  return store?.viewer?.id || "";
}

function getOwnRecords() {
  return store?.recordsByUser?.[getViewerId()] || store?.records || {};
}

function getReportUserId() {
  const users = store?.accessibleUsers || [];
  if (users.some((user) => user.id === reportUserId)) return reportUserId;
  return getViewerId() || users[0]?.id || "";
}

function getReportUser() {
  const id = getReportUserId();
  return (store?.accessibleUsers || []).find((user) => user.id === id) || store?.viewer || null;
}

function getReportRecords() {
  const id = getReportUserId();
  return store?.recordsByUser?.[id] || {};
}

function getPrayers() {
  return store?.settings?.prayers || [];
}

function getAdminUser(id) {
  return (store?.admin?.users || []).find((user) => user.id === id) || null;
}

function buildAdminExportPayload() {
  return {
    exportedAt: new Date().toISOString(),
    viewer: store?.viewer || null,
    settings: store?.settings || {},
    users: store?.admin?.users || [],
    recordsByUser: store?.recordsByUser || {},
  };
}

function buildAdminUserCsvRows() {
  return (store?.admin?.users || []).map((user) => ({
    "نام": user.name,
    "Role": user.role === "admin" ? "ایڈمن" : "یوزر",
    "Status": user.status === "suspended" ? "بند" : "فعال",
    "سرپرست": user.guardianName || "",
    "ماتحت": user.childCount || 0,
    "ریکارڈ": user.recordCount || 0,
    "غیر فعال دن": user.inactiveDays || 0,
    "آخری اندراج": user.lastEntryAt || "",
    "لاگ اِن": user.lastLoginAt || "",
    "یاددہانی": user.lastReminderAt || "",
  }));
}

function getActiveBanners() {
  const today = todayString();
  return (store?.settings?.banners || [])
    .filter((banner) => {
      if (!banner || banner.active === false) return false;
      if (banner.startDate && banner.startDate > today) return false;
      if (banner.endDate && banner.endDate < today) return false;
      return true;
    })
    .slice()
    .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
}

function getAdminBannerDrafts() {
  if (!adminBannerDrafts) {
    adminBannerDrafts = (store?.settings?.banners || []).map((banner) => ({ ...banner }));
  }
  return adminBannerDrafts;
}

function blankBanner(kind = "text") {
  return {
    id: `banner_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    kind,
    title: "",
    body: "",
    image: "",
    url: "",
    startDate: "",
    endDate: "",
    priority: 0,
    active: true,
  };
}

function collectBannerDraftsFromDom() {
  const current = getAdminBannerDrafts();
  document.querySelectorAll(".banner-editor").forEach((editor) => {
    const index = Number(editor.dataset.bannerIndex || 0);
    const draft = current[index];
    if (!draft) return;
    editor.querySelectorAll("[data-banner-field]").forEach((field) => {
      const key = field.dataset.bannerField;
      if (!key) return;
      draft[key] = field.type === "checkbox" ? field.checked : field.value;
    });
    if (draft.kind === "text") {
      draft.title = "";
    }
  });
}

function renderAvatar(user, className = "brand-mark") {
  const name = user?.name || DEFAULT_APP_TITLE;
  const avatar = user?.avatar || "";
  if (avatar) {
    return `<div class="${escapeAttr(className)} has-avatar"><img src="${escapeAttr(avatar)}" alt="${escapeAttr(name)}"></div>`;
  }
  return `<div class="${escapeAttr(className)}">${escapeHtml(firstInitial(name))}</div>`;
}

function firstInitial(value) {
  return Array.from(String(value || "").trim())[0] || "ن";
}

function statBox(label, value) {
  return `
    <div class="stat">
      <strong>${Number(value || 0).toLocaleString("ur-PK")}</strong>
      <span>${label}</span>
    </div>
  `;
}

function percentOf(value, total) {
  if (!total) return 0;
  return Math.round((Number(value || 0) / Number(total)) * 100);
}

function averagePercent(values) {
  const usable = values.map((value) => Number(value || 0));
  if (!usable.length) return 0;
  return Math.round(usable.reduce((sum, value) => sum + value, 0) / usable.length);
}

function formatPercent(value) {
  return `${Number(value || 0).toLocaleString("ur-PK")}%`;
}

function todayString() {
  return toDateInputValue(new Date());
}

function monthStartString(value = null) {
  const date = value ? parseDate(value) || new Date() : new Date();
  date.setDate(1);
  return toDateInputValue(date);
}

function previousMonthStartString(value = null) {
  const date = value ? parseDate(value) || new Date() : new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() - 1);
  return toDateInputValue(date);
}

function weekStartString(value = null) {
  const date = value ? parseDate(value) || new Date() : new Date();
  const day = date.getDay();
  const diffFromSaturday = (day - 6 + 7) % 7;
  date.setDate(date.getDate() - diffFromSaturday);
  return toDateInputValue(date);
}

function shiftDate(value, days) {
  const date = parseDate(value) || new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

function enumerateDates(from, to) {
  const start = parseDate(from);
  const end = parseDate(to);
  if (!start || !end || start > end) return [];
  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end && dates.length < 370) {
    dates.push(toDateInputValue(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function formatDateLong(value) {
  const date = parseDate(value);
  if (!date) return value || "";
  return new Intl.DateTimeFormat("ur-PK", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function formatDateShort(value) {
  const date = parseDate(value);
  if (!date) return value || "";
  return new Intl.DateTimeFormat("ur-PK", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

function toCsv(rows) {
  if (!rows.length) return "\uFEFF";
  const headers = Object.keys(rows[0]);
  const body = rows.map((row) => headers.map((header) => csvCell(row[header])).join(","));
  return `\uFEFF${headers.map(csvCell).join(",")}\n${body.join("\n")}`;
}

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadText(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تصویر پڑھنے میں مسئلہ آیا۔"));
    reader.readAsDataURL(file);
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function renderFatal(message) {
  app.innerHTML = `
    <div class="login-wrap">
      <section class="login-panel">
        <h1>ایپ شروع نہیں ہو سکی</h1>
        <p class="message error">${escapeHtml(message)}</p>
      </section>
    </div>
  `;
}
