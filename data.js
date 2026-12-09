(function () {
  "use strict";

  const outcomeLabels = {
    pass: "检测通过",
    suspect: "疑似异常",
    review: "需复核",
    capture_fail: "采集失败",
  };

  const phases = ["准备", "采集", "质量检查", "定位对齐", "特征比对", "异常图", "评分", "分流"];

  const scenarios = [
    {
      id: "normal",
      name: "正常件",
      description: "端子完整，外壳与参考样本一致。",
      outcome: "pass",
      score: 0.16,
      reason: "图像有效，异常分数低于通过阈值。",
      imageSrc: "assets/connector-normal.png",
      quality: "清晰度与曝光通过",
      alignment: "参照坐标对齐通过",
      region: null,
    },
    {
      id: "missing",
      name: "端子缺失",
      description: "观察端子阵列中未出现金属端子的位置。",
      outcome: "suspect",
      score: 0.78,
      reason: "端子阵列存在空位，局部特征偏离正常库。",
      imageSrc: "assets/connector-missing.png",
      quality: "清晰度与曝光通过",
      alignment: "参照坐标对齐通过",
      region: { x: 35, y: 50, width: 14, height: 24, label: "端子候选区" },
    },
    {
      id: "offset",
      name: "端子偏移",
      description: "某个端子靠近位置容差边界，需要实物确认。",
      outcome: "review",
      score: 0.43,
      reason: "端子位置的局部响应处于人工复核区间。",
      imageSrc: "assets/connector-offset.png",
      quality: "清晰度与曝光通过",
      alignment: "参照坐标对齐通过",
      region: { x: 52, y: 50, width: 14, height: 23, label: "端子偏移区" },
    },
    {
      id: "crack",
      name: "壳体缺口",
      description: "观察壳体边缘的局部结构缺损。",
      outcome: "suspect",
      score: 0.72,
      reason: "外壳边缘的局部轮廓与正常特征不一致。",
      imageSrc: "assets/connector-crack.png",
      quality: "清晰度与曝光通过",
      alignment: "参照坐标对齐通过",
      region: { x: 77, y: 46, width: 13, height: 18, label: "壳体边缘" },
    },
    {
      id: "overexposed",
      name: "关键区域过曝",
      description: "端子区域饱和，图像不具备判定条件。",
      outcome: "capture_fail",
      score: null,
      reason: "关键区域过曝。降低照明或曝光后补拍。",
      imageSrc: "assets/connector-overexposed.png",
      quality: "关键区域过曝",
      alignment: "待采集有效图像",
      region: null,
    },
    {
      id: "reflection",
      name: "轻反光",
      description: "金属表面的局部高光可能产生异常响应。",
      outcome: "suspect",
      score: 0.62,
      reason: "高光区域触发异常响应，复核可核实是否为反光误报。",
      imageSrc: "assets/connector-reflection.png",
      quality: "清晰度与曝光通过",
      alignment: "参照坐标对齐通过",
      region: { x: 66, y: 26, width: 16, height: 24, label: "反光候选区" },
    },
    {
      id: "blur",
      name: "图像失焦",
      description: "端子和壳体边缘模糊，无法比较局部特征。",
      outcome: "capture_fail",
      score: null,
      reason: "图像清晰度不足。检查焦距与夹具后补拍。",
      imageSrc: "assets/connector-blur.png",
      quality: "清晰度未通过",
      alignment: "待采集有效图像",
      region: null,
    },
    {
      id: "edge",
      name: "壳体边缘遮挡",
      description: "壳体边缘未完整出现在有效图像中。",
      outcome: "capture_fail",
      score: null,
      reason: "外壳关键区域不完整。调整零件位置与夹具后补拍。",
      imageSrc: "assets/connector-edge.png",
      quality: "零件完整性未通过",
      alignment: "待采集有效图像",
      region: null,
    },
  ];

  function sequenceId(prefix, number, length = 3) {
    return `${prefix}-${String(number).padStart(length, "0")}`;
  }

  function makeVersion(id, status, overrides = {}) {
    return {
      id,
      status,
      exposure: 4800,
      gain: 2.1,
      light: 70,
      distance: 120,
      roi: 3,
      low: 0.3,
      high: 0.58,
      bankReady: false,
      calibrated: false,
      featureCount: 0,
      sampleIds: [],
      ...overrides,
    };
  }

  function makeSamples() {
    return Array.from({ length: 8 }, (_, index) => {
      const id = sequenceId("S-WJ08A", index + 1);
      const images = ["观察面 A", "观察面 B", "观察面 C"].map((view, viewIndex) => ({
        id: `${id}-${viewIndex + 1}`,
        view,
        src: "assets/connector-normal.png",
      }));

      return { id, modelId: "WJ-08A", label: "正常", source: "演示", images };
    });
  }

  function makeModels(sampleIds) {
    return [
      {
        id: "WJ-08A",
        name: "八端子连接器",
        terminals: 8,
        fixture: "F-08A",
        side: "端子正面",
        activeVersionId: "v3",
        draftVersionId: "v4",
        versions: [
          makeVersion("v3", "active", {
            bankReady: true,
            calibrated: true,
            featureCount: 1608,
            sampleIds,
          }),
          makeVersion("v4", "draft", {
            exposure: 5200,
            gain: 2.4,
            light: 75,
            low: 0.32,
            high: 0.6,
            sampleIds: [...sampleIds],
          }),
        ],
      },
      {
        id: "WJ-12B",
        name: "十二端子连接器",
        terminals: 12,
        fixture: "F-12B",
        side: "端子正面",
        activeVersionId: "v2",
        draftVersionId: null,
        versions: [makeVersion("v2", "active", {
          exposure: 5100,
          gain: 2.3,
          light: 72,
          low: 0.28,
          high: 0.61,
          bankReady: true,
          calibrated: true,
          featureCount: 1840,
          sampleIds: ["ARCHIVE-WJ12B-v2"],
        })],
      },
      {
        id: "WJ-20C",
        name: "二十端子连接器",
        terminals: 20,
        fixture: "F-20C",
        side: "端子正面",
        activeVersionId: "v1",
        draftVersionId: null,
        versions: [makeVersion("v1", "active", {
          exposure: 5500,
          gain: 2.5,
          light: 76,
          distance: 135,
          roi: 4,
          low: 0.31,
          high: 0.62,
          bankReady: true,
          calibrated: true,
          featureCount: 2104,
          sampleIds: ["ARCHIVE-WJ20C-v1"],
        })],
      },
      {
        id: "WJ-16D",
        name: "十六端子连接器",
        terminals: 16,
        fixture: "F-16D",
        side: "端子正面",
        activeVersionId: null,
        draftVersionId: "v1",
        versions: [makeVersion("v1", "draft", { exposure: 5000, light: 73, distance: 128 })],
      },
    ];
  }

  function makeTasks(models) {
    const byOutcome = Object.fromEntries(Object.keys(outcomeLabels).map((outcome) => [
      outcome,
      scenarios.filter((scenario) => scenario.outcome === outcome && scenario.id !== "reflection"),
    ]));
    const groups = [
      { outcome: "pass", count: 77 },
      { outcome: "suspect", count: 14 },
      { outcome: "review", count: 21 },
      { outcome: "capture_fail", count: 14 },
    ];
    const scenarioRows = groups.flatMap(({ outcome, count }) => (
      Array.from({ length: count }, (_, index) => ({ outcome, index }))
    ));
    const start = Date.parse("2026-11-24T08:00:00+08:00");

    return scenarioRows.map((_, index) => {
      // A fixed permutation spaces each result across the chronological history.
      const row = scenarioRows[(index * 53) % scenarioRows.length];
      const reviewPending = row.outcome === "review" && row.index < 3;
      const choices = byOutcome[row.outcome];
      const scenario = choices[row.index % choices.length];
      const model = reviewPending ? models[0] : models[index % 3];
      const version = model.versions.find(({ id }) => id === model.activeVersionId);
      const stamp = start + index * 90_000;
      const createdAt = new Date(stamp).toISOString();
      const completedAt = new Date(stamp + 3_800 + index % 8 * 50).toISOString();
      const id = sequenceId("TASK", index + 1, 4);
      const entityId = sequenceId("PART", index + 1, 4);
      const confirmedDefect = row.outcome === "suspect" || (row.outcome === "review" && !reviewPending);
      const review = confirmedDefect ? {
        conclusion: "defect",
        reason: "真实缺陷",
        note: "示例复核记录",
        operator: "演示质检员",
        at: new Date(stamp + 48_000).toISOString(),
      } : null;
      const attempts = [{ id: `${id}-A1`, imageId: `${id}-IMG1`, src: scenario.imageSrc, at: createdAt }];

      return {
        id,
        entityId,
        modelId: model.id,
        versionId: version.id,
        config: { ...version, sampleIds: [...version.sampleIds] },
        scenarioId: scenario.id,
        source: "演示",
        createdAt,
        completedAt,
        status: "completed",
        outcome: row.outcome,
        score: scenario.score,
        reason: scenario.reason,
        imageSrc: scenario.imageSrc,
        attempts,
        review,
        reviewPending,
        previousTaskId: null,
      };
    });
  }

  function seed() {
    const samples = makeSamples();
    const models = makeModels(samples.map(({ id }) => id));
    const tasks = makeTasks(models);

    return {
      activeModelId: "WJ-08A",
      models,
      samples,
      tasks,
      nextTaskNumber: tasks.length + 1,
      nextEntityNumber: tasks.length + 1,
    };
  }

  window.DemoData = { seed, scenarios, phases, outcomeLabels };
})();
