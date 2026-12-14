/* Codebrick Studio — CAD-Grade Interactive 360° 3D Blueprint Engine */
(() => {
  "use strict";

  const BRICK_COLORS = {
    red: "#e03131",
    green: "#1b8a4b",
    blue: "#2266cc",
    yellow: "#f2c21a",
    white: "#f1f5f9",
    black: "#252c37",
    orange: "#f26d21",
    gray: "#94a3b8",
    light_gray: "#cbd5e1",
    dark_gray: "#4b5563",
    tan: "#d9be92",
    brown: "#7c4a26",
    dark_blue: "#1d3f7a",
    teal: "#14b8a6",
    dark_red: "#9b1c1c",
    dark_green: "#166534",
    sand_green: "#749c85",
    sand_blue: "#64849e",
    lime: "#84cc16",
    azure: "#0ea5e9",
    coral: "#fb7185",
    lavender: "#a78bfa",
    gold: "#eab308",
  };

  // 1 plate = 3.2 mm, 1 stud pitch = 8.0 mm => exact LEGO aspect ratio 0.4
  const PLATE_TO_STUD = 0.4;
  const EPS = 1e-4;

  const CAMERA_PRESETS = {
    iso: { az: 0.68, el: 0.54, zoom: 1.0 },
    front: { az: 0.0, el: 0.24, zoom: 1.04 },
    side: { az: Math.PI / 2, el: 0.28, zoom: 1.04 },
    top: { az: 0.0, el: 1.42, zoom: 1.02 },
  };

  function parseHex(hex) {
    const clean = (hex || "#64748b").replace("#", "");
    const n = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shadeHex(hex, factor, add = 0) {
    const [r, g, b] = parseHex(hex);
    const rr = Math.min(255, Math.max(0, Math.round(r * factor + add)));
    const gg = Math.min(255, Math.max(0, Math.round(g * factor + add)));
    const bb = Math.min(255, Math.max(0, Math.round(b * factor + add)));
    return `rgb(${rr},${gg},${bb})`;
  }

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function normalizeBricks(rawBricks, protectedIds) {
    const protSet = new Set(protectedIds || []);
    const list = (rawBricks || []).map((b, idx) => {
      let [w, h] = b.dimensions_studs || [2, 2];
      w = Math.max(1, Number(w) || 2);
      h = Math.max(1, Number(h) || 2);
      if ((b.yaw_index || 0) % 2) [w, h] = [h, w];
      const [bx, by] = b.center_xy_studs || [0, 0];
      const layerNum = Number.isFinite(Number(b.layer)) ? Number(b.layer) : 0;
      const layerInt = Math.floor(layerNum);
      const z0p = b.z_plates != null ? Number(b.z_plates) : layerNum * 3;
      const hp = b.height_plates != null ? Number(b.height_plates) : 3;
      const z1p = z0p + hp;
      const x0 = Number(bx) - w / 2;
      const x1 = Number(bx) + w / 2;
      const y0 = Number(by) - h / 2;
      const y1 = Number(by) + h / 2;
      return {
        idx,
        id: b.id || `brick_${idx}`,
        type: b.type || `${w}x${h}${hp === 1 ? "_plate" : "_brick"}`,
        colorName: b.color || "gray",
        hex: BRICK_COLORS[b.color] || "#64748b",
        w,
        h,
        heightPlates: hp,
        bx: Number(bx),
        by: Number(by),
        x0,
        x1,
        y0,
        y1,
        z0p,
        z1p,
        z0: z0p * PLATE_TO_STUD,
        z1: z1p * PLATE_TO_STUD,
        layer: layerInt,
        isProtected: protSet.has(b.id),
      };
    });

    list.sort((a, b) => a.z0p - b.z0p || a.layer - b.layer || a.y0 - b.y0 || a.x0 - b.x0);
    return list;
  }

  function buildAdjacency(connections) {
    const map = new Map();
    for (const pair of connections || []) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const [a, b] = pair;
      if (!map.has(a)) map.set(a, new Set());
      if (!map.has(b)) map.set(b, new Set());
      map.get(a).add(b);
      map.get(b).add(a);
    }
    return map;
  }

  // Exact orthographic painter's DAG order for disjoint 3D AABBs at any azimuth
  function sortBricksForAzimuth(bricks, az) {
    const n = bricks.length;
    if (n <= 1) return bricks;

    const sinA = Math.sin(az);
    const cosA = Math.cos(az);
    const sX = sinA >= 0 ? 1 : -1;
    const sY = cosA >= 0 ? 1 : -1;

    const uxmin = new Float64Array(n);
    const uxmax = new Float64Array(n);
    const uymin = new Float64Array(n);
    const uymax = new Float64Array(n);
    const uzmin = new Float64Array(n);
    const uzmax = new Float64Array(n);
    const keyDepth = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const b = bricks[i];
      if (sX > 0) {
        uxmin[i] = b.x0;
        uxmax[i] = b.x1;
      } else {
        uxmin[i] = -b.x1;
        uxmax[i] = -b.x0;
      }
      if (sY > 0) {
        uymin[i] = b.y0;
        uymax[i] = b.y1;
      } else {
        uymin[i] = -b.y1;
        uymax[i] = -b.y0;
      }
      uzmin[i] = b.z0;
      uzmax[i] = b.z1;
      keyDepth[i] = b.bx * sinA + b.by * cosA + b.z0 * 0.6;
    }

    const adj = Array.from({ length: n }, () => []);
    const indeg = new Int32Array(n);

    for (let i = 0; i < n; i++) {
      const ax0 = uxmin[i], ax1 = uxmax[i];
      const ay0 = uymin[i], ay1 = uymax[i];
      const az0 = uzmin[i], az1 = uzmax[i];
      for (let j = i + 1; j < n; j++) {
        const bx0 = uxmin[j], bx1 = uxmax[j];
        const by0 = uymin[j], by1 = uymax[j];
        const bz0 = uzmin[j], bz1 = uzmax[j];

        const iBehindX = ax1 <= bx0 + EPS;
        const jBehindX = bx1 <= ax0 + EPS;
        const iBehindY = ay1 <= by0 + EPS;
        const jBehindY = by1 <= ay0 + EPS;
        const iBehindZ = az1 <= bz0 + EPS;
        const jBehindZ = bz1 <= az0 + EPS;

        const iBeforeJ = (iBehindX || iBehindY || iBehindZ) && !jBehindX && !jBehindY && !jBehindZ;
        const jBeforeI = (jBehindX || jBehindY || jBehindZ) && !iBehindX && !iBehindY && !iBehindZ;

        if (iBeforeJ) {
          adj[i].push(j);
          indeg[j]++;
        } else if (jBeforeI) {
          adj[j].push(i);
          indeg[i]++;
        }
      }
    }

    const order = [];
    const ready = [];
    for (let i = 0; i < n; i++) {
      if (indeg[i] === 0) ready.push(i);
    }
    ready.sort((a, b) => keyDepth[b] - keyDepth[a]);

    while (ready.length) {
      const u = ready.pop();
      order.push(bricks[u]);
      const edges = adj[u];
      for (let k = 0; k < edges.length; k++) {
        const v = edges[k];
        if (--indeg[v] === 0) {
          const dv = keyDepth[v];
          let lo = 0, hi = ready.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (keyDepth[ready[mid]] > dv) lo = mid + 1;
            else hi = mid;
          }
          ready.splice(lo, 0, v);
        }
      }
    }

    if (order.length < n) {
      const seen = new Set(order);
      const rest = bricks.filter((b) => !seen.has(b));
      rest.sort((a, b) => (a.z0 - b.z0) || ((a.bx * sinA + a.by * cosA) - (b.bx * sinA + b.by * cosA)));
      for (const b of rest) order.push(b);
    }
    return order;
  }

  class Blueprint3DViewer {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      const attrW = Number(canvas.getAttribute("width")) || 760;
      const attrH = Number(canvas.getAttribute("height")) || 460;
      this._baseAspect = attrW / Math.max(1, attrH);
      this.theme = options.theme || "dark";
      this.autoRotate = options.autoRotate !== false;
      this.rotateSpeed = options.rotateSpeed ?? 0.18;
      this.elevation = options.elevation ?? 0.54;
      this.azimuth = options.azimuth ?? 0.68;
      this.zoom = options.zoom ?? 1.0;
      this.exploded = options.exploded ?? 0.0; // 0..1 vertical layer gap
      this.showProtected = Boolean(options.showProtected);
      this.showHud = options.showHud !== false;
      this.onStateChange = options.onStateChange || null;
      this.onBrickHover = options.onBrickHover || null;
      this.onBrickSelect = options.onBrickSelect || null;

      this.bricks = [];
      this.connections = new Map();
      this.baseplate = [20, 20];
      this.maxLayer = 0;
      this.filterLayer = 0;
      this.bounds = { cx: 0, cy: 0, cz: 0, radiusXY: 10, maxZ: 5 };

      // Auto-build state
      this.autoBuilding = false;
      this.buildProgress = 0;
      this.buildRate = 12;
      this.buildHoldTimer = 0;

      // Smooth camera transition target
      this._camTarget = null;

      // Hit-testing & selection
      this._hitPolys = []; // front-to-back [{ brick, polys }]
      this.hoveredBrickId = null;
      this.selectedBrickId = null;

      // Drag / inertia state
      this._dragging = false;
      this._dragMoved = false;
      this._downX = 0;
      this._downY = 0;
      this._lastX = 0;
      this._lastY = 0;
      this._velAz = 0;
      this._idleResumeAt = 0;

      // Loop & visibility state
      this._rafId = null;
      this._lastTs = 0;
      this._inView = true;
      this._destroyed = false;
      this._needsRedraw = true;

      this._bindPointer();
      this._bindVisibility();
      this._startLoop();
    }

    _setupHiDPI() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = this.canvas.clientWidth || Number(this.canvas.getAttribute("width")) || 760;
      const cssH = Math.max(1, Math.round(cssW / this._baseAspect));
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: cssW, h: cssH };
    }

    _pickBrick(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      for (let i = this._hitPolys.length - 1; i >= 0; i--) {
        const entry = this._hitPolys[i];
        if (px < entry.minX || px > entry.maxX || py < entry.minY || py > entry.maxY) continue;
        for (const poly of entry.polys) {
          if (pointInPoly(px, py, poly)) return entry.brick;
        }
      }
      return null;
    }

    _brickPayload(brick) {
      if (!brick) return null;
      const nbrs = this.connections.get(brick.id);
      return {
        id: brick.id,
        type: brick.type,
        colorName: brick.colorName,
        hex: brick.hex,
        w: brick.w,
        h: brick.h,
        heightPlates: brick.heightPlates,
        layer: brick.layer,
        zPlates: brick.z0p,
        isProtected: brick.isProtected,
        neighbors: nbrs ? [...nbrs].sort() : [],
      };
    }

    _bindPointer() {
      const c = this.canvas;
      c.style.cursor = "grab";
      c.style.touchAction = "pan-y";

      this._onDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        this._dragging = true;
        this._dragMoved = false;
        this._camTarget = null;
        this._downX = e.clientX;
        this._downY = e.clientY;
        this._lastX = e.clientX;
        this._lastY = e.clientY;
        this._velAz = 0;
        c.style.cursor = "grabbing";
        try { c.setPointerCapture(e.pointerId); } catch (_) {}
      };

      this._onMove = (e) => {
        if (this._dragging) {
          const dx = e.clientX - this._lastX;
          const dy = e.clientY - this._lastY;
          if (Math.hypot(e.clientX - this._downX, e.clientY - this._downY) > 4) {
            this._dragMoved = true;
          }
          this._lastX = e.clientX;
          this._lastY = e.clientY;
          const dAz = dx * 0.0085;
          this.azimuth = (this.azimuth + dAz) % (Math.PI * 2);
          this.elevation = Math.max(0.18, Math.min(1.45, this.elevation + dy * 0.0045));
          this._velAz = dAz * 32;
          this._idleResumeAt = performance.now() + 2800;
          this._needsRedraw = true;
          return;
        }
        // Hover brick pick when cursor is over canvas
        if (e.target === c) {
          const hit = this._pickBrick(e.clientX, e.clientY);
          const nextId = hit ? hit.id : null;
          if (nextId !== this.hoveredBrickId) {
            this.hoveredBrickId = nextId;
            c.style.cursor = nextId ? "pointer" : "grab";
            this._needsRedraw = true;
            this.onBrickHover?.(this._brickPayload(hit));
          }
        }
      };

      this._onLeave = () => {
        if (this.hoveredBrickId !== null) {
          this.hoveredBrickId = null;
          this._needsRedraw = true;
          this.onBrickHover?.(null);
        }
      };

      this._onUp = (e) => {
        if (!this._dragging) return;
        this._dragging = false;
        c.style.cursor = this.hoveredBrickId ? "pointer" : "grab";
        this._idleResumeAt = performance.now() + 2600;
        try { c.releasePointerCapture(e.pointerId); } catch (_) {}
        if (!this._dragMoved) {
          const hit = this._pickBrick(e.clientX, e.clientY);
          const nextSel = hit ? (this.selectedBrickId === hit.id ? null : hit.id) : null;
          this.selectedBrickId = nextSel;
          this._needsRedraw = true;
          this.onBrickSelect?.(nextSel ? this._brickPayload(hit) : null);
        }
      };

      this._onWheel = (e) => {
        // Require pointer over canvas; prevent page scroll only while zooming inside bounds
        e.preventDefault();
        this._camTarget = null;
        const factor = Math.exp(-e.deltaY * 0.0012);
        this.zoom = Math.max(0.58, Math.min(2.4, this.zoom * factor));
        this._idleResumeAt = performance.now() + 2200;
        this._needsRedraw = true;
      };

      this._onDblClick = () => {
        this.setCameraPreset("iso");
      };

      c.addEventListener("pointerdown", this._onDown);
      c.addEventListener("pointerleave", this._onLeave);
      c.addEventListener("wheel", this._onWheel, { passive: false });
      window.addEventListener("pointermove", this._onMove);
      window.addEventListener("pointerup", this._onUp);
      window.addEventListener("pointercancel", this._onUp);
      c.addEventListener("dblclick", this._onDblClick);
    }

    _bindVisibility() {
      if (typeof IntersectionObserver !== "undefined") {
        this._io = new IntersectionObserver(
          (entries) => {
            this._inView = entries.some((en) => en.isIntersecting);
            if (this._inView) {
              this._lastTs = performance.now();
              this._needsRedraw = true;
            }
          },
          { threshold: 0.02 }
        );
        this._io.observe(this.canvas);
      }
      this._onResize = () => { this._needsRedraw = true; };
      window.addEventListener("resize", this._onResize);
    }

    setCameraPreset(name) {
      const preset = CAMERA_PRESETS[name] || CAMERA_PRESETS.iso;
      this._camTarget = { ...preset };
      this._velAz = 0;
      this._idleResumeAt = performance.now() + (name === "iso" ? 3200 : 8000);
      this._needsRedraw = true;
    }

    setZoom(val) {
      this._camTarget = null;
      this.zoom = Math.max(0.58, Math.min(2.4, Number(val) || 1.0));
      this._needsRedraw = true;
    }

    setExploded(val) {
      this.exploded = Math.max(0, Math.min(1, Number(val) || 0));
      this._needsRedraw = true;
      this._emitState();
    }

    setBlueprint(bp, opts = {}) {
      const rawBricks = bp?.bricks || [];
      const protIds = bp?.protected_ids || opts.protectedIds || [];
      this.bricks = normalizeBricks(rawBricks, protIds);
      this.connections = buildAdjacency(bp?.connections || opts.connections || []);
      this.hoveredBrickId = null;
      this.selectedBrickId = null;
      this.onBrickSelect?.(null);
      this.onBrickHover?.(null);

      this.baseplate = Array.isArray(bp?.baseplate_studs) && bp.baseplate_studs.length === 2
        ? [Number(bp.baseplate_studs[0]) || 20, Number(bp.baseplate_studs[1]) || 20]
        : [20, 20];

      this.maxLayer = this.bricks.reduce((m, b) => Math.max(m, b.layer), 0);
      this.filterLayer = opts.maxLayer != null ? Math.min(this.maxLayer, Number(opts.maxLayer)) : this.maxLayer;

      if (this.bricks.length) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 0;
        for (const b of this.bricks) {
          if (b.x0 < minX) minX = b.x0;
          if (b.x1 > maxX) maxX = b.x1;
          if (b.y0 < minY) minY = b.y0;
          if (b.y1 > maxY) maxY = b.y1;
          if (b.z1 > maxZ) maxZ = b.z1;
        }
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const halfW = Math.max(4, (maxX - minX) * 0.5);
        const halfH = Math.max(4, (maxY - minY) * 0.5);
        const reqBpW = Math.max(this.baseplate[0], Math.ceil(Math.max(Math.abs(minX), Math.abs(maxX)) * 2) + 2);
        const reqBpH = Math.max(this.baseplate[1], Math.ceil(Math.max(Math.abs(minY), Math.abs(maxY)) * 2) + 2);
        this.baseplate = [Math.min(32, reqBpW), Math.min(32, reqBpH)];
        this.bounds = {
          cx,
          cy,
          cz: maxZ * 0.45,
          radiusXY: Math.hypot(halfW, halfH),
          maxZ: Math.max(2, maxZ),
        };
      } else {
        this.bounds = { cx: 0, cy: 0, cz: 1, radiusXY: 10, maxZ: 4 };
      }

      this.buildRate = Math.max(6, this.bricks.length / 6.5);
      this.buildHoldTimer = 0;

      if (opts.autoBuild) {
        this.autoBuilding = true;
        this.buildProgress = opts.startProgress != null
          ? Math.max(1, Math.min(this.bricks.length, Number(opts.startProgress)))
          : 1;
      } else {
        this.autoBuilding = false;
        this.buildProgress = this.bricks.length;
      }

      this._needsRedraw = true;
      this._emitState();
      this.render();
    }

    setMaxLayer(layer) {
      this.autoBuilding = false;
      this.filterLayer = Math.max(0, Math.min(this.maxLayer, Number(layer)));
      this.buildProgress = this.bricks.length;
      this._needsRedraw = true;
      this._emitState();
      this.render();
    }

    setShowProtected(flag) {
      this.showProtected = Boolean(flag);
      this._needsRedraw = true;
      this.render();
    }

    setAutoBuild(active) {
      this.autoBuilding = Boolean(active);
      if (this.autoBuilding) {
        if (this.buildProgress >= this.bricks.length - 0.5) {
          this.buildProgress = 0.2;
        }
        this.filterLayer = this.maxLayer;
        this.buildHoldTimer = 0;
      } else {
        const vis = this._getVisibleBricks();
        this.filterLayer = vis.length ? vis[vis.length - 1].layer : this.maxLayer;
        this.buildProgress = this.bricks.length;
      }
      this._needsRedraw = true;
      this._emitState();
    }

    toggleAutoBuild() {
      this.setAutoBuild(!this.autoBuilding);
      return this.autoBuilding;
    }

    _getVisibleBricks() {
      if (this.autoBuilding) {
        const count = Math.max(0, Math.min(this.bricks.length, Math.ceil(this.buildProgress)));
        return this.bricks.slice(0, count);
      }
      return this.bricks.filter((b) => b.layer <= this.filterLayer);
    }

    _emitState() {
      if (!this.onStateChange) return;
      const vis = this._getVisibleBricks();
      const curLayer = vis.length ? vis.reduce((m, b) => Math.max(m, b.layer), 0) : 0;
      this.onStateChange({
        visibleCount: vis.length,
        totalCount: this.bricks.length,
        currentLayer: curLayer,
        maxLayer: this.maxLayer,
        autoBuilding: this.autoBuilding,
        exploded: this.exploded,
        zoom: this.zoom,
      });
    }

    _startLoop() {
      this._lastTs = performance.now();
      const tick = (now) => {
        if (this._destroyed) return;
        this._rafId = requestAnimationFrame(tick);
        if (document.hidden || !this._inView || this.canvas.offsetParent === null) {
          this._lastTs = now;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTs) / 1000));
        this._lastTs = now;

        let changed = false;

        // Smooth camera preset interpolation
        if (this._camTarget) {
          const k = 1 - Math.exp(-9.5 * dt);
          const dAz = Math.atan2(Math.sin(this._camTarget.az - this.azimuth), Math.cos(this._camTarget.az - this.azimuth));
          const dEl = this._camTarget.el - this.elevation;
          const dZm = this._camTarget.zoom - this.zoom;
          this.azimuth = (this.azimuth + dAz * k) % (Math.PI * 2);
          this.elevation += dEl * k;
          this.zoom += dZm * k;
          changed = true;
          if (Math.abs(dAz) < 0.002 && Math.abs(dEl) < 0.002 && Math.abs(dZm) < 0.003) {
            this.azimuth = this._camTarget.az;
            this.elevation = this._camTarget.el;
            this.zoom = this._camTarget.zoom;
            this._camTarget = null;
          }
        } else if (!this._dragging && Math.abs(this._velAz) > 0.004) {
          this.azimuth = (this.azimuth + this._velAz * dt) % (Math.PI * 2);
          this._velAz *= Math.pow(0.06, dt);
          changed = true;
        } else if (!this._dragging && this.autoRotate && !this.selectedBrickId && now >= this._idleResumeAt) {
          this.azimuth = (this.azimuth + this.rotateSpeed * dt) % (Math.PI * 2);
          changed = true;
        }

        if (this.autoBuilding && this.bricks.length > 0) {
          if (this.buildProgress < this.bricks.length) {
            const prevCount = Math.ceil(this.buildProgress);
            this.buildProgress = Math.min(this.bricks.length, this.buildProgress + this.buildRate * dt);
            changed = true;
            if (Math.ceil(this.buildProgress) !== prevCount) {
              this._emitState();
            }
          } else {
            this.buildHoldTimer += dt;
            if (this.buildHoldTimer > 3.6) {
              this.buildHoldTimer = 0;
              this.buildProgress = 0.2;
              this._emitState();
              changed = true;
            }
          }
        }

        if (changed || this._needsRedraw) {
          this._needsRedraw = false;
          this.render();
        }
      };
      this._rafId = requestAnimationFrame(tick);
    }

    render() {
      const { w, h } = this._setupHiDPI();
      const ctx = this.ctx;
      const isDark = this.theme !== "light";

      ctx.clearRect(0, 0, w, h);
      if (isDark) {
        // Obsidian Studio radial spotlight over fine architectural dot-grid
        const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 16, w * 0.5, h * 0.52, Math.max(w, h) * 0.56);
        glow.addColorStop(0, "rgba(20, 184, 166, 0.13)");
        glow.addColorStop(0.45, "rgba(56, 189, 248, 0.05)");
        glow.addColorStop(1, "rgba(7, 10, 15, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = "#0b1018";
        ctx.fillRect(0, 0, w, h);
      }

      const az = this.azimuth;
      const el = this.elevation;
      const sinA = Math.sin(az);
      const cosA = Math.cos(az);
      const sinE = Math.sin(el);
      const cosE = Math.cos(el);

      const [bpW, bpH] = this.baseplate;
      const explodeSpan = this.exploded * this.maxLayer * 1.15;
      const effMaxZ = this.bounds.maxZ + explodeSpan;
      const effR = Math.max(this.bounds.radiusXY * 1.18, Math.hypot(bpW, bpH) * 0.42);
      const spanX = effR * 2.15;
      const spanY = effR * 2.0 * sinE + effMaxZ * cosE * 1.24 + 2.0;
      const baseScale = Math.min((w * 0.84) / Math.max(6, spanX), (h * 0.78) / Math.max(5, spanY), 28);
      const scale = baseScale * this.zoom;

      const centerX = w * 0.5;
      const centerY = h * 0.57 + (effMaxZ * cosE * scale) * 0.34;
      const refX = this.bounds.cx * 0.4;
      const refY = this.bounds.cy * 0.4;

      const proj = (x, y, z) => {
        const dx = x - refX;
        const dy = y - refY;
        const rx = dx * cosA - dy * sinA;
        const ry = dx * sinA + dy * cosA;
        return [
          centerX + rx * scale,
          centerY + ry * sinE * scale - z * cosE * scale,
        ];
      };

      const drawQuad = (pts, fill, stroke, lw = 0.8) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
      };

      // 2. Isometric Precision Baseplate Slab
      const bx0 = -bpW / 2, bx1 = bpW / 2, by0 = -bpH / 2, by1 = bpH / 2;
      const plateThick = 0.46;
      const topCorners = [
        proj(bx0, by0, 0),
        proj(bx1, by0, 0),
        proj(bx1, by1, 0),
        proj(bx0, by1, 0),
      ];
      const botCorners = [
        proj(bx0, by0, -plateThick),
        proj(bx1, by0, -plateThick),
        proj(bx1, by1, -plateThick),
        proj(bx0, by1, -plateThick),
      ];

      // Ambient contact shadow under baseplate
      ctx.save();
      ctx.filter = "blur(8px)";
      ctx.beginPath();
      ctx.moveTo(botCorners[0][0], botCorners[0][1] + 9);
      ctx.lineTo(botCorners[1][0], botCorners[1][1] + 9);
      ctx.lineTo(botCorners[2][0], botCorners[2][1] + 9);
      ctx.lineTo(botCorners[3][0], botCorners[3][1] + 9);
      ctx.closePath();
      ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
      ctx.fill();
      ctx.restore();

      // Baseplate side edges facing viewer
      if (sinA > 0) drawQuad([topCorners[1], topCorners[2], botCorners[2], botCorners[1]], "#121a26", "rgba(148,163,184,0.22)", 0.9);
      else drawQuad([topCorners[0], topCorners[3], botCorners[3], botCorners[0]], "#121a26", "rgba(148,163,184,0.22)", 0.9);
      if (cosA > 0) drawQuad([topCorners[3], topCorners[2], botCorners[2], botCorners[3]], "#182334", "rgba(148,163,184,0.22)", 0.9);
      else drawQuad([topCorners[0], topCorners[1], botCorners[1], botCorners[0]], "#182334", "rgba(148,163,184,0.22)", 0.9);

      // Baseplate top surface
      drawQuad(topCorners, "rgba(21, 30, 44, 0.96)", "rgba(20, 184, 166, 0.34)", 1.15);

      // Crisp 2-stud precision grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.11)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let gx = bx0 + 2; gx < bx1; gx += 2) {
        const a = proj(gx, by0, 0), b = proj(gx, by1, 0);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      for (let gy = by0 + 2; gy < by1; gy += 2) {
        const a = proj(bx0, gy, 0), b = proj(bx1, gy, 0);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();

      // 3. Visible bricks sorted accurately for current azimuth
      const visibleRaw = this._getVisibleBricks();
      this._hitPolys = [];
      if (!visibleRaw.length) {
        this._drawHud(ctx, w, h, 0);
        return;
      }

      // Skip occlusion culling when exploded so separated layers reveal all studs cleanly
      const occupiedStuds = new Set();
      if (this.exploded < 0.04) {
        for (let i = 0; i < visibleRaw.length; i++) {
          const b = visibleRaw[i];
          if (this.autoBuilding && i === visibleRaw.length - 1 && (this.buildProgress - Math.floor(this.buildProgress)) < 0.85) {
            continue;
          }
          const zKey = Math.round(b.z0p);
          for (let ix = 0; ix < b.w; ix++) {
            for (let iy = 0; iy < b.h; iy++) {
              const sx = Math.round((b.x0 + ix + 0.5) * 2);
              const sy = Math.round((b.y0 + iy + 0.5) * 2);
              occupiedStuds.add(`${sx},${sy},${zKey}`);
            }
          }
        }
      }

      const sorted = sortBricksForAzimuth(visibleRaw, az);
      const lastBuildIdx = this.autoBuilding ? visibleRaw.length - 1 : -1;
      const lastBrick = lastBuildIdx >= 0 ? visibleRaw[lastBuildIdx] : null;
      const frac = this.autoBuilding ? (this.buildProgress - Math.floor(this.buildProgress)) : 1;

      const activeId = this.selectedBrickId || this.hoveredBrickId;
      const activeNeighbors = activeId ? (this.connections.get(activeId) || new Set()) : null;

      const faceShade = (nx, ny) => {
        const rxNorm = nx * cosA - ny * sinA;
        return 0.78 - rxNorm * 0.14;
      };

      const studRx = scale * 0.27;
      const studRy = studRx * sinE;
      const studH = Math.max(1.2, scale * 0.20 * cosE);
      const drawDetailedStuds = scale >= 6.2;

      for (let i = 0; i < sorted.length; i++) {
        const b = sorted[i];
        let dropOffset = b.layer * this.exploded * 1.15;
        let alpha = 1;
        if (lastBrick && b === lastBrick && this.buildProgress < this.bricks.length) {
          const t = Math.min(1, Math.max(0, frac === 0 ? 1 : frac));
          const eased = 1 - Math.pow(1 - t, 3);
          dropOffset += (1 - eased) * 1.15;
          alpha = 0.25 + 0.75 * eased;
        }

        const isSelected = this.selectedBrickId === b.id;
        const isHovered = this.hoveredBrickId === b.id;
        const isNeighbor = activeNeighbors ? activeNeighbors.has(b.id) : false;

        // Subtle dim for non-focused bricks when a brick is actively selected
        if (this.selectedBrickId && !isSelected && !isNeighbor) {
          alpha *= 0.36;
        }

        const z0 = b.z0 + dropOffset;
        const z1 = b.z1 + dropOffset;
        const { x0, x1, y0, y1, hex } = b;

        const isProt = this.showProtected && b.isProtected;
        let strokeCol = b.colorName === "black" ? "rgba(255,255,255,0.22)" : "rgba(5, 9, 15, 0.52)";
        let strokeW = 0.75;
        if (isProt) { strokeCol = "#14b8a6"; strokeW = 1.5; }
        if (isNeighbor) { strokeCol = "#f59e0b"; strokeW = 1.6; }
        if (isHovered || isSelected) { strokeCol = "#2dd4bf"; strokeW = 2.0; }

        if (alpha < 0.99) {
          ctx.save();
          ctx.globalAlpha = alpha;
        }

        const qX = sinA >= 0
          ? [proj(x1, y0, z1), proj(x1, y1, z1), proj(x1, y1, z0), proj(x1, y0, z0)]
          : [proj(x0, y0, z1), proj(x0, y1, z1), proj(x0, y1, z0), proj(x0, y0, z0)];
        drawQuad(qX, shadeHex(hex, faceShade(sinA >= 0 ? 1 : -1, 0)), strokeCol, strokeW);

        const qY = cosA >= 0
          ? [proj(x0, y1, z1), proj(x1, y1, z1), proj(x1, y1, z0), proj(x0, y1, z0)]
          : [proj(x0, y0, z1), proj(x1, y0, z1), proj(x1, y0, z0), proj(x0, y0, z0)];
        drawQuad(qY, shadeHex(hex, faceShade(0, cosA >= 0 ? 1 : -1)), strokeCol, strokeW);

        const topQ = [proj(x0, y0, z1), proj(x1, y0, z1), proj(x1, y1, z1), proj(x0, y1, z1)];
        drawQuad(topQ, shadeHex(hex, 1.04, 6), strokeCol, strokeW);

        // Specular bevel highlight on top rim
        ctx.strokeStyle = (isHovered || isSelected) ? "rgba(45, 212, 191, 0.9)" : (b.colorName === "white" ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.22)");
        ctx.lineWidth = (isHovered || isSelected) ? 1.4 : 0.65;
        ctx.beginPath();
        ctx.moveTo(topQ[0][0], topQ[0][1]);
        ctx.lineTo(topQ[1][0], topQ[1][1]);
        ctx.lineTo(topQ[2][0], topQ[2][1]);
        ctx.stroke();

        // Register hit polygons for pointer picking
        const allPts = [...qX, ...qY, ...topQ];
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of allPts) {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
        }
        this._hitPolys.push({ brick: b, polys: [topQ, qX, qY], minX, maxX, minY, maxY });

        // LEGO Studs with subtle clearcoat highlight
        if (scale >= 4.0) {
          const zTopKey = Math.round(b.z1p);
          const studSideCol = shadeHex(hex, 0.76);
          const studTopCol = shadeHex(hex, 1.1, 10);
          const studRimCol = b.colorName === "black" ? "rgba(255,255,255,0.24)" : "rgba(0,0,0,0.26)";

          for (let ix = 0; ix < b.w; ix++) {
            for (let iy = 0; iy < b.h; iy++) {
              const cxStud = x0 + ix + 0.5;
              const cyStud = y0 + iy + 0.5;
              if (occupiedStuds.has(`${Math.round(cxStud * 2)},${Math.round(cyStud * 2)},${zTopKey}`)) {
                continue;
              }
              const [sx, sy] = proj(cxStud, cyStud, z1);
              if (drawDetailedStuds) {
                ctx.fillStyle = studSideCol;
                ctx.beginPath();
                ctx.ellipse(sx, sy, studRx, studRy, 0, 0, Math.PI);
                ctx.lineTo(sx - studRx, sy - studH);
                ctx.ellipse(sx, sy - studH, studRx, studRy, 0, Math.PI, 0, true);
                ctx.closePath();
                ctx.fill();

                ctx.fillStyle = studTopCol;
                ctx.beginPath();
                ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = studRimCol;
                ctx.lineWidth = 0.55;
                ctx.stroke();

                // Tiny clearcoat specular crescent
                ctx.strokeStyle = "rgba(255,255,255,0.32)";
                ctx.lineWidth = 0.55;
                ctx.beginPath();
                ctx.ellipse(sx, sy - studH, studRx * 0.72, studRy * 0.72, 0, Math.PI * 1.1, Math.PI * 1.75);
                ctx.stroke();
              } else {
                ctx.fillStyle = studTopCol;
                ctx.beginPath();
                ctx.ellipse(sx, sy - studH * 0.6, Math.max(1.2, studRx), Math.max(0.7, studRy), 0, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }

        if (alpha < 0.99) {
          ctx.restore();
        }
      }

      this._drawHud(ctx, w, h, visibleRaw.length);
    }

    _drawHud(ctx, w, h, visibleCount) {
      if (!this.showHud) return;
      const deg = ((Math.round((this.azimuth * 180) / Math.PI) % 360) + 360) % 360;
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

      const rightTxt = `AZ ${String(deg).padStart(3, "0")}° · ${this.zoom.toFixed(1)}× · ${visibleCount}/${this.bricks.length} PCS`;
      const tw = ctx.measureText(rightTxt).width;
      ctx.fillStyle = "rgba(45, 212, 191, 0.88)";
      ctx.fillText(rightTxt, w - tw - 14, h - 13);

      const availLeft = w - tw - 44;
      const candidates = [
        "DRAG 360° · SCROLL ZOOM · CLICK BRICK TO INSPECT",
        "DRAG 360° · CLICK BRICK TO INSPECT",
        "DRAG 360° · SCROLL ZOOM",
        "DRAG 360°",
      ];
      const hint = candidates.find((c) => ctx.measureText(c).width <= availLeft);
      if (hint) {
        ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
        ctx.fillText(hint, 14, h - 13);
      }
      ctx.restore();
    }

    destroy() {
      this._destroyed = true;
      if (this._rafId) cancelAnimationFrame(this._rafId);
      if (this._io) this._io.disconnect();
      this.canvas.removeEventListener("pointerdown", this._onDown);
      this.canvas.removeEventListener("pointerleave", this._onLeave);
      this.canvas.removeEventListener("wheel", this._onWheel);
      window.removeEventListener("pointermove", this._onMove);
      window.removeEventListener("pointerup", this._onUp);
      window.removeEventListener("pointercancel", this._onUp);
      this.canvas.removeEventListener("dblclick", this._onDblClick);
      window.removeEventListener("resize", this._onResize);
    }
  }

  function drawTopDownBlueprint(canvas, blueprint, maxLayer, protectedIds, showProtected) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const [bpW, bpH] = blueprint?.baseplate_studs || [20, 20];
    const bricks = normalizeBricks(blueprint?.bricks || [], protectedIds)
      .filter((b) => b.layer <= maxLayer);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#090e16";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const pad = 22;
    const cell = Math.min((canvas.width - 2 * pad) / bpW, (canvas.height - 2 * pad) / bpH);
    const ox = (canvas.width - bpW * cell) / 2;
    const oy = (canvas.height - bpH * cell) / 2;

    ctx.fillStyle = "#121a26";
    ctx.fillRect(ox, oy, bpW * cell, bpH * cell);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i <= bpW; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + i * cell, oy);
      ctx.lineTo(ox + i * cell, oy + bpH * cell);
      ctx.stroke();
    }
    for (let j = 0; j <= bpH; j++) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + j * cell);
      ctx.lineTo(ox + bpW * cell, oy + j * cell);
      ctx.stroke();
    }

    for (const b of bricks) {
      const rx = ox + (b.bx + bpW / 2 - b.w / 2) * cell;
      const ry = oy + (bpH / 2 - b.by - b.h / 2) * cell;
      ctx.fillStyle = b.hex;
      ctx.fillRect(rx + 1, ry + 1, b.w * cell - 2, b.h * cell - 2);

      if (cell >= 9) {
        ctx.strokeStyle = b.colorName === "black" ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.26)";
        ctx.lineWidth = 0.8;
        for (let ix = 0; ix < b.w; ix++) {
          for (let iy = 0; iy < b.h; iy++) {
            ctx.beginPath();
            ctx.arc(rx + (ix + 0.5) * cell, ry + (iy + 0.5) * cell, cell * 0.26, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      const prot = showProtected && b.isProtected;
      ctx.strokeStyle = prot ? "#14b8a6" : "rgba(5,9,15,0.55)";
      ctx.lineWidth = prot ? 2 : 1;
      ctx.strokeRect(rx + 1, ry + 1, b.w * cell - 2, b.h * cell - 2);
    }
  }

  // Fast static tight-framed isometric thumbnail renderer (no RAF loop or listeners)
  function renderBlueprintThumb(canvas, blueprint, opts = {}) {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = opts.width || canvas.clientWidth || 320;
    const cssH = opts.height || canvas.clientHeight || 205;
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = cssW;
    const h = cssH;
    ctx.clearRect(0, 0, w, h);

    // Dark Obsidian studio card backdrop with subtle teal radial light
    ctx.fillStyle = "#0a1019";
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.52, Math.max(w, h) * 0.62);
    glow.addColorStop(0, "rgba(20, 184, 166, 0.14)");
    glow.addColorStop(0.55, "rgba(56, 189, 248, 0.04)");
    glow.addColorStop(1, "rgba(7, 10, 15, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const bricks = normalizeBricks(blueprint?.bricks || []);
    if (!bricks.length) {
      ctx.fillStyle = "rgba(148,163,184,0.5)";
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.fillText("EMPTY BLUEPRINT", w / 2, h / 2);
      ctx.textAlign = "start";
      return;
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = 1.2;
    for (const b of bricks) {
      if (b.x0 < minX) minX = b.x0;
      if (b.x1 > maxX) maxX = b.x1;
      if (b.y0 < minY) minY = b.y0;
      if (b.y1 > maxY) maxY = b.y1;
      if (b.z1 > maxZ) maxZ = b.z1;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const padStuds = Math.min(2.0, Math.max(0.9, Math.max(maxX - minX, maxY - minY) * 0.12));
    const bx0 = minX - padStuds, bx1 = maxX + padStuds;
    const by0 = minY - padStuds, by1 = maxY + padStuds;

    const az = opts.az != null ? opts.az : 0.68;
    const el = opts.el != null ? opts.el : 0.54;
    const sinA = Math.sin(az), cosA = Math.cos(az);
    const sinE = Math.sin(el), cosE = Math.cos(el);

    // Exact projected bounding box for tight studio framing
    const projRaw = (x, y, z) => {
      const dx = x - cx, dy = y - cy;
      const rx = dx * cosA - dy * sinA;
      const ry = dx * sinA + dy * cosA;
      return [rx, ry * sinE - z * cosE];
    };
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const x of [bx0, bx1]) {
      for (const y of [by0, by1]) {
        for (const z of [-0.35, 0, maxZ + 0.25]) {
          const [u, v] = projRaw(x, y, z);
          if (u < uMin) uMin = u;
          if (u > uMax) uMax = u;
          if (v < vMin) vMin = v;
          if (v > vMax) vMax = v;
        }
      }
    }
    const spanU = Math.max(2.5, uMax - uMin);
    const spanV = Math.max(2.0, vMax - vMin);
    const scale = Math.min((w * 0.84) / spanU, (h * 0.82) / spanV, 26);
    const ox = w * 0.5 - ((uMin + uMax) / 2) * scale;
    const oy = h * 0.51 - ((vMin + vMax) / 2) * scale;

    const proj = (x, y, z) => {
      const [u, v] = projRaw(x, y, z);
      return [ox + u * scale, oy + v * scale];
    };

    const drawQuad = (pts, fill, stroke, lw = 0.65) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };

    // Compact obsidian baseplate pad under structure
    const pThick = 0.36;
    const topC = [proj(bx0, by0, 0), proj(bx1, by0, 0), proj(bx1, by1, 0), proj(bx0, by1, 0)];
    const botC = [proj(bx0, by0, -pThick), proj(bx1, by0, -pThick), proj(bx1, by1, -pThick), proj(bx0, by1, -pThick)];
    if (sinA > 0) drawQuad([topC[1], topC[2], botC[2], botC[1]], "#121a26", "rgba(148,163,184,0.22)", 0.7);
    else drawQuad([topC[0], topC[3], botC[3], botC[0]], "#121a26", "rgba(148,163,184,0.22)", 0.7);
    if (cosA > 0) drawQuad([topC[3], topC[2], botC[2], botC[3]], "#182334", "rgba(148,163,184,0.22)", 0.7);
    else drawQuad([topC[0], topC[1], botC[1], botC[0]], "#182334", "rgba(148,163,184,0.22)", 0.7);
    drawQuad(topC, "rgba(21, 30, 44, 0.94)", "rgba(20, 184, 166, 0.32)", 0.9);

    const ordered = sortBricksForAzimuth(bricks, az);
    const drawStuds = scale >= 5.2 && ordered.length <= 160;
    const drawEdge = scale >= 3.0;

    for (const b of ordered) {
      const p000 = proj(b.x0, b.y0, b.z0), p100 = proj(b.x1, b.y0, b.z0);
      const p110 = proj(b.x1, b.y1, b.z0), p010 = proj(b.x0, b.y1, b.z0);
      const p001 = proj(b.x0, b.y0, b.z1), p101 = proj(b.x1, b.y0, b.z1);
      const p111 = proj(b.x1, b.y1, b.z1), p011 = proj(b.x0, b.y1, b.z1);

      const isDarkCol = b.colorName === "black" || b.colorName === "dark_blue" || b.colorName === "dark_gray";
      const edgeCol = drawEdge ? (isDarkCol ? "rgba(226,232,240,0.24)" : "rgba(5,9,15,0.48)") : null;
      const topFill = shadeHex(b.hex, 1.07, isDarkCol ? 16 : 5);
      const sideXFill = shadeHex(b.hex, sinA > 0 ? 0.84 : 0.72, isDarkCol ? 8 : 0);
      const sideYFill = shadeHex(b.hex, cosA > 0 ? 0.70 : 0.82, isDarkCol ? 6 : 0);

      if (sinA > 0) drawQuad([p100, p110, p111, p101], sideXFill, edgeCol, 0.6);
      else drawQuad([p000, p010, p011, p001], sideXFill, edgeCol, 0.6);

      if (cosA > 0) drawQuad([p010, p110, p111, p011], sideYFill, edgeCol, 0.6);
      else drawQuad([p000, p100, p101, p001], sideYFill, edgeCol, 0.6);

      drawQuad([p001, p101, p111, p011], topFill, edgeCol, 0.65);

      if (drawStuds) {
        const studRx = Math.max(1.2, 0.27 * scale);
        const studRy = Math.max(0.65, studRx * sinE);
        const studH = Math.max(0.8, 0.16 * scale * cosE);
        const studSide = shadeHex(b.hex, 0.78, isDarkCol ? 10 : 0);
        const studTop = shadeHex(b.hex, 1.14, isDarkCol ? 20 : 8);
        for (let ix = 0; ix < b.w; ix++) {
          for (let iy = 0; iy < b.h; iy++) {
            const [sx, sy] = proj(b.x0 + ix + 0.5, b.y0 + iy + 0.5, b.z1);
            ctx.fillStyle = studSide;
            ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
            ctx.fillStyle = studTop;
            ctx.beginPath();
            ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2);
            ctx.fill();
            if (scale >= 8) {
              ctx.strokeStyle = isDarkCol ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.22)";
              ctx.lineWidth = 0.5;
              ctx.stroke();
            }
          }
        }
      }
    }
  }

  window.BRICK_COLORS = BRICK_COLORS;
  window.CodebrickBlueprint3D = Blueprint3DViewer;
  window.drawTopDownBlueprint = drawTopDownBlueprint;
  window.renderBlueprintThumb = renderBlueprintThumb;
})();
