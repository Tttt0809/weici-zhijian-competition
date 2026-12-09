"use strict";

(() => {
  const { seed, scenarios, phases, outcomeLabels } = window.DemoData;
  const storageKey = "connector-inspection:v1";
  const scenarioById = Object.fromEntries(scenarios.map((scenario) => [scenario.id, scenario]));
  const groups = [
    ["工作台", [["overview", "总览", "◫"]]],
    ["检测配置", [["models", "型号管理", "⚙"], ["samples", "样本与建库", "▦"]]],
    ["质检作业", [["detect", "在线检测", "◎"], ["review", "人工复核", "◇"]]],
    ["记录与验证", [["history", "历史与统计", "▤"], ["changeover", "换型演示", "⇄"], ["principles", "原理说明", "ⓘ"]]],
  ];
  const pageIds = new Set(groups.flatMap(([, links]) => links.map(([id]) => id)));
  const tone = { pass: "green", suspect: "red", review: "amber", capture_fail: "slate" };
  const decisions = { normal: "正常件", defect: "真实缺陷", reshoot: "需补拍", disputed: "标签争议" };
  const presentationStages = [
    ["检测分流", "运行端子偏移案例，查看异常分数和候选区。"],
    ["人工复核", "核查图像证据，记录人工结论与原因。"],
    ["记录追溯", "对照同一任务的系统原判、人工结论和配置版本。"],
    ["过曝补拍", "模拟过曝后补拍，按零件追溯两次检测。"],
  ];
  const sceneAnnotations = {
    missing: [37, 53, 11, 18],
    offset: [54, 53, 12, 18],
    crack: [79, 48, 10, 15],
    reflection: [69, 31, 10, 15],
  };
  const reviewReasons = ["反光干扰", "对齐异常", "正常变化", "真实缺陷", "标签争议", "图像质量不足", "其他"];
  const parameters = [
    ["exposure", "曝光", "μs", 1, 100000, 1],
    ["gain", "增益", "dB", 0, 30, 0.1],
    ["light", "光源强度", "%", 1, 100, 1],
    ["distance", "工作距离", "mm", 20, 600, 1],
    ["roi", "检测区域内缩", "mm", 0, 20, 0.1],
  ];
  const timings = [200, 500, 450, 700, 900, 550, 500, 350];
  const totalMs = timings.reduce((total, part) => total + part, 0);
  const numberFormat = new Intl.NumberFormat("zh-CN");
  const timeFormat = new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    hourCycle: "h23",
  });
  const $ = (selector) => document.querySelector(selector);
  const navigation = $("#navigation");
  const topbar = $("#topbar");
  const page = $("#page");
  const toast = $("#toast");
  const dialogRoot = $("#dialog-root");
  const freshUi = () => ({
    scenarioId: scenarios[0].id, sampleId: null, imageIndex: 0, reviewId: null,
    showHeat: true, showTruth: false, zoom: false, aligned: false,
    history: { model: "", outcome: "", search: "", tab: "records" },
  });
  let state = readState();
  let ui = freshUi();
  if (currentPage() === "history") {
    const { inspection, reshoot } = presentationTasks();
    if (reshoot?.status === "completed") ui.history.search = reshoot.entityId;
    else if (inspection?.review) ui.history.search = inspection.id;
  }
  let savePending = null;
  let toastTimer;
  let dialogAction;
  let lastFocus;

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved?.models) && Array.isArray(saved?.tasks)) return saved;
    } catch {
      // A blocked or invalid browser store can still open a fresh demo.
    }
    return seed();
  }

  function commit(update, message = "") {
    if (savePending) {
      announce("请先重试保存当前操作。", "error");
      return false;
    }
    const next = structuredClone(state);
    update(next);
    return save(next, message);
  }

  function save(next, message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      savePending = { next, message };
      announce("浏览器未能保存演示数据。", "error");
      render();
      return false;
    }
    state = next;
    savePending = null;
    render();
    if (message) announce(message);
    return true;
  }

  function announce(message, kind = "ok") {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.dataset.kind = kind;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
  }

  function escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    })[character]);
  }

  function num(value) { return numberFormat.format(value); }
  function percent(numerator, denominator) { return denominator ? (100 * numerator / denominator).toFixed(1) + "%" : "—"; }
  function score(value) { return typeof value === "number" ? value.toFixed(2) : "—"; }
  function time(value) {
    const parsed = new Date(value);
    return value && !Number.isNaN(parsed.valueOf()) ? timeFormat.format(parsed) : "—";
  }

  function currentPage() {
    const hash = location.hash.slice(1);
    return pageIds.has(hash) ? hash : "overview";
  }

  function go(id) {
    if (currentPage() === id) render();
    else location.hash = id;
  }

  function activeModel(store = state) {
    return store.models.find((model) => model.id === store.activeModelId) ?? store.models[0];
  }

  function version(model, id) {
    return model.versions.find((entry) => entry.id === id);
  }

  function taskById(id, store = state) {
    return store.tasks.find((task) => task.id === id);
  }

  function activeTask(store = state) {
    return store.tasks.find((task) => task.status === "running");
  }

  function presentationTasks() {
    const { inspectionId, qualityId, reshootId } = state.presentation ?? {};
    return { inspection: taskById(inspectionId), quality: taskById(qualityId), reshoot: taskById(reshootId) };
  }

  function modelSamples(id, store = state) {
    return store.samples.filter((item) => item.modelId === id);
  }

  function badge(label, color = "slate") {
    return `<span class="badge" data-tone="${color}">${escape(label)}</span>`;
  }

  function taskBadge(task) {
    if (task.outcome) return badge(outcomeLabels[task.outcome], tone[task.outcome]);
    if (task.status === "cancelled") return badge("已中断");
    return badge("进行中", "blue");
  }

  function btn(label, action, options = {}) {
    const { kind = "quiet", value = "", disabled = false, pressed, extra = "" } = options;
    return `<button type="button" class="btn btn-${kind} ${extra}" data-action="${action}" data-value="${escape(value)}"${disabled ? " disabled" : ""}${pressed === undefined ? "" : ` aria-pressed="${pressed}"`}>${escape(label)}</button>`;
  }

  function heading(title, description, actions = "") {
    return `<div class="page-head"><div><h1 class="page-title">${title}</h1><p class="page-description">${description}</p></div>${actions ? `<div class="head-actions">${actions}</div>` : ""}</div>`;
  }

  function card(title, body, actions = "", extra = "") {
    return `<section class="card ${extra}"><div class="card-head"><h2>${title}</h2>${actions}</div><div class="card-body">${body}</div></section>`;
  }

  function empty(message) { return `<div class="empty">${escape(message)}</div>`; }

  function render() {
    const id = currentPage();
    navigation.innerHTML = groups.map(([label, links]) => `<div class="nav-group">
      <div class="nav-label">${label}</div>${links.map(([target, name, icon]) => `
        <a class="nav-link${id === target ? " is-active" : ""}" href="#${target}"${id === target ? ' aria-current="page"' : ""}>
          <span class="nav-icon" aria-hidden="true">${icon}</span><span>${name}</span>
          ${id === target ? '<span class="nav-current" aria-hidden="true"></span>' : ""}
        </a>`).join("")}
    </div>`).join("");
    const model = activeModel();
    const live = version(model, model.activeVersionId);
    topbar.innerHTML = `<div class="top-context">
      <label class="model-select"><span class="top-context-label">当前型号</span><select id="model-select" aria-label="当前型号">
        ${state.models.map((item) => `<option value="${item.id}"${item.id === model.id ? " selected" : ""}>${item.id} · ${escape(item.name)}</option>`).join("")}
      </select></label>
      <span class="version-pill" data-tone="${live ? "green" : "slate"}">${live ? `${escape(live.id)} 生效` : "未发布"}</span>
      ${model.draftVersionId ? `<span class="version-pill" data-tone="slate">${escape(model.draftVersionId)} 草稿</span>` : ""}
    </div><div class="device-list" aria-label="模拟设备状态">
      <span class="device-label">模拟设备</span>
      ${["相机就绪", "光源稳定", "夹具就位", "存储正常"].map((item) => `<span class="device"><i></i>${item}</span>`).join("")}
    </div><div class="top-actions"><span class="mode-status"><i></i>演示模式</span>
      ${document.fullscreenEnabled ? btn(document.fullscreenElement ? "退出全屏" : "全屏", "fullscreen") : ""}
      ${btn("一键演示", "demo", { kind: "primary" })}${btn("重置", "reset")}</div>`;

    const renderPage = {
      overview: viewOverview, models: viewModels, samples: viewSamples, detect: viewDetect,
      review: viewReview, history: viewHistory, changeover: viewChangeover, principles: viewPrinciples,
    }[id];
    page.innerHTML = `${savePending ? `<div class="notice" role="alert">浏览器未能保存本次操作。${btn("重试保存", "retry-save")}</div>` : ""}
      ${renderPage()}<footer class="page-footer">微疵智检 <span>·</span> 演示版本 0.1.0 <span>·</span> 图像、评分、设备状态与耗时均为演示数据</footer>`;
    tickDisplay();
  }

  function statistics(tasks = state.tasks) {
    const counts = { pass: 0, suspect: 0, review: 0, capture_fail: 0 };
    for (const task of tasks) {
      if (task.status === "completed" && task.outcome in counts) counts[task.outcome]++;
    }
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    return { counts, total };
  }

  function metric(label, value, note, color = "blue", unit = "") {
    return `<div class="metric-card" data-tone="${color}"><div class="metric-label"><i></i>${label}</div>
      <div class="metric-value">${value}${unit ? `<small>${unit}</small>` : ""}</div><p class="metric-note">${note}</p></div>`;
  }

  function outcomeCards(tasks) {
    const { counts, total } = statistics(tasks);
    return Object.keys(counts).map((outcome) => metric(
      outcomeLabels[outcome], num(counts[outcome]),
      `占 ${num(total)} 条已完成任务的 ${percent(counts[outcome], total)}`, tone[outcome],
    )).join("");
  }

  function processLine(labels) {
    return `<div class="process-line">${labels.map(([icon, title, note]) => `
      <div class="process-node"><span class="process-icon" aria-hidden="true">${icon}</span><strong>${title}</strong><small>${note}</small></div>`).join("")}</div>`;
  }

  function presentationStatus() {
    const { inspection, quality, reshoot } = presentationTasks();
    if (!inspection || inspection.status === "cancelled") return 0;
    if (reshoot?.status === "completed") return presentationStages.length;
    if (quality) return 3;
    if (inspection.review) return 2;
    return inspection.status === "completed" ? 1 : 0;
  }

  function presentationAction(offerQuality = false) {
    const { inspection, quality, reshoot } = presentationTasks();
    if (!inspection || inspection.status === "cancelled") return btn("开始演示", "demo", { kind: "primary" });
    if (reshoot?.status === "completed") return btn("查看补拍链路", "open-history", { kind: "primary", value: reshoot.entityId });
    if (quality?.status === "completed" && reshoot?.status !== "running") {
      return btn("关联补拍", "reshoot", { kind: "primary", value: quality.id });
    }
    const running = [reshoot, quality, inspection].find((task) => task?.status === "running");
    if (running) return btn("查看检测进度", "demo-detection", { kind: "primary" });
    if (quality?.status === "cancelled" || (offerQuality && inspection.review)) {
      return btn("演示过曝与补拍", "demo-quality", { kind: "primary" });
    }
    if (inspection.reviewPending) return btn("进入人工复核", "open-review", { kind: "primary", value: inspection.id });
    return btn("查看复核追溯", "open-history", { kind: "primary", value: inspection.id });
  }

  function presentationGuide(compact = false) {
    const progress = presentationStatus();
    const stages = presentationStages.map(([title, description], index) => `<div class="demo-stage${index === progress ? " is-active" : index < progress ? " is-done" : ""}"${index === progress ? ' aria-current="step"' : ""}>
      <span class="demo-stage-index" aria-hidden="true">${index < progress ? "✓" : String(index + 1).padStart(2, "0")}</span>
      <div><strong>${title}</strong>${compact ? "" : `<p>${description}</p>`}</div></div>`).join("");
    const steps = `<div class="demo-guide${compact ? " is-compact" : ""}" aria-label="检测流程演示步骤">${stages}</div>`;
    if (compact) return `<section class="demo-strip" aria-label="检测流程演示进度"><strong>演示进度</strong>${steps}</section>`;
    return `<section class="demo-section" aria-labelledby="demo-title">
      <div class="section-head"><h2 id="demo-title">检测流程演示</h2>
        ${progress === presentationStages.length ? badge("演示已完成", "green") : ""}</div>${steps}</section>`;
  }

  function hasPresentationTask(task) {
    return task && Object.values(presentationTasks()).some((item) => item?.id === task.id);
  }

  function viewOverview() {
    const { counts, total } = statistics();
    const pending = state.tasks.filter((task) => task.reviewPending).length;
    const distribution = Object.entries(counts).filter(([, count]) => count > 0).map(([outcome, count]) =>
      `<span class="distribution-segment" data-tone="${tone[outcome]}" style="width:${100 * count / total}%"
        title="${outcomeLabels[outcome]} ${count} 条"></span>`).join("");
    return `<div class="competition-overview"><section class="hero">
      <div class="hero-copy">
        <span class="hero-tag"><i></i> 工业视觉质检工作台</span>
        <h1>连接器少样本异常检测<br>与快速换型</h1>
        <p>用少量正常件建立检测参照。先检查成像质量，再按异常分数分流，让质检员核验可疑区域、追溯判定依据。</p>
        <div class="hero-actions">${presentationAction()}<a class="btn btn-quiet" href="#principles">查看检测原理</a></div>
        <div class="hero-meta"><span><strong>${state.models.length}</strong> 个型号档案</span>
          <span><strong>${scenarios.length}</strong> 个检测场景</span><span>演示记录保存在当前浏览器</span></div>
      </div>
      <div class="hero-visual">
        <img src="assets/inspection-workcell.png" alt="工业相机和环形光源对准夹具上的八位连接器">
        <span class="hero-evidence">质检工位示意</span>
        <span class="hero-caption">相机 · 环形光源 · 夹具</span>
      </div>
    </section>
    ${presentationGuide()}
    <section class="outcome-distribution" aria-labelledby="distribution-title">
      <div class="distribution-header section-head"><div><h2 id="distribution-title">检测任务分布</h2>
        <p>全部型号 · ${num(total)} 条已完成任务</p></div>${badge("演示记录", "blue")}</div>
      <div class="distribution-track" aria-hidden="true">${distribution}</div>
      <div class="metric-grid distribution-legend">${outcomeCards(state.tasks)}</div>
    </section>
    <div class="summary-grid">
      ${metric("人工复核率", percent(counts.suspect + counts.review, total), "疑似异常与需复核 ÷ 已完成任务", "amber")}
      ${metric("补拍相关比例", percent(counts.capture_fail, total), "采集失败 ÷ 已完成任务")}
      ${metric("端到端 P95", "4.15", "固定演示值 · 单次检测任务", "blue", "秒")}
      ${metric("新型号换型", "6:45", "固定演示值 · 从准备到试运行")}
    </div>
    <div class="split-grid overview-bottom">
      ${card("产线检测流程", processLine([
        ["⊞", "夹具上料", "定位零件"], ["◎", "相机采集", "获取检测图像"],
        ["◇", "质量门控", "检查曝光与清晰度"], ["≋", "特征比对", "对齐与评分"],
        ["⑂", "结果分流", "通过、复核或补拍"],
      ]))}
      ${card("待办与配置", `<div class="shortcut-list">
        <a href="#review"><span>人工复核</span>${badge(`${pending} 条待处理`, pending ? "amber" : "green")}</a>
        <a href="#models"><span>型号档案</span><strong>${state.models.length} 个</strong></a>
        <a href="#detect"><span>预置检测场景</span><strong>${scenarios.length} 个</strong></a>
      </div>`)}
    </div></div>`;
  }

  function ask(title, description, confirm, action) {
    lastFocus = document.activeElement;
    dialogAction = action;
    dialogRoot.innerHTML = `<div class="modal-backdrop"><section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-info">
      <h2 id="dialog-title">${escape(title)}</h2><p id="dialog-info">${escape(description)}</p>
      <div class="toolbar">${btn("取消", "dialog-cancel")}${btn(confirm, "dialog-confirm", { kind: "danger" })}</div>
    </section></div>`;
    $(".app-shell").inert = true;
    $("[data-action='dialog-cancel']").focus();
  }

  function closeDialog(restore = true) {
    dialogRoot.replaceChildren();
    dialogAction = null;
    $(".app-shell").inert = false;
    if (restore && lastFocus?.isConnected) lastFocus.focus();
  }

  function switchModel(id) {
    if (id === state.activeModelId || !state.models.some((item) => item.id === id)) return;
    const apply = () => {
      ui.sampleId = null;
      ui.imageIndex = 0;
      commit((draft) => {
        const running = activeTask(draft);
        if (running) {
          running.status = "cancelled";
          running.reason = "操作者切换型号";
          running.completedAt = new Date().toISOString();
        }
        draft.activeModelId = id;
        draft.selectedTaskId = null;
      }, `已切换至 ${id}。`);
    };
    if (activeTask()) {
      $("#model-select").value = state.activeModelId;
      ask("切换型号并中断检测？", "当前检测会保留任务编号、已采集图像和启动时的配置，历史记录将显示中断原因。", "中断并切换", apply);
    } else {
      apply();
    }
  }

  function configDetails(model, config, editable) {
    if (!config) return empty("该型号还没有生效版本。");
    const rows = parameters.map(([key, label, unit, min, max, step]) => editable
      ? `<label class="field"><span>${label}（${unit}）</span><input required name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${config[key]}"></label>`
      : `<div><dt>${label}</dt><dd>${config[key]} ${unit}</dd></div>`).join("");
    const threshold = config.calibrated ? `${score(config.low)} / ${score(config.high)}` : "待校准";
    return `<div class="config-meta"><strong>${escape(model.id)}@${escape(config.id)}</strong>
      ${badge(editable ? "草稿" : "生效", editable ? "slate" : "green")}</div>
      ${editable ? `<form id="config-form"><div class="form-grid">${rows}</div><button class="btn btn-quiet" type="submit">保存参数</button></form>` : `<dl class="detail-list">${rows}</dl>`}
      <dl class="detail-list config-state"><div><dt>双阈值</dt><dd>${threshold}</dd></div>
        <div><dt>特征库</dt><dd>${config.bankReady ? `${num(config.featureCount)} 个特征` : "待建库"}</dd></div>
        <div><dt>样本清单</dt><dd>${config.sampleIds.length} 个实体</dd></div></dl>`;
  }

  function draftActions(model) {
    const draft = version(model, model.draftVersionId);
    if (!draft) {
      return `<div class="toolbar">${btn("从生效版本创建草稿", "create-draft", { kind: "primary" })}</div>`;
    }
    const ready = draft.bankReady && draft.calibrated && draft.sampleIds.length > 0;
    return `<div class="toolbar">
      ${btn("重建特征库", "build-bank", { disabled: modelSamples(model.id).length === 0 })}
      ${btn("校准双阈值", "calibrate", { disabled: !draft.bankReady })}
      ${btn("发布草稿", "publish-draft", { kind: "primary", disabled: !ready })}
    </div><p class="muted">发布条件为样本清单非空、特征库就绪、校准通过。</p>`;
  }

  function viewModels() {
    const model = activeModel();
    const live = version(model, model.activeVersionId);
    const draft = version(model, model.draftVersionId);
    const models = state.models.map((item) => `<button class="queue-item${item.id === model.id ? " is-active" : ""}" type="button"
      data-action="switch-model" data-value="${item.id}" aria-pressed="${item.id === model.id}">
      <span><strong>${item.id}</strong><small>${escape(item.name)} · ${escape(item.fixture)}</small></span>
      ${badge(item.activeVersionId ? "已发布" : "草稿", item.activeVersionId ? "green" : "slate")}</button>`).join("");
    const versions = model.versions.slice().reverse().map((record) => `<tr><td class="mono">${record.id}</td>
      <td>${badge({ active: "生效", draft: "草稿", archived: "已归档" }[record.status], record.status === "active" ? "green" : "slate")}</td>
      <td>${record.exposure} μs</td><td>${record.light}%</td><td>${record.calibrated ? `${score(record.low)} / ${score(record.high)}` : "待校准"}</td></tr>`).join("");
    return `${heading("型号管理", "维护每个型号的成像参数、检测基准与版本。")}
      <div class="split-grid rail-layout">
        ${card("型号档案", `<div class="queue">${models}</div>`, badge(`${state.models.length} 个`))}
        <div class="stack">
          ${card("配置概览", `<dl class="detail-list"><div><dt>端子数量</dt><dd>${model.terminals} 位</dd></div>
          <div><dt>夹具</dt><dd>${escape(model.fixture)}</dd></div><div><dt>观察面</dt><dd>${escape(model.side)}</dd></div></dl>`)}
          <div class="two-col">
            ${card("生效版本", configDetails(model, live, false))}
            ${card("草稿版本", draft ? configDetails(model, draft, true) : empty("可以从当前生效版本创建草稿。"))}
          </div>
          ${card("草稿操作", draftActions(model))}
          ${card("版本历史", `<div class="table-wrap"><table><thead><tr><th>版本</th><th>状态</th><th>曝光</th><th>光源</th><th>双阈值</th></tr></thead><tbody>${versions}</tbody></table></div>`)}
        </div>
      </div>`;
  }

  function changeDraft(action, values) {
    const model = activeModel();
    const draft = version(model, model.draftVersionId);
    if (action === "create-draft") {
      const live = version(model, model.activeVersionId);
      if (!live || draft) return;
      const nextId = "v" + (Math.max(...model.versions.map((entry) => Number(entry.id.slice(1)))) + 1);
      commit((store) => {
        const selected = activeModel(store);
        selected.versions.push({ ...structuredClone(live), id: nextId, status: "draft" });
        selected.draftVersionId = nextId;
      }, `已创建草稿 ${nextId}。`);
      return;
    }
    if (!draft) return;
    const ids = modelSamples(model.id).map((item) => item.id);
    if (action === "build-bank" && !ids.length) return;
    if (action === "calibrate" && !draft.bankReady) return;
    if (action === "publish-draft" && !(draft.bankReady && draft.calibrated && draft.sampleIds.length)) return;
    if (action === "save-config" && Object.entries(values).every(([key, value]) => draft[key] === value)) {
      announce("参数未发生变化。");
      return;
    }
    const messages = {
      "save-config": "已保存参数，请重新建库与校准。",
      "build-bank": "演示特征库已就绪，请校准双阈值。",
      calibrate: "演示双阈值校准通过。",
      "publish-draft": `${model.id}@${draft.id} 已发布。`,
    };
    commit((store) => {
      const selected = activeModel(store);
      const config = version(selected, selected.draftVersionId);
      switch (action) {
        case "save-config":
          Object.assign(config, values, { bankReady: false, calibrated: false, featureCount: 0 });
          break;
        case "build-bank":
          Object.assign(config, { bankReady: true, calibrated: false, sampleIds: ids, featureCount: 201 * ids.length });
          break;
        case "calibrate":
          config.calibrated = true;
          break;
        case "publish-draft": {
          const live = version(selected, selected.activeVersionId);
          if (live) live.status = "archived";
          config.status = "active";
          selected.activeVersionId = config.id;
          selected.draftVersionId = null;
          break;
        }
      }
    }, messages[action]);
  }

  function viewSamples() {
    const model = activeModel();
    const list = modelSamples(model.id);
    const draft = version(model, model.draftVersionId);
    const live = version(model, model.activeVersionId);
    const config = draft ?? live;
    const bank = live ?? draft;
    const bankNote = bank ? `${live ? "生效版本" : "草稿"} ${bank.id} · ${bank.bankReady ? "就绪" : "待建库"}` : "未配置";
    const selected = list.find((sample) => sample.id === ui.sampleId) ?? list[0];
    const image = selected?.images[ui.imageIndex] ?? selected?.images[0];
    const images = list.reduce((sum, sample) => sum + sample.images.length, 0);
    const queue = list.map((sample) => `<button type="button" class="queue-item${selected.id === sample.id ? " is-active" : ""}"
      aria-pressed="${selected.id === sample.id}" data-action="select-sample" data-value="${sample.id}">
      <span><strong>${sample.id}</strong><small>${sample.images.length} 张图像</small></span>${badge(sample.label, "green")}</button>`).join("");
    const linked = selected?.images.map((item) => `<tr><td class="mono">${selected.id}</td><td class="mono">${item.id}</td>
      <td>${escape(item.view)}</td><td>${escape(selected.source)}</td></tr>`).join("");
    return `${heading("样本录入与建库", "按零件录入正常样本，查看图像关联，建立检测基准。", btn("录入内置样本", "add-sample", { kind: "primary" }))}
      <div class="metric-grid sample-metrics">
        ${metric("样本实体", num(list.length), "每个物理零件计为一个实体")}
        ${metric("样本图像", num(images), "多张图像可关联同一实体")}
        ${metric("库内特征", num(bank?.featureCount ?? 0), bankNote)}
      </div>
      <div class="three-grid sample-layout">
        ${card("实体清单", queue ? `<div class="queue">${queue}</div>` : empty("当前型号没有录入样本。"))}
        ${card("样本图像", image ? `<div class="viewer sample-viewer"><div class="viewer-image"><img src="${image.src}" alt="${escape(image.view)}的正常连接器示意"></div></div>
          <div class="toolbar thumbnails">${selected.images.map((item, index) => `<button class="thumbnail${item.id === image.id ? " is-active" : ""}" type="button"
            data-action="sample-image" data-value="${index}" aria-pressed="${item.id === image.id}"><img src="${item.src}" alt=""><span>${escape(item.view)}</span></button>`).join("")}</div>
          <p class="muted">演示样本记录共用代表性连接器图像。</p>` : empty("录入样本后可查看关联图像。"))}
        ${card("特征库与阈值", `<dl class="detail-list">
          <div><dt>配置版本</dt><dd>${config?.id ?? "—"}${draft ? " 草稿" : ""}</dd></div>
          <div><dt>特征库</dt><dd>${badge(config?.bankReady ? "就绪" : "待建库", config?.bankReady ? "green" : "slate")}</dd></div>
          <div><dt>双阈值校准</dt><dd>${badge(config?.calibrated ? "通过" : "未校准", config?.calibrated ? "green" : "amber")}</dd></div>
          </dl>${draftActions(model)}`)}
      </div>
      ${card("实体与图像关联", linked ? `<div class="table-wrap"><table><thead><tr><th>实体编号</th><th>图像编号</th><th>观察面</th><th>来源</th></tr></thead><tbody>${linked}</tbody></table></div>` : empty("暂无关联记录。"))}`;
  }

  function addSample() {
    const model = activeModel();
    const count = modelSamples(model.id).length + 1;
    const id = `S-${model.id.replace("-", "")}-${String(count).padStart(3, "0")}`;
    ui.sampleId = id;
    ui.imageIndex = 0;
    commit((store) => {
      const selected = activeModel(store);
      const draft = version(selected, selected.draftVersionId);
      const images = ["观察面 A", "观察面 B", "观察面 C"].map((view, index) => ({
        id: `${id}-${index + 1}`, view, src: scenarioById.normal.imageSrc,
      }));
      store.samples.push({ id, modelId: selected.id, label: "正常", source: "演示", images });
      if (draft) {
        Object.assign(draft, { bankReady: false, calibrated: false, featureCount: 0 });
      }
    }, `已录入 ${id} 与 3 条图像记录。`);
  }

  function scenarioOf(task) { return scenarioById[task.scenarioId] ?? scenarios[0]; }

  function completedScenario(scenario, config) {
    if (scenario.score === null) return "capture_fail";
    if (scenario.score < config.low) return "pass";
    return scenario.score < config.high ? "review" : "suspect";
  }

  function startDetection(scenarioId, previousId = null, demoStep = null) {
    if (activeTask()) {
      announce("当前检测正在进行。");
      go("detect");
      return;
    }
    const previous = previousId ? taskById(previousId) : null;
    if (previousId && !previous) return;
    const reference = previous ?? (demoStep === "quality" ? presentationTasks().inspection : null);
    const modelId = reference?.modelId ?? (demoStep === "inspection" ? "WJ-08A" : state.activeModelId);
    const model = state.models.find((item) => item.id === modelId) ?? activeModel();
    const live = reference?.config ?? version(model, model.activeVersionId);
    if (!live) {
      announce("请先为当前型号发布配置。", "error");
      go("models");
      return;
    }
    const scenario = scenarioById[scenarioId];
    if (!scenario) return;
    const now = Date.now();
    ui.scenarioId = scenarioId;
    ui.zoom = false;
    ui.aligned = false;
    ui.showTruth = false;
    const started = commit((store) => {
      const id = `TASK-${String(store.nextTaskNumber++).padStart(4, "0")}`;
      const entityId = previous?.entityId ?? `PART-${String(store.nextEntityNumber++).padStart(4, "0")}`;
      const createdAt = new Date(now).toISOString();
      const attempt = { id: `${id}-A1`, imageId: `${id}-IMG1`, src: scenario.imageSrc, at: createdAt };
      store.activeModelId = model.id;
      store.tasks.push({
        id, entityId, modelId: model.id, versionId: live.id, config: structuredClone(live),
        scenarioId, source: "演示", createdAt, completedAt: null, startedAt: now,
        finishesAt: now + (scenario.score === null ? 1150 : totalMs), status: "running",
        outcome: null, score: null, reason: "", imageSrc: scenario.imageSrc, attempts: [attempt],
        review: null, reviewPending: false, previousTaskId: previous?.id ?? null,
      });
      store.selectedTaskId = id;
      if (demoStep === "inspection") store.presentation = { inspectionId: id, qualityId: null, reshootId: null };
      if (demoStep === "quality") Object.assign(store.presentation, { qualityId: id, reshootId: null });
      if (demoStep === "reshoot") store.presentation.reshootId = id;
    });
    if (started) go("detect");
  }

  function finishDetection(task) {
    const scenario = scenarioOf(task);
    const outcome = completedScenario(scenario, task.config);
    commit((store) => {
      const target = taskById(task.id, store);
      Object.assign(target, {
        status: "completed", completedAt: new Date(target.finishesAt).toISOString(),
        outcome, score: scenario.score, reason: scenario.reason,
        reviewPending: outcome === "suspect" || outcome === "review",
      });
    }, `${task.id} 已保存 · ${outcomeLabels[outcome]}`);
  }

  function phaseMarkup() {
    return phases.map((phase, index) => `<div class="step" data-phase="${index}"><span class="step-number">${String(index + 1).padStart(2, "0")}</span>
      <strong>${phase}</strong><small>${timings[index]} ms</small></div>`).join("");
  }

  function viewer(scenario, { complete = false, review = false } = {}) {
    const region = scenario.region;
    const annotation = sceneAnnotations[scenario.id];
    const candidateStyle = region ? `--rx:${region.x}%;--ry:${region.y}%;--rw:${region.width}%;--rh:${region.height}%;` : "";
    const annotationStyle = annotation ? annotation.map((value, index) => `--${["tx", "ty", "tw", "th"][index]}:${value}%;`).join("") : "";
    const positioned = candidateStyle + annotationStyle;
    return `<div class="viewer">
      <div class="viewer-image${ui.zoom ? " is-zoomed" : ""}${ui.aligned ? " is-aligned" : ""}" style="${positioned}">
        <div class="viewer-scene"><img src="${scenario.imageSrc}" alt="${escape(scenario.name)}的连接器演示图">
          ${complete && region ? `<div class="image-overlay">
            ${ui.showHeat ? '<span class="heat-spot"></span>' : ""}
            <span class="candidate-box"><span>${escape(region.label)}</span></span>
          </div>` : ""}
          ${!review && ui.showTruth && annotation ? '<span class="truth-box"><span>场景标注</span></span>' : ""}
        </div>
        <div class="viewer-chrome" aria-hidden="true"><span>${ui.aligned ? "已对齐" : "原图"}</span><span>代表性八位连接器 · 演示图像</span></div>
      </div>
      <div class="viewer-tools">
        ${!review ? btn("原图", "viewer-raw", { pressed: !ui.aligned }) + btn("已对齐", "viewer-aligned", { pressed: ui.aligned }) : ""}
        ${btn(ui.zoom ? "恢复比例" : "局部放大", "viewer-zoom", { pressed: ui.zoom })}
        ${btn("热力叠加", "viewer-heat", { pressed: ui.showHeat, disabled: !complete || !region })}
        ${!review ? btn("场景标注", "viewer-truth", { pressed: ui.showTruth, disabled: !annotation }) : ""}
      </div></div>`;
  }

  function thresholdRuler(task) {
    if (task.score === null) return "";
    const { low, high } = task.config;
    const position = (value) => (100 * Math.min(1, Math.max(0, value))).toFixed(2) + "%";
    return `<div class="threshold-ruler" role="img" aria-label="异常分数 ${score(task.score)}。通过阈值 ${score(low)}，疑似异常阈值 ${score(high)}。">
      <div class="threshold-track" aria-hidden="true">
        <span data-tone="green" style="width:${position(low)}"></span>
        <span data-tone="amber" style="width:${position(high - low)}"></span>
        <span data-tone="red" style="width:${position(1 - high)}"></span>
        <i class="threshold-marker" style="left:${position(task.score)}"></i>
      </div>
      <div class="threshold-labels" aria-hidden="true">
        <span style="left:${position(low)}">${score(low)}</span><span style="left:${position(high)}">${score(high)}</span>
      </div>
      <div class="threshold-key" aria-hidden="true"><span>通过</span><span>复核</span><span>疑似异常</span></div>
    </div>`;
  }

  function evidence(task, scenario) {
    if (!task || task.status === "running") {
      return `<div class="evidence-id"><strong>${task ? task.id : escape(scenario.name)}</strong>${badge(task ? "分析中" : "待检测", "blue")}</div>
        <p class="muted">${task ? "检测完成后显示图像质量、异常分数和处理依据。" : escape(scenario.description)}</p>`;
    }
    const imageId = task.attempts.at(-1)?.imageId ?? "—";
    return `<div class="evidence-id"><strong class="mono">${task.id}</strong>${taskBadge(task)}</div>
      <div class="evidence-score"><span>异常分数 · 演示值</span><strong>${score(task.score)}</strong>
        ${thresholdRuler(task)}</div>
      ${task.outcome === "capture_fail" ? '<div class="notice gate-notice">成像质量未通过，已跳过异常评分与阈值分流。</div>' : ""}
      <dl class="detail-list">
        <div><dt>任务启动时的版本</dt><dd>${task.modelId}@${task.versionId}</dd></div>
        <div><dt>质量检查</dt><dd>${task.status === "completed" ? escape(scenario.quality) : "已中断"}</dd></div>
        <div><dt>图像对齐</dt><dd>${task.status === "completed" ? escape(scenario.alignment) : "—"}</dd></div>
        <div><dt>双阈值</dt><dd>${score(task.config.low)} / ${score(task.config.high)}</dd></div>
      </dl>
      <div class="notice">${escape(task.reason)}</div>
      <div class="evidence-audit"><span>零件 <strong>${task.entityId}</strong></span><span>图像 <strong>${imageId}</strong></span></div>`;
  }

  function viewDetect() {
    const running = activeTask();
    const selected = running ?? taskById(state.selectedTaskId);
    const scenario = selected ? scenarioOf(selected) : scenarioById[ui.scenarioId];
    const complete = selected?.status === "completed";
    const model = activeModel();
    const queue = scenarios.map((item, index) => `<button type="button" class="queue-item${item.id === scenario.id ? " is-active" : ""}" data-action="select-scenario"
      data-value="${item.id}" aria-pressed="${item.id === scenario.id}"${running ? " disabled" : ""}>
      <span class="queue-index">${String(index + 1).padStart(2, "0")}</span><span><strong>${escape(item.name)}</strong>
      <small>${escape(item.description)}</small></span></button>`).join("");
    let resultAction = "";
    if (complete && selected.outcome === "capture_fail") {
      resultAction = btn("关联补拍", "reshoot", { kind: "primary", value: selected.id });
    } else if (complete && selected.reviewPending) {
      resultAction = btn("前往人工复核", "open-review", { kind: "primary", value: selected.id });
    } else if (complete) {
      resultAction = hasPresentationTask(selected) && selected.previousTaskId
        ? btn("查看补拍链路", "open-history", { kind: "primary", value: selected.entityId })
        : btn("查看历史记录", "open-history", { kind: "primary", value: selected.id });
    }
    const actions = `<div class="toolbar">${resultAction}
      ${btn(running ? "检测进行中" : complete ? "再次检测" : "开始检测", "start-detection", {
        kind: complete ? "quiet" : "primary", value: scenario.id, disabled: Boolean(running || !model.activeVersionId),
      })}
      ${btn("清除显示", "clear-detection", { disabled: !selected || Boolean(running) })}
    </div>`;
    return `${heading("在线检测", "选择一个预置场景，运行检测并查看分流依据。", actions)}
      ${hasPresentationTask(selected) ? presentationGuide(true) : ""}
      ${!model.activeVersionId ? '<div class="notice">当前型号还没有生效配置。请先前往型号管理发布草稿。</div>' : ""}
      <div class="step-row" data-detection-task="${selected?.id ?? ""}">${phaseMarkup()}</div>
      <div class="three-grid detection-layout${complete ? " is-result" : ""}">
        ${card("检测场景", `<div class="queue">${queue}</div>`, badge(`${scenarios.length} 个`))}
        ${card("检测图像", viewer(scenario, { complete }), selected ? badge(selected.entityId) : badge("样例预览", "blue"))}
        ${card("证据面板", evidence(selected, scenario))}
      </div>
      ${selected?.previousTaskId ? `<div class="notice">此次补拍沿用零件 <strong>${selected.entityId}</strong>，关联原任务 <strong>${selected.previousTaskId}</strong>。${btn("查看原任务", "open-history", { value: selected.previousTaskId })}</div>` : ""}
      <div class="page-legend"><span>先通过图像质量检查，再进入异常评分。</span><span>预置场景均以八位连接器图像作示意。</span></div>`;
  }

  function tickDetection() {
    const running = activeTask();
    if (running && Date.now() >= running.finishesAt && !savePending) {
      finishDetection(running);
      return;
    }
    const row = $("[data-detection-task]");
    if (!row) return;
    const task = taskById(row.dataset.detectionTask);
    const elapsed = task ? Date.now() - task.startedAt : 0;
    const maximum = task && scenarioOf(task).score === null ? 3 : phases.length;
    let next = 0;
    for (const step of row.children) {
      const index = Number(step.dataset.phase);
      const start = next;
      next += timings[index];
      const finished = task?.status === "completed" ? index < maximum : task?.status === "running" && elapsed >= next && index < maximum;
      const working = task?.status === "running" && elapsed >= start && elapsed < next && index < maximum;
      step.classList.toggle("is-done", finished);
      step.classList.toggle("is-running", working);
      step.classList.toggle("is-skipped", Boolean(task?.status === "completed" && index >= maximum));
    }
  }

  function reviewQueue() {
    return state.tasks.filter((task) => task.reviewPending && task.status === "completed").reverse();
  }

  function viewReview() {
    const pending = reviewQueue();
    const selected = pending.find((task) => task.id === ui.reviewId) ?? pending[0];
    if (!selected) return heading("人工复核", "核验算法给出的可疑区域，保留两种判定。") + card("待复核任务", empty("当前没有待复核任务。"));
    const scenario = scenarioOf(selected);
    const queue = pending.map((task) => `<button type="button" class="queue-item${task.id === selected.id ? " is-active" : ""}"
      data-action="select-review" data-value="${task.id}" aria-pressed="${task.id === selected.id}">
      <span><strong>${task.id}</strong><small>${task.modelId} · ${escape(scenarioOf(task).name)}</small></span>
      <span class="mono">${score(task.score)}</span></button>`).join("");
    const form = `<form id="review-form" data-task="${selected.id}">
      <fieldset class="review-options"><legend>人工结论</legend>${Object.entries(decisions).map(([key, name]) =>
        `<label><input type="radio" name="conclusion" value="${key}" required><span>${name}</span></label>`).join("")}</fieldset>
      <label class="field"><span>复核原因</span><select name="reason" required><option value="">选择原因</option>
        ${reviewReasons.map((reason) => `<option>${reason}</option>`).join("")}</select></label>
      <label class="field"><span>备注（选填）</span><textarea name="note" rows="3" maxlength="240" placeholder="记录观察位置和判定依据"></textarea></label>
      <button class="btn btn-primary" type="submit">提交复核</button>
    </form>`;
    return `${heading("人工复核", "查看原图和异常证据，人工结论会单独写入历史。", badge(`待复核 ${pending.length} 条`, "amber"))}
      ${hasPresentationTask(selected) ? presentationGuide(true) : ""}
      <div class="three-grid detection-layout is-result">
        ${card("待复核队列", `<div class="queue">${queue}</div>`)}
        <div class="stack">
          ${card("复核图像", viewer(scenario, { complete: true, review: true }), badge(selected.entityId))}
          ${card("系统原始判断", evidence(selected, scenario), badge("只读", "blue"))}
        </div>
        ${card("填写复核记录", form)}
      </div>`;
  }

  function submitReview(form) {
    const task = taskById(form.dataset.task);
    const data = new FormData(form);
    const conclusion = data.get("conclusion");
    const reason = data.get("reason");
    if (!task?.reviewPending || !Object.hasOwn(decisions, conclusion) || !reviewReasons.includes(reason)) return;
    const note = String(data.get("note") ?? "").trim().slice(0, 240);
    const saved = commit((store) => {
      const record = taskById(task.id, store);
      record.review = { conclusion, reason, note, operator: "演示质检员", at: new Date().toISOString() };
      record.reviewPending = false;
    }, `${task.id} 的人工结论已保存。`);
    if (saved && task.id === state.presentation?.inspectionId) openHistory(task.id);
  }

  function matchingTasks() {
    const { model, outcome, search } = ui.history;
    const query = search.trim().toUpperCase();
    return state.tasks.filter((task) => (
      (!model || task.modelId === model) &&
      (!outcome || task.outcome === outcome || task.status === outcome) &&
      (!query || task.id.includes(query) || task.entityId.includes(query))
    )).slice().reverse();
  }

  function historyPresentation(tasks) {
    const { inspection, quality, reshoot } = presentationTasks();
    const search = ui.history.search.trim().toUpperCase();
    const includes = (task) => task && tasks.some((item) => item.id === task.id);
    if (reshoot?.status === "completed" && search === reshoot.entityId && includes(quality) && includes(reshoot)) {
      return `${presentationGuide(true)}<section class="proof-panel" aria-labelledby="lineage-title">
        <div class="section-head"><div><h2 id="lineage-title">补拍追溯</h2><p>零件 ${reshoot.entityId} · 配置 ${reshoot.modelId}@${reshoot.versionId}</p></div>
          ${badge("关联已保存", "green")}</div>
        <div class="proof-track">
          <div class="proof-card"><span>首次采集 · ${quality.id}</span><strong>采集失败</strong><p>关键区域过曝，系统跳过异常评分。</p></div>
          <div class="proof-card"><span>关联补拍 · ${reshoot.id}</span><strong>${outcomeLabels[reshoot.outcome]}</strong><p>已保存新的图像编号，保留原零件与配置。</p></div>
        </div></section>`;
    }
    if (!inspection?.review || search !== inspection.id || !includes(inspection)) return "";
    const { review } = inspection;
    return `${presentationGuide(true)}<section class="proof-panel" aria-labelledby="review-trace-title">
      <div class="section-head"><div><h2 id="review-trace-title">复核追溯</h2><p>任务 ${inspection.id} · 零件 ${inspection.entityId} · ${inspection.modelId}@${inspection.versionId}</p></div>
        ${presentationAction(true)}</div>
      <div class="proof-track">
        <div class="proof-card"><span>系统原始判断</span><strong>${outcomeLabels[inspection.outcome]} · ${score(inspection.score)}</strong>
          <p>双阈值 ${score(inspection.config.low)} / ${score(inspection.config.high)} · 配置随任务保存</p></div>
        <div class="proof-card"><span>人工复核结论</span><strong>${decisions[review.conclusion]}</strong>
          <p>${escape(review.reason)} · ${escape(review.operator)} · ${time(review.at)}</p></div>
      </div></section>`;
  }

  function historyContent() {
    const tasks = matchingTasks();
    if (ui.history.tab === "stats") {
      const { total, counts } = statistics(tasks);
      const entities = new Set(tasks.map(({ entityId }) => entityId)).size;
      const defects = tasks.filter((task) => task.review?.conclusion === "defect");
      const defectPass = defects.filter((task) => task.outcome === "pass").length;
      return `<div class="metric-grid">${outcomeCards(tasks)}</div>
        <div class="summary-grid">
          ${metric("独立零件", num(entities), "按零件编号去重")}
          ${metric("检测任务", num(tasks.length), "同一零件可关联多次任务")}
          ${metric("人工复核率", percent(counts.suspect + counts.review, total), "疑似异常与需复核 ÷ 已完成任务", "amber")}
          ${metric("缺陷直接放行率", percent(defectPass, defects.length), `分母为 ${defects.length} 条已确认缺陷的任务`, "red")}
        </div>`;
    }
    if (!tasks.length) return empty("没有符合当前筛选条件的记录。");
    const rows = tasks.map((task) => `<tr>
      <td><button class="btn btn-text mono" type="button" data-action="task-details" data-value="${task.id}">${task.id}</button></td>
      <td class="mono">${task.entityId}</td><td class="mono">${task.modelId}@${task.versionId}</td>
      <td>${time(task.createdAt)}</td><td class="mono">${score(task.score)}</td>
      <td>${taskBadge(task)}</td>
      <td>${task.review ? decisions[task.review.conclusion] : task.reviewPending ? "待处理" : "—"}</td><td>${task.source}</td>
    </tr>`).join("");
    return `${historyPresentation(tasks)}<div class="table-wrap history-table"><table><thead><tr><th scope="col">任务编号</th><th scope="col">零件编号</th>
      <th scope="col">型号与版本</th><th scope="col">时间</th><th scope="col">分数</th><th scope="col">系统状态</th>
      <th scope="col">人工结论</th><th scope="col">来源</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function viewHistory() {
    const { model, outcome, search, tab } = ui.history;
    const names = { ...outcomeLabels, running: "进行中", cancelled: "已中断" };
    const options = Object.entries(names).map(([code, label]) => `<option value="${code}"${outcome === code ? " selected" : ""}>${label}</option>`).join("");
    return `${heading("历史与统计", "按任务查找原始判断、配置版本及人工复核记录。", btn("导出 CSV", "export-csv", { kind: "primary", disabled: !matchingTasks().length }))}
      <section class="card history-card">
        <div class="filters">
          <label class="field"><span>型号</span><select id="history-model"><option value="">全部型号</option>
           ${state.models.map((item) => `<option value="${item.id}"${model === item.id ? " selected" : ""}>${item.id}</option>`).join("")}</select></label>
          <label class="field"><span>系统状态</span><select id="history-outcome"><option value="">全部状态</option>${options}</select></label>
          <label class="field history-search"><span>任务号或零件号</span><input type="search" id="history-search" placeholder="例如 TASK-0126" value="${escape(search)}"></label>
        </div>
        <div class="card-head history-bar"><div class="tabs" aria-label="历史视图">
          ${btn("任务记录", "history-tab", { value: "records", pressed: tab === "records", extra: "tab" })}
          ${btn("统计口径", "history-tab", { value: "stats", pressed: tab === "stats", extra: "tab" })}
        </div><span id="history-count" class="muted" aria-live="polite">${num(matchingTasks().length)} 条记录</span></div>
        <div id="history-content" class="card-body">${historyContent()}</div>
      </section>`;
  }

  function updateHistory() {
    $("#history-content").innerHTML = historyContent();
    const total = matchingTasks().length;
    $("#history-count").textContent = `${num(total)} 条记录`;
    $("[data-action='export-csv']").disabled = !total;
  }

  function openHistory(query) {
    ui.history = { model: "", outcome: "", search: query, tab: "records" };
    go("history");
  }

  function exportHistory() {
    const results = matchingTasks();
    if (!results.length) return;
    const generated = new Date().toISOString();
    const { model, outcome, search } = ui.history;
    const headers = ["任务编号", "零件编号", "关联原任务", "型号", "配置版本", "创建时间", "完成时间", "异常分数",
      "系统状态", "分流原因", "人工结论", "复核原因", "复核备注", "来源", "导出时间", "导出型号筛选", "导出状态筛选", "导出搜索条件"];
    const csvCell = (value) => {
      let content = String(value ?? "");
      if (typeof value === "string" && /^[\s]*[=+\-@]/.test(content)) content = "'" + content;
      return '"' + content.replaceAll('"', '""') + '"';
    };
    const rows = results.map((task) => [
      task.id, task.entityId, task.previousTaskId, task.modelId, task.versionId, task.createdAt, task.completedAt,
      task.score, outcomeLabels[task.outcome] ?? (task.status === "cancelled" ? "已中断" : "进行中"),
      task.reason, decisions[task.review?.conclusion], task.review?.reason, task.review?.note, task.source,
      generated, model || "全部型号", outcomeLabels[outcome] ?? ({ running: "进行中", cancelled: "已中断" }[outcome] || "全部状态"), search,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const download = document.createElement("a");
    download.href = url;
    download.download = `检测历史-${generated.slice(0, 10)}.csv`;
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
    announce(`已导出 ${results.length} 条任务。`);
  }

  function openTaskDetails(id) {
    const task = taskById(id);
    if (!task) return;
    const scenario = scenarioOf(task);
    const related = state.tasks.filter((item) => item.entityId === task.entityId && item.id !== task.id);
    const review = task.review;
    lastFocus = document.activeElement;
    dialogAction = null;
    dialogRoot.innerHTML = `<div class="modal-backdrop"><section class="modal task-modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <h2 id="dialog-title">${task.id} · ${escape(scenario.name)}</h2>
      <p>${task.entityId} · ${task.modelId}@${task.versionId} · ${time(task.createdAt)}</p>
      <img class="task-image" src="${task.imageSrc}" alt="本任务的检测图像">
      ${evidence(task, scenario)}
      <dl class="detail-list"><div><dt>图像编号</dt><dd>${task.attempts.map((attempt) => attempt.imageId).join("、")}</dd></div>
        <div><dt>关联原任务</dt><dd>${task.previousTaskId ?? "—"}</dd></div>
        <div><dt>人工结论</dt><dd>${review ? decisions[review.conclusion] : task.reviewPending ? "待处理" : "—"}</dd></div>
        ${review ? `<div><dt>复核原因</dt><dd>${escape(review.reason)}</dd></div>
        <div><dt>备注</dt><dd>${escape(review.note || "—")}</dd></div>
        <div><dt>复核记录</dt><dd>${escape(review.operator)} · ${time(review.at)}</dd></div>` : ""}
        <div><dt>同一零件的其他任务</dt><dd>${related.length ? related.map((item) => item.id).join("、") : "—"}</dd></div>
      </dl>
      <div class="toolbar">${btn("关闭", "dialog-cancel")}
        ${task.outcome === "capture_fail" || review?.conclusion === "reshoot" ? btn("关联补拍", "reshoot", { kind: "primary", value: id }) : ""}
        ${task.reviewPending ? btn("前往人工复核", "open-review", { kind: "primary", value: id }) : ""}
      </div></section></div>`;
    $(".app-shell").inert = true;
    $("[data-action='dialog-cancel']").focus();
  }

  function viewChangeover() {
    return window.DemoGuides.viewChangeover({ btn, heading, card, badge, processLine });
  }

  function viewPrinciples() {
    return window.DemoGuides.viewPrinciples({ btn, heading, card, badge, processLine });
  }

  function tickDisplay() {
    tickDetection();
    window.DemoGuides.tick();
  }

  function runAction(action, value) {
    switch (action) {
      case "demo": startDetection("offset", null, "inspection"); break;
      case "demo-detection": go("detect"); break;
      case "demo-quality": {
        const { inspection, quality } = presentationTasks();
        if (inspection?.review && (!quality || quality.status === "cancelled")) {
          startDetection("overexposed", null, "quality");
        }
        break;
      }
      case "fullscreen": {
        const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        request.catch(() => announce("浏览器未能切换全屏。", "error"));
        break;
      }
      case "reset":
        ask("重置演示数据？", "本浏览器中新增的检测、复核、样本和草稿修改将清除，并恢复 126 条初始任务。", "确认重置", () => {
          ui = freshUi();
          window.DemoGuides.reset();
          if (save(seed(), "演示数据已重置。")) go("overview");
        });
        break;
      case "dialog-cancel": closeDialog(); break;
      case "dialog-confirm": {
        const confirm = dialogAction;
        closeDialog(false);
        confirm?.();
        break;
      }
      case "retry-save":
        if (savePending) save(savePending.next, savePending.message);
        break;
      case "switch-model": switchModel(value); break;
      case "create-draft":
      case "build-bank":
      case "calibrate":
      case "publish-draft":
        changeDraft(action);
        break;
      case "add-sample": addSample(); break;
      case "select-sample":
        ui.sampleId = value;
        ui.imageIndex = 0;
        render();
        break;
      case "sample-image": ui.imageIndex = Number(value); render(); break;
      case "select-scenario":
        if (activeTask() || !scenarioById[value]) break;
        ui.scenarioId = value;
        ui.zoom = false;
        ui.showTruth = false;
        if (state.selectedTaskId) commit((store) => { store.selectedTaskId = null; });
        else render();
        break;
      case "clear-detection": {
        const selected = taskById(state.selectedTaskId);
        if (selected) ui.scenarioId = selected.scenarioId;
        commit((store) => { store.selectedTaskId = null; });
        break;
      }
      case "start-detection": startDetection(value); break;
      case "reshoot":
        if (dialogRoot.childElementCount) closeDialog(false);
        startDetection("normal", value, value === state.presentation?.qualityId ? "reshoot" : null);
        break;
      case "open-review":
        if (dialogRoot.childElementCount) closeDialog(false);
        ui.reviewId = value;
        ui.zoom = false;
        ui.aligned = false;
        go("review");
        break;
      case "select-review": ui.reviewId = value; ui.zoom = false; render(); break;
      case "viewer-raw": ui.aligned = false; updateViewer(action); break;
      case "viewer-aligned": ui.aligned = true; updateViewer(action); break;
      case "viewer-zoom": ui.zoom = !ui.zoom; updateViewer(action); break;
      case "viewer-heat": ui.showHeat = !ui.showHeat; updateViewer(action); break;
      case "viewer-truth": ui.showTruth = !ui.showTruth; updateViewer(action); break;
      case "open-history": openHistory(value); break;
      case "task-details": openTaskDetails(value); break;
      case "history-tab": ui.history.tab = value; render(); break;
      case "export-csv": exportHistory(); break;
      default: window.DemoGuides.handle(action, value, render);
    }
  }

  function updateViewer(action) {
    // Refresh the image controls without discarding a review draft in the adjacent form.
    const review = currentPage() === "review";
    const pending = review ? reviewQueue() : [];
    const task = review ? pending.find((item) => item.id === ui.reviewId) ?? pending[0] : activeTask() ?? taskById(state.selectedTaskId);
    const scenario = task ? scenarioOf(task) : scenarioById[ui.scenarioId];
    const element = $(".viewer");
    if (!element) return;
    element.outerHTML = viewer(scenario, { complete: task?.status === "completed", review });
    $("[data-action='" + action + "']")?.focus({ preventScroll: true });
  }

  document.addEventListener("click", (event) => {
    const control = event.target.closest("[data-action]");
    if (control && !control.disabled) runAction(control.dataset.action, control.dataset.value);
    else if (event.target.classList.contains("modal-backdrop")) closeDialog();
  });

  document.addEventListener("change", (event) => {
    const { id, value } = event.target;
    if (id === "model-select") switchModel(value);
    if (id === "history-model" || id === "history-outcome") {
      ui.history[id === "history-model" ? "model" : "outcome"] = value;
      updateHistory();
    }
  });

  document.addEventListener("fullscreenchange", () => {
    const button = $("[data-action='fullscreen']");
    if (button) button.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
  });

  document.addEventListener("input", (event) => {
    if (event.target.id !== "history-search") return;
    ui.history.search = event.target.value;
    updateHistory();
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.id === "review-form") {
      event.preventDefault();
      submitReview(form);
    } else if (form.id === "config-form") {
      event.preventDefault();
      const fields = new FormData(form);
      const values = Object.fromEntries(parameters.map(([key]) => [key, Number(fields.get(key))]));
      changeDraft("save-config", values);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!dialogRoot.childElementCount) return;
    if (event.key === "Escape") closeDialog();
    if (event.key === "Tab") {
      const controls = [...dialogRoot.querySelectorAll("button:not(:disabled)")];
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && event.target === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && event.target === last) { event.preventDefault(); first?.focus(); }
    }
  });

  window.addEventListener("hashchange", () => {
    if (dialogRoot.childElementCount) closeDialog(false);
    render();
    window.scrollTo(0, 0);
    page.focus({ preventScroll: true });
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey || savePending) return;
    state = readState();
    render();
  });

  render();
  setInterval(tickDisplay, 100);
})();
