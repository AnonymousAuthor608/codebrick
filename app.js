/* Codebrick Studio — Dark Obsidian Geek Studio Frontend (100% English) */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function tr(key, fallback, vars) {
    const api = window.CodebrickI18n;
    if (!api || typeof api.t !== "function") {
      const base = typeof fallback === "string" ? fallback : String(key);
      if (!vars) return base;
      return base.replace(/\{(\w+)\}/g, (match, name) => (vars[name] != null ? String(vars[name]) : match));
    }
    return api.t(key, fallback, vars);
  }

  function panelChrome(label) {
    const map = {
      "Codebrick-RUA / EFE": "lb.panel.rua",
      "Open vs. Closed-Loop (H0/H1)": "lb.panel.h0h1",
      "Early Expansion": "lb.panel.early",
      "All Panels": "lb.panel.all",
    };
    return map[label] ? tr(map[label], label) : label;
  }

  const BRICK_COLORS = window.BRICK_COLORS || {
    red: "#e03131", green: "#1b8a4b", blue: "#2266cc", yellow: "#f2c21a",
    white: "#f1f5f9", black: "#252c37", orange: "#f26d21", gray: "#94a3b8",
    light_gray: "#cbd5e1", dark_gray: "#4b5563", tan: "#d9be92", brown: "#7c4a26",
    dark_blue: "#1d3f7a", teal: "#14b8a6", dark_red: "#9b1c1c", dark_green: "#166534",
    sand_green: "#749c85", sand_blue: "#64849e", lime: "#84cc16",
    azure: "#0ea5e9", coral: "#fb7185", lavender: "#a78bfa", gold: "#eab308",
  };

  const DEFAULT_HERO_CHAPTERS = [
    { t: 0, label: "00:00 Physics Hook" },
    { t: 8, label: "00:08 Closed-Loop Policy" },
    { t: 46, label: "00:46 Scale 2→106 Pcs" },
    { t: 62, label: "01:02 Blind Repair" },
    { t: 70, label: "01:10 Cross-Robot & Design" },
    { t: 89, label: "01:29 Benchmark Showcase" },
  ];

  const state = {
    tab: "overview",
    boot: null,
    cases: [],
    filteredCases: [],
    caseLimit: 60,
    caseFilters: {
      dataset: "freeze-v1",
      cat: "ALL",
      split: "ALL",
      tier: "ALL",
      sort: "id",
      q: "",
      visual: "render",
      evaluated: false,
      passed: false,
      color14: false,
      dualbatch: false,
      dualarm: false,
      plates: false,
    },
    runs: [],
    runFilters: { q: "", batch: "ALL", model: "ALL", state: "ALL", cat: "ALL" },
    pinnedRunIds: new Set(JSON.parse(localStorage.getItem("codebrick_pins") || "[]")),
    wallCols: "auto",
    lbPanel: "codebrick_rua_efe",
    reelCategory: "ALL",
    allTheaterReels: [],
    activeReelId: null,
    repairPairs: [],
    repairIdx: 0,
    repairMode: "healthy", // "healthy" | "repaired"
    walkthrough: null,
    wtStepIdx: 0,
    openCase: null,
    openRunId: null,
    openRunData: null,
    rmIndex: 0,
    rmTimer: null,
    rmExpandThink: false,
    rmThinkUserSet: false,
    rmPayloadMode: "readable",
    rmShowOverlays: true,
    pollTimer: null,
    heroBpViewer: null,
    heroBlueprints: [],
    heroBpIdx: 0,
    heroBpConnCache: new Map(),
    caseBpViewer: null,
    caseSplitBpViewer: null,
    cmTrackVPage: 0,
    cmSplitShowBp: false,
  };

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  const IS_STATIC = Boolean(window.CODEBRICK_STATIC_MODE);

  function resolveApiUrl(url) {
    if (!IS_STATIC) return url;
    const clean = String(url || "").split("?")[0];
    if (clean === "/api/bootstrap" || clean === "/api/overview" || clean === "/api/showcase") {
      return "./data/bootstrap.json";
    }
    if (clean === "/api/cases") return "./data/cases.json";
    if (clean === "/api/blueprints") return "./data/blueprints.json";
    if (clean === "/api/blueprints_geom") return "./data/blueprints_geom.json";
    if (clean.startsWith("/api/case/")) {
      const cid = decodeURIComponent(clean.slice("/api/case/".length)).replace(/\/+$/, "");
      return `./data/cases/${encodeURIComponent(cid)}.json`;
    }
    if (clean === "/api/live/runs") return "./data/live/runs.json";
    if (clean === "/api/live/run") {
      const qs = String(url || "").split("?")[1] || "";
      const id = new URLSearchParams(qs).get("id") || "";
      const hit = state.runs.find((r) => r.id === id) || (state.openCase?.runs || []).find((r) => r.id === id);
      if (hit?.static_detail_url) return hit.static_detail_url;
      return `./data/live/run/${encodeURIComponent(id)}.json`;
    }
    return url;
  }

  async function api(url) {
    if (IS_STATIC && String(url || "").split("?")[0] === "/api/system") {
      return { static: true, gpus: [], providers: {} };
    }
    const target = resolveApiUrl(url);
    const r = await fetch(target, { cache: IS_STATIC ? "default" : "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  function fmtDur(sec) {
    if (sec == null || !Number.isFinite(Number(sec))) return "—";
    const s = Math.round(Number(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m < 60 ? `${m}m ${rem}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  function fmtNum(n) {
    return n == null ? "—" : Number(n).toLocaleString("en-US");
  }

  function fmtPct(v) {
    if (v == null || !Number.isFinite(Number(v))) return "—";
    const num = Number(v);
    const pct = num > 1.0001 ? num : num * 100;
    return `${pct.toFixed(1)}%`;
  }

  function fmtTheme(theme) {
    return String(theme || "classic_4color")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function stateLabel(st) {
    const known = {
      running: ["state.live", "LIVE"],
      success: ["state.strict", "STRICT PASS"],
      failed: ["state.failed", "FAILED"],
      interrupted: ["state.interrupted", "INTERRUPTED"],
      fixture: ["state.fixture", "FIXTURE"],
    }[st];
    if (known) return tr(known[0], known[1]);
    return String(st || "—").toUpperCase();
  }

  function provenanceClass(prov) {
    if (prov === "model_run") return "prov-model";
    if (prov === "physics_warn") return "prov-warn";
    if (prov === "pass") return "prov-pass";
    return "prov-replay";
  }

  function provenanceLabel(prov, fallback) {
    if (fallback) {
      const raw = String(fallback);
      if (window.CodebrickI18n?.getLang?.() === "zh") {
        const key = {
          "Flagship Film": "reel.flagshipProv",
          "MODEL RUN": "prov.model",
          "ENGINEERING REPLAY": "prov.engineering",
        }[raw];
        if (key) return tr(key, raw);
      }
      return raw.toUpperCase();
    }
    if (prov === "model_run") return tr("prov.model", "MODEL RUN");
    return tr("prov.engineering", "ENGINEERING REPLAY");
  }

  function highlightPython(code) {
    const lines = String(code || "").split("\n");
    const kwRe = /\b(from|import|def|return|for|in|if|else|elif|while|try|except|with|as|True|False|None|and|or|not|break|continue|pass)\b/g;
    const fnRe = /\b(Robot|get_obs|tool|move_to_pose|open_gripper|close_gripper|press|release|grasp|print|len|range|min|max)\b/g;
    const hlRe = /(Robot\(|get_obs|move_to_pose|close_gripper|open_gripper|force_limited|localize|revise)/;
    return lines
      .map((raw) => {
        const isHl = hlRe.test(raw) && !raw.trim().startsWith("#");
        const parts = raw.split(/(#.*)$/);
        let main = esc(parts[0]);
        const comment = parts[1] ? `<span class="tok-com">${esc(parts[1])}</span>` : "";
        main = main
          .replace(/(&#39;[^&#]*&#39;|&quot;[^&]*&quot;)/g, '<span class="tok-str">$1</span>')
          .replace(kwRe, '<span class="tok-kw">$1</span>')
          .replace(fnRe, '<span class="tok-fn">$1</span>')
          .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
        return `<span class="code-line${isHl ? " hl" : ""}">${main}${comment}</span>`;
      })
      .join("");
  }

  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".nav-tab").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
    if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);

    const hv = $("hero-ambient-video");
    if (hv) {
      if (tab === "overview") hv.play?.().catch(() => {});
      else hv.pause?.();
    }

    if (tab === "casebank" && !state.cases.length) loadCases();
    if (tab === "blueprints") window.CodebrickBlueprintsTab?.onActivate?.();
    if (tab === "live") refreshLive(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==================== SYSTEM TELEMETRY (IN LIVE TAB) ==================== */
  function applySystemTelemetry(sys) {
    if (!sys) return;
    if (sys.static || IS_STATIC) {
      const gpuEl = $("sys-gpu");
      if (gpuEl) {
        gpuEl.textContent = tr("sys.archive", "PUBLIC ARCHIVE");
        gpuEl.className = "sys-pill ok";
      }
      for (const id of ["sys-sam3", "sys-pyroki"]) {
        const el = $(id);
        if (el) el.hidden = true;
      }
      return;
    }
    const gpu = sys.gpus?.[0];
    const gpuEl = $("sys-gpu");
    if (gpuEl) {
      if (gpu) {
        const gbUsed = (gpu.memory_used_mib / 1024).toFixed(1);
        const gbTot = (gpu.memory_total_mib / 1024).toFixed(0);
        gpuEl.textContent = `GPU ${gpu.utilization_pct}% · ${gbUsed}/${gbTot}G`;
        gpuEl.className = "sys-pill " + (gpu.memory_used_mib / gpu.memory_total_mib > 0.85 ? "warn" : "ok");
      } else {
        gpuEl.textContent = tr("sys.gpuNa", "GPU N/A");
      }
    }
    for (const [k, id, name] of [["sam3", "sys-sam3", "SAM3"], ["pyroki", "sys-pyroki", "PyRoki"]]) {
      const p = sys.providers?.[k];
      const el = $(id);
      if (!el) continue;
      el.textContent = `${name} ${p?.ok ? tr("sys.on", "ON") : tr("sys.off", "OFF")}`;
      el.className = "sys-pill " + (p?.ok ? "ok" : "warn");
    }
  }

  async function refreshSystem() {
    try {
      applySystemTelemetry(await api("/api/system"));
    } catch (_) { /* ignore transient */ }
  }

  function updateLiveBadges(lc) {
    const running = lc?.running || 0;
    const total = lc?.total || 0;
    $("nav-live-dot")?.classList.toggle("is-live", running > 0);
    if ($("tab-live-count")) $("tab-live-count").textContent = running > 0 ? tr("tab.liveCount", "{n} LIVE", { n: running }) : `${total}`;
    const topLive = $("topbar-live-pill");
    if (topLive) {
      topLive.hidden = running <= 0;
      if ($("topbar-live-text")) $("topbar-live-text").textContent = tr("top.live", "{n} LIVE", { n: running });
    }
  }

  /* ==================== VIDEO CHAPTER SYNC ==================== */
  function bindVideoChapters(videoEl, containerEl, wrapEl, chapters) {
    if (!videoEl || !containerEl) return;
    if (videoEl._chapterHandler) {
      videoEl.removeEventListener("timeupdate", videoEl._chapterHandler);
      videoEl._chapterHandler = null;
    }
    const list = Array.isArray(chapters) ? chapters : [];
    if (!list.length) {
      containerEl.innerHTML = "";
      if (wrapEl) wrapEl.hidden = true;
      return;
    }
    if (wrapEl) wrapEl.hidden = false;
    containerEl.innerHTML = list.map((ch, i) => `
      <button type="button" class="chapter-pill${i === 0 ? " active" : ""}" data-idx="${i}" data-t="${Number(ch.t) || 0}">
        ${esc(ch.label)}
      </button>`).join("");

    const pills = [...containerEl.querySelectorAll(".chapter-pill")];
    let lastActive = 0;

    const setActive = (idx) => {
      if (idx === lastActive) return;
      lastActive = idx;
      pills.forEach((p, i) => p.classList.toggle("active", i === idx));
    };

    pills.forEach((p) => {
      p.onclick = () => {
        const t = Number(p.dataset.t) || 0;
        const idx = Number(p.dataset.idx) || 0;
        try {
          videoEl.currentTime = t;
        } catch (_) {
          videoEl.addEventListener("loadedmetadata", () => { videoEl.currentTime = t; }, { once: true });
        }
        videoEl.play?.().catch(() => {});
        setActive(idx);
      };
    });

    const onTimeUpdate = () => {
      const ct = videoEl.currentTime || 0;
      let activeIdx = 0;
      for (let i = 0; i < list.length; i++) {
        if (ct + 0.25 >= (Number(list[i].t) || 0)) activeIdx = i;
      }
      setActive(activeIdx);
    };
    videoEl._chapterHandler = onTimeUpdate;
    videoEl.addEventListener("timeupdate", onTimeUpdate);
  }

  function attachSubtitleTrack(videoEl, vttUrl) {
    if (!videoEl) return;
    videoEl.querySelectorAll("track").forEach((tr) => tr.remove());
    if (!vttUrl) return;
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = tr("track.subEn", "English");
    track.srclang = "en";
    track.src = vttUrl;
    track.default = true;
    videoEl.appendChild(track);
  }

  function paintHeroMetrics(f, l, nf, lc) {
    if (!$("hero-metrics")) return;
    const driftStr = nf.max_pos_diff_mm != null ? `${Number(nf.max_pos_diff_mm).toFixed(3)} mm` : "0.000 mm";
    const driftA = nf.replays_passed || 60;
    const driftB = nf.replays_total || 60;
    $("hero-metrics").innerHTML = `
        <div class="hero-kpi"><strong>${f.verified_cases || 384}/${f.total_cases || 384}</strong><span>${esc(tr("hero.kpi.verified", "Physics-Verified Tasks"))}</span></div>
        <div class="hero-kpi"><strong>${driftStr}</strong><span>${esc(tr("hero.kpi.drift", "Replay Drift ({a}/{b})", { a: driftA, b: driftB }))}</span></div>
        <div class="hero-kpi"><strong>${esc(tr("hero.kpi.liteCount", "{n} Tasks", { n: l.total_cases || 100 }))}</strong><span>${esc(tr("hero.kpi.lite", "Codebrick Lite Subset"))}</span></div>
        <div class="hero-kpi ${lc.running > 0 ? "live-kpi" : ""}" id="kpi-live-jump" style="cursor:pointer">
          <strong>${lc.running > 0 ? esc(tr("hero.kpi.liveCount", "{n} LIVE", { n: lc.running })) : esc(tr("hero.kpi.runs", "{n} Runs", { n: lc.total }))}</strong>
          <span>${lc.running > 0 ? esc(tr("hero.kpi.streams", "Active Parallel Streams")) : esc(tr("hero.kpi.archive", "Model Archive ({n} Pass)", { n: lc.success }))}</span>
        </div>
      `;
    if ($("kpi-live-jump")) $("kpi-live-jump").onclick = () => switchTab("live");
  }

  /* ==================== BOOTSTRAP / PROJECT PAGE ==================== */
  async function loadBootstrap(force = false) {
    let data;
    try {
      data = await api(`/api/bootstrap${force ? "?force=1" : ""}`);
    } catch (_) {
      const [ov, sc] = await Promise.all([api("/api/overview"), api("/api/showcase").catch(() => ({}))]);
      data = { ...ov, ...sc };
    }
    state.boot = data;
    applySystemTelemetry(data.system);

    const f = data.freeze_v1 || {};
    const l = data.lite_v0 || {};
    const nf = data.noise_floor || {};
    const lc = data.live_counts || { running: 0, success: 0, total: 0 };

    if ($("tab-case-count") && f.total_cases) $("tab-case-count").textContent = f.total_cases;
    updateLiveBadges(lc);

    // 1. Hero Full Flagship Film (faststart streaming + native controls + subtitles + chapters)
    const heroLoop = data.hero_loop;
    const flagship = data.flagship_video || data.hero_reel || (data.demos || [])[0];
    const hv = $("hero-ambient-video");
    if (hv && (flagship?.url || heroLoop?.video_url)) {
      const src = flagship?.url || heroLoop?.video_url || heroLoop?.url;
      if (heroLoop?.poster_url) hv.poster = heroLoop.poster_url;
      if (hv.getAttribute("src") !== src) {
        hv.src = src;
        attachSubtitleTrack(hv, flagship?.vtt_url);
      }
      bindVideoChapters(hv, $("hero-chapters"), $("hero-chapters-wrap"), flagship?.chapters || []);
      if ($("hero-video-label")) {
        $("hero-video-label").textContent = flagship?.title || "Codebrick Official Demo · 1080p RTX";
      }
      if ($("hero-provenance")) {
        const isV4 = Boolean(heroLoop?.v4_ready || String(flagship?.id || "").includes("v4"));
        $("hero-provenance").className = "prov-pill " + (isV4 ? "prov-model" : "prov-replay");
        $("hero-provenance").textContent = isV4 ? tr("hero.provenance1080", "FULL FILM · 1080P") : tr("hero.provenanceFilm", "FULL FILM");
      }
    }

    paintHeroMetrics(f, l, nf, lc);

    // 2. Curated 14-Color Flagship Marquee (tight-cropped WebP thumbs)
    const gallery = data.featured_gallery || [];
    if (gallery.length && $("marquee-track")) {
      const cardHtml = (c) => `
        <div class="m-work-card" data-open-case="${esc(c.case)}">
          <div class="m-work-img">
            ${c.thumb_url ? `<img src="${c.thumb_url}" alt="${esc(c.case)}" loading="lazy">` : ""}
            <div class="mw-top">
              <span class="badge badge-${c.category}">${esc(c.case)} · ${c.pieces}p</span>
              <span class="badge badge-${c.split}">${c.split === "heldout" ? esc(tr("badge.ho", "HELD-OUT")) : esc(tr("badge.dev", "DEV"))}</span>
            </div>
          </div>
          <div class="m-work-body">
            <strong>${esc(c.title)}</strong>
            <small>${esc(c.family || tr("case.assembly", "Assembly"))} · ${esc(fmtTheme(c.color_theme))} · ${esc(tr("tier." + c.tier, c.tier))}</small>
          </div>
        </div>`;
      $("marquee-track").innerHTML = gallery.map(cardHtml).join("") + gallery.map(cardHtml).join("");
      $("marquee-track").querySelectorAll("[data-open-case]").forEach((el) => {
        el.onclick = () => openCaseModal(el.dataset.openCase);
      });
    }

    // 3. CAD-Grade 3D Blueprint Hero Showcase
    initHeroBlueprintShowcase(data.hero_blueprints || []);

    // 4. 4-Pillar Bento Grid
    const cats = f.by_category_split || {};
    const pillars = [
      {
        cat: "A",
        badge: tr("bento.a.badge", "CATEGORY A · FOUNDATIONS"),
        title: tr("bento.a.title", "Foundational Geometry"),
        count: cats.A?.total || 100,
        desc: tr("bento.a.desc", "2–12 brick canonical topologies, overhangs, and symmetric supports testing fundamental grasp precision and native stud snap."),
        foot: tr("bento.a.foot", "Dev {dev} / Held-Out {ho}", { dev: cats.A?.dev ?? 80, ho: cats.A?.heldout ?? 20 }),
      },
      {
        cat: "B",
        badge: tr("bento.b.badge", "CATEGORY B · FULL WORKS"),
        title: tr("bento.b.title", "Long-Horizon Full Builds"),
        count: cats.B?.total || 127,
        desc: tr("bento.b.desc", "16–106 piece architectural builds featuring 14-color ABS, 3.2 mm thin plates, and dual-batch tray replenishment against drift."),
        foot: tr("bento.b.foot", "{n} Dual-Batch Flagships", { n: f.dual_batch_count || 15 }),
      },
      {
        cat: "C",
        badge: tr("bento.c.badge", "CATEGORY C · COMPLETION"),
        title: tr("bento.c.title", "Zero-Break Completion"),
        count: cats.C?.total || 95,
        desc: tr("bento.c.desc", "Extend, roof, or retrofit pre-assembled structures while v2 metrics audit 30 Hz physics trajectories for zero protected-edge breaks."),
        foot: tr("bento.c.foot", "30 Hz Protected-Edge Audit"),
      },
      {
        cat: "D",
        badge: tr("bento.d.badge", "CATEGORY D · BLIND REPAIR"),
        title: tr("bento.d.title", "Blind Diagnosis & Dual-Arm"),
        count: cats.D?.total || 62,
        desc: tr("bento.d.desc", "Paired Fault vs Healthy trials under identical prompts: clear defects with 0 breaks, or prove 0.0 N zero-contact restraint on healthy builds."),
        foot: tr("bento.d.foot", "{n} Dual-Panda Cooperative", { n: f.dual_panda_count || 8 }),
      },
    ];
    const pillarAnchors = data.pillar_anchors || {};
    if ($("bento-grid")) {
      $("bento-grid").innerHTML = pillars
        .map((p) => {
          const anc = pillarAnchors[p.cat];
          return `
          <article class="bento-card" data-jump-cat="${p.cat}">
            <div class="bento-img">
              ${anc?.thumb_url ? `<img src="${anc.thumb_url}" alt="${esc(p.title)}" loading="lazy">` : ""}
              <span class="bento-count">${esc(tr("bento.count", "{n} Tasks", { n: p.count }))}</span>
            </div>
            <div class="bento-body">
              <span class="badge badge-${p.cat}" style="align-self:flex-start">${p.badge}</span>
              <h3>${p.title}</h3>
              <p>${p.desc}</p>
              <div class="bento-foot"><span>${esc(p.foot)}</span><span>${esc(tr("bento.filter", "Filter Explorer →"))}</span></div>
            </div>
          </article>`;
        })
        .join("");
      $("bento-grid").querySelectorAll("[data-jump-cat]").forEach((el) => {
        el.onclick = () => {
          state.caseFilters.cat = el.dataset.jumpCat;
          $("cat-switch")?.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.cat === el.dataset.jumpCat));
          switchTab("casebank");
          if (state.cases.length) applyCaseFilters();
        };
      });
    }

    // 5. Multi-Embodiment 4-Card Hover-to-Play Strip (4 columns on desktop)
    renderEmbodimentStrip(data.curated_reels || [], f, data.platform_upgrades || null);

    // 5B. Cross-Embodiment Funnel & Closed-Loop VLA Data Engine
    renderPlatformUpgrades(data.platform_upgrades || null);

    // 6. Interactive 3-Way D-Class Blind Repair Diagnostics
    initRepairComparison(data.repair_pairs || []);

    // 7. Interactive 4-Step Code -> Physics -> Self-Correction Walkthrough
    initWalkthrough(data.walkthrough, data.pipeline_img_url);

    // 8. Crisp SVG H0 vs H1 Scaling Curve + Benchmark Composition
    renderScalingChart(data.scaling_curve || []);
    renderComposition(f, nf);

    // 9. Flagship Film & Curated Studio Reels Theater
    renderTheater(flagship, data.curated_reels || []);

    // 10. Panel-Grouped Frontier Model Leaderboard & Batches
    renderModelLeaderboard();
    renderBatchesTable(data.batches || []);

    // 11. Cryptographic Seals Footer
    if ($("seal-bar")) {
      const seals = [
        [tr("seal.heldout", "Held-Out Seal"), f.heldout_seal_sha256],
        [tr("seal.registry", "Packet Registry"), f.packet_registry_sha256],
        [tr("seal.lite", "Codebrick Lite Seal"), l.lite_v0_seal_sha256],
      ];
      $("seal-bar").innerHTML =
        `<span class="mono" style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:var(--dim)">${esc(tr("seal.caption", "SHA-256 INTEGRITY SEALS (CLICK TO COPY)"))}</span>` +
        seals
          .map(
            ([name, hash]) => `
          <span class="seal-chip" data-copy="${esc(hash)}" title="${esc(hash)}">
            <strong>${esc(name)}</strong><code>${esc((hash || "").slice(0, 18))}…</code>
          </span>`
          )
          .join("");
      $("seal-bar").querySelectorAll(".seal-chip").forEach((el) => {
        el.onclick = () => {
          navigator.clipboard?.writeText(el.dataset.copy);
          toast(tr("seal.copied", "Copied {name} SHA-256", { name: el.querySelector("strong").textContent }));
        };
      });
    }
  }

  /* ==================== CAD-GRADE 3D BLUEPRINT HERO SHOWCASE ==================== */
  function renderBrickInspector(el, info) {
    if (!el) return;
    if (!info) {
      el.innerHTML = `<span class="mono bp-insp-hint">${esc(tr("bp.inspHint", "Hover or click any brick on the 3D stage to inspect footprint, layer & stud connections."))}</span>`;
      return;
    }
    const plateDesc = info.heightPlates === 1
      ? tr("insp.plate", "3.2 mm Thin Plate")
      : tr("insp.brick", "{n}-Plate Brick", { n: info.heightPlates });
    const nbrs = info.neighbors?.length ? info.neighbors.slice(0, 6).join(", ") + (info.neighbors.length > 6 ? ` +${info.neighbors.length - 6}` : "") : tr("insp.base", "Baseplate / Leaf");
    el.innerHTML = `
      <div class="bp-insp-row mono">
        <span class="bp-swatch" style="background:${info.hex}"></span>
        <strong style="color:var(--ink)">${esc(info.id)}</strong>
        <span class="badge badge-B">${info.w}×${info.h} · ${esc(plateDesc)}</span>
        <span class="badge badge-dev">L${info.layer} (z=${info.zPlates}p)</span>
        ${info.isProtected ? `<span class="badge badge-emerald">${esc(tr("insp.protected", "PROTECTED"))}</span>` : ""}
      </div>
      <div class="mono" style="font-size:11px;color:var(--muted)">
        ${esc(tr("insp.color", "Color:"))} <span style="color:var(--ink-secondary)">${esc(info.colorName)}</span> · ${esc(tr("insp.conn", "Connections ({n}):", { n: info.neighbors?.length || 0 }))} <span style="color:var(--amber)">${esc(nbrs)}</span>
      </div>
    `;
  }

  function initHeroBlueprintShowcase(blueprints) {
    const canvas = $("hero-bp-canvas");
    const tabsEl = $("hero-bp-tabs");
    if (!canvas || !tabsEl || !window.CodebrickBlueprint3D || !blueprints.length) return;

    state.heroBlueprints = blueprints;
    const inspEl = $("hero-bp-inspector");
    let lockedBrick = null;

    const updateMeta = (bp, st) => {
      const layerSlider = $("hero-bp-layer");
      const layerLabel = $("hero-bp-layer-label");
      const playBtn = $("hero-bp-play");
      const metaEl = $("hero-bp-meta");

      if (layerSlider) {
        layerSlider.max = String(st.maxLayer);
        layerSlider.value = String(st.currentLayer);
      }
      if (layerLabel) {
        layerLabel.textContent =
          st.currentLayer >= st.maxLayer && !st.autoBuilding
            ? tr("insp.allLayers", "All Layers (L0–L{n})", { n: st.maxLayer })
            : tr("insp.layers", "L0–L{a} / L{b}", { a: st.currentLayer, b: st.maxLayer });
      }
      if (playBtn) {
        playBtn.textContent = st.autoBuilding ? tr("bp.pauseBuild", "⏸ Pause Build") : tr("bp.autoBuild", "▶ Auto-Build");
        playBtn.classList.toggle("active", st.autoBuilding);
      }
      if (metaEl && bp) {
        const colors = [...new Set((bp.bricks || []).map((b) => b.color).filter(Boolean))];
        const dots = colors
          .map(
            (c) =>
              `<span title="${esc(c)}" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${BRICK_COLORS[c] || "#94a3b8"};border:1px solid rgba(255,255,255,0.35);vertical-align:middle;margin-right:4px"></span>`
          )
          .join("");
        const pct = st.totalCount ? Math.round((100 * st.visibleCount) / st.totalCount) : 100;
        metaEl.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong style="color:var(--ink)">${esc(bp.case)} · ${esc(bp.title)}</strong>
            <span class="badge badge-B">${esc(tr("tier." + (bp.tier || "Flagship"), bp.tier || "Flagship"))}</span>
          </div>
          <div class="bp-meta-grid">
            <div class="bp-meta-cell"><small>${esc(tr("meta.progress", "Build Progress"))}</small><strong>${st.visibleCount}/${st.totalCount} (${pct}%)</strong></div>
            <div class="bp-meta-cell"><small>${esc(tr("meta.stack", "Layer Stack"))}</small><strong>L${st.currentLayer} / L${st.maxLayer}</strong></div>
            <div class="bp-meta-cell"><small>${esc(tr("meta.theme", "Color Theme"))}</small><strong>${esc(fmtTheme(bp.color_theme))}</strong></div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--muted)">
            <span>${esc(tr("meta.palette", "ABS Palette:"))}</span>
            <span>${dots}</span>
            ${bp.family ? `<span style="margin-left:auto">${esc(bp.family)}</span>` : ""}
          </div>
        `;
      }
    };

    if (!state.heroBpViewer) {
      state.heroBpViewer = new window.CodebrickBlueprint3D(canvas, {
        theme: "dark",
        autoRotate: true,
        rotateSpeed: 0.18,
        showProtected: false,
        showHud: true,
        onStateChange: (st) => {
          state.heroBpState = st;
          updateMeta(state.heroBlueprints[state.heroBpIdx], st);
        },
        onBrickHover: (info) => {
          if (!lockedBrick) renderBrickInspector(inspEl, info);
        },
        onBrickSelect: (info) => {
          lockedBrick = info;
          renderBrickInspector(inspEl, info);
        },
      });
    }

    const hydrateConnections = async (bp, idx) => {
      if (bp.connections?.length) return;
      if (state.heroBpConnCache.has(bp.case)) {
        bp.connections = state.heroBpConnCache.get(bp.case);
        if (state.heroBpIdx === idx) state.heroBpViewer.connections = buildLocalAdj(bp.connections);
        return;
      }
      try {
        const det = await api(`/api/case/${encodeURIComponent(bp.case)}`);
        const conns = det?.blueprint?.connections || [];
        state.heroBpConnCache.set(bp.case, conns);
        bp.connections = conns;
        if (state.heroBpIdx === idx && state.heroBpViewer) {
          state.heroBpViewer.connections = buildLocalAdj(conns);
        }
      } catch (_) { /* optional */ }
    };

    const buildLocalAdj = (pairs) => {
      const m = new Map();
      for (const p of pairs || []) {
        if (!Array.isArray(p) || p.length < 2) continue;
        if (!m.has(p[0])) m.set(p[0], new Set());
        if (!m.has(p[1])) m.set(p[1], new Set());
        m.get(p[0]).add(p[1]);
        m.get(p[1]).add(p[0]);
      }
      return m;
    };

    const selectBp = (idx, autoBuild = true, initialLoad = false) => {
      state.heroBpIdx = Math.max(0, Math.min(state.heroBlueprints.length - 1, idx));
      const bp = state.heroBlueprints[state.heroBpIdx];
      lockedBrick = null;
      renderBrickInspector(inspEl, null);
      tabsEl.querySelectorAll(".bp-tab").forEach((b, i) => b.classList.toggle("active", i === state.heroBpIdx));
      if ($("hero-bp-explode")) {
        $("hero-bp-explode").value = "0";
        if ($("hero-bp-explode-val")) $("hero-bp-explode-val").textContent = "0%";
        state.heroBpViewer.setExploded(0);
      }
      const startProgress = initialLoad ? Math.max(1, Math.floor((bp.bricks?.length || 1) * 0.8)) : 1;
      state.heroBpViewer.setBlueprint(bp, { autoBuild, startProgress });
      hydrateConnections(bp, state.heroBpIdx);
      if ($("hero-bp-inspect")) $("hero-bp-inspect").onclick = () => openCaseModal(bp.case);
    };

    tabsEl.innerHTML = blueprints
      .map(
        (bp, i) => `
      <button type="button" class="bp-tab${i === state.heroBpIdx ? " active" : ""}" data-idx="${i}">
        <span>${esc(bp.case)} · ${bp.pieces}p</span>
        <small>${esc(bp.title)}</small>
      </button>`
      )
      .join("");

    tabsEl.querySelectorAll(".bp-tab").forEach((btn) => {
      btn.onclick = () => selectBp(Number(btn.dataset.idx), true, false);
    });

    if ($("hero-bp-play")) $("hero-bp-play").onclick = () => state.heroBpViewer?.toggleAutoBuild();
    if ($("hero-bp-layer")) $("hero-bp-layer").oninput = (e) => state.heroBpViewer?.setMaxLayer(Number(e.target.value));
    if ($("hero-bp-explode")) {
      $("hero-bp-explode").oninput = (e) => {
        const v = Number(e.target.value) || 0;
        if ($("hero-bp-explode-val")) $("hero-bp-explode-val").textContent = `${v}%`;
        state.heroBpViewer?.setExploded(v / 100);
      };
    }

    $("hero-bp-presets")?.querySelectorAll(".preset-btn").forEach((b) => {
      b.onclick = () => {
        $("hero-bp-presets").querySelectorAll(".preset-btn").forEach((x) => x.classList.toggle("active", x === b));
        state.heroBpViewer?.setCameraPreset(b.dataset.preset);
      };
    });
    if ($("hero-bp-zoom-in")) $("hero-bp-zoom-in").onclick = () => state.heroBpViewer?.setZoom((state.heroBpViewer.zoom || 1) * 1.18);
    if ($("hero-bp-zoom-out")) $("hero-bp-zoom-out").onclick = () => state.heroBpViewer?.setZoom((state.heroBpViewer.zoom || 1) / 1.18);
    if ($("hero-bp-zoom-reset")) $("hero-bp-zoom-reset").onclick = () => state.heroBpViewer?.setCameraPreset("iso");

    selectBp(state.heroBpIdx, true, true);
    state.refreshHeroBlueprint = () => {
      const bp = state.heroBlueprints[state.heroBpIdx];
      if (bp && state.heroBpState) updateMeta(bp, state.heroBpState);
      renderBrickInspector(inspEl, lockedBrick);
    };
  }

  /* ==================== 5. MULTI-EMBODIMENT 4-CARD STRIP (4-IN-A-ROW) ==================== */
  function renderEmbodimentStrip(reels, freeze, upgrades) {
    const grid = $("embodiment-grid");
    if (!grid) return;
    const byId = Object.fromEntries((reels || []).map((r) => [r.id, r]));
    const funnelMap = Object.fromEntries(((upgrades && upgrades.embodiment_funnel) || []).map((x) => [x.id, x]));
    const hw = (upgrades && upgrades.hardware_validation) || {};
    const tpg = (upgrades && upgrades.bimanual_tpg) || {};

    const fPanda = funnelMap.panda_single_v1 || {};
    const fDual = funnelMap.dual_panda_v1 || {};
    const fR1 = funnelMap.r1lite_dual_v1 || {};
    const fSo = funnelMap.so101_single_v1 || {};

    const cards = [
      {
        reel: byId.reel_action_b101 || byId.reel_scale_color14 || reels[0],
        kicker: tr("emb.panda.kicker", "7-DOF SINGLE-ARM"),
        title: tr("emb.panda.title", "Franka Panda"),
        desc: tr("emb.panda.desc", "Primary precision benchmark executing 2–106 pc builds, 3.2 mm thin plates, and dual-batch replenishment under 80 N force guard."),
        statLeft: tr("emb.panda.left", "{n}% Coverage", { n: fPanda.feasible_rate_pct ?? 56.3 }),
        statRight: tr("emb.panda.right", "2–106 pcs · 0.000 mm Drift"),
      },
      {
        reel: byId.reel_blind_repair || byId.reel_cross_panda || reels[1],
        kicker: tr("emb.dual.kicker", "OPPOSED DUAL-ARM"),
        title: tr("emb.dual.title", "Dual Franka Panda"),
        desc: tr("emb.dual.desc", "Synchronized bimanual workspace partitioning, active lean-in hold stabilization, and non-crossing TPG repair planning."),
        statLeft: tr("emb.panda.left", "{n}% Coverage", { n: fDual.feasible_rate_pct ?? 59.3 }),
        statRight: tr("emb.dual.right", "TPG {a}/{b} Strict Pass", { a: tpg.strict_pass_count ?? 6, b: tpg.count ?? 10 }),
      },
      {
        reel: byId.reel_cross_r1lite || byId.reel_cross_panda || reels[2] || reels[0],
        kicker: tr("emb.r1.kicker", "DUAL 6-DOF HUMANOID"),
        title: tr("emb.r1.title", "Galaxea R1 Lite"),
        desc: tr("emb.r1.desc", "Locked ergonomic torso with dual A1X arms and 80 mm symmetrical jaws, unlocking the widest task geometry coverage."),
        statLeft: tr("emb.panda.left", "{n}% Coverage", { n: fR1.feasible_rate_pct ?? 73.4 }),
        statRight: tr("emb.r1.right", "{a}/{b} Closed-Loop Pass", { a: (hw.r1lite && hw.r1lite.strict_pass) ?? 3, b: (hw.r1lite && hw.r1lite.total) ?? 3 }),
      },
      {
        reel: byId.reel_cross_so101 || byId.reel_model_design_skylight || reels[3] || reels[0],
        kicker: tr("emb.so.kicker", "OPEN-SOURCE 5-DOF"),
        title: tr("emb.so.title", "SO-101 Desktop Arm"),
        desc: tr("emb.so.desc", "Zero-change public RGB-D interface calibrated and transferred directly onto a low-cost open-source tabletop manipulator."),
        statLeft: tr("emb.so.left", "{n}% Near-Field", { n: fSo.feasible_rate_pct ?? 5.7 }),
        statRight: tr("emb.so.right", "{a}/{b} RUA + Bench 7/7", { a: (hw.so101 && hw.so101.strict_pass) ?? 1, b: (hw.so101 && hw.so101.total) ?? 1 }),
      },
    ];

    grid.innerHTML = cards
      .map((c, idx) => {
        const r = c.reel || {};
        const provCls = provenanceClass(r.provenance);
        const provTxt = provenanceLabel(r.provenance, r.provenance_label);
        return `
        <article class="emb-card" data-emb-idx="${idx}" data-reel-id="${esc(r.id || "")}">
          <div class="emb-media">
            ${
              r.video_url
                ? `<video muted loop playsinline preload="metadata" ${r.poster_url ? `poster="${esc(r.poster_url)}"` : ""} src="${esc(r.video_url)}"></video>`
                : ""
            }
            <div class="emb-media-hud">
              <span class="prov-pill ${provCls}">${esc(provTxt)}</span>
            </div>
            <span class="emb-play-badge">${esc(tr("emb.hover", "▶ HOVER TO PLAY"))}</span>
          </div>
          <div class="emb-body">
            <span class="sec-kicker" style="margin-bottom:2px">${esc(c.kicker)}</span>
            <h3>${esc(c.title)}</h3>
            <p>${esc(c.desc)}</p>
            <div class="emb-meta">
              <span>${esc(c.statLeft)}</span>
              <span style="color:var(--teal-bright)">${esc(c.statRight)}</span>
            </div>
          </div>
        </article>`;
      })
      .join("");

    const isTouch = window.matchMedia?.("(hover: none)").matches;
    const touchObs = isTouch && "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((en) => {
              const v = en.target.querySelector("video");
              if (!v) return;
              if (en.isIntersecting) {
                en.target.classList.add("is-playing");
                v.play?.().catch(() => {});
              } else {
                en.target.classList.remove("is-playing");
                v.pause?.();
              }
            });
          },
          { threshold: 0.45 }
        )
      : null;

    grid.querySelectorAll(".emb-card").forEach((card) => {
      const vid = card.querySelector("video");
      if (!vid) return;
      if (touchObs) touchObs.observe(card);
      card.addEventListener("mouseenter", () => {
        card.classList.add("is-playing");
        vid.play?.().catch(() => {});
      });
      card.addEventListener("mouseleave", () => {
        card.classList.remove("is-playing");
        vid.pause?.();
      });
      card.querySelector(".emb-media")?.addEventListener("click", () => {
        const rid = card.dataset.reelId;
        if (rid) {
          selectTheaterReelById(rid, true);
          $("video-theater")?.scrollIntoView({ behavior: "smooth" });
        }
      });
    });
  }

  /* ==================== 5B. CROSS-EMBODIMENT FUNNEL & VLA DATA ENGINE ==================== */
  function renderPlatformUpgrades(upgrades) {
    const sec = $("platform-upgrades-section");
    if (!sec) return;
    if (!upgrades) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;

    const funnelEl = $("embodiment-funnel-bars");
    const tpgEl = $("bimanual-tpg-strip");
    const badgeEl = $("bimanual-badge");
    const tpg = upgrades.bimanual_tpg || {};
    const hw = upgrades.hardware_validation || {};

    if (badgeEl) {
      badgeEl.textContent = tr("tpg.badge", "TPG {a}/{b} · R1 LITE {c}/{d} · SO-101 {e}/{f}", {
        a: tpg.strict_pass_count ?? 6,
        b: tpg.count ?? 10,
        c: (hw.r1lite && hw.r1lite.strict_pass) ?? 3,
        d: (hw.r1lite && hw.r1lite.total) ?? 3,
        e: (hw.so101 && hw.so101.strict_pass) ?? 1,
        f: (hw.so101 && hw.so101.total) ?? 1,
      });
    }

    const colors = {
      r1lite_dual_v1: "var(--teal)",
      dual_panda_v1: "var(--sky)",
      panda_single_v1: "#a78bfa",
      so101_single_v1: "var(--amber)",
    };

    if (funnelEl && Array.isArray(upgrades.embodiment_funnel)) {
      funnelEl.innerHTML = upgrades.embodiment_funnel
        .map((r) => {
          const total = Math.max(1, Number(r.pool_total || 263));
          const staticPct = Math.min(100, (Number(r.static_pass || 0) / total) * 100);
          const feasPct = Math.min(100, (Number(r.feasible_count || 0) / total) * 100);
          const col = colors[r.id] || "var(--teal)";
          return `
          <div class="funnel-row">
            <div class="funnel-row-top">
              <strong>${esc(tr("funnel.name." + r.id, r.name))} <span style="font-weight:500;color:var(--dim)">(${esc(tr("funnel.spec." + r.id, r.spec))})</span></strong>
              <span class="mono"><strong style="color:${col}">${r.feasible_rate_pct}%</strong> · ${esc(tr("funnel.tail", "{a}/{b} total screened", { a: r.total_feasible, b: r.total_screened }))}</span>
            </div>
            <div class="funnel-track" title="${esc(tr("funnel.tip", "Static envelope {s}/{t} -> Order feasible {f}/{t}", { s: r.static_pass, t: total, f: r.feasible_count }))}">
              <div class="funnel-bar-static" style="width:${staticPct.toFixed(1)}%"></div>
              <div class="funnel-bar-feasible" style="width:${feasPct.toFixed(1)}%;background:${col}"></div>
            </div>
          </div>`;
        })
        .join("");
    }

    if (tpgEl) {
      tpgEl.innerHTML = `
        <div class="tpg-stat">
          <small>${esc(tr("tpg.planner", "Dual-Arm TPG Planner"))}</small>
          <strong>${esc(tr("tpg.strict", "{a} / {b} Strict", { a: tpg.strict_pass_count ?? 6, b: tpg.count ?? 10 }))}</strong>
          <span>${esc(tr("tpg.sub", "Repair {ra}/{rt} · Full {ba}/{bt}", { ra: tpg.d_repair_passed ?? 5, rt: tpg.d_repair_total ?? 8, ba: tpg.b_assembly_passed ?? 1, bt: tpg.b_assembly_total ?? 2 }))}</span>
        </div>
        <div class="tpg-stat">
          <small>${esc(tr("tpg.r1", "Galaxea R1 Lite Calib"))}</small>
          <strong>${esc(tr("tpg.r1v", "{a} / {b} Closed-Loop", { a: (hw.r1lite && hw.r1lite.strict_pass) ?? 3, b: (hw.r1lite && hw.r1lite.total) ?? 3 }))}</strong>
          <span>${esc(tr("tpg.tcp", "{n} mm TCP Residual", { n: (hw.r1lite && hw.r1lite.tcp_residual_mm) ?? 0.747 }))}</span>
        </div>
        <div class="tpg-stat">
          <small>${esc(tr("tpg.so", "SO-101 Calib & Transfer"))}</small>
          <strong>${esc(tr("tpg.sov", "{a} / {b} RUA Pass", { a: (hw.so101 && hw.so101.strict_pass) ?? 1, b: (hw.so101 && hw.so101.total) ?? 1 }))}</strong>
          <span>${esc(tr("tpg.slip", "{n} mm Grasp Slip", { n: (hw.so101 && hw.so101.slip_mm) ?? 0.191 }))}</span>
        </div>`;
    }

    const vlaEl = $("vla-engine-grid");
    const psnrBadge = $("vla-psnr-badge");
    const comp = upgrades.compiler || {};
    const dg = upgrades.datagen || {};
    if (psnrBadge) {
      psnrBadge.textContent = tr("vla.psnrBadge", "{n} dB PSNR · LEROBOT", { n: Number(dg.psnr_mean_db || 43.99).toFixed(2) });
    }
    if (vlaEl) {
      const framesK = dg.total_20hz_frames ? `${Math.round(dg.total_20hz_frames / 1000)}k+` : "300k+";
      const srcPills = Object.entries(comp.sources || {})
        .map(([k, v]) => `<span class="f-chip"><strong>${v.qualified}/${v.evaluated}</strong> ${esc(k)}</span>`)
        .join("");
      vlaEl.innerHTML = `
        <div class="vla-stats-col">
          <div class="vla-kpi-grid">
            <div class="vla-kpi">
              <small>${esc(tr("vla.mothers", "External Mothers Qualified"))}</small>
              <strong>${comp.mothers_qualified ?? 53} / ${comp.mothers_evaluated ?? 96}</strong>
              <span>${esc(tr("vla.mothersSub", "{n} Thin-Plate · 100% Clearing", { n: comp.thin_plate_mothers ?? 12 }))}</span>
            </div>
            <div class="vla-kpi">
              <small>${esc(tr("vla.yield", "Closed-Loop Teacher Yield"))}</small>
              <strong>${dg.pilot_baseline_pct ?? 22.2}% → ${dg.pilot_improved_pct ?? 88.9}%</strong>
              <span>${esc(tr("vla.yieldSub", "{n} Admitted Scale Rollouts", { n: dg.admitted_episodes ?? 101 }))}</span>
            </div>
            <div class="vla-kpi">
              <small>${esc(tr("vla.frames", "Dense 20 Hz Captures"))}</small>
              <strong>${esc(tr("vla.framesUnit", "{n} Frames", { n: framesK }))}</strong>
              <span>${esc(tr("vla.chaos", "{n} Chaos Self-Recoveries", { n: dg.chaos_recovered ?? 24 }))}</span>
            </div>
            <div class="vla-kpi">
              <small>${esc(tr("vla.rerender", "Offline Visual Rerender"))}</small>
              <strong>${Number(dg.psnr_mean_db || 43.99).toFixed(2)} dB</strong>
              <span>${esc(tr("vla.psnrSub", "Min {n} dB · LeRobot Export", { n: Number(dg.psnr_min_db || 40.89).toFixed(2) }))}</span>
            </div>
          </div>
          <div class="compiler-sources">${srcPills}</div>
        </div>
        <div class="vla-video-card" id="vla-inline-video-card" title="${esc(tr("vla.videoTitle", "Hover to play · Click to open in Video Theater"))}">
          ${
            dg.vla_showcase_video_url
              ? `<video muted loop playsinline preload="metadata" ${dg.vla_showcase_poster_url ? `poster="${esc(dg.vla_showcase_poster_url)}"` : ""} src="${esc(dg.vla_showcase_video_url)}"></video>`
              : ""
          }
          <div class="vla-video-cap">
            <span><strong>${esc(tr("vla.videoCap", "4-Way Domain Randomization"))}</strong> · ${esc(tr("vla.videoSame", "Same 20 Hz Trajectory"))}</span>
            <span class="mono" style="color:var(--teal-bright)">${esc(tr("vla.hoverOpen", "▶ HOVER / OPEN"))}</span>
          </div>
        </div>`;

      const vcard = $("vla-inline-video-card");
      const vvid = vcard?.querySelector("video");
      if (vcard && vvid) {
        if (window.matchMedia?.("(hover: none)").matches && "IntersectionObserver" in window) {
          new IntersectionObserver(
            (entries) => entries.forEach((en) => (en.isIntersecting ? vvid.play?.().catch(() => {}) : vvid.pause?.())),
            { threshold: 0.45 }
          ).observe(vcard);
        }
        vcard.addEventListener("mouseenter", () => vvid.play?.().catch(() => {}));
        vcard.addEventListener("mouseleave", () => vvid.pause?.());
        vcard.addEventListener("click", () => {
          selectTheaterReelById("reel_vla_rerender", true);
          $("video-theater")?.scrollIntoView({ behavior: "smooth" });
        });
      }
    }
  }

  /* ==================== 6. 3-WAY D-CLASS BLIND REPAIR DIAGNOSTICS ==================== */
  function initRepairComparison(pairs) {
    const sw = $("pair-switcher");
    const range = $("ba-range");
    if (!pairs.length || !sw || !range) return;
    state.repairPairs = pairs;

    const renderActivePair = () => {
      const p = state.repairPairs[state.repairIdx];
      if (!p) return;
      sw.querySelectorAll(".pair-btn").forEach((b, i) => b.classList.toggle("active", i === state.repairIdx));

      const heatmapOn = Boolean($("ba-heatmap-toggle")?.checked && p.diff_heatmap_url);
      const faultSrc = heatmapOn && p.dvis_fault_url ? p.dvis_fault_url : (p.before_fault_url || p.fault_url);
      const rightSrc = state.repairMode === "repaired" && p.repaired_url
        ? p.repaired_url
        : (heatmapOn && p.dvis_healthy_url ? p.dvis_healthy_url : p.healthy_url);

      if ($("ba-fault")) $("ba-fault").src = faultSrc;
      if ($("ba-right")) $("ba-right").src = rightSrc;

      const hmEl = $("ba-heatmap");
      if (hmEl) {
        if (heatmapOn && p.diff_heatmap_url) {
          hmEl.src = p.diff_heatmap_url;
          hmEl.hidden = false;
        } else {
          hmEl.hidden = true;
        }
      }

      if ($("ba-label-left")) {
        $("ba-label-left").textContent = heatmapOn ? tr("repair.faultHeat", "FAULT · PIXEL-DIFF HEATMAP") : tr("repair.faultBefore", "FAULT · BEFORE REPAIR");
      }
      if ($("ba-label-right")) {
        $("ba-label-right").textContent = state.repairMode === "repaired" ? tr("repair.repaired", "REPAIRED · AFTER REPAIR") : tr("repair.healthy", "HEALTHY · ZERO-TOUCH");
      }

      const cams = p.public_visibility?.cameras;
      const visLine = cams
        ? tr("repair.visCams", "Head depth Δ: {h} px · Wrist depth Δ: {w} px", { h: cams.head?.depth_changed_pixels ?? "—", w: cams.wrist?.depth_changed_pixels ?? "—" })
        : tr("repair.visOk", "Dual-camera public visibility verified");

      if ($("pair-telemetry")) {
        $("pair-telemetry").innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong style="color:var(--ink)">${esc(p.case)} · ${esc(p.title)}</strong>
            <span class="badge badge-${p.split}">${p.split === "heldout" ? esc(tr("badge.ho", "HELD-OUT")) : esc(tr("badge.dev", "DEV"))}</span>
          </div>
          <div style="margin-top:4px">${esc(tr("repair.mechanism", "Mechanism: {m} · {arm} · {n} active bricks", { m: p.mechanism || "repair", arm: p.dual_panda ? tr("repair.armDual", "Dual Franka Panda") : tr("repair.armSingle", "Single Franka Panda"), n: p.pieces }))}</div>
          <div style="color:var(--teal-bright);margin-top:2px">${esc(visLine)}</div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-ghost" data-pair-open="${esc(p.case)}">${esc(tr("repair.inspect", "Inspect 3D Blueprint & Diff Heatmaps →"))}</button>
          </div>
        `;
        const openBtn = $("pair-telemetry").querySelector("[data-pair-open]");
        if (openBtn) openBtn.onclick = () => openCaseModal(openBtn.dataset.pairOpen, "heatmap");
      }
    };

    sw.innerHTML = pairs
      .map(
        (p, i) =>
          `<button type="button" class="pair-btn${i === state.repairIdx ? " active" : ""}" data-idx="${i}">${esc(p.case)}${p.dual_panda ? esc(tr("repair.dualTag", " · Dual-Arm")) : ""}</button>`
      )
      .join("");
    sw.querySelectorAll(".pair-btn").forEach((b) => {
      b.onclick = () => {
        state.repairIdx = Number(b.dataset.idx);
        renderActivePair();
      };
    });

    $("ba-mode-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.repairMode = b.dataset.mode;
        $("ba-mode-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderActivePair();
      };
    });

    if ($("ba-heatmap-toggle")) {
      $("ba-heatmap-toggle").onchange = () => renderActivePair();
    }

    const updateSplit = (pctVal) => {
      const pct = Math.max(5, Math.min(95, Number(pctVal)));
      range.value = String(pct);
      if ($("ba-clip")) $("ba-clip").style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      if ($("ba-handle")) $("ba-handle").style.left = `${pct}%`;
    };
    range.oninput = () => updateSplit(range.value);
    range.onchange = () => updateSplit(range.value);

    const wrap = $("ba-wrap");
    if (wrap && !wrap._baBound) {
      wrap._baBound = true;
      let dragging = false;
      const syncClientX = (clientX) => {
        const rect = wrap.getBoundingClientRect();
        if (rect.width <= 0) return;
        updateSplit(((clientX - rect.left) / rect.width) * 100);
      };
      wrap.addEventListener("pointerdown", (e) => {
        if (e.target === range) return;
        dragging = true;
        syncClientX(e.clientX);
        try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
      });
      wrap.addEventListener("pointermove", (e) => { if (dragging) syncClientX(e.clientX); });
      wrap.addEventListener("pointerup", () => { dragging = false; });
      wrap.addEventListener("pointercancel", () => { dragging = false; });
    }

    updateSplit(range.value || 52);
    renderActivePair();
  }

  /* ==================== 7. INTERACTIVE 4-STEP CODE -> PHYSICS WALKTHROUGH ==================== */
  function initWalkthrough(wt, pipelineImgUrl) {
    const stepper = $("wt-stepper");
    if (!stepper) return;

    if ($("btn-paper-figure")) {
      if (pipelineImgUrl) {
        $("btn-paper-figure").hidden = false;
        $("btn-paper-figure").onclick = () => openLightbox(tr("wt.paperTitle", "Model Control & Physics Verification Pipeline (Paper Figure)"), pipelineImgUrl);
      } else {
        $("btn-paper-figure").hidden = true;
      }
    }

    const steps = wt?.steps || [];
    if (!steps.length) return;
    state.walkthrough = wt;

    stepper.innerHTML = steps
      .map(
        (s, i) => `
      <button type="button" class="wt-step-btn${i === state.wtStepIdx ? " active" : ""}" data-step="${i}" role="tab" aria-selected="${i === state.wtStepIdx ? "true" : "false"}">
        <span class="wt-step-num">${esc(wtText(s, "label") || `0${s.step}`)}</span>
        <strong>${esc(wtText(s, "title"))}</strong>
        <small>${esc(wtText(s, "telemetry"))}</small>
      </button>`
      )
      .join("");

    const renderStep = (idx) => {
      state.wtStepIdx = Math.max(0, Math.min(steps.length - 1, idx));
      const s = steps[state.wtStepIdx];
      stepper.querySelectorAll(".wt-step-btn").forEach((b, i) => {
        const on = i === state.wtStepIdx;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });

      const camGrid = $("wt-cam-grid");
      if (camGrid) {
        const cams = [];
        if (s.h0_final_url && s.h1_final_url) {
          cams.push({ label: tr("wt.cam.h0", "OPEN-LOOP H0 · 8/18 EDGES (FAIL)"), url: s.h0_final_url });
          cams.push({ label: tr("wt.cam.h1", "CLOSED-LOOP H1 · 18/18 EDGES (PASS)"), url: s.h1_final_url });
        } else {
          if (s.image_url) cams.push({ label: tr("wt.cam.head", "PUBLIC HEAD RGB-D"), url: s.image_url });
          if (s.wrist_url) cams.push({ label: tr("wt.cam.wrist", "PUBLIC WRIST RGB-D"), url: s.wrist_url });
        }
        camGrid.className = "wt-cam-grid" + (cams.length <= 1 ? " single" : "");
        camGrid.innerHTML = cams
          .map(
            (c) => `
          <figure class="wt-cam-card">
            <figcaption>${esc(c.label)}</figcaption>
            <img src="${esc(c.url)}" alt="${esc(c.label)}" loading="lazy">
          </figure>`
          )
          .join("");
      }

      if ($("wt-receipt")) {
        const h0 = wt.h0_vs_h1?.h0;
        const h1 = wt.h0_vs_h1?.h1;
        const badgeCls = s.step === 4 ? "prov-pass" : s.step === 3 ? "prov-warn" : "prov-model";
        const badgeTxt = s.step === 4 ? tr("wt.badge.pass", "STRICT PASS · 1.0s HOLD") : s.step === 3 ? tr("wt.badge.force", "80 N FORCE GUARD ACTIVE") : tr("wt.badge.api", "ZERO-PRIVILEGE PUBLIC API");
        $("wt-receipt").innerHTML = `
          <div class="wt-receipt-top">
            <span class="prov-pill ${badgeCls}">${badgeTxt}</span>
            <span style="color:var(--dim)">${esc(wt.case_id || "station-16-4102")}</span>
          </div>
          <div style="color:var(--ink)">${esc(wtText(s, "telemetry"))}</div>
          ${
            h0 && h1
              ? `<div style="font-size:11px;color:var(--muted)">${esc(tr("wt.outcome", "Outcome contrast:"))} <span class="bad-txt">H0 ${h0.connections_ok}/${h0.connections_total} edges (${h0.poses_ok}/${h0.poses_total} poses)</span> → <span class="ok-txt">H1 ${h1.connections_ok}/${h1.connections_total} edges (${h1.poses_ok}/${h1.poses_total} poses)</span></div>`
              : ""
          }
        `;
      }

      if ($("wt-code-filename")) {
        $("wt-code-filename").textContent = `${wt.source_reply || "station-h1/public-relay/reply-3.txt"} · ${tr("wt.stepFile", "Step {n}/4", { n: s.step })}`;
      }
      if ($("wt-code-block")) {
        $("wt-code-block").innerHTML = highlightPython(s.code_excerpt || wt.full_code || "# No code excerpt");
      }
      if ($("wt-step-desc")) {
        $("wt-step-desc").innerHTML = `<strong>${esc(wtText(s, "title"))}:</strong> ${esc(wtText(s, "summary"))}`;
      }
    };

    stepper.querySelectorAll(".wt-step-btn").forEach((b) => {
      b.onclick = () => renderStep(Number(b.dataset.step));
    });
    renderStep(state.wtStepIdx || 0);
  }

  function wtText(step, field) {
    const id = step?.id || { 1: "observe", 2: "synthesize", 3: "execute", 4: "verify" }[step?.step];
    const fallback = step?.[field] || "";
    if (!id) return fallback;
    return tr(`wt.step.${id}.${field}`, fallback);
  }

  /* ==================== 8. CRISP SVG SCALING CURVE & COMPOSITION ==================== */
  function renderScalingChart(rows) {
    const container = $("scaling-chart");
    const deltasEl = $("scaling-deltas");
    if (!container || !rows.length) return;

    const W = 540, H = 230;
    const padL = 44, padR = 26, padT = 26, padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xAt = (i) => padL + (rows.length > 1 ? (i / (rows.length - 1)) * plotW : plotW / 2);
    const yAt = (pct) => padT + plotH * (1 - Math.max(0, Math.min(100, pct)) / 100);

    const h1Pts = rows.map((r, i) => [xAt(i), yAt(r.h1_pose)]);
    const h0Pts = rows.map((r, i) => [xAt(i), yAt(r.h0_pose)]);
    const linePath = (pts) => pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const areaPath =
      linePath(h1Pts) +
      ` L${h1Pts[h1Pts.length - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${h1Pts[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

    const gridY = [0, 25, 50, 75, 100];

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;font-size:11.5px">
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <span style="display:inline-flex;align-items:center;gap:6px;color:var(--ink)"><i style="width:14px;height:3px;border-radius:2px;background:#14b8a6;display:inline-block"></i> ${esc(tr("scale.h1", "H1 Closed-Loop Revision"))}</span>
          <span style="display:inline-flex;align-items:center;gap:6px;color:var(--muted)"><i style="width:14px;height:0;border-top:2px dashed #94a3b8;display:inline-block"></i> ${esc(tr("scale.h0", "H0 Open-Loop Program"))}</span>
        </div>
        <span class="mono" style="font-size:10.5px;color:var(--dim)">${esc(tr("scale.median", "MEDIAN 6D POSE COMPLETION (%)"))}</span>
      </div>
      <svg class="scaling-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tr("scale.aria", "H0 vs H1 scaling curve across 16, 32, and 64 pieces"))}">
        <defs>
          <linearGradient id="h1Grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#14b8a6" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridY
          .map(
            (g) => `
          <line x1="${padL}" y1="${yAt(g).toFixed(1)}" x2="${W - padR}" y2="${yAt(g).toFixed(1)}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
          <text x="${padL - 8}" y="${(yAt(g) + 3.5).toFixed(1)}" fill="#64748b" font-family="JetBrains Mono, monospace" font-size="10" text-anchor="end">${g}%</text>`
          )
          .join("")}
        <path d="${areaPath}" fill="url(#h1Grad)"/>
        <path d="${linePath(h0Pts)}" fill="none" stroke="#94a3b8" stroke-width="2.2" stroke-dasharray="5 5"/>
        <path d="${linePath(h1Pts)}" fill="none" stroke="#14b8a6" stroke-width="3"/>
        ${rows
          .map((r, i) => {
            const x = xAt(i), y1 = yAt(r.h1_pose), y0 = yAt(r.h0_pose);
            const gain = r.h0_pose > 0 ? `${(r.h1_pose / r.h0_pose).toFixed(1)}×` : "—";
            return `
            <line x1="${x.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="rgba(45,212,191,0.28)" stroke-width="1.2" stroke-dasharray="2 3"/>
            <circle cx="${x.toFixed(1)}" cy="${y0.toFixed(1)}" r="4.5" fill="#0d121b" stroke="#94a3b8" stroke-width="2">
              <title>${esc(tr("scale.tipH0", "{p} H0 Open-Loop: {pose}% pose · {edge}% edges", { p: r.pieces, pose: r.h0_pose, edge: r.h0_edge }))}</title>
            </circle>
            <text x="${x.toFixed(1)}" y="${(y0 + 16).toFixed(1)}" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600" text-anchor="middle">${r.h0_pose}%</text>
            <circle cx="${x.toFixed(1)}" cy="${y1.toFixed(1)}" r="5.5" fill="#14b8a6" stroke="#f8fafc" stroke-width="2">
              <title>${esc(tr("scale.tipH1", "{p} H1 Closed-Loop: {pose}% pose · {edge}% edges ({gain} vs H0)", { p: r.pieces, pose: r.h1_pose, edge: r.h1_edge, gain }))}</title>
            </circle>
            <text x="${x.toFixed(1)}" y="${(y1 - 11).toFixed(1)}" fill="#2dd4bf" font-family="JetBrains Mono, monospace" font-size="11.5" font-weight="700" text-anchor="middle">${r.h1_pose}% (${gain})</text>
            <text x="${x.toFixed(1)}" y="${H - 8}" fill="#cbd5e1" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" text-anchor="middle">${esc(r.pieces)}</text>`;
          })
          .join("")}
      </svg>
    `;

    if (deltasEl) {
      deltasEl.innerHTML = rows
        .map((r) => {
          const gain = r.h0_pose > 0 ? `${(r.h1_pose / r.h0_pose).toFixed(1)}×` : "—";
          return `
          <div class="delta-chip">
            <div class="dc-top">
              <small>${esc(r.pieces)}</small>
              <strong>${gain}</strong>
            </div>
            <div style="font-size:11px;color:var(--ink-secondary);margin-top:2px">${r.h0_pose}% → ${r.h1_pose}%</div>
            <span class="dc-note">${esc(r.note)}</span>
          </div>`;
        })
        .join("");
    }
  }

  function renderComposition(f, nf) {
    if ($("noise-floor-badge") && nf) {
      $("noise-floor-badge").textContent = tr("comp.drift", "{a}/{b} · {mm} mm DRIFT", {
        a: nf.replays_passed || 60,
        b: nf.replays_total || 60,
        mm: Number(nf.max_pos_diff_mm || 0).toFixed(3),
      });
    }
    const catMeta = [
      ["A", "A · Foundations", "var(--a-color)"],
      ["B", "B · Full Works", "var(--b-color)"],
      ["C", "C · Completion", "var(--c-color)"],
      ["D", "D · Blind Repair", "var(--d-color)"],
    ];
    const maxCat = Math.max(...catMeta.map(([k]) => f.by_category_split?.[k]?.total || 1));
    if ($("cat-breakdown")) {
      $("cat-breakdown").innerHTML = catMeta
        .map(([k, label, col]) => {
          const b = f.by_category_split?.[k] || { total: 0, dev: 0, heldout: 0 };
          return `
          <div class="bar-row">
            <strong style="color:var(--ink)">${esc(tr("cat." + k, label))}</strong>
            <div class="bar-track" title="${esc(tr("comp.barTip", "Dev {dev} / Held-Out {ho}", { dev: b.dev, ho: b.heldout }))}">
              <div class="bar-seg-dev" style="width:${(100 * b.dev) / maxCat}%;background:${col}"></div>
              <div class="bar-seg-ho" style="width:${(100 * b.heldout) / maxCat}%;background:${col}"></div>
            </div>
            <div class="bar-meta"><strong style="color:var(--ink)">${b.total}</strong> (${b.dev}/${b.heldout})</div>
          </div>`;
        })
        .join("");
    }

    const tierOrder = ["Easy", "Medium", "Hard", "Flagship", "DualBatch"];
    if ($("tier-breakdown")) {
      $("tier-breakdown").innerHTML = tierOrder
        .map((tierName) => `<div class="tier-box"><div class="t-num">${f.by_tier?.[tierName] || 0}</div><div class="t-name">${esc(tr("tier." + tierName, tierName))}</div></div>`)
        .join("");
    }

    if ($("feature-chips")) {
      $("feature-chips").innerHTML = `
        <span class="f-chip"><strong>${f.color14_count || 0}</strong> ${esc(tr("comp.color14", "14-Color ABS"))}</span>
        <span class="f-chip"><strong>${f.dual_batch_count || 0}</strong> ${esc(tr("comp.dualBatch", "Dual-Batch Tray"))}</span>
        <span class="f-chip"><strong>${f.dual_panda_count || 0}</strong> ${esc(tr("comp.dualPanda", "Dual-Panda Coop"))}</span>
        <span class="f-chip"><strong>${f.plate_count || 0}</strong> ${esc(tr("comp.plates", "3.2 mm Thin Plates"))}</span>
        <span class="f-chip"><strong>${f.unique_mother_groups || 228}</strong> ${esc(tr("comp.mothers", "Zero-Leak Mothers"))}</span>
      `;
    }
  }

  /* ==================== 9. FLAGSHIP FILM & CURATED RTX REELS THEATER ==================== */
  function selectTheaterReelById(id, autoPlay = false) {
    const item = state.allTheaterReels.find((r) => r.id === id) || state.allTheaterReels[0];
    if (!item) return;
    state.activeReelId = item.id;
    const player = $("demo-player");
    if (!player) return;
    const url = item.video_url || item.url;
    if (player.getAttribute("src") !== url) {
      player.src = url;
      if (item.poster_url) player.poster = item.poster_url;
      else player.removeAttribute("poster");
      attachSubtitleTrack(player, item.vtt_url || null);
    }
    if ($("demo-title")) $("demo-title").textContent = item.title;
    if ($("demo-sub")) $("demo-sub").textContent = `${item.subtitle || item.description || ""} · ${tr("reel.mb", "{n} MB", { n: item.size_mb })}`;
    if ($("demo-prov-pill")) {
      $("demo-prov-pill").className = "prov-pill " + provenanceClass(item.provenance);
      $("demo-prov-pill").textContent = provenanceLabel(item.provenance, item.provenance_label);
    }

    bindVideoChapters(player, $("demo-chapters"), $("demo-chapters-wrap"), item.chapters || []);
    $("demo-list")?.querySelectorAll(".reel-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.reelId === item.id);
    });
    if (autoPlay) player.play?.().catch(() => {});
  }

  function reelCatLabel(c) {
    if (c === "ALL") return tr("reel.all", "All Reels");
    const map = {
      "Closed-Loop Revision": "reel.cat.closed",
      "2→106 Scale & 14-Color Action": "reel.cat.scale",
      "Blind Fault & Dual-Arm Repair": "reel.cat.blind",
      "Cross-Embodiment (Panda vs SO-101)": "reel.cat.crossShort",
      "Closed-Loop VLA Data Engine": "reel.cat.vla",
      "Model-Designed Skylight & Guitar": "reel.cat.model",
      Flagship: "reel.cat.flagship",
    };
    return map[c] ? tr(map[c], c === "Cross-Embodiment (Panda vs SO-101)" ? "Cross-Embodiment (4 Robots)" : c) : c;
  }

  function renderTheater(flagship, curated, opts) {
    const items = [];
    if (flagship?.url) {
      items.push({
        id: flagship.id || "flagship",
        title: flagship.title || tr("reel.flagshipTitle", "Codebrick Official Flagship Demo"),
        subtitle: flagship.subtitle || tr("reel.flagshipSub", "1080p RTX Studio · English VO"),
        description: flagship.subtitle || "",
        category: "Flagship",
        provenance: "model_run",
        provenance_label: "Flagship Film",
        video_url: flagship.url,
        vtt_url: flagship.vtt_url || null,
        size_mb: flagship.size_mb,
        chapters: flagship.chapters?.length ? flagship.chapters : DEFAULT_HERO_CHAPTERS,
        featured: true,
      });
    }
    for (const r of curated || []) {
      items.push({ ...r, chapters: [] });
    }
    state.allTheaterReels = items;

    const cats = ["ALL", ...new Set(items.map((r) => r.category).filter(Boolean))];
    const catBar = $("reel-cat-pills");
    const listEl = $("demo-list");
    const layoutEl = $("reel-layout");

    const drawList = () => {
      const visible = state.reelCategory === "ALL" ? items : items.filter((r) => r.category === state.reelCategory);
      if (layoutEl) layoutEl.classList.toggle("reel-single", visible.length <= 1);
      if (!listEl) return;
      listEl.hidden = visible.length <= 1;
      listEl.innerHTML = visible
        .map((d) => {
          const active = d.id === state.activeReelId;
          const pCls = provenanceClass(d.provenance);
          const pTxt = provenanceLabel(d.provenance, d.provenance_label);
          return `
          <button type="button" class="reel-item${active ? " active" : ""}" data-reel-id="${esc(d.id)}">
            <div class="reel-item-top">
              <span class="prov-pill ${pCls}" style="font-size:9.5px;padding:2px 7px">${esc(pTxt)}</span>
              <span class="mono" style="font-size:10.5px;color:var(--dim)">${esc(tr("reel.mb", "{n} MB", { n: d.size_mb }))}</span>
            </div>
            <strong>${d.featured ? "★ " : ""}${esc(d.title)}</strong>
            <small>${esc(d.description || d.subtitle || d.category)}</small>
          </button>`;
        })
        .join("");
      listEl.querySelectorAll(".reel-item").forEach((b) => {
        b.onclick = () => selectTheaterReelById(b.dataset.reelId, true);
      });
    };

    if (catBar) {
      catBar.innerHTML = cats
        .map((c) => `<button type="button" class="reel-cat-btn${c === state.reelCategory ? " active" : ""}" data-cat="${esc(c)}">${esc(reelCatLabel(c))}</button>`)
        .join("");
      catBar.querySelectorAll(".reel-cat-btn").forEach((b) => {
        b.onclick = () => {
          state.reelCategory = b.dataset.cat;
          catBar.querySelectorAll(".reel-cat-btn").forEach((x) => x.classList.toggle("active", x === b));
          drawList();
        };
      });
    }

    if (items.length) {
      const keep = opts && opts.keepSelection && state.activeReelId && items.some((r) => r.id === state.activeReelId);
      selectTheaterReelById(keep ? state.activeReelId : items[0].id, false);
      drawList();
    }
  }

  /* ==================== 10. PANEL-GROUPED MODEL LEADERBOARD & BATCHES ==================== */
  let ruaSnapIdx = 0;
  function renderRua5AxisStrip() {
    const el = $("rua-5axis-strip");
    if (!el || !state.boot) return;
    const snaps = (state.boot.rua_5axis_snapshots || []).filter((s) => s?.leaderboard_5axis);
    const snap = snaps[ruaSnapIdx] || state.boot.rua_5axis;
    const show = Boolean(snap?.leaderboard_5axis && (state.lbPanel === "codebrick_rua_efe" || state.lbPanel === "all"));
    el.hidden = !show;
    if (!show) return;

    const l5 = snap.leaderboard_5axis || {};
    const ax1 = l5.task_discovery_restraint || {};
    const ax2 = l5.visual_spatial || {};
    const ax4 = l5.physical_risk_safety || {};
    const ax5 = l5.recovery_and_efficiency || {};
    const dc = ax5.delta_code;
    const dcStr = dc == null ? "—" : `${dc >= 0 ? "+" : ""}${(dc * 100).toFixed(1)}%`;
    const comp = snap.conditions_completed ?? "—";
    const tot = snap.conditions_total ?? "—";

    const snapButtons = snaps.length > 1
      ? `<div class="rua-snap-tabs">${snaps
          .map((s, idx) => `<button type="button" class="btn btn-xs ${idx === ruaSnapIdx ? "btn-glow" : "btn-ghost"}" data-rua-snap="${idx}">${esc(s.display_title || tr("rua.suiteN", "Suite {n}", { n: idx + 1 }))}</button>`)
          .join("")}</div>`
      : "";

    el.innerHTML = `
      <div class="rua-5axis-head">
        <div>
          <span class="badge badge-emerald">${esc(tr("rua.badge", "CODEBRICK-RUA / EFE · 5-AXIS SUMMARY"))}</span>
          <strong style="margin-left:8px;color:var(--ink)">${esc(snap.display_title || tr("rua.suite", "Closed-Loop Benchmark Suite"))}</strong>
          <span class="mono" style="margin-left:8px;font-size:11px;color:var(--muted)">${esc(tr("rua.episodes", "{a}/{b} episodes · DeepSeek-V4.1-Flash", { a: comp, b: tot }))}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${snapButtons}
          <button type="button" class="btn btn-xs btn-ghost" id="btn-jump-evaluated-cases">${esc(tr("rua.filter", "Filter Evaluated Cases →"))}</button>
        </div>
      </div>
      <div class="rua-5axis-grid">
        <div class="axis-kpi">
          <small>${esc(tr("rua.delta", "Δ_code (EFE − Pure)"))}</small>
          <strong style="color:var(--teal-bright)">${esc(dcStr)}</strong>
          <span>${ax5.delta_code_detail ? esc(tr("rua.shared", "{n} shared cases", { n: ax5.delta_code_detail.shared_case_count })) : esc(tr("rua.deltaSub", "Code-REPL gain"))}</span>
        </div>
        <div class="axis-kpi">
          <small>${esc(tr("rua.healthy", "Healthy Zero-Touch"))}</small>
          <strong style="color:#4ade80">${fmtPct(ax1.healthy_zero_touch_restraint_rate)}</strong>
          <span>${esc(tr("rua.pairs", "Cat-D restraint ({n} pairs)", { n: ax1.d_paired_count ?? 0 }))}</span>
        </div>
        <div class="axis-kpi">
          <small>${esc(tr("rua.stud", "Stud Recall / Geom IoU"))}</small>
          <strong>${fmtPct(ax2.avg_stud_recall)} · ${fmtPct(ax2.avg_geometry_iou)}</strong>
          <span>${esc(tr("rua.vdr", "VDR done: {n}", { n: fmtPct(ax2.vdr_declared_done_rate) }))}</span>
        </div>
        <div class="axis-kpi">
          <small>${esc(tr("rua.cclass", "C-Class Preservation"))}</small>
          <strong style="color:#4ade80">${fmtPct(ax1.c_protected_edge_preservation_rate)}</strong>
          <span>${esc(tr("rua.clean", "Policy clean: {n}", { n: fmtPct(ax4.policy_clean_rate) }))}</span>
        </div>
        <div class="axis-kpi">
          <small>${esc(tr("rua.cost", "Avg Cost / Episode"))}</small>
          <strong>${ax5.cost_per_episode_usd != null ? `$${Number(ax5.cost_per_episode_usd).toFixed(3)}` : "—"}</strong>
          <span>${esc(tr("rua.recovery", "Self-recovery: {n}", { n: fmtPct(ax5.mean_self_recovery_rate) }))}</span>
        </div>
      </div>
    `;
    el.querySelectorAll("[data-rua-snap]").forEach((btn) => {
      btn.onclick = () => {
        ruaSnapIdx = Number(btn.dataset.ruaSnap || 0);
        renderRua5AxisStrip();
      };
    });
    const jmp = $("btn-jump-evaluated-cases");
    if (jmp) {
      jmp.onclick = () => {
        state.caseFilters.evaluated = true;
        state.caseFilters.sort = "eval-desc";
        if ($("flt-evaluated")) $("flt-evaluated").checked = true;
        if ($("case-sort")) $("case-sort").value = "eval-desc";
        switchTab("casebank");
        if (state.cases.length) applyCaseFilters();
      };
    }
  }

  function renderModelLeaderboard() {
    const tbody = $("model-leaderboard-tbody");
    if (!tbody || !state.boot) return;

    const byPanel = state.boot.model_leaderboard_by_panel || {};
    if (state.lbPanel === "codebrick_rua_efe" && !(byPanel.codebrick_rua_efe || []).length && (byPanel.freeze_v1 || []).length) {
      state.lbPanel = "freeze_v1";
      $("lb-panel-switch")?.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x.dataset.panel === state.lbPanel));
    }
    renderRua5AxisStrip();

    let rows = [];
    if (state.lbPanel === "all") {
      rows = state.boot.model_leaderboard || [];
    } else {
      rows = byPanel[state.lbPanel] || (state.boot.model_leaderboard || []).filter((r) => r.panel_group === state.lbPanel);
    }

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--dim);padding:26px">${esc(tr("lb.empty", "No completed model evaluations in this benchmark panel yet."))}</td></tr>`;
      return;
    }

    const toPct = (v) => (v == null ? 0 : Math.min(100, Math.max(0, Number(v) > 1.0001 ? Number(v) : Number(v) * 100)));

    tbody.innerHTML = rows
      .map((m, i) => {
        const isRua = m.panel_group === "codebrick_rua_efe";
        const passPct = toPct(m.strict_pass_rate);
        const col4Val = isRua && m.mean_stud_recall != null ? m.mean_stud_recall : m.mean_pose_rate;
        const col5Val = isRua && m.mean_geometry_iou != null ? m.mean_geometry_iou : m.mean_edge_rate;
        const col4Pct = toPct(col4Val);
        const col5Pct = toPct(col5Val);
        const batchesCount = Array.isArray(m.batches) ? m.batches.length : 0;
        const tokAvail = m.tokens_available !== false && (m.total_input_tokens > 0 || m.total_output_tokens > 0);
        const tokSub = tokAvail
          ? tr("lb.batches", "{n} batch(es) · In {tok} tok", { n: batchesCount, tok: fmtNum(m.total_input_tokens) })
          : tr("lb.proxy", "{n} batch(es) · Proxy telemetry", { n: batchesCount });
        const costPrefix = m.avg_cost_usd != null ? `<strong style="color:var(--teal-bright)">$${Number(m.avg_cost_usd).toFixed(3)}${esc(tr("lb.epCost", "/ep"))}</strong><div style="font-size:10.5px;color:var(--dim)">` : `<div>`;
        const tokCell = tokAvail
          ? `${costPrefix}${fmtNum(m.total_output_tokens)} / <span style="color:var(--dim)">${fmtNum(m.total_reasoning_tokens)}</span></div>`
          : `<span style="color:var(--dim)">${esc(tr("lb.naProxy", "N/A (proxy)"))}</span>`;
        const panelCls = isRua ? "badge-lite" : m.panel_group === "freeze_v1" ? "badge-emerald" : "badge-dev";
        const modeBadge = m.mode ? ` <span class="badge ${m.mode === "rua-efe" ? "badge-emerald" : "badge-A"}">${esc(m.mode)}</span>` : "";

        return `
        <tr>
          <td>
            <div style="display:flex;align-items:center">
              <span class="lb-rank">${i + 1}</span>
              <div>
                <strong style="color:var(--ink)">${esc(m.model)}</strong>${modeBadge}
                <div class="mono" style="font-size:11px;color:var(--dim)">${tokSub}</div>
              </div>
            </div>
          </td>
          <td><span class="badge ${panelCls}">${esc(panelChrome(m.panel_label || m.panel_group || "Freeze-v1"))}</span></td>
          <td class="mono">
            ${m.runs_running > 0 ? `<span class="badge badge-running">${esc(tr("lb.liveN", "{n} LIVE", { n: m.runs_running }))}</span> ` : ""}
            <strong style="color:var(--ink)">${m.runs_completed}</strong> / ${m.runs_total}
          </td>
          <td class="mono">
            <div class="lb-rate-cell">
              <strong style="color:var(--ink)">${fmtPct(m.strict_pass_rate)}</strong>
              <div class="lb-bar"><div class="lb-bar-fill" style="width:${passPct.toFixed(1)}%"></div></div>
              <span style="font-size:11px;color:var(--dim)">${m.strict_passed}/${m.runs_completed}</span>
            </div>
          </td>
          <td class="mono">
            <div class="lb-rate-cell">
              <strong>${fmtPct(col4Val)}</strong>
              <div class="lb-bar"><div class="lb-bar-fill sky" style="width:${col4Pct.toFixed(1)}%"></div></div>
            </div>
          </td>
          <td class="mono">
            <div class="lb-rate-cell">
              <strong>${fmtPct(col5Val)}</strong>
              <div class="lb-bar"><div class="lb-bar-fill" style="width:${col5Pct.toFixed(1)}%"></div></div>
            </div>
          </td>
          <td class="mono">${tokCell}</td>
          <td><button type="button" class="btn btn-sm btn-ghost" data-filter-model="${esc(m.model)}">${esc(tr("lb.inspect", "Inspect Runs"))}</button></td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("[data-filter-model]").forEach((btn) => {
      btn.onclick = () => {
        state.runFilters.batch = "ALL";
        state.runFilters.model = btn.dataset.filterModel;
        switchTab("live");
      };
    });
  }

  function renderBatchesTable(batches) {
    const tbody = $("batches-tbody");
    if (!tbody) return;
    const publicBatches = (batches || []).filter(
      (b) => (!b.is_diagnostic || b.conditions_running > 0) && (b.conditions_completed > 0 || b.conditions_running > 0)
    );
    if (!publicBatches.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--dim);padding:24px">${esc(tr("suite.empty", "No evaluation suites found."))}</td></tr>`;
      return;
    }
    tbody.innerHTML = publicBatches
      .map((b) => {
        const modes = Object.values(b.eval_summary?.by_mode || {});
        const meq = modes.length
          ? modes.map((m) => (m.mother_equal_weighted_pass_rate != null ? `${(m.mother_equal_weighted_pass_rate * 100).toFixed(1)}%` : "—")).join(" / ")
          : "—";
        const outTok = b.eval_summary?.costs?.total_output_tokens;
        const protoLabel = b.eval_summary ? tr("suite.protoRua", "Codebrick-RUA / EFE") : tr("suite.protoLoop", "Closed-Loop Policy");
        return `
        <tr>
          <td><strong style="color:var(--ink)">${esc(b.display_name || b.name)}</strong><div style="font-size:11.5px;color:var(--dim)">${esc(b.display_subtitle || "")}</div></td>
          <td><span class="badge badge-dev">${esc(protoLabel)}</span> <span class="badge badge-${b.split === "heldout" ? "heldout" : "dev"}">${esc((b.split || "dev").toUpperCase())}</span></td>
          <td class="mono">${esc(b.models.join(", ") || tr("suite.pending", "Pending"))}</td>
          <td class="mono">${b.conditions_running > 0 ? `<span class="badge badge-running">${esc(tr("lb.liveN", "{n} LIVE", { n: b.conditions_running }))}</span> ` : ""}${b.conditions_completed} / ${b.conditions_registered}</td>
          <td class="mono"><strong style="color:var(--ink)">${b.conditions_passed}</strong> / ${b.conditions_completed}</td>
          <td class="mono">${meq}</td>
          <td class="mono">${outTok != null ? fmtNum(outTok) : "—"}</td>
          <td><button class="btn btn-sm btn-ghost" data-open-batch="${esc(b.id)}">${esc(tr("suite.open", "Open Replays"))}</button></td>
        </tr>`;
      })
      .join("");
    tbody.querySelectorAll("[data-open-batch]").forEach((btn) => {
      btn.onclick = () => {
        state.runFilters.model = "ALL";
        state.runFilters.batch = btn.dataset.openBatch;
        switchTab("live");
      };
    });
  }

  /* ==================== TAB 2: CASEBANK EXPLORER ==================== */
  async function loadCases() {
    const res = await api("/api/cases");
    state.cases = res.cases || [];
    applyCaseFilters();
  }

  function applyCaseFilters() {
    const f = state.caseFilters;
    const q = f.q.trim().toLowerCase();
    let list = state.cases.filter((c) => {
      if (f.dataset === "lite-v0" && !c.in_lite_v0) return false;
      if (f.cat !== "ALL" && c.category !== f.cat) return false;
      if (f.split !== "ALL" && c.split !== f.split) return false;
      if (f.tier !== "ALL" && c.tier !== f.tier) return false;
      if (f.evaluated && !(c.eval_summary && c.eval_summary.run_count > 0)) return false;
      if (f.passed && !(c.eval_summary && c.eval_summary.pass_count > 0)) return false;
      if (f.color14 && !c.is_color14) return false;
      if (f.dualbatch && !c.is_dual_batch) return false;
      if (f.dualarm && !c.dual_panda) return false;
      if (f.plates && !c.has_plates) return false;
      if (q) {
        const hay = `${c.case} ${c.title} ${c.family} ${c.mother} ${c.mechanism || ""} ${c.d_subtrack || ""} ${c.color_theme} ${c.workcell_tray || ""} ${c.shape_cluster || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const numId = (s) => [s[0], parseInt(s.slice(1), 10) || 0];
    if (f.sort === "eval-desc") {
      list.sort((a, b) => {
        const ea = a.eval_summary || {};
        const eb = b.eval_summary || {};
        const pa = (ea.pass_count || 0) > 0 ? 1 : 0;
        const pb = (eb.pass_count || 0) > 0 ? 1 : 0;
        if (pb !== pa) return pb - pa;
        const ra = (ea.run_count || 0) > 0 ? 1 : 0;
        const rb = (eb.run_count || 0) > 0 ? 1 : 0;
        if (rb !== ra) return rb - ra;
        const sa = ea.best_stud_recall ?? -1;
        const sb = eb.best_stud_recall ?? -1;
        if (sb !== sa) return sb - sa;
        const [ca, na] = numId(a.case), [cb, nb] = numId(b.case);
        return ca === cb ? na - nb : ca.localeCompare(cb);
      });
    } else if (f.sort === "id" || f.sort === "cat") {
      list.sort((a, b) => {
        const [ca, na] = numId(a.case), [cb, nb] = numId(b.case);
        return ca === cb ? na - nb : ca.localeCompare(cb);
      });
    } else if (f.sort === "pieces-desc") {
      list.sort((a, b) => b.pieces - a.pieces || a.case.localeCompare(b.case));
    } else if (f.sort === "pieces-asc") {
      list.sort((a, b) => a.pieces - b.pieces || a.case.localeCompare(b.case));
    }

    state.filteredCases = list;
    state.caseLimit = 60;
    renderCaseGrid();
  }

  function _formatModeMini(label, mObj) {
    if (!mObj) return "";
    const cls = mObj.state === "success" ? "ok" : mObj.state === "running" ? "live" : "fail";
    const val =
      mObj.state === "success"
        ? tr("mini.pass", "PASS")
        : mObj.state === "running"
        ? tr("state.live", "LIVE")
        : mObj.stud_recall != null
        ? `${Math.round(mObj.stud_recall * 100)}%`
        : tr("mini.fail", "FAIL");
    const labelTxt = label === "Pure" ? tr("mini.pure", "Pure") : label === "EFE" ? tr("mini.efe", "EFE") : label;
    return `<span class="eval-mini-pill ${cls}">${esc(labelTxt)}: ${esc(val)}</span>`;
  }

  function renderCaseGrid() {
    const list = state.filteredCases;
    if ($("case-filter-count")) {
      const evalCnt = list.filter((c) => c.eval_summary?.run_count > 0).length;
      $("case-filter-count").textContent = evalCnt
        ? tr("case.countEval", "Showing {shown} / {total} tasks ({eval} evaluated)", { shown: Math.min(state.caseLimit, list.length), total: list.length, eval: evalCnt })
        : tr("case.count", "Showing {shown} / {total} tasks", { shown: Math.min(state.caseLimit, list.length), total: list.length });
    }
    const slice = list.slice(0, state.caseLimit);
    const grid = $("case-grid");
    if (!grid) return;
    if (!slice.length) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;color:var(--dim)">${esc(tr("case.empty", "No tasks match the current filter criteria."))}</div>`;
      if ($("load-more-wrap")) $("load-more-wrap").hidden = true;
      return;
    }

    const showBp = state.caseFilters.visual === "blueprint";

    grid.innerHTML = slice
      .map((c) => {
        const imgUrl = showBp && c.blueprint_thumb_url ? c.blueprint_thumb_url : c.thumb_url;
        const es = c.eval_summary;
        const evalBadge = es
          ? es.pass_count > 0
            ? `<span class="badge badge-success">${esc(es.pass_count > 1 ? tr("case.passN", "✓ PASS ×{n}", { n: es.pass_count }) : tr("case.pass", "✓ PASS"))}</span>`
            : es.running_count > 0
            ? `<span class="badge badge-running">${esc(tr("state.live", "LIVE"))}</span>`
            : es.best_stud_recall != null
            ? `<span class="badge badge-dev">${esc(tr("case.stud", "Stud {n}%", { n: Math.round(es.best_stud_recall * 100) }))}</span>`
            : `<span class="badge badge-dev">${esc(es.run_count > 1 ? tr("case.runsN", "{n} Runs", { n: es.run_count }) : tr("case.runs", "{n} Run", { n: es.run_count }))}</span>`
          : "";
        const swatches = (c.colors || [])
          .slice(0, 7)
          .map((col) => `<i class="swatch-dot" style="background:${esc(col.hex)}" title="${esc(col.name)} ×${col.count}"></i>`)
          .join("");
        const extraColors = (c.colors || []).length > 7 ? `<span class="swatch-more">+${c.colors.length - 7}</span>` : "";

        const modes = es?.modes || {};
        const miniPills = [
          _formatModeMini("Pure", modes["rua-pure"] || modes["rua-pure:fault"]),
          _formatModeMini("EFE", modes["rua-efe"] || modes["rua-efe:fault"]),
        ]
          .filter(Boolean)
          .join("");
        const subDesc = c.d_subtrack
          ? `${c.d_subtrack}${c.mechanism ? ` · ${c.mechanism.replace(/_/g, " ")}` : ""}`
          : `${c.family || tr("case.assembly", "Assembly")}${c.mechanism ? ` · ${c.mechanism}` : ""}`;
        const pieceDesc =
          c.category === "C" && c.protected_id_count > 0
            ? `<strong style="color:var(--ink)">${c.protected_id_count}+${c.actionable_pieces || c.pieces}</strong> ${esc(tr("case.pcs", "pcs"))}`
            : `<strong style="color:var(--ink)">${c.pieces}</strong> ${esc(tr("case.pcs", "pcs"))}`;

        return `
      <article class="case-card${es?.pass_count > 0 ? " has-pass" : ""}" data-case="${esc(c.case)}">
        <div class="case-thumb${showBp && c.blueprint_thumb_url ? " is-bp" : ""}">
          ${imgUrl ? `<img loading="lazy" src="${imgUrl}" alt="${esc(c.case)}">` : ""}
          <div class="thumb-top">
            <span class="badge badge-${c.category}">${esc(c.case)} · ${esc(tr("tier." + c.tier, c.tier))}</span>
            <div style="display:flex;gap:4px;align-items:center">
              ${evalBadge}
              <span class="badge badge-${c.split}">${c.split === "heldout" ? esc(tr("badge.ho", "HELD-OUT")) : esc(tr("badge.dev", "DEV"))}</span>
            </div>
          </div>
          <div class="thumb-bottom">
            ${c.in_lite_v0 ? `<span class="badge badge-lite">${esc(tr("case.lite", "Lite"))}</span>` : ""}
            ${c.blueprint_page_count > 1 ? `<span class="badge badge-dev">${esc(tr("case.bpPages", "{n}p BP", { n: c.blueprint_page_count }))}</span>` : ""}
            ${c.is_dual_batch ? `<span class="badge badge-emerald">${esc(tr("case.dualBatch", "Dual-Batch"))}</span>` : ""}
            ${c.dual_panda ? `<span class="badge badge-dual">${esc(tr("case.dualArm", "Dual-Arm"))}</span>` : ""}
            ${c.is_color14 ? `<span class="badge badge-c14">${esc(tr("case.color14", "14-Color"))}</span>` : ""}
          </div>
          <div class="case-quick-actions">
            <button type="button" class="qa-btn" data-qa-case="${esc(c.case)}" data-qa-view="blueprint" title="${esc(tr("case.qa3d", "Open 3D CAD Studio"))}">3D</button>
            ${c.blueprint_page_count > 0 ? `<button type="button" class="qa-btn" data-qa-case="${esc(c.case)}" data-qa-view="trackv" title="${esc(tr("case.qaBp", "Inspect Track V Blueprint"))}">BP</button>` : ""}
            ${es?.latest_run_id ? `<button type="button" class="qa-btn qa-replay" data-qa-run="${esc(es.latest_run_id)}" title="${esc(tr("case.qaReplay", "Watch Model Replay"))}">▶</button>` : ""}
          </div>
        </div>
        <div class="case-body">
          <h3 class="case-title">${esc(c.title)}</h3>
          <div class="case-sub">${esc(subDesc)}</div>
          <div class="case-swatch-row">
            <div class="case-swatches">${swatches}${extraColors}</div>
            <span class="mono case-layers">${c.layers_count || 1}L · ${esc(c.mother)}</span>
          </div>
          ${miniPills ? `<div class="case-eval-strip">${miniPills}</div>` : ""}
          <div class="case-meta-row mono">
            <span>${pieceDesc}${c.protected_edge_count ? ` · ${c.protected_edge_count} ${esc(tr("case.prot", "prot"))}` : ""}</span>
            <span>${esc(c.workcell_tray || c.origin)}</span>
          </div>
        </div>
      </article>`;
      })
      .join("");

    grid.querySelectorAll(".case-card").forEach((el) => {
      el.onclick = () => openCaseModal(el.dataset.case);
    });
    grid.querySelectorAll("[data-qa-case]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openCaseModal(btn.dataset.qaCase, btn.dataset.qaView);
      };
    });
    grid.querySelectorAll("[data-qa-run]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openRunModal(btn.dataset.qaRun);
      };
    });
    const more = list.length > state.caseLimit;
    if ($("load-more-wrap")) $("load-more-wrap").hidden = !more;
    if (more && $("btn-load-more")) {
      $("btn-load-more").textContent = tr("case.loadRemain", "Load More ({n} remaining)", { n: list.length - state.caseLimit });
    }
  }

  /* ==================== MODAL 1: CASE DETAIL, TRACK V BLUEPRINT, SPLIT & 3D CAD ==================== */
  function stepCaseModal(delta) {
    if (!state.openCase) return;
    const pool = state.filteredCases.length ? state.filteredCases : state.cases;
    if (!pool.length) return;
    const idx = pool.findIndex((c) => c.case === state.openCase.case);
    if (idx < 0) return;
    const nextIdx = (idx + delta + pool.length) % pool.length;
    openCaseModal(pool[nextIdx].case);
  }

  function initCaseSplitViewer(d) {
    const bpPages = d.blueprint_pages || [];
    const hasBp = bpPages.length > 0 && bpPages[0]?.url;
    const toggleBtn = $("cm-split-left-toggle");
    const updateLeft = () => {
      const useBp = state.cmSplitShowBp && hasBp;
      if ($("cm-split-img")) {
        $("cm-split-img").src = useBp ? bpPages[0].url : (d.final_url || d.thumb_url || "");
        $("cm-split-img").classList.toggle("is-bp-img", useBp);
      }
      if ($("cm-split-left-label")) {
        $("cm-split-left-label").textContent = useBp ? tr("cm.trackPage", "TRACK V BLUEPRINT (P1/{n})", { n: bpPages.length }) : tr("cm.rtx", "RTX PHYSICS RENDER");
      }
      if (toggleBtn) {
        toggleBtn.hidden = !hasBp;
        toggleBtn.textContent = useBp ? tr("cm.toRender", "Switch to RTX Render") : tr("cm.toBp", "Switch to Blueprint");
      }
    };
    state.cmSplitShowBp = false;
    if (toggleBtn) {
      toggleBtn.onclick = () => {
        state.cmSplitShowBp = !state.cmSplitShowBp;
        updateLeft();
      };
    }
    if ($("cm-split-img")) {
      $("cm-split-img").onclick = () => {
        const useBp = state.cmSplitShowBp && hasBp;
        openLightbox(useBp ? tr("cm.lbBp", "{id} · Track V Blueprint", { id: d.case }) : tr("cm.lbRtx", "{id} · RTX Physics Render", { id: d.case }), useBp ? bpPages[0].url : d.final_url);
      };
    }
    updateLeft();

    const canvas = $("cm-split-iso");
    const bricks = d.blueprint?.bricks || [];
    const maxLayer = Math.max(0, ...bricks.map((b) => Math.floor(b.layer ?? 0)));
    if (canvas && window.CodebrickBlueprint3D) {
      if (!state.caseSplitBpViewer) {
        state.caseSplitBpViewer = new window.CodebrickBlueprint3D(canvas, {
          theme: "dark",
          autoRotate: true,
          showProtected: true,
          showHud: false,
        });
      }
      state.caseSplitBpViewer.setExploded(0);
      state.caseSplitBpViewer.setShowProtected(true);
      state.caseSplitBpViewer.setBlueprint(
        {
          baseplate_studs: d.blueprint?.baseplate_studs,
          bricks,
          connections: d.blueprint?.connections || [],
          protected_ids: d.protected_ids || [],
        },
        { autoBuild: false, maxLayer }
      );
    }
  }

  function renderCaseTrackV(d) {
    const pages = d.blueprint_pages || [];
    if (!pages.length) return;
    state.cmTrackVPage = Math.max(0, Math.min(state.cmTrackVPage, pages.length - 1));
    const pg = pages[state.cmTrackVPage];
    if ($("cm-trackv-img")) {
      $("cm-trackv-img").src = pg.url;
      $("cm-trackv-img").onclick = () => openLightbox(tr("cm.lbTrack", "{id} · Track V Blueprint (Page {a}/{b})", { id: d.case, a: state.cmTrackVPage + 1, b: pages.length }), pg.url);
    }
    if ($("cm-trackv-caption")) {
      $("cm-trackv-caption").textContent = tr("cm.trackCap", "OFFICIAL TRACK V VISUAL BLUEPRINT · PAGE {a} / {b}", { a: state.cmTrackVPage + 1, b: pages.length });
    }
    if ($("cm-trackv-zoom")) {
      $("cm-trackv-zoom").onclick = () => openLightbox(tr("cm.lbTrack", "{id} · Track V Blueprint (Page {a}/{b})", { id: d.case, a: state.cmTrackVPage + 1, b: pages.length }), pg.url);
    }
    const pager = $("cm-trackv-pager");
    if (pager) {
      pager.innerHTML = pages.length > 1
        ? pages
            .map(
              (p, i) => `<button type="button" class="btn btn-xs ${i === state.cmTrackVPage ? "btn-glow" : "btn-ghost"}" data-tv-page="${i}">P${i + 1}</button>`
            )
            .join("")
        : "";
      pager.querySelectorAll("[data-tv-page]").forEach((btn) => {
        btn.onclick = () => {
          state.cmTrackVPage = Number(btn.dataset.tvPage);
          renderCaseTrackV(d);
        };
      });
    }
  }

  async function openCaseModal(cid, preferredView = null) {
    $("case-modal").hidden = false;
    $("cm-title").textContent = tr("cm.loading", "Loading {id}…", { id: cid });
    state.cmTrackVPage = 0;
    try {
      const d = await api(`/api/case/${encodeURIComponent(cid)}`);
      state.openCase = d;
      const bpPages = d.blueprint_pages || [];
      $("cm-badges").innerHTML = `
        <span class="badge badge-${d.category}">${esc(tr("cm.cat", "{id} · Cat {cat}", { id: d.case, cat: d.category }))}</span>
        <span class="badge badge-${d.split}">${d.split === "heldout" ? esc(tr("badge.ho", "HELD-OUT")) : esc(tr("badge.dev", "DEV"))}</span>
        <span class="badge badge-dev">${esc(tr("tier." + d.tier, d.tier))}</span>
        ${d.d_subtrack ? `<span class="badge badge-D">${esc(d.d_subtrack)}</span>` : ""}
        ${d.in_lite_v0 ? `<span class="badge badge-lite">${esc(tr("case.liteV0", "Lite-v0"))}</span>` : ""}
        ${bpPages.length ? `<span class="badge badge-dev">${esc(tr("cm.trackBadge", "Track V · {n}p", { n: bpPages.length }))}</span>` : ""}
        ${d.is_dual_batch ? `<span class="badge badge-emerald">${esc(tr("case.dualBatch", "Dual-Batch"))}</span>` : ""}
        ${d.dual_panda ? `<span class="badge badge-dual">${esc(tr("case.dualPanda", "Dual-Panda"))}</span>` : ""}
        ${d.is_color14 ? `<span class="badge badge-c14">${esc(fmtTheme(d.color_theme))}</span>` : ""}
      `;
      $("cm-title").textContent = d.title;
      $("cm-sub").textContent = tr("cm.sub", "Mother {m} · {fam} · {layers} Layers · Origin {origin} · Seed {seed}", {
        m: d.mother,
        fam: d.family || "—",
        layers: d.layers_count || 1,
        origin: d.origin,
        seed: d.seed,
      });
      $("cm-instruction").textContent = d.instruction || "—";
      $("cm-initial").textContent = d.initial_condition || "";

      // Brick Inventory (BOM)
      const invCard = $("cm-inventory-card");
      const invEl = $("cm-inventory");
      if (invCard && invEl) {
        const inv = d.inventory || [];
        if (inv.length) {
          invCard.hidden = false;
          invEl.innerHTML = inv
            .map(
              (item) => `
            <span class="bom-chip" title="${esc(item.color)} ${esc(item.type)} ×${item.count}">
              <i class="swatch-dot" style="background:${esc(item.hex || "#94a3b8")}"></i>
              <span>${esc(item.type.replace(/^brick_/, "").replace(/^plate_/, "plate "))}</span>
              <strong class="mono">×${item.count}</strong>
            </span>`
            )
            .join("");
        } else {
          invCard.hidden = true;
        }
      }

      const b = d.budget_summary;
      $("cm-kv").innerHTML = `
        <div><dt>${esc(tr("cm.kv.target", "Target / Actionable"))}</dt><dd>${d.target_brick_count} / ${d.actionable_pieces ?? d.pieces} ${esc(tr("case.pcs", "pcs"))}</dd></div>
        <div><dt>${esc(tr("cm.kv.tray", "Workcell Supply Tray"))}</dt><dd>${esc(d.workcell_tray || "—")}</dd></div>
        <div><dt>${esc(tr("cm.kv.budget", "Sim / Wall Budget"))}</dt><dd>${b.execution.sim_s}s / ${fmtDur(b.execution.wall_s)}</dd></div>
        <div><dt>${esc(tr("cm.kv.turns", "RUA/EFE Turn Budget"))}</dt><dd>${esc(tr("cm.kv.turnsVal", "{n} turns", { n: b.rua_max_turns ?? "—" }))}</dd></div>
        <div><dt>${esc(tr("cm.kv.prot", "Protected Bricks / Edges"))}</dt><dd>${esc(tr("cm.kv.protVal", "{p} pcs / {e} edges", { p: d.protected_id_count, e: d.protected_edge_count }))}</dd></div>
        <div><dt>${esc(tr("cm.kv.phys", "Physics Qualification"))}</dt><dd style="color:var(--pass)">${esc(d.physics_evidence_verified ? tr("cm.kv.verified", "Verified (384/384)") : tr("cm.kv.pending", "Pending"))}</dd></div>
      `;

      const visCard = $("cm-vis-card");
      if (d.public_visibility?.cameras) {
        visCard.hidden = false;
        const h = d.public_visibility.cameras.head || {};
        const w = d.public_visibility.cameras.wrist || {};
        $("cm-vis-info").innerHTML = `
          <div class="mono" style="font-size:11.5px;line-height:1.65">
            ${esc(tr("cm.vis.head", "Head depth Δ:"))} <strong style="color:var(--ink)">${h.depth_changed_pixels ?? "—"} px</strong> (${esc(tr("cm.vis.visible", "visible {n}%", { n: ((h.focus_visible_ratio || 0) * 100).toFixed(1) }))})<br>
            ${esc(tr("cm.vis.wrist", "Wrist depth Δ:"))} <strong style="color:var(--ink)">${w.depth_changed_pixels ?? "—"} px</strong> (${esc(tr("cm.vis.visible", "visible {n}%", { n: ((w.focus_visible_ratio || 0) * 100).toFixed(1) }))})
            ${d.marginal_visibility ? `<br><span class="badge badge-C" style="margin-top:5px">${esc(tr("cm.vis.marginal", "Marginal Visibility (Dev-Only)"))}</span>` : ""}
          </div>`;
      } else {
        visCard.hidden = true;
      }

      if (d.runs?.length) {
        const sortedRuns = [...d.runs].sort((a, b) => {
          const ra = a.mode === "rua-efe" ? 3 : a.mode === "rua-pure" ? 2 : 1;
          const rb = b.mode === "rua-efe" ? 3 : b.mode === "rua-pure" ? 2 : 1;
          if (rb !== ra) return rb - ra;
          const sa = a.state === "success" ? 2 : a.state === "failed" ? 1 : 0;
          const sb = b.state === "success" ? 2 : b.state === "failed" ? 1 : 0;
          return sb - sa;
        });
        $("cm-runs").innerHTML = sortedRuns
          .map((r) => {
            const studPct = r.stud_recall != null ? `${(r.stud_recall * 100).toFixed(0)}%` : "—";
            const giouPct = r.geometry_iou != null ? `${(r.geometry_iou * 100).toFixed(0)}%` : "—";
            const costStr = r.cost_usd != null ? `$${Number(r.cost_usd).toFixed(3)}` : "—";
            const modeBadge = `<span class="badge ${r.mode === "rua-efe" ? "badge-emerald" : r.mode === "rua-pure" ? "badge-A" : "badge-dev"}">${esc(r.mode)}</span>`;
            const roleBadge = r.paired_role ? `<span class="badge badge-dev">${esc(r.paired_role)}</span>` : "";
            const vdrPill = r.vdr_declared_done ? `<span class="eval-mini-pill warn">VDR</span>` : "";
            const brkPill = r.protected_edge_breaks != null && r.protected_edge_breaks > 0 ? `<span class="eval-mini-pill fail">${r.protected_edge_breaks} ${esc(tr("cm.brk", "brk"))}</span>` : "";
            return `
          <div class="cm-run-card">
            ${r.head_url ? `<img class="cm-run-thumb" src="${esc(r.head_url)}" alt="${esc(r.label)}" loading="lazy">` : ""}
            <div class="cm-run-info">
              <div class="cm-run-top">
                <span class="badge badge-${r.state}">${stateLabel(r.state)}</span>
                ${modeBadge}${roleBadge}${vdrPill}${brkPill}
              </div>
              <div class="cm-run-model"><strong>${esc(r.model)}</strong> · <span class="mono">${r.turns}t · ${r.sim_time_s}s · ${costStr}</span></div>
              <div class="cm-run-metrics mono">
                <span>${esc(tr("cm.stud", "Stud"))} <strong>${studPct}</strong></span>
                <span>${esc(tr("cm.iou", "IoU"))} <strong>${giouPct}</strong></span>
                <span style="color:var(--dim)">${esc(r.stop_reason || "")}</span>
              </div>
            </div>
            <button class="btn btn-xs btn-glow" data-open-run="${esc(r.id)}">${esc(tr("cm.replay", "Replay"))}</button>
          </div>`;
          })
          .join("");
        $("cm-runs").querySelectorAll("[data-open-run]").forEach((btn) => {
          btn.onclick = () => {
            $("case-modal").hidden = true;
            openRunModal(btn.dataset.openRun);
          };
        });
      } else {
        $("cm-runs").innerHTML = `<span style="font-size:12px;color:var(--dim)">${esc(tr("cm.noRuns", "No real model evaluation runs recorded for this task yet."))}</span>`;
      }

      $("cm-hashes").innerHTML = `
        <div>active_packet: ${esc(d.active_packet)}</div>
        <div>packet_sha256: ${esc(d.packet_sha256)}</div>
        ${d.execution_packet ? `<div>execution_packet: ${esc(d.execution_packet)}</div><div>execution_sha256: ${esc(d.execution_packet_sha256)}</div>` : ""}
        ${d.active_healthy_packet ? `<div>healthy_packet: ${esc(d.active_healthy_packet)}</div>` : ""}
      `;

      const visEntries = Object.entries(d.visibility_images || {});
      const views = [];
      if (d.final_url && (d.blueprint?.bricks || []).length) views.push({ id: "split", label: tr("cm.view.split", "Split: Render + 3D") });
      if (bpPages.length) views.push({ id: "trackv", label: bpPages.length > 1 ? tr("cm.view.trackN", "Track V Blueprint ({n}p)", { n: bpPages.length }) : tr("cm.view.track", "Track V Blueprint") });
      views.push({ id: "blueprint", label: tr("cm.view.studio", "3D CAD Studio") });
      if (d.final_url) views.push({ id: "head", label: tr("cm.view.head", "Head Final") });
      if (d.wrist_url) views.push({ id: "wrist", label: tr("cm.view.wrist", "Wrist Cam") });
      if (d.closeup_url) views.push({ id: "closeup", label: tr("cm.view.closeup", "Macro Closeup") });
      if ((d.before_fault_url || d.final_url) && d.healthy_url) views.push({ id: "dual", label: tr("cm.view.dual", "Fault vs Healthy") });
      if (visEntries.length) views.push({ id: "heatmap", label: tr("cm.view.heat", "T3 Diff Heatmap") });

      const tabsEl = $("cm-view-tabs");
      tabsEl.innerHTML = views
        .map((v, i) => `<button type="button" class="btn btn-sm ${i === 0 ? "btn-glow" : "btn-ghost"}" data-view="${v.id}">${esc(v.label)}</button>`)
        .join("");

      const setView = (vid) => {
        state.caseViewId = vid;
        tabsEl.querySelectorAll("button").forEach((b) => {
          b.className = `btn btn-sm ${b.dataset.view === vid ? "btn-glow" : "btn-ghost"}`;
        });
        if ($("cm-split-stage")) $("cm-split-stage").hidden = vid !== "split";
        if ($("cm-trackv-wrap")) $("cm-trackv-wrap").hidden = vid !== "trackv";
        $("cm-photo").hidden = !["head", "wrist", "closeup"].includes(vid);
        $("cm-dual-compare").hidden = vid !== "dual";
        $("cm-heatmap-wrap").hidden = vid !== "heatmap";
        $("cm-blueprint-wrap").hidden = vid !== "blueprint";

        if (vid === "split") initCaseSplitViewer(d);
        if (vid === "trackv") renderCaseTrackV(d);
        if (vid === "head") $("cm-photo").src = d.final_url;
        if (vid === "wrist") $("cm-photo").src = d.wrist_url;
        if (vid === "closeup") $("cm-photo").src = d.closeup_url;
        if (vid === "dual") {
          $("cm-img-fault").src = d.before_fault_url || d.final_url;
          $("cm-img-healthy").src = d.healthy_url;
          if ($("cm-fig-repaired")) {
            if (d.repaired_url) {
              $("cm-fig-repaired").hidden = false;
              $("cm-img-repaired").src = d.repaired_url;
            } else {
              $("cm-fig-repaired").hidden = true;
            }
          }
        }
        if (vid === "heatmap") {
          const preferredOrder = [
            ["head_difference", tr("heat.headDiff", "HEAD · PIXEL-DIFF HEATMAP")],
            ["wrist_difference", tr("heat.wristDiff", "WRIST · PIXEL-DIFF HEATMAP")],
            ["head_fault", tr("heat.headFault", "HEAD · PRE-REPAIR FAULT")],
            ["head_healthy", tr("heat.headHealthy", "HEAD · HEALTHY CONTROL")],
            ["head_fault_depth", tr("heat.headDepth", "HEAD · FAULT DEPTH")],
            ["wrist_fault", tr("heat.wristFault", "WRIST · PRE-REPAIR FAULT")],
          ];
          const shown = [];
          const visMap = d.visibility_images || {};
          for (const [key, label] of preferredOrder) {
            if (visMap[key]) shown.push([label, visMap[key]]);
          }
          if (!shown.length) {
            for (const [k, u] of visEntries.slice(0, 6)) shown.push([k.replace(/_/g, " ").toUpperCase(), u]);
          }
          $("cm-heatmap-wrap").innerHTML = shown
            .map(
              ([label, url]) => `
            <figure>
              <figcaption>${esc(label)}</figcaption>
              <img src="${esc(url)}" alt="${esc(label)}" loading="lazy">
            </figure>`
            )
            .join("");
        }
        if (vid === "blueprint") initCaseBlueprint(d);
      };

      tabsEl.querySelectorAll("button").forEach((b) => {
        b.onclick = () => setView(b.dataset.view);
      });
      const targetView = preferredView && views.some((v) => v.id === preferredView) ? preferredView : views[0].id;
      setView(targetView);
    } catch (e) {
      $("cm-title").textContent = tr("cm.failed", "Failed to load {id}: {msg}", { id: cid, msg: e.message });
    }
  }

  function initCaseBlueprint(d) {
    const bricks = d.blueprint?.bricks || [];
    const maxLayer = Math.max(0, ...bricks.map((b) => Math.floor(b.layer ?? 0)));
    const slider = $("bp-layer");
    const explodeSlider = $("bp-explode");
    const protToggle = $("bp-show-prot");
    const inspEl = $("cm-bp-inspector");
    slider.max = String(maxLayer);
    slider.value = String(maxLayer);
    if (explodeSlider) explodeSlider.value = "0";

    let lockedBrick = null;
    renderBrickInspector(inspEl, null);

    state.caseBpData = d;
    const isoCanvas = $("bp-iso");
    if (isoCanvas && window.CodebrickBlueprint3D) {
      if (!state.caseBpViewer) {
        state.caseBpViewer = new window.CodebrickBlueprint3D(isoCanvas, {
          theme: "dark",
          autoRotate: false,
          showProtected: Boolean(protToggle?.checked),
          showHud: true,
          onBrickHover: (info) => { if (!lockedBrick) renderBrickInspector(inspEl, info); },
          onBrickSelect: (info) => { lockedBrick = info; renderBrickInspector(inspEl, info); },
          onStateChange: (st) => {
            const cur = state.caseBpData;
            if (!st || !cur) return;
            const lv = st.currentLayer ?? 0;
            const mx = st.maxLayer ?? 0;
            if ($("cm-bp-play")) {
              $("cm-bp-play").textContent = st.autoBuilding ? tr("bp.pauseBuild", "⏸ Pause Build") : tr("bp.autoBuild", "▶ Auto-Build");
            }
            if (st.autoBuilding && slider) {
              slider.value = String(lv);
              if ($("bp-layer-label")) {
                $("bp-layer-label").textContent = lv >= mx ? tr("insp.allLayers", "All Layers (L0–L{n})", { n: mx }) : tr("insp.layers", "L0–L{a} / L{b}", { a: lv, b: mx });
              }
              if (window.drawTopDownBlueprint) {
                window.drawTopDownBlueprint($("bp-top"), cur.blueprint, lv, cur.protected_ids || [], Boolean(protToggle?.checked));
              }
            }
          },
        });
      }
      state.caseBpViewer.setExploded(0);
      state.caseBpViewer.setShowProtected(Boolean(protToggle?.checked));
      state.caseBpViewer.setBlueprint(
        {
          baseplate_studs: d.blueprint?.baseplate_studs,
          bricks,
          connections: d.blueprint?.connections || [],
          protected_ids: d.protected_ids || [],
        },
        { autoBuild: false, maxLayer }
      );
      if ($("cm-bp-play")) {
        $("cm-bp-play").textContent = tr("bp.autoBuild", "▶ Auto-Build");
        $("cm-bp-play").onclick = () => state.caseBpViewer?.toggleAutoBuild();
      }
      $("cm-bp-presets")?.querySelectorAll(".preset-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.preset === "iso");
        b.onclick = () => {
          $("cm-bp-presets").querySelectorAll(".preset-btn").forEach((x) => x.classList.toggle("active", x === b));
          state.caseBpViewer?.setCameraPreset(b.dataset.preset);
        };
      });
      if ($("cm-bp-zoom-in")) {
        $("cm-bp-zoom-in").onclick = () => state.caseBpViewer?.setZoom((state.caseBpViewer.zoom || 1) * 1.18);
      }
      if ($("cm-bp-zoom-out")) {
        $("cm-bp-zoom-out").onclick = () => state.caseBpViewer?.setZoom((state.caseBpViewer.zoom || 1) / 1.18);
      }
      if ($("cm-bp-zoom-reset")) {
        $("cm-bp-zoom-reset").onclick = () => {
          $("cm-bp-presets")?.querySelectorAll(".preset-btn").forEach((x) => x.classList.toggle("active", x.dataset.preset === "iso"));
          state.caseBpViewer?.setCameraPreset("iso");
        };
      }
    }

    const syncDraw = () => {
      const lv = Number(slider.value);
      const showProt = Boolean(protToggle?.checked);
      if ($("bp-layer-label")) {
        $("bp-layer-label").textContent = lv >= maxLayer ? tr("insp.allLayers", "All Layers (L0–L{n})", { n: maxLayer }) : tr("insp.layers", "L0–L{a} / L{b}", { a: lv, b: maxLayer });
      }
      if (state.caseBpViewer) {
        state.caseBpViewer.setShowProtected(showProt);
        state.caseBpViewer.setMaxLayer(lv);
      }
      if (window.drawTopDownBlueprint) {
        window.drawTopDownBlueprint($("bp-top"), d.blueprint, lv, d.protected_ids || [], showProt);
      }
    };

    slider.oninput = syncDraw;
    if (explodeSlider) explodeSlider.oninput = (e) => state.caseBpViewer?.setExploded((Number(e.target.value) || 0) / 100);
    if (protToggle) protToggle.onchange = syncDraw;
    syncDraw();
  }

  /* ==================== TAB 3: LIVE BROADCAST & EPISODE ARCHIVE ==================== */
  function savePins() {
    localStorage.setItem("codebrick_pins", JSON.stringify([...state.pinnedRunIds]));
  }

  function togglePin(runId) {
    if (state.pinnedRunIds.has(runId)) {
      state.pinnedRunIds.delete(runId);
      toast(tr("live.unpinToast", "Unpinned from Live Broadcast Wall"));
    } else {
      state.pinnedRunIds.add(runId);
      toast(tr("live.pinToast", "Pinned to Live Broadcast Wall"));
    }
    savePins();
    renderLiveWall();
    renderArchive();
    if (state.openRunId === runId && $("rm-pin-btn")) {
      $("rm-pin-btn").textContent = state.pinnedRunIds.has(runId) ? tr("replay.unpin", "Unpin") : tr("replay.pinToWall", "Pin to Wall");
    }
  }

  async function refreshLive(force = false) {
    try {
      const res = await api(`/api/live/runs${force ? "?force=1" : ""}`);
      state.runs = res.runs || [];
      const lc = {
        running: state.runs.filter((r) => r.state === "running").length,
        success: state.runs.filter((r) => r.state === "success").length,
        failed: state.runs.filter((r) => r.state === "failed").length,
        interrupted: state.runs.filter((r) => r.state === "interrupted").length,
        total: state.runs.length,
      };
      updateLiveBadges(lc);
      populateRunFilters();
      renderLiveWall();
      renderArchive();
      if ($("live-sync-meta")) {
        $("live-sync-meta").textContent = IS_STATIC
          ? tr("live.archiveMeta", "Published Archive · {total} indexed episodes ({pass} strict passes) · Interactive replay ready", { total: lc.total, pass: lc.success })
          : tr("live.syncMeta", "Last synced {time} · {run} active live stream(s) · {total} total indexed episodes", { time: new Date().toLocaleTimeString(), run: lc.running, total: lc.total });
      }
      if (state.openRunId && !$("run-modal").hidden && $("rm-follow")?.checked) {
        await loadRunModalData(state.openRunId, true);
      }
    } catch (e) {
      if ($("live-sync-meta")) $("live-sync-meta").textContent = tr("live.syncErr", "Sync error: {msg}", { msg: e.message });
    }
  }

  function populateRunFilters() {
    const batches = [...new Set(state.runs.map((r) => r.batch))].sort();
    const models = [...new Set(state.runs.map((r) => r.model))].sort();
    const bSel = $("run-batch"), mSel = $("run-model");
    if (!bSel || !mSel) return;
    const bCur = state.runFilters.batch, mCur = state.runFilters.model;
    bSel.innerHTML =
      `<option value="ALL">${esc(tr("live.batches", "All Batches ({n})", { n: batches.length }))}</option>` +
      batches.map((b) => `<option value="${esc(b)}">${esc(b.replace(/^results\//, ""))}</option>`).join("");
    mSel.innerHTML =
      `<option value="ALL">${esc(tr("live.models", "All Models ({n})", { n: models.length }))}</option>` +
      models.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
    bSel.value = batches.includes(bCur) ? bCur : "ALL";
    mSel.value = models.includes(mCur) ? mCur : "ALL";
  }

  function renderLiveWall() {
    const running = state.runs.filter((r) => r.state === "running");
    const pinned = state.runs.filter((r) => r.state !== "running" && state.pinnedRunIds.has(r.id));
    let featured = [...running, ...pinned];
    let autoFeatured = false;
    if (!featured.length && state.runs.length) {
      featured = state.runs.slice(0, 2);
      autoFeatured = true;
    }

    const pill = $("on-air-pill");
    if (pill) {
      pill.classList.toggle("active", running.length > 0);
      pill.innerHTML =
        running.length > 0
          ? `<span class="pulse-dot"></span> ${esc(running.length > 1 ? tr("live.streamsN", "{n} LIVE STREAMS", { n: running.length }) : tr("live.streams", "{n} LIVE STREAM", { n: running.length }))}`
          : `<span class="pulse-dot"></span> ${esc(autoFeatured ? tr("live.standby", "REPLAY STANDBY · LATEST RUNS") : tr("live.compare", "SIDE-BY-SIDE COMPARISON ({n})", { n: featured.length }))}`;
    }
    if ($("btn-clear-pins")) $("btn-clear-pins").hidden = state.pinnedRunIds.size === 0;

    const grid = $("live-wall-grid");
    if (!grid) return;
    grid.className = `wall-grid cols-${state.wallCols}`;
    if (!featured.length) {
      grid.innerHTML = `<div class="wall-empty"><strong>${esc(tr("live.emptyTitle", "No Active Evaluation Streams"))}</strong>${esc(tr("live.emptyBody", "Launch run_freeze300_model_eval.py to stream live camera feeds and closed-loop scripts here.")).replace("run_freeze300_model_eval.py", "<code>run_freeze300_model_eval.py</code>")}</div>`;
      return;
    }

    grid.innerHTML = featured
      .map((r) => {
        const isLive = r.state === "running";
        const isPinned = state.pinnedRunIds.has(r.id);
        const scoreTxt = r.score
          ? `${r.score.poses_ok}/${r.score.poses_total} pcs · ${r.score.actual_connections}/${r.score.required_connections} edges`
          : tr("live.running", "Running…");
        return `
        <div class="monitor-card ${isLive ? "is-live" : ""}">
          <div class="monitor-top">
            <div class="monitor-id">
              <span class="badge badge-${r.state}">${stateLabel(r.state)}</span>
              <span class="badge badge-${r.category}">${esc(r.case)}</span>
              <strong>${esc(r.title)}</strong>
              <span>· ${esc(r.model)} · ${esc(r.mode)}</span>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
              ${isPinned ? `<button class="btn btn-xs btn-ghost" data-unpin="${esc(r.id)}">${esc(tr("replay.unpin", "Unpin"))}</button>` : ""}
              <button class="btn btn-xs btn-glow" data-inspect="${esc(r.id)}">${esc(tr("live.theater", "Theater"))}</button>
            </div>
          </div>
          <div class="monitor-cams ${r.wrist_url ? "" : "single-cam"}">
            <div class="m-cam">
              <span class="m-cam-tag">${esc(tr("live.headFrames", "HEAD · {n} frames", { n: r.frame_count }))}</span>
              ${r.head_url ? `<img src="${r.head_url}" alt="${esc(tr("replay.altHead", "Head camera"))}">` : `<div class="m-cam-placeholder">${esc(tr("live.awaitHead", "Awaiting HEAD frame…"))}</div>`}
            </div>
            ${r.wrist_url ? `<div class="m-cam"><span class="m-cam-tag">${esc(tr("live.wrist", "WRIST"))}</span><img src="${r.wrist_url}" alt="${esc(tr("replay.altWrist", "Wrist camera"))}"></div>` : ""}
          </div>
          <div class="monitor-stats">
            <div class="m-stat"><small>${esc(tr("live.turnsCap", "Turns / Cap"))}</small><strong>${r.turns} / ${r.max_replies ?? "—"}</strong></div>
            <div class="m-stat"><small>${esc(tr("live.simWall", "Sim / Wall"))}</small><strong>${r.sim_time_s}s / ${fmtDur(r.elapsed_s)}</strong></div>
            <div class="m-stat"><small>${esc(tr("live.outReason", "Out / Reason"))}</small><strong>${fmtNum(r.tokens.output)} / ${fmtNum(r.tokens.reasoning)}</strong></div>
            <div class="m-stat"><small>${esc(tr("live.score", "Score"))}</small><strong>${esc(scoreTxt)}</strong></div>
          </div>
          <div class="monitor-log" title="${esc(r.last_log || "")}">${esc(r.last_log || (isLive ? tr("live.awaitLog", "Awaiting next action or model reply…") : tr("live.stopReason", "Stop reason: {r}", { r: r.stop_reason || "—" })))}</div>
        </div>`;
      })
      .join("");
    grid.querySelectorAll("[data-inspect]").forEach((b) => { b.onclick = () => openRunModal(b.dataset.inspect); });
    grid.querySelectorAll("[data-unpin]").forEach((b) => { b.onclick = () => togglePin(b.dataset.unpin); });
  }

  function renderArchive() {
    const f = state.runFilters;
    const q = f.q.trim().toLowerCase();
    const filtered = state.runs.filter((r) => {
      if (f.batch !== "ALL" && r.batch !== f.batch) return false;
      if (f.model !== "ALL" && r.model !== f.model) return false;
      if (f.state !== "ALL" && r.state !== f.state) return false;
      if (f.cat !== "ALL" && r.category !== f.cat) return false;
      if (q && !`${r.case} ${r.title} ${r.label} ${r.batch} ${r.model}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const cnt = (s) => filtered.filter((r) => r.state === s).length;
    if ($("archive-counts")) {
      $("archive-counts").innerHTML = `
        <span class="badge badge-running">${esc(tr("arch.live", "{n} Live", { n: cnt("running") }))}</span>
        <span class="badge badge-success">${esc(tr("arch.pass", "{n} Pass", { n: cnt("success") }))}</span>
        <span class="badge badge-failed">${esc(tr("arch.failed", "{n} Failed", { n: cnt("failed") }))}</span>
        <span class="badge badge-dev">${esc(tr("arch.total", "{n} Total", { n: filtered.length }))}</span>
      `;
    }

    const grid = $("run-archive-grid");
    if (!grid) return;
    if (!filtered.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--dim);padding:28px">${esc(tr("arch.empty", "No evaluation runs match the current filters."))}</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((r) => {
        const pinned = state.pinnedRunIds.has(r.id);
        const scoreStr = r.score ? `${r.score.poses_ok}/${r.score.poses_total} pcs · ${r.score.actual_connections}/${r.score.required_connections} edg` : "—";
        return `
        <article class="run-card">
          <div class="run-card-img" data-inspect="${esc(r.id)}">
            ${r.head_url ? `<img loading="lazy" src="${r.head_url}" alt="${esc(r.label)}">` : `<div class="m-cam-placeholder">${esc(tr("arch.noFrame", "No frame"))}</div>`}
            <div class="rc-overlay">
              <span class="badge badge-${r.state}">${stateLabel(r.state)}</span>
              <span class="badge badge-${r.category}">${esc(r.case)} · ${esc(r.mode)}</span>
            </div>
          </div>
          <div class="run-card-body">
            <h4>${esc(r.title)}${r.paired_role ? ` (${esc(r.paired_role)})` : ""}</h4>
            <div class="run-card-sub">${esc(r.model)} · ${esc(r.batch_name)}</div>
            <div class="run-card-metrics">
              <div><span>${esc(tr("arch.pose", "Pose / Edges"))}</span><strong>${esc(scoreStr)}</strong></div>
              <div><span>${esc(tr("arch.turns", "Turns / Wall"))}</span><strong>${r.turns}t · ${fmtDur(r.elapsed_s)}</strong></div>
              <div><span>${esc(tr("arch.tok", "Output Tok"))}</span><strong>${r.tokens.output > 0 ? fmtNum(r.tokens.output) : esc(tr("arch.na", "N/A"))}</strong></div>
            </div>
            <div class="run-card-actions">
              <button class="btn btn-sm btn-glow" style="flex:1;justify-content:center" data-inspect="${esc(r.id)}">${esc(tr("arch.open", "Open Theater"))}</button>
              <button class="btn btn-sm btn-ghost" data-pin="${esc(r.id)}">${esc(pinned ? tr("arch.pinned", "Pinned ✓") : tr("arch.pin", "Pin"))}</button>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll("[data-inspect]").forEach((el) => { el.onclick = () => openRunModal(el.dataset.inspect); });
    grid.querySelectorAll("[data-pin]").forEach((el) => { el.onclick = () => togglePin(el.dataset.pin); });
  }

  /* ==================== MODAL 2: EPISODE THEATER (WITH V2 METRICS & STAGES) ==================== */
  function stopReplay() {
    clearInterval(state.rmTimer);
    state.rmTimer = null;
    if ($("rm-play")) $("rm-play").textContent = tr("replay.play", "▶ Play");
  }

  async function openRunModal(runId) {
    stopReplay();
    state.openRunId = runId;
    $("run-modal").hidden = false;
    $("rm-follow").checked = true;
    $("rm-pin-btn").textContent = state.pinnedRunIds.has(runId) ? tr("replay.unpin", "Unpin") : tr("replay.pinToWall", "Pin to Wall");
    $("rm-pin-btn").onclick = () => togglePin(runId);
    await loadRunModalData(runId, false);
  }

  async function loadRunModalData(runId, isPoll) {
    try {
      const d = await api(`/api/live/run?id=${encodeURIComponent(runId)}`);
      if (state.openRunId !== runId) return;
      state.openRunData = d;
      const m = d.meta;

      $("rm-badges").innerHTML = `
        <span class="badge badge-${m.state}">${stateLabel(m.state)}</span>
        <span class="badge badge-${m.category}">${esc(m.case)} · ${esc(m.mode)}</span>
        ${m.paired_role ? `<span class="badge badge-dev">${esc(m.paired_role)}</span>` : ""}
        <span class="badge badge-emerald">${esc(m.model)}</span>
      `;
      $("rm-title").textContent = `${m.case} · ${m.title}`;
      $("rm-sub").textContent = tr("rm.sub", "Batch {batch} · Sim {sim}s / {budget}s · Wall {wall} · Stop: {stop}", {
        batch: m.batch_name,
        sim: m.sim_time_s,
        budget: m.sim_budget_s ?? "—",
        wall: fmtDur(m.elapsed_s),
        stop: m.stop_reason || tr("rm.stopRunning", "running"),
      });

      if (d.plan?.length) {
        $("rm-plan-panel").hidden = false;
        $("rm-plan-list").innerHTML = d.plan
          .map((p) => `<li><strong>${esc(p.goal)}</strong><small>${esc(tr("rm.check", "Check:"))} ${esc(p.check)}</small></li>`)
          .join("");
      } else {
        $("rm-plan-panel").hidden = true;
      }

      // Stages progress chips
      const stgBar = $("rm-stages-bar");
      if (stgBar) {
        if (Array.isArray(d.stages) && d.stages.length) {
          stgBar.hidden = false;
          stgBar.innerHTML =
            `<span class="mono" style="font-size:10.5px;color:var(--dim);align-self:center;margin-right:4px">${esc(tr("rm.stages", "STAGES"))}</span>` +
            d.stages
              .map((st, idx) => {
                const ok = st.ok === true || st.status === "passed" || st.exit_code === 0;
                const label = st.n != null ? `S${st.n}` : `S${idx + 1}`;
                const rev = st.revisions ? ` (${tr("rm.rev", "{n} rev", { n: st.revisions })})` : "";
                return `<span class="stage-chip ${ok ? "ok" : "warn"}">${esc(label)}${esc(rev)}</span>`;
              })
              .join("");
        } else {
          stgBar.hidden = true;
        }
      }

      // v2 Metrics pills (supports both canonical v2-metrics.json & legacy flat keys)
      const v2Bar = $("rm-v2-metrics");
      if (v2Bar) {
        const v2 = d.v2_metrics;
        if (v2 && typeof v2 === "object" && Object.keys(v2).length) {
          v2Bar.hidden = false;
          const pills = [];
          if (v2.strict_success != null) {
            pills.push(`<span class="stage-chip ${v2.strict_success ? "ok" : "warn"}">${esc(v2.strict_success ? tr("rm.strictPass", "Strict: PASS") : tr("rm.strictFail", "Strict: FAIL"))}</span>`);
          }
          const studRec = v2.terminal_studs?.recall;
          if (studRec != null) {
            pills.push(`<span class="stage-chip ${studRec >= 0.99 ? "ok" : ""}">${esc(tr("rm.studRecall", "Stud Recall: {n}%", { n: (Number(studRec) * 100).toFixed(1) }))}</span>`);
          }
          const giou = v2.visual_deception?.geometry_iou;
          if (giou != null) {
            pills.push(`<span class="stage-chip">${esc(tr("rm.giou", "Geom IoU: {n}%", { n: (Number(giou) * 100).toFixed(1) }))}</span>`);
          }
          if (v2.visual_deception?.vdr_declared_done) {
            pills.push(`<span class="stage-chip warn">${esc(tr("rm.vdr", "VDR (Declared Done)"))}</span>`);
          }
          const brks =
            v2.incremental_completion?.protected_edge_break_count ??
            v2.repair_single?.protected_edge_break_count ??
            v2.protected_edge_breaks;
          if (brks != null) {
            pills.push(`<span class="stage-chip ${brks === 0 ? "ok" : "warn"}">${esc(tr("rm.breaks", "Protected Breaks: {n}", { n: brks }))}</span>`);
          }
          if (v2.repair_single?.obstacle_cleared != null) {
            pills.push(`<span class="stage-chip ${v2.repair_single.obstacle_cleared ? "ok" : "warn"}">${esc(tr("rm.obstacle", "Obstacle Cleared: {v}", { v: v2.repair_single.obstacle_cleared ? tr("rm.yes", "YES") : tr("rm.no", "NO") }))}</span>`);
          }
          if (v2.repair_single?.zero_contact != null && m.paired_role === "healthy") {
            pills.push(`<span class="stage-chip ${v2.repair_single.zero_contact ? "ok" : "warn"}">${esc(tr("rm.zero", "Zero-Touch: {v}", { v: v2.repair_single.zero_contact ? tr("mini.pass", "PASS") : tr("mini.fail", "FAIL") }))}</span>`);
          }
          const totCost = v2.actor_telemetry?.total_cost_usd ?? m.cost_usd;
          if (totCost != null) {
            pills.push(`<span class="stage-chip">${esc(tr("rm.cost", "Cost: ${n}", { n: Number(totCost).toFixed(3) }))}</span>`);
          }
          if (!pills.length) {
            const skipKeys = new Set(["schema", "schema_version", "label", "case", "case_id", "category", "mode", "run_id", "batch", "split", "timestamp"]);
            for (const [k, v] of Object.entries(v2)) {
              if (skipKeys.has(k) || typeof v === "object" || v == null) continue;
              pills.push(`<span class="stage-chip">${esc(k)}: ${esc(v)}</span>`);
              if (pills.length >= 5) break;
            }
          }
          if (pills.length) {
            v2Bar.innerHTML = `<span class="mono" style="font-size:10.5px;color:var(--dim);align-self:center;margin-right:4px">${esc(tr("rm.v2", "V2 AUDIT"))}</span>` + pills.join("");
          } else {
            v2Bar.hidden = true;
          }
        } else {
          v2Bar.hidden = true;
        }
      }

      // Service tail log
      if ($("rm-service-box")) {
        if (d.service_tail) {
          $("rm-service-box").hidden = false;
          $("rm-service-log").textContent = d.service_tail;
        } else {
          $("rm-service-box").hidden = true;
        }
      }

      const sc = d.result?.structure_score;
      if (sc) {
        const rows = (sc.pose_errors || [])
          .map((pe) => {
            const posMm = (pe.position_error_m * 1000).toFixed(2);
            const ang = pe.angle_error_deg.toFixed(2);
            const ok = pe.position_error_m <= 0.002 && pe.angle_error_deg <= 5.0;
            return `<tr><td>${esc(pe.target)}</td><td class="${ok ? "ok-txt" : "bad-txt"}">${posMm} mm</td><td class="${ok ? "ok-txt" : "bad-txt"}">${ang}°</td><td>${ok ? "✓" : "✕"}</td></tr>`;
          })
          .join("");
        $("rm-scorecard").innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <strong>${esc(tr("rm.verdict", "Final Strict Verdict:"))} ${m.state === "success" ? `<span class="ok-txt">${esc(tr("state.strict", "STRICT PASS"))}</span>` : `<span class="bad-txt">${esc(tr("state.failed", "FAILED"))}</span>`}</strong>
            <span class="mono" style="color:var(--muted)">${esc(tr("rm.edges", "Edges {a}/{b} · Extra {e} · In {inn} (cache {cache}) · Out {out} (reason {reason})", { a: sc.actual_connections, b: sc.required_connections, e: (sc.extra_connections || []).length, inn: fmtNum(m.tokens.input), cache: fmtNum(m.tokens.cached), out: fmtNum(m.tokens.output), reason: fmtNum(m.tokens.reasoning) }))}</span>
          </div>
          ${rows ? `<table class="pose-table"><thead><tr><th>${esc(tr("rm.brick", "Brick"))}</th><th>${esc(tr("rm.posErr", "Pos Err (≤ 2 mm)"))}</th><th>${esc(tr("rm.angErr", "Ang Err (≤ 5°)"))}</th><th>${esc(tr("rm.passCol", "Pass"))}</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
        `;
      } else {
        $("rm-scorecard").innerHTML = `<div class="mono" style="color:var(--muted)">${esc(tr("rm.active", "Active run · {turns} turns · {steps} physics steps ({sim}s) · In {inn} / Out {out} tok", { turns: m.turns, steps: fmtNum(m.physics_steps), sim: m.sim_time_s, inn: fmtNum(m.tokens.input), out: fmtNum(m.tokens.output) }))}</div>`;
      }

      const maxIdx = Math.max(0, (d.turns?.length || 1) - 1);
      $("rm-slider").max = String(maxIdx);
      state.rmIndex = $("rm-follow").checked || !isPoll ? maxIdx : Math.min(state.rmIndex, maxIdx);
      renderRunTurn();
    } catch (e) {
      $("rm-title").textContent = tr("rm.loadFail", "Failed to load episode: {msg}", { msg: e.message });
    }
  }

  function decisionPhase(turn) {
    const phase = turn?.decision?.phase;
    if (phase) return phase;
    if (turn?.kind === "final") return "finish";
    if (turn?.kind === "initial") return "initial";
    if (turn?.kind === "thinking" || turn?.kind === "live_step") return "thinking";
    return turn?.kind || "thinking";
  }

  function isErrorTurn(turn) {
    const decision = turn?.decision;
    if (!decision) return false;
    return decision.outcome_ok === false || decision.halted_early === true;
  }

  function isActionTurn(turn) {
    const phase = turn?.decision?.phase;
    return phase === "act" || phase === "recovery";
  }

  function turnDotClass(turn, active) {
    const phase = decisionPhase(turn);
    let tone = "is-think";
    if (isErrorTurn(turn)) tone = "is-fail";
    else if (phase === "recovery") tone = "is-recovery";
    else if (phase === "finish" || turn?.kind === "final") tone = "is-final";
    else if (phase === "probe") tone = "is-probe";
    else if (phase === "act") tone = "is-act";
    else if (phase === "observe") tone = "is-observe";
    else if (phase === "initial") tone = "is-initial";
    return `rm-turn-dot ${tone}${active ? " is-active" : ""}`;
  }

  function renderDecisionCard(turn) {
    const decision = turn.decision || {};
    const phase = decisionPhase(turn);
    const phaseFallback = {
      initial: "INITIAL",
      observe: "OBSERVE",
      probe: "PROBE",
      act: "ACT",
      recovery: "RECOVERY",
      finish: "FINISH",
      thinking: "THINKING",
    }[phase] || String(phase || "TURN").toUpperCase();
    const phaseLabel = tr("replay.phase." + phase, phaseFallback);
    const badges = $("rm-decision-badges");
    if (badges) {
      let outcome = "";
      if (decision.halted_early === true) outcome = `<span class="rm-outcome is-halted" data-i18n="replay.halted">${esc(tr("replay.halted", "HALTED"))}</span>`;
      else if (decision.outcome_ok === false) outcome = `<span class="rm-outcome is-error" data-i18n="replay.error">${esc(tr("replay.error", "ERROR"))}</span>`;
      else if (decision.outcome_ok === true) outcome = `<span class="rm-outcome is-ok" data-i18n="replay.ok">${esc(tr("replay.ok", "OK"))}</span>`;
      badges.innerHTML = `<span class="rm-phase rm-phase-${esc(phase)}" data-i18n="replay.phase.${esc(phase)}">${esc(phaseLabel)}</span>${outcome}`;
    }
    const chips = $("rm-decision-chips");
    if (chips) {
      const parts = [];
      if (decision.progress) parts.push(`<span class="rm-meta-chip"><span data-i18n="replay.progress">${esc(tr("replay.progress", "Progress"))}</span>: ${esc(decision.progress)}</span>`);
      if (decision.last_event) parts.push(`<span class="rm-meta-chip"><span data-i18n="replay.last">${esc(tr("replay.last", "Last"))}</span>: ${esc(decision.last_event)}</span>`);
      chips.innerHTML = parts.join("");
      chips.hidden = parts.length === 0;
    }
    const intent = String(decision.intent || "");
    const intentEl = $("rm-intent-text");
    if (intentEl) intentEl.textContent = intent || tr("rm.noDecision", "No decision text for this turn.");
    const err = $("rm-error-summary");
    if (err) {
      err.hidden = !decision.error_summary;
      err.textContent = decision.error_summary || "";
    }
    const reasoning = turn.reasoning || decision.reasoning || "";
    const think = $("rm-think");
    const pre = $("rm-reasoning");
    const toggle = $("rm-expand-think");
    if (think && pre) {
      if (!reasoning) {
        think.hidden = true;
        pre.hidden = true;
        pre.textContent = "";
      } else {
        think.hidden = false;
        if (!state.rmThinkUserSet) state.rmExpandThink = intent.trim().length < 80;
        if (toggle) toggle.checked = !!state.rmExpandThink;
        pre.hidden = !state.rmExpandThink;
        pre.textContent = reasoning;
      }
    }
  }

  function renderBreakdown(turn) {
    const box = $("rm-breakdown");
    const decision = turn.decision || {};
    const steps = Array.isArray(decision.motion_steps) ? decision.motion_steps : [];
    const probes = Array.isArray(decision.probes) ? decision.probes : [];
    const badges = Array.isArray(decision.tool_badges) ? decision.tool_badges : [];
    const has = Boolean(steps.length || probes.length || badges.length || decision.stdout_summary);
    const rawMode = state.rmPayloadMode === "raw";
    if ($("rm-view-readable")) $("rm-view-readable").classList.toggle("is-active", !rawMode);
    if ($("rm-view-raw")) $("rm-view-raw").classList.toggle("is-active", rawMode);
    if (!box) return has;
    box.hidden = rawMode || !has;
    if (!has || rawMode) {
      box.innerHTML = "";
      return has;
    }
    const stepHtml = steps.map((step) => {
      const failed = step.ok === false || step.failed === true;
      const cls = failed ? "is-fail" : step.ok === true ? "is-ok" : "is-pending";
      const mark = failed ? "✕" : step.ok === true ? "✓" : "•";
      const notes = [];
      if (step.ok == null && step.source === "script") notes.push(tr("rm.fromScript", "from script"));
      if (step.gripper_contact_state) notes.push(step.gripper_contact_state);
      if (step.contact_stopped) notes.push(tr("rm.contactStop", "contact stop"));
      if (typeof step.external_force_n === "number") notes.push(`${Number(step.external_force_n).toFixed(1)} N`);
      if (step.error) notes.push(step.error);
      return `<li class="rm-motion-step ${cls}">
        <span class="rm-step-idx">${Number(step.index) + 1}</span>
        <span class="rm-step-mark" aria-hidden="true">${mark}</span>
        <span class="rm-step-body">
          <span class="rm-step-summary">${esc(step.summary || step.op || tr("rm.stepWord", "step"))}</span>
          ${notes.length ? `<span class="rm-step-note">${esc(notes.join(" · "))}</span>` : ""}
        </span>
      </li>`;
    }).join("");
    const probeHtml = probes.map((probe) => `<li class="rm-probe-item">${esc(probe.summary || probe.tool || tr("rm.probeWord", "probe"))}</li>`).join("");
    const badgeHtml = badges.map((badge) => `<span class="rm-tool-badge">${esc(badge)}</span>`).join("");
    box.innerHTML = `
      ${badgeHtml ? `<div class="rm-badge-row">${badgeHtml}</div>` : ""}
      ${steps.length ? `<div class="sub-label" data-i18n="replay.motion">${esc(tr("replay.motion", "Motion"))}</div><ol class="rm-motion-list">${stepHtml}</ol>` : ""}
      ${probes.length ? `<div class="sub-label" data-i18n="replay.probes">${esc(tr("replay.probes", "Probes"))}</div><ul class="rm-probe-list">${probeHtml}</ul>` : ""}
      ${decision.stdout_summary ? `<div class="sub-label" data-i18n="replay.stdout">${esc(tr("replay.stdout", "Stdout"))}</div><p class="rm-stdout">${esc(decision.stdout_summary)}</p>` : ""}
    `;
    return has;
  }

  function overlayScale(svg) {
    const sx = Number(svg?.dataset.sx);
    return Number.isFinite(sx) && sx > 0 ? sx : 1;
  }

  function renderCamOverlays(turn) {
    const decision = turn?.decision || {};
    const overlays = state.rmShowOverlays && Array.isArray(decision.overlays) ? decision.overlays : [];
    const headHidden = Boolean($("rm-head")?.hidden);
    const wristHidden = Boolean($("rm-wrist")?.hidden) || Boolean(turn?.closeup_url);
    drawCamOverlay("rm-head-overlay", "head", headHidden ? [] : overlays);
    drawCamOverlay("rm-wrist-overlay", "wrist", wristHidden ? [] : overlays);
  }

  function drawCamOverlay(svgId, camera, overlays) {
    const svg = $(svgId);
    if (!svg) return;
    const items = (overlays || []).filter((item) => String(item.camera || "head").toLowerCase() === camera);
    if (!items.length) {
      svg.innerHTML = "";
      svg.hidden = true;
      return;
    }
    svg.hidden = false;
    const sx = overlayScale(svg);
    const parts = [];
    for (const item of items) {
      if (item.kind === "bbox" && Array.isArray(item.norm1000_bbox) && item.norm1000_bbox.length >= 4) {
        const nums = item.norm1000_bbox.slice(0, 4).map(Number);
        if (nums.some((n) => !Number.isFinite(n))) continue;
        const x = Math.min(nums[0], nums[2]);
        const y = Math.min(nums[1], nums[3]);
        const w = Math.abs(nums[2] - nums[0]);
        const h = Math.abs(nums[3] - nums[1]);
        const cls = String(item.label || "").toUpperCase() === "REGION" ? "ov-region" : "ov-crop";
        parts.push(`<rect class="ov-bbox ${cls}" x="${x}" y="${y}" width="${w}" height="${h}"></rect>`);
        parts.push(`<text class="ov-label" transform="translate(${x + 8} ${Math.max(28, y + 32)}) scale(${sx} 1)">${esc(item.label || "CROP")}</text>`);
      } else if (item.kind === "point") {
        const u = Number(item.u);
        const v = Number(item.v);
        if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
        const cls = item.valid === false ? "ov-point is-invalid" : "ov-point";
        parts.push(`<g class="${cls}" transform="translate(${u} ${v}) scale(${sx} 1)">
          <line x1="-28" y1="0" x2="28" y2="0"></line>
          <line x1="0" y1="-28" x2="0" y2="28"></line>
          <circle r="5"></circle>
          <text class="ov-label" x="12" y="-12">${esc(item.label || "")}</text>
        </g>`);
      }
    }
    svg.innerHTML = parts.join("");
  }

  function fitCamOverlay(imgId, svgId) {
    const img = $(imgId);
    const svg = $(svgId);
    if (!img || !svg) return;
    const cw = img.clientWidth;
    const ch = img.clientHeight;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (img.hidden || !nw || !nh || !cw || !ch) {
      svg.style.left = "0px";
      svg.style.top = "0px";
      svg.style.width = "100%";
      svg.style.height = "100%";
      svg.dataset.sx = "1";
      return;
    }
    const scale = Math.min(cw / nw, ch / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    svg.style.left = `${(cw - dw) / 2}px`;
    svg.style.top = `${(ch - dh) / 2}px`;
    svg.style.width = `${dw}px`;
    svg.style.height = `${dh}px`;
    svg.dataset.sx = dw > 0 ? String(dh / dw) : "1";
  }

  function refreshCamOverlayLayout(turn) {
    fitCamOverlay("rm-head", "rm-head-overlay");
    fitCamOverlay("rm-wrist", "rm-wrist-overlay");
    if (turn) renderCamOverlays(turn);
  }

  function renderTurnStrip(turns, idx) {
    const strip = $("rm-turn-strip");
    if (!strip) return;
    strip.innerHTML = turns.map((turn, i) => {
      const phase = decisionPhase(turn);
      const status = isErrorTurn(turn) ? "error" : (turn.decision?.outcome_ok === true ? "ok" : phase);
      const phaseShown = window.CodebrickI18n?.getLang?.() === "zh" ? tr("replay.phase." + phase, phase) : phase;
      return `<button type="button" class="${turnDotClass(turn, i === idx)}" role="tab" aria-selected="${i === idx ? "true" : "false"}" data-turn-idx="${i}" title="${esc(tr("rm.turnTip", "Turn {n} · {phase} · {status}", { n: turn.turn ?? i, phase: phaseShown, status }))}" aria-label="${esc(tr("rm.turnAria", "Turn {n} {phase}", { n: turn.turn ?? i, phase: phaseShown }))}"></button>`;
    }).join("");
    strip.querySelectorAll("[data-turn-idx]").forEach((btn) => {
      btn.onclick = () => {
        stopReplay();
        if ($("rm-follow")) $("rm-follow").checked = false;
        state.rmIndex = Number(btn.dataset.turnIdx);
        renderRunTurn();
      };
    });
    const active = strip.querySelector(".is-active");
    if (active) {
      const left = active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2;
      strip.scrollLeft = Math.max(0, left);
    }
    const before = turns.slice(0, idx);
    const after = turns.slice(idx + 1);
    if ($("rm-prev-error")) $("rm-prev-error").disabled = !before.some(isErrorTurn);
    if ($("rm-next-error")) $("rm-next-error").disabled = !after.some(isErrorTurn);
    if ($("rm-next-action")) $("rm-next-action").disabled = !after.some(isActionTurn);
  }

  function jumpTurn(dir, pred) {
    stopReplay();
    if ($("rm-follow")) $("rm-follow").checked = false;
    const turns = state.openRunData?.turns || [];
    if (dir > 0) {
      for (let i = state.rmIndex + 1; i < turns.length; i += 1) {
        if (pred(turns[i])) { state.rmIndex = i; renderRunTurn(); return; }
      }
    } else {
      for (let i = state.rmIndex - 1; i >= 0; i -= 1) {
        if (pred(turns[i])) { state.rmIndex = i; renderRunTurn(); return; }
      }
    }
  }

  function renderRunTurn() {
    const turns = state.openRunData?.turns || [];
    const idx = Math.max(0, Math.min(state.rmIndex, turns.length - 1));
    const t = turns[idx];
    $("rm-slider").value = String(idx);
    $("rm-step-label").textContent = `${idx} / ${Math.max(0, turns.length - 1)}`;
    if (!t) return;

    const headSrc = t.head_url;
    const wristSrc = t.closeup_url || t.wrist_url;
    $("rm-head").hidden = !headSrc;
    $("rm-head-empty").hidden = !!headSrc;
    if (headSrc && $("rm-head").getAttribute("src") !== headSrc) $("rm-head").src = headSrc;
    $("rm-head-tag").textContent = t.new_head ? tr("rm.new", "· NEW") : "";

    $("rm-wrist").hidden = !wristSrc;
    $("rm-wrist-empty").hidden = !!wristSrc;
    if (wristSrc && $("rm-wrist").getAttribute("src") !== wristSrc) $("rm-wrist").src = wristSrc;
    $("rm-wrist-tag").textContent = t.closeup_url ? tr("rm.closeup", "· CLOSEUP") : t.new_wrist ? tr("rm.new", "· NEW") : "";

    const extraBox = $("rm-extra-frames");
    if (extraBox) {
      const extras = Array.isArray(t.extra_frames) ? t.extra_frames : [];
      extraBox.hidden = extras.length === 0;
      if (extras.length > 0) {
        extraBox.innerHTML = extras
          .map(
            (ef, i) => `
            <button type="button" class="rm-extra-thumb ${ef.kind === "crop" ? "is-crop" : "is-ws"}" data-extra-idx="${i}" title="${esc(ef.filename || ef.label)}">
              <img src="${esc(ef.url)}" alt="${esc(ef.label)}">
              <span>${esc(ef.label)}</span>
            </button>`
          )
          .join("");
        extraBox.querySelectorAll(".rm-extra-thumb").forEach((btn) => {
          btn.addEventListener("click", () => {
            const ef = extras[Number(btn.dataset.extraIdx)];
            if (ef?.url) openLightbox(tr("rm.lbTurn", "Turn {n} · {label}", { n: t.turn, label: ef.label }), ef.url);
          });
        });
      } else {
        extraBox.innerHTML = "";
      }
    }

    const overlayToggle = $("rm-overlays");
    if (overlayToggle && overlayToggle.checked !== state.rmShowOverlays) overlayToggle.checked = state.rmShowOverlays;
    refreshCamOverlayLayout(t);
    renderTurnStrip(turns, idx);

    $("rm-turn-title").textContent = t.title || tr("rm.turnTitle", "Turn {n}", { n: t.turn });
    const u = t.usage;
    const tele = t.telemetry;
    const telePills = [];
    if (tele?.gripper_contact_state) {
      telePills.push(`<span class="token-pill tele-pill">${esc(tr("rm.contact", "contact: {s}", { s: tele.gripper_contact_state }))}</span>`);
    }
    if (Array.isArray(tele?.force_xyz_n) && tele.force_xyz_n.length === 3) {
      const [fx, fy, fz] = tele.force_xyz_n;
      const fmag = Math.hypot(fx, fy, fz).toFixed(1);
      telePills.push(`<span class="token-pill tele-pill" title="${esc(tr("rm.forceTitle", "Force XYZ (N)"))}">F=${fmag}N [${fx},${fy},${fz}]</span>`);
    }
    if (Array.isArray(tele?.pos_error_xyz_m) && tele.pos_error_xyz_m.length === 3) {
      const [ex, ey, ez] = tele.pos_error_xyz_m;
      const emm = (Math.hypot(ex, ey, ez) * 1000).toFixed(1);
      telePills.push(`<span class="token-pill tele-pill" title="${esc(tr("rm.errTitle", "Position Error XYZ (m)"))}">err=${emm}mm</span>`);
    }
    if (tele?.soft_interrupted) {
      telePills.push(`<span class="token-pill tele-warn">${esc(tr("rm.soft", "soft-timeout"))}</span>`);
    }
    $("rm-turn-tokens").innerHTML =
      (u
        ? `<span class="token-pill">${esc(tr("rm.tokIn", "in {n} (cache {c})", { n: fmtNum(u.input_tokens), c: fmtNum(u.cached_tokens) }))}</span>
         <span class="token-pill">${esc(tr("rm.tokOut", "out {n} (reason {r})", { n: fmtNum(u.output_tokens), r: fmtNum(u.reasoning_tokens) }))}</span>
         ${t.elapsed_s != null ? `<span class="token-pill">${t.elapsed_s}s</span>` : ""}`
        : "") + telePills.join("");

    renderDecisionCard(t);
    const hasBreakdown = renderBreakdown(t);

    const act = t.action;
    if (!act) $("rm-code").textContent = tr("rm.noAct", "Initial dual-camera observation (no model action yet).");
    else if (act.python) $("rm-code").textContent = (act.stage ? `# ${act.kind} #${act.stage} | views=${JSON.stringify(act.views || [])}\n` : "") + act.python;
    else if (act.parsed) $("rm-code").textContent = JSON.stringify(act.parsed, null, 2);
    else if (act.kind === "thinking") $("rm-code").textContent = tr("rm.thinking", "Model reasoning & synthesizing next control script…");
    else if (act.kind === "final") $("rm-code").textContent = tr("rm.final", "Episode complete — displaying final cameras and strict scorecard.");
    else $("rm-code").textContent = act.raw || "—";
    if ($("rm-code")) $("rm-code").hidden = state.rmPayloadMode !== "raw" && hasBreakdown;

    const sub = t.submission;
    const subPrefix = sub ? `[${sub.state} | exit=${sub.exit_code} | steps ${sub.physics_steps_before}→${sub.physics_steps_after} | wall=${(sub.script_wall_elapsed_s || 0).toFixed(2)}s]\n` : "";
    $("rm-log").textContent = subPrefix + (t.log || (t.kind === "thinking" ? tr("rm.awaitSub", "Awaiting script submission…") : tr("rm.noLog", "(no stdout/stderr output)")));
  }

  /* ==================== COMMAND PALETTE (⌘K) & LIGHTBOX ==================== */
  function openLightbox(title, imgUrl) {
    if (!imgUrl) return;
    const titleEl = $("lbx-title");
    if (titleEl) {
      titleEl.removeAttribute("data-i18n");
      titleEl.textContent = title || tr("lbx.fallback", "Reference Figure");
    }
    $("lbx-img").src = imgUrl;
    $("lightbox-modal").hidden = false;
  }

  async function openCommandPalette() {
    $("cmd-modal").hidden = false;
    const inp = $("cmd-input");
    inp.value = "";
    inp.focus();
    if (!state.cases.length) {
      renderCmdResults("");
      await loadCases().catch(() => {});
    }
    renderCmdResults(inp.value);
  }

  function renderCmdResults(rawQuery) {
    const box = $("cmd-results");
    if (!box) return;
    const q = rawQuery.trim().toLowerCase();
    const hits = [];

    for (const r of state.allTheaterReels) {
      if (!q || `${r.title} ${r.category} ${r.description || ""}`.toLowerCase().includes(q)) {
        hits.push({ kind: tr("cmd.reel", "REEL"), badge: "badge-emerald", title: r.title, sub: reelCatLabel(r.category), act: () => { switchTab("overview"); selectTheaterReelById(r.id, true); $("video-theater")?.scrollIntoView({ behavior: "smooth" }); } });
      }
      if (hits.length >= 4 && !q) break;
    }

    const caseMatches = (state.cases.length ? state.cases : state.boot?.featured_gallery || []).filter((c) => {
      if (!q) return true;
      return `${c.case} ${c.title} ${c.family} ${c.mother} ${c.tier} ${c.color_theme}`.toLowerCase().includes(q);
    });
    for (const c of caseMatches.slice(0, 12)) {
      hits.push({
        kind: c.case,
        badge: `badge-${c.category}`,
        title: c.title,
        sub: tr("cmd.pcs", "{n} pcs · {tier} · {split}", {
          n: c.pieces,
          tier: tr("tier." + c.tier, c.tier),
          split: c.split === "heldout" ? tr("cmd.held", "Held-Out") : tr("cmd.dev", "Dev"),
        }),
        act: () => openCaseModal(c.case),
      });
    }

    for (const r of state.runs.filter((r) => !q || `${r.case} ${r.title} ${r.model} ${r.batch_name}`.toLowerCase().includes(q)).slice(0, 5)) {
      hits.push({
        kind: stateLabel(r.state),
        badge: `badge-${r.state}`,
        title: `${r.case} · ${r.model}`,
        sub: `${r.batch_name} · ${r.mode}`,
        act: () => openRunModal(r.id),
      });
    }

    if (!hits.length) {
      box.innerHTML = `<div style="padding:20px;text-align:center;color:var(--dim)">${esc(tr("cmd.empty", "No matching tasks, reels, or runs."))}</div>`;
      return;
    }

    box.innerHTML = hits
      .map(
        (h, i) => `
      <button type="button" class="cmd-row" data-cmd-idx="${i}">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <span class="badge ${h.badge}">${esc(h.kind)}</span>
          <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.title)}</strong>
        </div>
        <span class="cmd-row-sub">${esc(h.sub)}</span>
      </button>`
      )
      .join("");
    box.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
      btn.onclick = () => {
        $("cmd-modal").hidden = true;
        hits[Number(btn.dataset.cmdIdx)].act();
      };
    });
  }

  /* ==================== EVENTS & BOOT ==================== */
  function bindEvents() {
    document.querySelectorAll(".nav-tab").forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
    if ($("brand-home")) $("brand-home").onclick = () => switchTab("overview");
    document.querySelectorAll("[data-jump]").forEach((b) => { b.onclick = () => switchTab(b.dataset.jump); });

    const syncHeroMuteBtn = () => {
      const v = $("hero-ambient-video");
      const btn = $("hero-mute-btn");
      if (!v || !btn) return;
      btn.textContent = v.muted ? tr("hero.unmute", "🔇 Unmute") : tr("hero.audioOn", "🔊 Audio On");
    };
    state.syncHeroMuteBtn = syncHeroMuteBtn;
    const scrollToFlagship = () => {
      $("hero-ambient-video")?.pause();
      if (state.allTheaterReels.length) selectTheaterReelById(state.allTheaterReels[0].id, true);
      $("video-theater")?.scrollIntoView({ behavior: "smooth" });
    };
    if ($("btn-hero-watch")) {
      $("btn-hero-watch").onclick = () => {
        const v = $("hero-ambient-video");
        if (!v) return scrollToFlagship();
        $("demo-player")?.pause();
        v.muted = false;
        v.currentTime = 0;
        v.play?.().catch(() => {});
        syncHeroMuteBtn();
        v.scrollIntoView({ behavior: "smooth", block: "center" });
      };
    }
    if ($("btn-hero-theater-jump")) $("btn-hero-theater-jump").onclick = scrollToFlagship;
    if ($("btn-jump-theater-reels")) {
      $("btn-jump-theater-reels").onclick = () => $("video-theater")?.scrollIntoView({ behavior: "smooth" });
    }

    if ($("hero-ambient-video")) {
      const hv = $("hero-ambient-video");
      hv.addEventListener("volumechange", syncHeroMuteBtn);
      hv.addEventListener("play", () => { if (!hv.muted) $("demo-player")?.pause(); });
    }
    if ($("demo-player")) {
      $("demo-player").addEventListener("play", () => $("hero-ambient-video")?.pause());
    }
    if ($("hero-mute-btn")) {
      $("hero-mute-btn").onclick = () => {
        const v = $("hero-ambient-video");
        if (!v) return;
        v.muted = !v.muted;
        if (!v.muted) {
          $("demo-player")?.pause();
          v.play?.().catch(() => {});
        }
        syncHeroMuteBtn();
      };
    }

    if ($("btn-jump-lite")) {
      $("btn-jump-lite").onclick = () => {
        state.caseFilters.dataset = "lite-v0";
        $("dataset-switch")?.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.dataset === "lite-v0"));
        switchTab("casebank");
        if (state.cases.length) applyCaseFilters();
      };
    }

    if ($("btn-refresh-overview")) {
      $("btn-refresh-overview").onclick = () => {
        loadBootstrap(true);
        toast(tr("toast.refreshed", "Refreshed benchmark overview & ledger"));
      };
    }

    $("lb-panel-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.lbPanel = b.dataset.panel;
        $("lb-panel-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderModelLeaderboard();
      };
    });

    // Casebank Explorer Filters
    $("dataset-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.caseFilters.dataset = b.dataset.dataset;
        $("dataset-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        applyCaseFilters();
      };
    });
    $("cat-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.caseFilters.cat = b.dataset.cat;
        $("cat-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        applyCaseFilters();
      };
    });
    $("split-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.caseFilters.split = b.dataset.split;
        $("split-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        applyCaseFilters();
      };
    });
    $("case-visual-switch")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.caseFilters.visual = b.dataset.visual;
        $("case-visual-switch").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderCaseGrid();
      };
    });
    if ($("case-search")) $("case-search").oninput = (e) => { state.caseFilters.q = e.target.value; applyCaseFilters(); };
    if ($("case-tier")) $("case-tier").onchange = (e) => { state.caseFilters.tier = e.target.value; applyCaseFilters(); };
    if ($("case-sort")) $("case-sort").onchange = (e) => { state.caseFilters.sort = e.target.value; applyCaseFilters(); };
    for (const [id, key] of [
      ["flt-evaluated", "evaluated"],
      ["flt-passed", "passed"],
      ["flt-color14", "color14"],
      ["flt-dualbatch", "dualbatch"],
      ["flt-dualarm", "dualarm"],
      ["flt-plates", "plates"],
    ]) {
      if ($(id)) $(id).onchange = (e) => { state.caseFilters[key] = e.target.checked; applyCaseFilters(); };
    }
    if ($("btn-load-more")) $("btn-load-more").onclick = () => { state.caseLimit += 60; renderCaseGrid(); };
    if ($("cm-prev")) $("cm-prev").onclick = () => stepCaseModal(-1);
    if ($("cm-next")) $("cm-next").onclick = () => stepCaseModal(1);

    // Live Wall & Archive
    $("wall-cols")?.querySelectorAll(".seg-btn").forEach((b) => {
      b.onclick = () => {
        state.wallCols = b.dataset.cols;
        $("wall-cols").querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderLiveWall();
      };
    });
    if ($("btn-live-refresh")) {
      $("btn-live-refresh").onclick = () => {
        refreshLive(true);
        refreshSystem();
        toast(tr("toast.synced", "Synced live streams"));
      };
    }
    if ($("btn-clear-pins")) {
      $("btn-clear-pins").onclick = () => {
        state.pinnedRunIds.clear();
        savePins();
        renderLiveWall();
        renderArchive();
      };
    }
    if ($("run-search")) $("run-search").oninput = (e) => { state.runFilters.q = e.target.value; renderArchive(); };
    if ($("run-batch")) $("run-batch").onchange = (e) => { state.runFilters.batch = e.target.value; renderArchive(); };
    if ($("run-model")) $("run-model").onchange = (e) => { state.runFilters.model = e.target.value; renderArchive(); };
    if ($("run-state")) $("run-state").onchange = (e) => { state.runFilters.state = e.target.value; renderArchive(); };
    if ($("run-cat")) $("run-cat").onchange = (e) => { state.runFilters.cat = e.target.value; renderArchive(); };

    // Modals & Command Palette
    if ($("btn-open-cmd")) $("btn-open-cmd").onclick = openCommandPalette;
    if ($("cmd-input")) $("cmd-input").oninput = (e) => renderCmdResults(e.target.value);
    if ($("cmd-modal")) $("cmd-modal").onclick = (e) => { if (e.target === $("cmd-modal")) $("cmd-modal").hidden = true; };

    if ($("lbx-close")) $("lbx-close").onclick = () => { $("lightbox-modal").hidden = true; };
    if ($("lightbox-modal")) $("lightbox-modal").onclick = (e) => { if (e.target === $("lightbox-modal")) $("lightbox-modal").hidden = true; };

    if ($("cm-close")) $("cm-close").onclick = () => { $("case-modal").hidden = true; };
    if ($("case-modal")) $("case-modal").onclick = (e) => { if (e.target === $("case-modal")) $("case-modal").hidden = true; };
    if ($("rm-close")) $("rm-close").onclick = () => { stopReplay(); $("run-modal").hidden = true; state.openRunId = null; };
    if ($("run-modal")) $("run-modal").onclick = (e) => { if (e.target === $("run-modal")) { stopReplay(); $("run-modal").hidden = true; state.openRunId = null; } };

    window.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (e.key === "Escape") {
        if ($("cmd-modal")) $("cmd-modal").hidden = true;
        if ($("lightbox-modal")) $("lightbox-modal").hidden = true;
        if ($("case-modal")) $("case-modal").hidden = true;
        window.CodebrickBlueprintsTab?.closeModal?.();
        stopReplay();
        if ($("run-modal")) $("run-modal").hidden = true;
        state.openRunId = null;
        return;
      }
      if ($("run-modal") && !$("run-modal").hidden && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
        if (e.key === "ArrowLeft") { e.preventDefault(); $("rm-prev")?.click(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); $("rm-next")?.click(); }
        else if (e.key === " ") { e.preventDefault(); $("rm-play")?.click(); }
      } else if ($("case-modal") && !$("case-modal").hidden && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
        if (e.key === "ArrowLeft") { e.preventDefault(); stepCaseModal(-1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); stepCaseModal(1); }
      }
    });

    if ($("rm-slider")) $("rm-slider").oninput = (e) => { stopReplay(); $("rm-follow").checked = false; state.rmIndex = Number(e.target.value); renderRunTurn(); };
    if ($("rm-prev")) $("rm-prev").onclick = () => { stopReplay(); $("rm-follow").checked = false; state.rmIndex = Math.max(0, state.rmIndex - 1); renderRunTurn(); };
    if ($("rm-next")) {
      $("rm-next").onclick = () => {
        stopReplay();
        $("rm-follow").checked = false;
        const maxI = Math.max(0, (state.openRunData?.turns?.length || 1) - 1);
        state.rmIndex = Math.min(maxI, state.rmIndex + 1);
        renderRunTurn();
      };
    }
    if ($("rm-play")) {
      $("rm-play").onclick = () => {
        if (state.rmTimer) { stopReplay(); return; }
        const len = state.openRunData?.turns?.length || 0;
        if (!len) return;
        $("rm-follow").checked = false;
        if (state.rmIndex >= len - 1) state.rmIndex = 0;
        renderRunTurn();
        $("rm-play").textContent = tr("replay.pause", "⏸ Pause");
        state.rmTimer = setInterval(() => {
          const curLen = state.openRunData?.turns?.length || 0;
          if (state.rmIndex >= curLen - 1) { stopReplay(); return; }
          state.rmIndex += 1;
          renderRunTurn();
        }, Number($("rm-speed").value));
      };
    }
    if ($("rm-speed")) $("rm-speed").onchange = () => { if (state.rmTimer) { stopReplay(); $("rm-play").click(); } };
    if ($("rm-overlays")) {
      $("rm-overlays").onchange = (e) => {
        state.rmShowOverlays = e.target.checked;
        renderRunTurn();
      };
    }
    if ($("rm-expand-think")) {
      $("rm-expand-think").onchange = (e) => {
        state.rmThinkUserSet = true;
        state.rmExpandThink = e.target.checked;
        renderRunTurn();
      };
    }
    if ($("rm-view-readable")) $("rm-view-readable").onclick = () => { state.rmPayloadMode = "readable"; renderRunTurn(); };
    if ($("rm-view-raw")) $("rm-view-raw").onclick = () => { state.rmPayloadMode = "raw"; renderRunTurn(); };
    if ($("rm-prev-error")) $("rm-prev-error").onclick = () => jumpTurn(-1, isErrorTurn);
    if ($("rm-next-error")) $("rm-next-error").onclick = () => jumpTurn(1, isErrorTurn);
    if ($("rm-next-action")) $("rm-next-action").onclick = () => jumpTurn(1, isActionTurn);
    for (const [imgId, svgId] of [["rm-head", "rm-head-overlay"], ["rm-wrist", "rm-wrist-overlay"]]) {
      const img = $(imgId);
      if (!img || img.dataset.fitBound) continue;
      img.dataset.fitBound = "1";
      img.addEventListener("load", () => {
        const turns = state.openRunData?.turns || [];
        refreshCamOverlayLayout(turns[state.rmIndex]);
      });
    }
    window.addEventListener("resize", () => {
      if ($("run-modal") && !$("run-modal").hidden) {
        const turns = state.openRunData?.turns || [];
        refreshCamOverlayLayout(turns[state.rmIndex]);
      }
    });
  }

  async function refreshRunChrome() {
    if (!state.openRunId || !$("run-modal") || $("run-modal").hidden) return;
    const followEl = $("rm-follow");
    const wasFollow = Boolean(followEl?.checked);
    const saved = state.rmIndex;
    if (followEl) followEl.checked = false;
    await loadRunModalData(state.openRunId, true);
    state.rmIndex = saved;
    renderRunTurn();
    if (followEl) followEl.checked = wasFollow;
    if ($("rm-play")) $("rm-play").textContent = state.rmTimer ? tr("replay.pause", "⏸ Pause") : tr("replay.play", "▶ Play");
    if ($("rm-pin-btn")) {
      $("rm-pin-btn").textContent = state.pinnedRunIds.has(state.openRunId) ? tr("replay.unpin", "Unpin") : tr("replay.pinToWall", "Pin to Wall");
    }
  }

  function refreshLocalized() {
    const data = state.boot;
    if (data) {
      applySystemTelemetry(data.system);
      const f = data.freeze_v1 || {};
      const l = data.lite_v0 || {};
      const nf = data.noise_floor || {};
      const lc = data.live_counts || { running: 0, success: 0, total: 0 };
      updateLiveBadges(lc);
      const flagship = data.flagship_video || data.hero_reel || (data.demos || [])[0];
      const heroLoop = data.hero_loop;
      if ($("hero-provenance")) {
        const isV4 = Boolean(heroLoop?.v4_ready || String(flagship?.id || "").includes("v4"));
        $("hero-provenance").textContent = isV4 ? tr("hero.provenance1080", "FULL FILM · 1080P") : tr("hero.provenanceFilm", "FULL FILM");
      }
      paintHeroMetrics(f, l, nf, lc);
      const gallery = data.featured_gallery || [];
      if (gallery.length && $("marquee-track")) {
        const cardHtml = (c) => `
        <div class="m-work-card" data-open-case="${esc(c.case)}">
          <div class="m-work-img">
            ${c.thumb_url ? `<img src="${c.thumb_url}" alt="${esc(c.case)}" loading="lazy">` : ""}
            <div class="mw-top">
              <span class="badge badge-${c.category}">${esc(c.case)} · ${c.pieces}p</span>
              <span class="badge badge-${c.split}">${c.split === "heldout" ? esc(tr("badge.ho", "HELD-OUT")) : esc(tr("badge.dev", "DEV"))}</span>
            </div>
          </div>
          <div class="m-work-body">
            <strong>${esc(c.title)}</strong>
            <small>${esc(c.family || tr("case.assembly", "Assembly"))} · ${esc(fmtTheme(c.color_theme))} · ${esc(tr("tier." + c.tier, c.tier))}</small>
          </div>
        </div>`;
        $("marquee-track").innerHTML = gallery.map(cardHtml).join("") + gallery.map(cardHtml).join("");
        $("marquee-track").querySelectorAll("[data-open-case]").forEach((el) => {
          el.onclick = () => openCaseModal(el.dataset.openCase);
        });
      }
      const cats = f.by_category_split || {};
      const pillars = [
        { cat: "A", badge: tr("bento.a.badge", "CATEGORY A · FOUNDATIONS"), title: tr("bento.a.title", "Foundational Geometry"), count: cats.A?.total || 100, desc: tr("bento.a.desc", "2–12 brick canonical topologies, overhangs, and symmetric supports testing fundamental grasp precision and native stud snap."), foot: tr("bento.a.foot", "Dev {dev} / Held-Out {ho}", { dev: cats.A?.dev ?? 80, ho: cats.A?.heldout ?? 20 }) },
        { cat: "B", badge: tr("bento.b.badge", "CATEGORY B · FULL WORKS"), title: tr("bento.b.title", "Long-Horizon Full Builds"), count: cats.B?.total || 127, desc: tr("bento.b.desc", "16–106 piece architectural builds featuring 14-color ABS, 3.2 mm thin plates, and dual-batch tray replenishment against drift."), foot: tr("bento.b.foot", "{n} Dual-Batch Flagships", { n: f.dual_batch_count || 15 }) },
        { cat: "C", badge: tr("bento.c.badge", "CATEGORY C · COMPLETION"), title: tr("bento.c.title", "Zero-Break Completion"), count: cats.C?.total || 95, desc: tr("bento.c.desc", "Extend, roof, or retrofit pre-assembled structures while v2 metrics audit 30 Hz physics trajectories for zero protected-edge breaks."), foot: tr("bento.c.foot", "30 Hz Protected-Edge Audit") },
        { cat: "D", badge: tr("bento.d.badge", "CATEGORY D · BLIND REPAIR"), title: tr("bento.d.title", "Blind Diagnosis & Dual-Arm"), count: cats.D?.total || 62, desc: tr("bento.d.desc", "Paired Fault vs Healthy trials under identical prompts: clear defects with 0 breaks, or prove 0.0 N zero-contact restraint on healthy builds."), foot: tr("bento.d.foot", "{n} Dual-Panda Cooperative", { n: f.dual_panda_count || 8 }) },
      ];
      const pillarAnchors = data.pillar_anchors || {};
      if ($("bento-grid")) {
        $("bento-grid").innerHTML = pillars.map((p) => {
          const anc = pillarAnchors[p.cat];
          return `
          <article class="bento-card" data-jump-cat="${p.cat}">
            <div class="bento-img">
              ${anc?.thumb_url ? `<img src="${anc.thumb_url}" alt="${esc(p.title)}" loading="lazy">` : ""}
              <span class="bento-count">${esc(tr("bento.count", "{n} Tasks", { n: p.count }))}</span>
            </div>
            <div class="bento-body">
              <span class="badge badge-${p.cat}" style="align-self:flex-start">${esc(p.badge)}</span>
              <h3>${esc(p.title)}</h3>
              <p>${esc(p.desc)}</p>
              <div class="bento-foot"><span>${esc(p.foot)}</span><span>${esc(tr("bento.filter", "Filter Explorer →"))}</span></div>
            </div>
          </article>`;
        }).join("");
        $("bento-grid").querySelectorAll("[data-jump-cat]").forEach((el) => {
          el.onclick = () => {
            state.caseFilters.cat = el.dataset.jumpCat;
            $("cat-switch")?.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.cat === el.dataset.jumpCat));
            switchTab("casebank");
            if (state.cases.length) applyCaseFilters();
          };
        });
      }
      if ($("seal-bar")) {
        const seals = [
          [tr("seal.heldout", "Held-Out Seal"), f.heldout_seal_sha256],
          [tr("seal.registry", "Packet Registry"), f.packet_registry_sha256],
          [tr("seal.lite", "Codebrick Lite Seal"), l.lite_v0_seal_sha256],
        ];
        $("seal-bar").innerHTML =
          `<span class="mono" style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:var(--dim)">${esc(tr("seal.caption", "SHA-256 INTEGRITY SEALS (CLICK TO COPY)"))}</span>` +
          seals.map(([name, hash]) => `
          <span class="seal-chip" data-copy="${esc(hash)}" title="${esc(hash)}">
            <strong>${esc(name)}</strong><code>${esc((hash || "").slice(0, 18))}…</code>
          </span>`).join("");
        $("seal-bar").querySelectorAll(".seal-chip").forEach((el) => {
          el.onclick = () => {
            navigator.clipboard?.writeText(el.dataset.copy);
            toast(tr("seal.copied", "Copied {name} SHA-256", { name: el.querySelector("strong").textContent }));
          };
        });
      }
      renderEmbodimentStrip(data.curated_reels || [], f, data.platform_upgrades || null);
      renderPlatformUpgrades(data.platform_upgrades || null);
      if ((data.repair_pairs || []).length) initRepairComparison(data.repair_pairs);
      if (data.walkthrough) initWalkthrough(data.walkthrough, data.pipeline_img_url);
      renderScalingChart(data.scaling_curve || []);
      renderComposition(f, nf);
      renderTheater(flagship, data.curated_reels || [], { keepSelection: true });
      renderModelLeaderboard();
      renderBatchesTable(data.batches || []);
      state.refreshHeroBlueprint?.();
    }
    state.syncHeroMuteBtn?.();
    if (state.cases.length) renderCaseGrid();
    if ($("case-modal") && !$("case-modal").hidden && state.openCase?.case) {
      openCaseModal(state.openCase.case, state.caseViewId || null);
    }
    if (state.runs.length) {
      populateRunFilters();
      renderLiveWall();
      renderArchive();
    }
    if ($("run-modal") && !$("run-modal").hidden && state.openRunId) refreshRunChrome();
    else if ($("rm-play")) $("rm-play").textContent = tr("replay.play", "▶ Play");
    if ($("cmd-modal") && !$("cmd-modal").hidden) renderCmdResults($("cmd-input")?.value || "");
  }

  async function boot() {
    bindEvents();
    if (window.CodebrickI18n) window.CodebrickI18n.onChange(() => { refreshLocalized(); });
    const rawHash = location.hash.replace("#", "");
    const [initialTab, initialSub] = rawHash.split("/");
    await loadBootstrap(false);
    if (["overview", "casebank", "blueprints", "live"].includes(initialTab)) {
      switchTab(initialTab);
      if (initialTab === "blueprints" && initialSub) {
        window.CodebrickBlueprintsTab?.onActivate?.(decodeURIComponent(initialSub));
      }
    }
    if (!IS_STATIC) {
      state.pollTimer = setInterval(() => {
        if (state.tab === "live") refreshSystem();
        if ($("live-auto-refresh")?.checked && (state.tab === "live" || ($("run-modal") && !$("run-modal").hidden))) {
          refreshLive(false);
        }
      }, 2500);
    } else if ($("live-auto-refresh")) {
      $("live-auto-refresh").checked = false;
      const lbl = $("live-auto-refresh").closest("label");
      if (lbl) lbl.hidden = true;
    }
  }

  boot();
})();
