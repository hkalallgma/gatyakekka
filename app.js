const STORAGE_KEY = "monst_gacha_sessions_v1";

const DEFAULT_ICONS = [
  { id: "__kojou__", name: "恒常", icon: "恒", isDefault: true, isCustom: false },
  { id: "__baku__", name: "爆死", icon: "爆", isDefault: true, isCustom: false },
  { id: "__kakutei__", name: "確定", icon: "確", isDefault: true, isCustom: false },
  { id: "__hoshidama__", name: "星玉", icon: "⭐", isDefault: true, isCustom: false }
];

const DEFAULT_ICON_IDS = new Set(["__baku__", "__kojou__", "__kakutei__", "__hoshidama__"]);

const ELEMENT_LABELS = {
  fire: "火",
  water: "水",
  wood: "木",
  light: "光",
  dark: "闇"
};

let sessions = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let currentSessionId = null;
let selectedCounts = {};
let stagedChars = [];
let activePreviewBlobUrl = null;

function getAttrClass(element) {
  return element ? `attr-${element}` : "";
}

function getSelectedElement() {
  const checked = document.querySelector('input[name="char-element"]:checked');
  return checked ? checked.value : "fire";
}

function resetElementRadio() {
  const fireRadio = document.querySelector('input[name="char-element"][value="fire"]');
  if (fireRadio) fireRadio.checked = true;
}

function readFileAsDataURL(file) {
  return new Promise((resolve) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result || "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function isCustomCharacterItem(item, session) {
  if (!item) return false;
  if (DEFAULT_ICON_IDS.has(item.id)) return false;
  if (typeof item.isCustom === "boolean") return item.isCustom;
  return Boolean(session?.characters?.some(c => c.id === item.id));
}

function getRowHighlightClass(log, session) {
  if (log.type === "hoshidama") {
    const isKyupin = Boolean(log.items?.[0]?.kyupin);
    return isKyupin ? "row-kyupin-red" : "row-hoshidama-yellow";
  }
  const hasCustomChar = (log.items || []).some(it => isCustomCharacterItem(it, session));
  return hasCustomChar ? "row-custom-green" : "";
}

function formatPullLabel(pullNum, isConfirmed) {
  return `${isConfirmed ? "◎" : ""}${pullNum}連目`;
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  const status = document.getElementById("save-status");
  if (status) {
    status.textContent = "保存済 (" + new Date().toLocaleTimeString() + ")";
  }
}

function getCurrentSession() {
  return sessions.find(s => s.id === currentSessionId);
}

function getNextPullNumber(session) {
  const normalCount = (session.logs || []).filter(l => l.type === "normal").length;
  return (normalCount + 1) * 10;
}

function getNextHoshidamaCount(session) {
  return (session.logs || []).filter(l => l.type === "hoshidama").length + 1;
}

function findCharById(session, id) {
  const def = DEFAULT_ICONS.find(d => d.id === id);
  if (def) return def;
  const found = (session.characters || []).find(c => c.id === id);
  return found ? { ...found, isCustom: true } : null;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  document.getElementById(screenId).classList.add("active");
}

function renderMainScreen() {
  const listEl = document.getElementById("session-list");
  listEl.innerHTML = "";
  if (sessions.length === 0) {
    listEl.innerHTML = `<p class="hint">まだ記録がありません。「＋ 新規作成」から始めましょう。</p>`;
    return;
  }

  sessions.slice().reverse().forEach(session => {
    const logs = session.logs || [];
    const pullCount = logs.filter(l => l.type === "normal").length * 10;
    const hoshiCount = logs.filter(l => l.type === "hoshidama").length;

    const div = document.createElement("div");
    div.className = "session-item";
    div.innerHTML = `
      <div class="session-info">
        <h3>${escapeHtml(session.title || "無題のガチャ")}</h3>
        <div class="session-meta">${pullCount}連 / 星玉${hoshiCount}回 ・ 更新: ${session.updatedAt}</div>
      </div>
      <div>
        <button class="btn primary small" onclick="openSession('${session.id}')">編集</button>
      </div>
    `;
    listEl.appendChild(div);
  });
}

function createNewSession() {
  const newSession = {
    id: "sess_" + Date.now(),
    title: "新しいガチャ記録",
    characters: [],
    logs: [],
    updatedAt: new Date().toLocaleDateString()
  };
  sessions.push(newSession);
  saveToStorage();
  openSession(newSession.id);
}

window.openSession = function(id) {
  currentSessionId = id;
  selectedCounts = {};
  const session = getCurrentSession();
  if (!session) return;
  session.characters = session.characters || [];
  session.logs = session.logs || [];
  document.getElementById("session-title-input").value = session.title;
  showScreen("record-screen");
  refreshAll();
};

function refreshAll() {
  const session = getCurrentSession();
  if (!session) return;
  renderIconGrid();
  renderPending();
  renderTimeline();
  renderResults();
}

function renderIconGrid() {
  const session = getCurrentSession();
  const defaultGrid = document.getElementById("default-icon-grid");
  const customGrid = document.getElementById("icon-selector-grid");
  if (!defaultGrid || !customGrid) return;

  defaultGrid.innerHTML = "";
  customGrid.innerHTML = "";

  const isBakuSelected = (selectedCounts["__baku__"] || 0) > 0;

  const createCard = (item) => {
    const count = selectedCounts[item.id] || 0;
    const isDisabled = isBakuSelected && item.id !== "__baku__";
    const attrClass = getAttrClass(item.element);

    const card = document.createElement("div");
    card.className = "icon-card"
      + (count > 0 ? " selected" : "")
      + (isDisabled ? " disabled" : "")
      + (attrClass ? ` ${attrClass}` : "");

    const badgeHtml = count > 0 ? `<div class="count-badge">${count}</div>` : "";
    card.innerHTML = `
      ${badgeHtml}
      ${item.image
        ? `<img src="${item.image}" alt="${escapeHtml(item.name)}" />`
        : `<div class="icon-placeholder">${item.icon || "👤"}</div>`}
      <span class="icon-name">${escapeHtml(item.name)}</span>
    `;

    card.addEventListener("click", () => {
      if (isDisabled) return;
      if (item.id === "__hoshidama__") {
        openHoshidamaModal();
      } else if (item.id === "__baku__") {
        selectedCounts = selectedCounts["__baku__"] ? {} : { "__baku__": 1 };
        renderIconGrid();
        renderPending();
      } else if (item.id === "__kakutei__") {
        if (selectedCounts["__kakutei__"]) delete selectedCounts["__kakutei__"];
        else selectedCounts["__kakutei__"] = 1;
        renderIconGrid();
        renderPending();
      } else {
        selectedCounts[item.id] = (selectedCounts[item.id] || 0) + 1;
        renderIconGrid();
        renderPending();
      }
    });

    return card;
  };

  DEFAULT_ICONS.forEach(item => defaultGrid.appendChild(createCard(item)));

  const customChars = (session.characters || []).map(c => ({ ...c, isCustom: true }));
  if (customChars.length === 0) {
    customGrid.innerHTML = `<p class="hint" style="grid-column: 1 / -1;">追加キャラはまだありません（「＋ キャラ追加」から登録できます）。</p>`;
  } else {
    customChars.forEach(item => customGrid.appendChild(createCard(item)));
  }
}

function renderPending() {
  const session = getCurrentSession();
  const nextPullNum = getNextPullNumber(session);
  const hasKakutei = (selectedCounts["__kakutei__"] || 0) > 0;
  document.getElementById("next-pull-label").textContent = formatPullLabel(nextPullNum, hasKakutei);

  const box = document.getElementById("pending-list");
  const entries = Object.entries(selectedCounts).filter(([, c]) => c > 0);
  if (entries.length === 0) {
    box.innerHTML = `<span class="hint">まだ選択されていません</span>`;
    return;
  }

  box.innerHTML = entries
    .map(([id, count]) => {
      if (id === "__kakutei__") return `<span class="pending-chip">確定（◎）</span>`;
      const char = findCharById(session, id);
      return `<span class="pending-chip">${escapeHtml(char ? char.name : id)} × ${count}</span>`;
    })
    .join("");
}

function renderTimeline() {
  const session = getCurrentSession();
  const list = document.getElementById("timeline-list");
  list.innerHTML = "";
  const logs = session.logs || [];
  if (logs.length === 0) {
    list.innerHTML = `<p class="hint">履歴はありません。</p>`;
    return;
  }

  logs.slice().reverse().forEach((log, revIdx) => {
    const realIdx = logs.length - 1 - revIdx;
    const rowClass = getRowHighlightClass(log, session);
    const div = document.createElement("div");
    div.className = "timeline-item" + (rowClass ? ` ${rowClass}` : "");
    const visibleItems = (log.items || []).filter(it => it.id !== "__kakutei__");
    const summary = visibleItems.length > 0
      ? visibleItems.map(it => `${escapeHtml(it.name)}×${it.count}${it.kyupin ? " ⚡キュピん" : ""}`).join(" / ")
      : "確定のみ";

    div.innerHTML = `
      <div><strong>${escapeHtml(log.label)}</strong>：${summary}</div>
      <button class="btn small danger-outline" onclick="deleteLog(${realIdx})">削除</button>
    `;
    list.appendChild(div);
  });
}

window.deleteLog = function(index) {
  const session = getCurrentSession();
  if (!session) return;
  const logs = session.logs || [];
  const isLatest = index === logs.length - 1;

  if (!isLatest) {
    const targetLabel = logs[index]?.label || "選択した記録";
    if (!confirm(`「${targetLabel}」は最新の記録ではありません。\n削除すると以降の連数・星玉番号が繰り上がって再計算されます。\n本当に削除しますか？`)) {
      return;
    }
  }

  logs.splice(index, 1);

  let pull = 0;
  let hoshi = 0;
  logs.forEach(log => {
    if (log.type === "normal") {
      pull += 10;
      const isConfirmed = Boolean(log.bakuConfirmed) || (log.items || []).some(it => it.id === "__kakutei__");
      log.label = formatPullLabel(pull, isConfirmed);
    } else {
      hoshi += 1;
      log.label = `星玉（${hoshi}）`;
    }
  });

  session.updatedAt = new Date().toLocaleDateString();
  saveToStorage();
  refreshAll();
};

function renderStagedChars() {
  document.getElementById("staged-count").textContent = stagedChars.length;
  const list = document.getElementById("staged-char-list");
  list.innerHTML = "";
  if (stagedChars.length === 0) {
    list.innerHTML = `<span class="hint">まだリストに追加されていません</span>`;
    return;
  }
  stagedChars.forEach((c, idx) => {
    const attrClass = getAttrClass(c.element);
    const attrText = c.element ? `[${ELEMENT_LABELS[c.element]}]` : "";
    const div = document.createElement("div");
    div.className = "staged-item";
    div.innerHTML = `
      <div class="staged-item-left">
        ${c.image
          ? `<img class="${attrClass}" src="${c.image}" alt="${escapeHtml(c.name)}" />`
          : `<div class="icon-placeholder ${attrClass}">👤</div>`}
        <strong>${attrText} ${escapeHtml(c.name)}</strong>
      </div>
      <button type="button" class="btn small danger-outline" onclick="removeStagedChar(${idx})">削除</button>
    `;
    list.appendChild(div);
  });
}

window.removeStagedChar = function(idx) {
  stagedChars.splice(idx, 1);
  renderStagedChars();
};

function openHoshidamaModal() {
  const session = getCurrentSession();
  const grid = document.getElementById("hoshidama-icon-grid");
  grid.innerHTML = "";
  document.getElementById("hoshidama-kyupin").checked = false;

  const candidates = [
    DEFAULT_ICONS.find(d => d.id === "__kojou__"),
    ...(session.characters || []).map(c => ({ ...c, isCustom: true }))
  ];

  candidates.forEach(item => {
    const attrClass = getAttrClass(item.element);
    const card = document.createElement("div");
    card.className = "icon-card" + (attrClass ? ` ${attrClass}` : "");
    card.innerHTML = item.image
      ? `<img src="${item.image}" alt="${escapeHtml(item.name)}" /><span class="icon-name">${escapeHtml(item.name)}</span>`
      : `<div class="icon-placeholder">${item.icon || "👤"}</div><span class="icon-name">${escapeHtml(item.name)}</span>`;

    card.addEventListener("click", () => {
      const isKyupin = document.getElementById("hoshidama-kyupin").checked;
      const hoshiNum = getNextHoshidamaCount(session);
      const isCustom = Boolean(item.isCustom) && !DEFAULT_ICON_IDS.has(item.id);
      session.logs.push({
        type: "hoshidama",
        label: `星玉（${hoshiNum}）`,
        items: [{ id: item.id, name: item.name, count: 1, kyupin: isKyupin, isCustom }]
      });
      session.updatedAt = new Date().toLocaleDateString();
      saveToStorage();
      document.getElementById("modal-hoshidama").classList.add("hidden");
      refreshAll();
    });
    grid.appendChild(card);
  });

  document.getElementById("modal-hoshidama").classList.remove("hidden");
}

function renderResults() {
  const session = getCurrentSession();
  if (!session) return;

  const logs = session.logs || [];
  const characters = session.characters || [];

  const titleEl = document.getElementById("result-capture-title");
  if (titleEl) titleEl.textContent = session.title || "ガチャ結果統計";

  const normalLogs = logs.filter(l => l.type === "normal");
  const hoshidamaLogs = logs.filter(l => l.type === "hoshidama");

  const totalPulls = normalLogs.length * 10;
  const totalOrbs = totalPulls * 5;
  const totalHoshi = hoshidamaLogs.length;
  const kyupinCount = hoshidamaLogs.filter(l => Boolean(l.items?.[0]?.kyupin)).length;
  const bakuCount = normalLogs.filter(l => (l.items || []).some(it => it.id === "__baku__")).length;
  const confirmCount = normalLogs.filter(
    l => Boolean(l.bakuConfirmed) || (l.items || []).some(it => it.id === "__kakutei__")
  ).length;

  const normalCounts = {};
  const totalCounts = {};
  let limitedDrops = 0;
  let kojouDrops = 0;

  logs.forEach(log => {
    const isHoshidama = log.type === "hoshidama";
    (log.items || []).forEach(it => {
      if (it.id === "__baku__" || it.id === "__kakutei__") return;
      totalCounts[it.id] = (totalCounts[it.id] || 0) + it.count;
      if (!isHoshidama) {
        normalCounts[it.id] = (normalCounts[it.id] || 0) + it.count;
        if (it.id === "__kojou__") kojouDrops += it.count;
        else if (isCustomCharacterItem(it, session)) limitedDrops += it.count;
      }
    });
  });

  const formatRate = (num) => (totalPulls > 0 ? ((num / totalPulls) * 100).toFixed(2) : "0.00");

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("stat-total-orbs", `${totalOrbs}個`);
  setText("stat-total-pulls", `${totalPulls}連`);
  setText("stat-limited-drops", `${limitedDrops}体 (${formatRate(limitedDrops)}%)`);
  setText("stat-kojou-drops", `${kojouDrops}体 (${formatRate(kojouDrops)}%)`);
  setText("stat-hoshidama-summary", `${totalHoshi}回 (${kyupinCount}回)`);
  setText("stat-baku-count", `${bakuCount}回`);
  setText("stat-confirm-count", `${confirmCount}回`);

  const statsGrid = document.getElementById("stats-grid");
  if (statsGrid) {
    statsGrid.innerHTML = "";
    if (characters.length === 0) {
      statsGrid.innerHTML = `<p class="hint">対象キャラが登録されていません。</p>`;
    } else {
      characters.forEach(target => {
        const c = normalCounts[target.id] || 0;
        const totalWithHoshi = totalCounts[target.id] || 0;
        const rate = formatRate(c);
        const attrClass = getAttrClass(target.element);
        const card = document.createElement("div");
        card.className = "stat-card" + (attrClass ? ` ${attrClass}` : "");
        card.innerHTML = `
          ${target.image
            ? `<img class="${attrClass}" src="${target.image}" alt="${escapeHtml(target.name)}" />`
            : `<div class="icon-placeholder ${attrClass}">${target.icon || "👤"}</div>`}
          <div class="stat-detail">
            <strong>${escapeHtml(target.name)}</strong>
            <div>${c}体（${rate}%）</div>
            <div class="stat-total-hoshidama">⭐︎含む：${totalWithHoshi}体</div>
          </div>
        `;
        statsGrid.appendChild(card);
      });
    }
  }

  const hoshiTbody = document.getElementById("hoshidama-table-body");
  if (hoshiTbody) {
    hoshiTbody.innerHTML = "";
    if (hoshidamaLogs.length === 0) {
      hoshiTbody.innerHTML = `<tr><td colspan="3" class="hint">星玉の記録はありません。</td></tr>`;
    } else {
      hoshidamaLogs.forEach(log => {
        const item = log.items?.[0];
        const tr = document.createElement("tr");
        const rowClass = getRowHighlightClass(log, session);
        if (rowClass) tr.className = rowClass;
        tr.innerHTML = `
          <td><strong>${escapeHtml(log.label)}</strong></td>
          <td>${escapeHtml(item?.name || "-")}</td>
          <td>${item?.kyupin ? "⚡ キュピん" : "通常"}</td>
        `;
        hoshiTbody.appendChild(tr);
      });
    }
  }

  syncHoshidamaExportSection();
  renderResultTable();
}

function syncHoshidamaExportSection() {
  const checkbox = document.getElementById("include-hoshidama-in-export");
  const section = document.getElementById("hoshidama-capture-section");
  if (!checkbox || !section) return;
  section.classList.toggle("hidden", !checkbox.checked);
}

function renderResultTable() {
  const session = getCurrentSession();
  const tbody = document.getElementById("result-table-body");
  if (!session || !tbody) return;

  const keyword = (document.getElementById("search-char-input")?.value || "").trim().toLowerCase();
  const logs = session.logs || [];
  tbody.innerHTML = "";

  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="hint">排出履歴はありません。</td></tr>`;
    return;
  }

  const runningCounts = {};

  logs.forEach(log => {
    const visibleItems = (log.items || []).filter(it => it.id !== "__kakutei__");
    const enrichedItems = visibleItems.map(it => {
      if (it.id === "__baku__" || it.id === "__kojou__") {
        return { ...it, seqLabel: it.id === "__baku__" ? "-" : `${it.count}体` };
      }
      const start = (runningCounts[it.id] || 0) + 1;
      const end = start + it.count - 1;
      runningCounts[it.id] = end;
      const seqLabel = it.count === 1 ? `${start}体目` : `${start}〜${end}体目 (${it.count}体)`;
      return { ...it, seqLabel };
    });

    const filtered = keyword
      ? enrichedItems.filter(it => (it.name || "").toLowerCase().includes(keyword))
      : enrichedItems;

    if (keyword && filtered.length === 0) return;

    const tr = document.createElement("tr");
    const rowClass = getRowHighlightClass(log, session);
    if (rowClass) tr.className = rowClass;

    const namesHtml = filtered.length > 0
      ? filtered.map(it => escapeHtml(it.name) + (it.kyupin ? " ⚡キュピん" : "")).join("<br>")
      : "確定のみ";

    const seqHtml = filtered.length > 0
      ? filtered.map(it => escapeHtml(it.seqLabel)).join("<br>")
      : "-";

    tr.innerHTML = `
      <td><strong>${escapeHtml(log.label)}</strong></td>
      <td>${namesHtml}</td>
      <td>${seqHtml}</td>
    `;
    tbody.appendChild(tr);
  });
}

function revokeActivePreviewBlob() {
  if (activePreviewBlobUrl) {
    URL.revokeObjectURL(activePreviewBlobUrl);
    activePreviewBlobUrl = null;
  }
}

function showImagePreviewModal(imageSrc, fileName, isBlobUrl = false) {
  let modal = document.getElementById("modal-image-preview");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-image-preview";
    modal.className = "modal";
    modal.innerHTML = `
      <div class="modal-content">
        <h3>画像プレビュー</h3>
        <p class="hint">スマホの場合は画像を長押しして「写真に保存」してください。</p>
        <img id="preview-export-img" alt="ガチャ結果画像" style="width:100%;height:auto;border-radius:10px;border:1px solid var(--border);" />
        <div class="modal-actions">
          <a id="preview-download-link" class="btn secondary" style="text-decoration:none;">別タブ/保存</a>
          <button type="button" id="btn-close-preview" class="btn primary">閉じる</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      modal.classList.add("hidden");
      revokeActivePreviewBlob();
    };

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector("#btn-close-preview").addEventListener("click", closeModal);
  }

  revokeActivePreviewBlob();
  if (isBlobUrl) {
    activePreviewBlobUrl = imageSrc;
  }

  const img = modal.querySelector("#preview-export-img");
  const link = modal.querySelector("#preview-download-link");
  img.src = imageSrc;
  link.href = imageSrc;
  link.download = fileName;
  modal.classList.remove("hidden");
}

document.addEventListener("DOMContentLoaded", () => {
  renderMainScreen();
  syncHoshidamaExportSection();

  document.getElementById("btn-new-session").addEventListener("click", createNewSession);

  document.getElementById("btn-back-main").addEventListener("click", () => {
    saveToStorage();
    renderMainScreen();
    showScreen("main-screen");
  });

  document.getElementById("session-title-input").addEventListener("input", (e) => {
    const session = getCurrentSession();
    if (!session) return;
    session.title = e.target.value;
    session.updatedAt = new Date().toLocaleDateString();
    saveToStorage();
    renderResults();
  });

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
      renderResults();
    });
  });

  const includeHoshiCheckbox = document.getElementById("include-hoshidama-in-export");
  if (includeHoshiCheckbox) {
    includeHoshiCheckbox.addEventListener("change", syncHoshidamaExportSection);
  }

  document.getElementById("btn-clear-pending").addEventListener("click", () => {
    selectedCounts = {};
    renderIconGrid();
    renderPending();
  });

  document.getElementById("btn-commit-pull").addEventListener("click", () => {
    const session = getCurrentSession();
    if (!session) return;

    const entries = Object.entries(selectedCounts).filter(([, c]) => c > 0);
    if (entries.length === 0) {
      alert("アイコンをタップして選択してください。");
      return;
    }

    const items = entries
      .map(([id, count]) => {
        const char = findCharById(session, id);
        if (!char) return null;
        return {
          id,
          name: char.name,
          count,
          isCustom: Boolean(char.isCustom) && !DEFAULT_ICON_IDS.has(id)
        };
      })
      .filter(Boolean);

    if (items.length === 0) return;

    const isConfirmed = (selectedCounts["__kakutei__"] || 0) > 0;
    const pullNum = getNextPullNumber(session);

    session.logs.push({
      type: "normal",
      label: formatPullLabel(pullNum, isConfirmed),
      bakuConfirmed: isConfirmed,
      items
    });

    selectedCounts = {};
    session.updatedAt = new Date().toLocaleDateString();
    saveToStorage();
    refreshAll();
  });

  document.getElementById("btn-open-add-char").addEventListener("click", () => {
    stagedChars = [];
    document.getElementById("new-char-name").value = "";
    document.getElementById("new-char-image").value = "";
    resetElementRadio();
    renderStagedChars();
    document.getElementById("modal-add-char").classList.remove("hidden");
  });

  document.getElementById("btn-cancel-char").addEventListener("click", () => {
    stagedChars = [];
    document.getElementById("modal-add-char").classList.add("hidden");
  });

  document.getElementById("btn-stage-char").addEventListener("click", async () => {
    const nameInput = document.getElementById("new-char-name");
    const fileInput = document.getElementById("new-char-image");
    const name = nameInput.value.trim();
    const element = getSelectedElement();
    if (!name) return alert("キャラ名を入力してください。");

    const imageDataUrl = await readFileAsDataURL(fileInput.files?.[0]);
    stagedChars.push({
      id: "char_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
      name,
      element,
      image: imageDataUrl,
      isCustom: true
    });

    nameInput.value = "";
    fileInput.value = "";
    renderStagedChars();
  });

  document.getElementById("btn-save-char").addEventListener("click", async () => {
    const session = getCurrentSession();
    if (!session) return;

    const nameInput = document.getElementById("new-char-name");
    const fileInput = document.getElementById("new-char-image");
    const pendingName = nameInput.value.trim();

    if (stagedChars.length === 0 && !pendingName) {
      return alert("追加するキャラをリストに追加してください。");
    }

    if (pendingName) {
      const element = getSelectedElement();
      const imageDataUrl = await readFileAsDataURL(fileInput.files?.[0]);
      stagedChars.push({
        id: "char_" + Date.now() + "_" + Math.floor(Math.random() * 10000),
        name: pendingName,
        element,
        image: imageDataUrl,
        isCustom: true
      });
    }

    session.characters.push(...stagedChars.map(c => ({ ...c, isCustom: true })));
    stagedChars = [];
    nameInput.value = "";
    fileInput.value = "";
    session.updatedAt = new Date().toLocaleDateString();

    saveToStorage();
    document.getElementById("modal-add-char").classList.add("hidden");
    refreshAll();
  });

  document.getElementById("btn-cancel-hoshidama").addEventListener("click", () => {
    document.getElementById("modal-hoshidama").classList.add("hidden");
  });

  document.getElementById("search-char-input").addEventListener("input", renderResultTable);

  document.getElementById("btn-export-image").addEventListener("click", async () => {
    const target = document.getElementById("capture-area");
    if (!target) return;

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const fileName = `${getCurrentSession()?.title || "gacha_result"}.png`;
    const dpr = window.devicePixelRatio || 1;
    const exportScale = isMobile
      ? Math.min(Math.max(dpr * 1.25, 2), 3)
      : Math.min(Math.max(dpr, 2), 3);

    syncHoshidamaExportSection();

    try {
      const canvas = await html2canvas(target, {
        backgroundColor: "#ffffff",
        scale: exportScale,
        useCORS: true,
        imageTimeout: 15000,
        scrollX: 0,
        scrollY: -window.scrollY
      });

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
      }

      canvas.toBlob((blob) => {
        if (!blob) {
          showImagePreviewModal(canvas.toDataURL("image/png"), fileName, false);
          return;
        }

        const blobUrl = URL.createObjectURL(blob);

        if (isMobile) {
          showImagePreviewModal(blobUrl, fileName, true);
          return;
        }

        const link = document.createElement("a");
        link.download = fileName;
        link.href = blobUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      }, "image/png");
    } catch (err) {
      console.error("画像出力エラー:", err);
      alert("高画質での画像生成に失敗しました。キャラ数が多い場合は少し時間を置いて再度お試しください。");
    }
  });
});