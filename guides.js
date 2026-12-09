(() => {
  "use strict";

  const changeovers = {
    existing: {
      label: "已有型号切换", total: 55,
      description: "保留现场夹具与光学设置，加载该型号的生效配置、特征库和阈值。",
      stages: [["加载型号配置", 18], ["阈值复核", 12], ["试运行", 15], ["首件等待", 10]],
    },
    fresh: {
      label: "新型号建立", total: 405,
      description: "准备少量正常件，录入样本并建立基准，校准阈值后才能完成试运行。",
      stages: [["工位准备", 40], ["录入样本", 95], ["建立特征库", 120], ["校准阈值", 70], ["发布与试运行", 60], ["首件等待", 20]],
    },
  };

  const principles = {
    features: {
      title: "正常特征", question: "先建立正常件的参照",
      explanation: "用少量正常连接器的照片记录端子和壳体等区域的外观特征。检测时对比相同区域，偏离较大的位置会成为候选异常。",
      example: "下排第二个端子缺失，原应出现金属端子的区域变成空槽。",
      image: "missing", alt: "下排第二个端子缺失的连接器", box: [36, 53, 12, 17],
    },
    alignment: {
      title: "位置对齐", question: "比较前先对齐零件的位置",
      explanation: "以壳体和端子阵列为参照，将待检图像转换到统一坐标。这样，装夹带来的整体平移或转动就能在比较前校正。",
      example: "按壳体定位后，下排第三个端子在自身槽位内仍然偏移，因此这处偏差需要检查。",
      image: "offset", alt: "下排第三个端子相对槽位偏移的连接器", box: [52, 51, 14, 20],
    },
    structure: {
      title: "结构约束", question: "在对应的区域内寻找偏差",
      explanation: "配置记录当前型号的关键部件和检测区域。按槽位比较端子，按外轮廓检查壳体，让候选异常能对应到具体部件。",
      example: "右侧壳体边缘出现缺口，证据框标明需要复查的轮廓位置。",
      image: "crack", alt: "右侧壳体边缘有缺口的连接器", box: [79.5, 50, 9, 14],
    },
    quality: {
      title: "图像质量", question: "先判断图像能否用于检测",
      explanation: "流程先检查清晰度、曝光和视野完整性。图像质量不足时，先标为采集失败，等待补拍。质量合格后才计算异常分数。",
      example: "右上角过曝遮住端子细节，应重新采集图像。",
      image: "overexposed", alt: "右上角端子严重过曝的连接器", box: [65.5, 22, 18, 24],
    },
    thresholds: {
      title: "双阈值分流", question: "用两个边界处理异常分数",
      explanation: "示例配置使用 0.30 和 0.58 两个边界。分数表示图像特征与正常基准的偏离程度。阈值随型号和配置版本保存。",
      example: "示例分数 0.43 落在复核区间，由人工查看原图与可疑位置后确认。",
    },
  };

  let modelPath;
  let principle;
  let speed;
  let elapsed;
  let runningSince;

  function reset() {
    modelPath = "existing";
    principle = "features";
    speed = 4;
    elapsed = 0;
    runningSince = null;
  }

  function duration(seconds) {
    const whole = Math.floor(seconds);
    if (whole < 60) return `${whole} 秒`;
    return `${Math.floor(whole / 60)} 分 ${String(whole % 60).padStart(2, "0")} 秒`;
  }

  function advance(now = performance.now()) {
    if (runningSince === null) return;
    const { total } = changeovers[modelPath];
    elapsed = Math.min(total, elapsed + (now - runningSince) * speed / 1000);
    runningSince = elapsed === total ? null : now;
  }

  function playLabel(path) {
    if (runningSince !== null) return "暂停播放";
    if (elapsed === path.total) return "重新播放";
    return elapsed > 0 ? "继续播放" : "开始播放";
  }

  function pathStages(path) {
    let start = 0;
    return path.stages.map(([label, seconds]) => {
      const stage = { label, seconds, start };
      start += seconds;
      return stage;
    });
  }

  function stageProgress(stage) {
    return Math.max(0, Math.min(stage.seconds, elapsed - stage.start));
  }

  function logText(stages, total) {
    if (elapsed === 0 && runningSince === null) return '<p class="muted">点击开始播放后，这里会显示每个工序的进度。</p>';
    const rows = stages.filter((stage) => elapsed >= stage.start).map(({ label, start, seconds }) =>
      `<div><span class="mono">${duration(start)}</span> · ${label} · ${elapsed >= start + seconds ? "完成" : runningSince === null ? "已暂停" : "进行中"}</div>`);
    if (elapsed === total) rows.push(`<div><span class="mono">${duration(total)}</span> · 流程完成</div>`);
    return rows.join("");
  }

  function viewChangeover({ btn, heading, card, badge }) {
    advance();
    const path = changeovers[modelPath];
    const stages = pathStages(path);
    const choices = Object.entries(changeovers).map(([id, item]) =>
      `<article class="metric-card" data-tone="${id === modelPath ? "blue" : "slate"}">
        <div class="metric-label">${item.label}</div><div class="metric-value">${duration(item.total)}</div>
        <div class="metric-note">${item.description}</div><div class="toolbar">${btn(id === modelPath ? "当前流程" : "切换到此流程", "guide-path", { value: id, pressed: id === modelPath, disabled: id === modelPath })}</div>
      </article>`).join("");
    const speeds = [4, 16].map((rate) => `<button type="button" class="tab" data-action="guide-speed" data-value="${rate}" aria-pressed="${rate === speed}">${rate}×</button>`).join("");
    const rows = stages.map((stage, index) => {
      const left = stage.start / path.total * 100;
      const planned = stage.seconds / path.total * 100;
      return `<div class="timeline-row" data-guide-stage="${index}">
        <span>${stage.label}</span><div class="timeline-track" aria-hidden="true">
          <span class="timeline-fill" style="left:${left}%;width:${planned}%;opacity:.24"></span>
          <span class="timeline-fill" data-tone="blue" data-guide-fill style="left:${left}%;width:${stageProgress(stage) / path.total * 100}%"></span>
        </div><span class="mono">${duration(stage.seconds)}</span></div>`;
    }).join("");
    return `${heading("换型演示", "比较已有型号切换与新型号建立所需的工序。播放速度只改变演示节奏。")}
      <div class="stack" data-guide-timeline>
        <div class="two-col">${choices}</div>
        <div class="two-col">
          ${card("换型时间线", `<div class="toolbar">
            ${btn(playLabel(path), "guide-play", { kind: "primary" })}
            ${btn("重置播放", "guide-reset")}
            <div class="tabs" aria-label="播放速度">${speeds}</div>
          </div><div class="timeline">${rows}</div>
          <div class="notice" data-guide-elapsed>进度 ${duration(elapsed)} / ${duration(path.total)}</div>`, badge(`${speed}× 播放`, "blue"))}
          ${card("操作记录", `<div class="timeline-log" data-guide-log>${logText(stages, path.total)}</div>`, badge(path.label))}
        </div>
      </div>`;
  }

  function principleEvidence(item, badge) {
    if (!item.image) {
      return `<div class="toolbar">${badge("示例分数 0.43", "amber")}</div>
        <div class="score-track" aria-hidden="true"><span class="score-marker" style="left:43%"></span></div>
        <div class="table-wrap"><table><thead><tr><th>分数</th><th>检测结果</th></tr></thead><tbody>
          <tr><td>&lt; 0.30</td><td>${badge("检测通过", "green")}</td></tr>
          <tr><td>≥ 0.30，&lt; 0.58</td><td>${badge("需复核", "amber")}</td></tr>
          <tr><td>≥ 0.58</td><td>${badge("疑似异常", "red")}</td></tr>
        </tbody></table></div>`;
    }
    const [left, top, width, height] = item.box;
    return `<div class="viewer"><div class="viewer-image"><img src="assets/connector-${item.image}.png" alt="${item.alt}">
      <span class="viewer-label">预置检测图像</span><div class="image-overlay" aria-hidden="true">
        <span class="candidate-box" data-label="示例区域" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%"></span>
      </div></div></div>`;
  }

  function viewPrinciples({ heading, card, badge }) {
    const item = principles[principle];
    const tabs = Object.entries(principles).map(([id, entry]) =>
      `<button type="button" class="tab" data-action="guide-principle" data-value="${id}" aria-controls="guide-principle-detail" aria-pressed="${id === principle}">${entry.title}</button>`).join("");
    return `${heading("原理说明", "从样本建库到结果分流，逐步查看预置图像如何用于检测。")}
      <div class="stack"><div class="tabs" aria-label="检测原理">${tabs}</div>
      <div class="two-col" id="guide-principle-detail">
        ${card(item.question, `<p>${item.explanation}</p><div class="notice">${item.example}</div>`, badge(item.title, "blue"))}
        ${card("图像与分流示例", principleEvidence(item, badge))}
      </div></div>`;
  }

  function tick() {
    advance();
    const root = document.querySelector("[data-guide-timeline]");
    if (!root) return;
    const path = changeovers[modelPath];
    const stages = pathStages(path);
    const elapsedLabel = root.querySelector("[data-guide-elapsed]");
    const progress = `进度 ${duration(elapsed)} / ${duration(path.total)}`;
    if (elapsedLabel.textContent !== progress) elapsedLabel.textContent = progress;
    const playButton = root.querySelector('[data-action="guide-play"]');
    if (playButton.textContent !== playLabel(path)) playButton.textContent = playLabel(path);
    root.querySelectorAll("[data-guide-stage]").forEach((row, index) => {
      const stage = stages[index];
      if (!stage) return;
      row.classList.toggle("is-active", runningSince !== null && elapsed >= stage.start && elapsed < stage.start + stage.seconds);
      row.querySelector("[data-guide-fill]").style.width = `${stageProgress(stage) / path.total * 100}%`;
    });
    const log = root.querySelector("[data-guide-log]");
    const html = logText(stages, path.total);
    if (log.dataset.content !== html) {
      log.dataset.content = html;
      log.innerHTML = html;
    }
  }

  function handle(action, value, render) {
    switch (action) {
      case "guide-path":
        if (!Object.hasOwn(changeovers, value)) return true;
        modelPath = value;
        elapsed = 0;
        runningSince = null;
        break;
      case "guide-speed":
        if (![4, 16].includes(Number(value))) return true;
        advance();
        speed = Number(value);
        break;
      case "guide-play":
        advance();
        if (runningSince !== null) {
          runningSince = null;
        } else {
          if (elapsed === changeovers[modelPath].total) elapsed = 0;
          runningSince = performance.now();
        }
        break;
      case "guide-reset":
        elapsed = 0;
        runningSince = null;
        break;
      case "guide-principle":
        if (!Object.hasOwn(principles, value)) return true;
        principle = value;
        break;
      default:
        return false;
    }
    render();
    return true;
  }

  reset();
  window.DemoGuides = { viewChangeover, viewPrinciples, handle, tick, reset };
})();
