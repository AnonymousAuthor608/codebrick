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

  function rgbToHex(rgb) {
    if (!Array.isArray(rgb) || rgb.length < 3) return null;
    const h = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16).padStart(2, "0");
    return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`;
  }

  function normalizeBricks(rawBricks, protectedIds) {
    const protSet = new Set(protectedIds || []);
    const list = (rawBricks || []).map((b, idx) => {
      const rawDims = b.dimensions_studs || [2, 2];
      const origL = Math.max(1, Number(rawDims[0]) || 2);
      const origW = Math.max(1, Number(rawDims[1]) || 2);
      const yaw = ((Number(b.yaw_index) || 0) % 4 + 4) % 4;
      let w = origL, h = origW;
      if (yaw % 2) [w, h] = [h, w];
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
      const ptype = String(b.type || `${w}x${h}${hp === 1 ? "_plate" : "_brick"}`);
      const isTile = ptype.startsWith("tile_");
      const isRound = ptype.startsWith("round_");
      const isRoundTile = ptype.startsWith("round_tile_");
      const isSlope = ptype.startsWith("slope_");
      const isArch = ptype.startsWith("arch_");
      const isPanel = ptype.startsWith("panel_") || ptype.startsWith("window_");
      const isWedge = ptype.startsWith("wedge_");
      const isJumper = ptype.startsWith("jumper_");
      const inverted = Boolean(b.inverted || ptype.startsWith("slope_inv_"));
      const topStudsL = isSlope
        ? (b.top_studs_L != null ? Number(b.top_studs_L) : (ptype.includes("_h2") ? 0 : 1))
        : origL;
      const panelHasTop = isPanel ? Boolean(b.has_top_stud != null ? b.has_top_stud : ptype.startsWith("window_")) : false;
      const legL = isArch ? Math.max(1, Number(b.leg_L) || 1) : 1;
      const wedgeSide = isWedge ? (b.wedge_side != null ? Number(b.wedge_side) : (ptype.includes("_left") ? -1 : ptype.includes("_right") ? 1 : 0)) : 0;
      const hasTopStuds = !(isTile || isRoundTile || (isPanel && !panelHasTop) || (isSlope && !inverted && topStudsL <= 0));
      const trueHex = rgbToHex(b.rgb);
      const hex = trueHex || BRICK_COLORS[b.color] || "#64748b";
      const [rr, gg, bb] = parseHex(hex);
      const luma = 0.299 * rr + 0.587 * gg + 0.114 * bb;
      return {
        idx,
        id: b.id || `brick_${idx}`,
        type: ptype,
        partKind: isSlope ? "slope" : isRound ? "round" : isArch ? "arch" : isPanel ? "panel" : isWedge ? "wedge" : isJumper ? "jumper" : isTile ? "tile" : "brick",
        colorName: b.ldraw_color_name || b.color || "gray",
        hex,
        isDarkCol: luma < 52,
        material: b.material || "solid",
        origL,
        origW,
        yaw,
        w,
        h,
        heightPlates: hp,
        topStudsL,
        inverted,
        legL,
        panelHasTop,
        wedgeSide,
        hasTopStuds,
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

  // Helper: draw a 3D cylindrical LEGO round part (plate / brick / round tile)
  function drawRoundPart3D(ctx, b, z0, z1, proj, scale, sinE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const r = (b.w * 0.5) * 0.98;
    const rx = r * scale;
    const ry = rx * sinE;
    const [bxp, byp] = proj(b.bx, b.by, z0);
    const [txp, typ] = proj(b.bx, b.by, z1);
    const bodyGrad = ctx.createLinearGradient(bxp - rx, byp, bxp + rx, byp);
    bodyGrad.addColorStop(0.0, shadeHex(b.hex, 0.72));
    bodyGrad.addColorStop(0.35, shadeHex(b.hex, 1.02, b.material === "metallic" ? 18 : 4));
    bodyGrad.addColorStop(0.75, shadeHex(b.hex, 0.86));
    bodyGrad.addColorStop(1.0, shadeHex(b.hex, 0.64));

    ctx.beginPath();
    ctx.ellipse(bxp, byp, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(txp - rx, typ);
    ctx.ellipse(txp, typ, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = strokeW; ctx.stroke(); }

    ctx.beginPath();
    ctx.ellipse(txp, typ, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = shadeHex(b.hex, b.material === "metallic" ? 1.15 : 1.06, 8);
    ctx.fill();
    if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = strokeW; ctx.stroke(); }

    if (drawStuds && b.hasTopStuds && scale >= 4.0) {
      const studRx = Math.max(1.2, 0.27 * scale);
      const studRy = Math.max(0.65, studRx * sinE);
      const studH = Math.max(0.9, 0.17 * scale);
      const zTopKey = Math.round(b.z1p);
      for (let ix = 0; ix < b.w; ix++) {
        for (let iy = 0; iy < b.h; iy++) {
          const cxStud = b.x0 + ix + 0.5;
          const cyStud = b.y0 + iy + 0.5;
          if (occupiedStuds && occupiedStuds.has(`${Math.round(cxStud * 2)},${Math.round(cyStud * 2)},${zTopKey}`)) continue;
          const [sx, sy] = proj(cxStud, cyStud, z1);
          ctx.fillStyle = shadeHex(b.hex, 0.76);
          ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
          ctx.fillStyle = shadeHex(b.hex, 1.12, 10);
          ctx.beginPath();
          ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return [[txp - rx, typ - ry], [txp + rx, typ - ry], [bxp + rx, byp + ry], [bxp - rx, byp + ry]];
  }

  // Helper: draw a 3D LEGO slope prism (standard, cheese, or inverted) rotated by b.yaw (0..3)
  function drawSlopePart3D(ctx, b, z0, z1, proj, az, scale, sinE, cosE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const L = b.origL, W = b.origW;
    const flatLen = b.topStudsL > 0 ? Math.min(L, b.topStudsL) : Math.min(L * 0.26, 0.22);
    const lz = z1 - z0;
    const lip = Math.min(lz * 0.35, 0.2);

    // Local coordinates (lx in [-L/2, L/2], ly in [-W/2, W/2], lz in [z0, z1]) -> world
    const cYaw = [1, 0, -1, 0][b.yaw];
    const sYaw = [0, 1, 0, -1][b.yaw];
    const toWorld = (lx, ly, zz) => proj(
      b.bx + lx * cYaw - ly * sYaw,
      b.by + lx * sYaw + ly * cYaw,
      zz
    );
    const x0 = -L / 2, x1 = L / 2, xf = x0 + flatLen;
    const y0 = -W / 2, y1 = W / 2;

    // 5-vertex XZ profile
    const prof = !b.inverted
      ? [[x0, z0], [x1, z0], [x1, z0 + lip], [xf, z1], [x0, z1]]
      : [[x0, z0], [xf, z0], [x1, z1 - lip], [x1, z1], [x0, z1]];

    const ptsNegY = prof.map(([x, z]) => toWorld(x, y0, z));
    const ptsPosY = prof.map(([x, z]) => toWorld(x, y1, z));

    // View vector in world XY points along (sinA, cosA) toward viewer
    const vx = Math.sin(az), vy = Math.cos(az);
    const normWorld = (nx, ny) => [nx * cYaw - ny * sYaw, nx * sYaw + ny * cYaw];
    const drawPoly = (pts, fill) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = strokeW; ctx.stroke(); }
    };

    const faces = [];
    // Side walls (-Y, +Y)
    const [nnyX, nnyY] = normWorld(0, -1);
    if (nnyX * vx + nnyY * vy > -0.05) faces.push({ d: nnyX * vx + nnyY * vy, pts: ptsNegY, fill: shadeHex(b.hex, 0.78) });
    const [npyX, npyY] = normWorld(0, 1);
    if (npyX * vx + npyY * vy > -0.05) faces.push({ d: npyX * vx + npyY * vy, pts: ptsPosY, fill: shadeHex(b.hex, 0.72) });
    // Back wall (-X)
    const [nbx, nby] = normWorld(-1, 0);
    if (nbx * vx + nby * vy > -0.05) {
      faces.push({ d: nbx * vx + nby * vy, pts: [ptsNegY[4], ptsPosY[4], ptsPosY[0], ptsNegY[0]], fill: shadeHex(b.hex, 0.70) });
    }
    // Front lip (+X)
    const [nfx, nfy] = normWorld(1, 0);
    if (nfx * vx + nfy * vy > -0.05) {
      const fPts = !b.inverted
        ? [ptsNegY[1], ptsPosY[1], ptsPosY[2], ptsNegY[2]]
        : [ptsNegY[2], ptsPosY[2], ptsPosY[3], ptsNegY[3]];
      faces.push({ d: nfx * vx + nfy * vy, pts: fPts, fill: shadeHex(b.hex, 0.84) });
    }
    // Sloped face
    const rampPts = !b.inverted
      ? [ptsNegY[2], ptsPosY[2], ptsPosY[3], ptsNegY[3]]
      : [ptsNegY[1], ptsPosY[1], ptsPosY[2], ptsNegY[2]];
    const rampBright = !b.inverted ? 0.96 : 0.62;
    faces.push({ d: 0.5, pts: rampPts, fill: shadeHex(b.hex, rampBright, !b.inverted ? 6 : -4) });

    // Flat top face
    const topPts = !b.inverted
      ? [ptsNegY[3], ptsPosY[3], ptsPosY[4], ptsNegY[4]]
      : [ptsNegY[3], ptsPosY[3], ptsPosY[4], ptsNegY[4]];
    faces.push({ d: 1.0, pts: topPts, fill: shadeHex(b.hex, b.material === "metallic" ? 1.15 : 1.06, 8) });

    faces.sort((a, c) => a.d - c.d);
    for (const f of faces) drawPoly(f.pts, f.fill);

    // Draw top studs on flat stud cells
    if (drawStuds && b.hasTopStuds && scale >= 4.0) {
      const studL = b.inverted ? L : b.topStudsL;
      const studRx = Math.max(1.2, 0.27 * scale);
      const studRy = Math.max(0.65, studRx * sinE);
      const studH = Math.max(0.9, 0.17 * scale * cosE);
      const zTopKey = Math.round(b.z1p);
      for (let il = 0; il < studL; il++) {
        for (let iw = 0; iw < W; iw++) {
          const lx = x0 + il + 0.5;
          const ly = y0 + iw + 0.5;
          const wx = b.bx + lx * cYaw - ly * sYaw;
          const wy = b.by + lx * sYaw + ly * cYaw;
          if (occupiedStuds && occupiedStuds.has(`${Math.round(wx * 2)},${Math.round(wy * 2)},${zTopKey}`)) continue;
          const [sx, sy] = proj(wx, wy, z1);
          ctx.fillStyle = shadeHex(b.hex, 0.76);
          ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
          ctx.fillStyle = shadeHex(b.hex, 1.12, 10);
          ctx.beginPath();
          ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return [...ptsNegY, ...ptsPosY];
  }

  // Helper: draw an axis-aligned 3D sub-box with consistent shading
  function drawSubBox3D(ctx, bx0, by0, bx1, by1, bz0, bz1, proj, sinA, cosA, hex, material, isDarkCol, strokeCol, strokeW) {
    const p000 = proj(bx0, by0, bz0), p100 = proj(bx1, by0, bz0);
    const p110 = proj(bx1, by1, bz0), p010 = proj(bx0, by1, bz0);
    const p001 = proj(bx0, by0, bz1), p101 = proj(bx1, by0, bz1);
    const p111 = proj(bx1, by1, bz1), p011 = proj(bx0, by1, bz1);
    const dq = (pts, fill) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = strokeW; ctx.stroke(); }
    };
    const sideX = shadeHex(hex, sinA >= 0 ? 0.84 : 0.72, isDarkCol ? 8 : 0);
    const sideY = shadeHex(hex, cosA >= 0 ? 0.70 : 0.82, isDarkCol ? 6 : 0);
    const topF = shadeHex(hex, material === "metallic" ? 1.15 : 1.06, isDarkCol ? 16 : 6);
    if (sinA >= 0) dq([p100, p110, p111, p101], sideX);
    else dq([p000, p010, p011, p001], sideX);
    if (cosA >= 0) dq([p010, p110, p111, p011], sideY);
    else dq([p000, p100, p101, p001], sideY);
    dq([p001, p101, p111, p011], topF);
    return [p000, p100, p110, p010, p001, p101, p111, p011];
  }

  // Helper: draw 3D Hollow Arch (left leg + right leg + top lintel bridge + full top studs)
  function drawArchPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const leg = Math.min(b.legL || 1, Math.max(1, Math.floor((Math.max(b.w, b.h) - 1) / 2)));
    const bridgeZ = Math.max(z0 + PLATE_TO_STUD, z1 - PLATE_TO_STUD);
    const boxes = [];
    if (b.yaw % 2 === 0) {
      // Spans along X
      boxes.push([b.x0, b.y0, b.x0 + leg, b.y1, z0, bridgeZ]);
      boxes.push([b.x1 - leg, b.y0, b.x1, b.y1, z0, bridgeZ]);
    } else {
      // Spans along Y
      boxes.push([b.x0, b.y0, b.x1, b.y0 + leg, z0, bridgeZ]);
      boxes.push([b.x0, b.y1 - leg, b.x1, b.y1, z0, bridgeZ]);
    }
    // Order legs back-to-front relative to camera
    boxes.sort((a, c) => ((a[0] + a[2]) * 0.5 * sinA + (a[1] + a[3]) * 0.5 * cosA) - ((c[0] + c[2]) * 0.5 * sinA + (c[1] + c[3]) * 0.5 * cosA));
    boxes.push([b.x0, b.y0, b.x1, b.y1, bridgeZ, z1]);
    let pts = [];
    for (const bx of boxes) {
      pts = pts.concat(drawSubBox3D(ctx, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
    }
    if (drawStuds && scale >= 4.0) {
      const studRx = Math.max(1.2, 0.27 * scale);
      const studRy = Math.max(0.65, studRx * sinE);
      const studH = Math.max(0.9, 0.17 * scale * cosE);
      const zTopKey = Math.round(b.z1p);
      for (let ix = 0; ix < b.w; ix++) {
        for (let iy = 0; iy < b.h; iy++) {
          const wx = b.x0 + ix + 0.5, wy = b.y0 + iy + 0.5;
          if (occupiedStuds && occupiedStuds.has(`${Math.round(wx * 2)},${Math.round(wy * 2)},${zTopKey}`)) continue;
          const [sx, sy] = proj(wx, wy, z1);
          ctx.fillStyle = shadeHex(b.hex, 0.78);
          ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
          ctx.fillStyle = shadeHex(b.hex, 1.12, 8);
          ctx.beginPath(); ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    return pts;
  }

  // Helper: draw 3D Thin Wall Panel or Architectural Framed Window
  function drawPanelPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const wt = 0.24;
    const baseH = Math.min(PLATE_TO_STUD * 0.7, (z1 - z0) * 0.28);
    let pts = drawSubBox3D(ctx, b.x0, b.y0, b.x1, b.y1, z0, z0 + baseH, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW);
    if (!b.panelHasTop) {
      // Thin vertical wall along local -Y rotated by b.yaw
      let wx0 = b.x0, wy0 = b.y0, wx1 = b.x1, wy1 = b.y1;
      if (b.yaw === 0) wy1 = b.y0 + wt;
      else if (b.yaw === 1) wx0 = b.x1 - wt;
      else if (b.yaw === 2) wy0 = b.y1 - wt;
      else wx1 = b.x0 + wt;
      pts = pts.concat(drawSubBox3D(ctx, wx0, wy0, wx1, wy1, z0 + baseH, z1, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
    } else {
      // Architectural window frame: left & right jambs + recessed center glass + top lintel
      const topH = Math.min(PLATE_TO_STUD * 0.8, (z1 - z0) * 0.22);
      const jw = 0.28;
      if (b.yaw % 2 === 0) {
        const jambs = [
          [b.x0, b.y0, b.x0 + jw, b.y1],
          [b.x1 - jw, b.y0, b.x1, b.y1],
        ].sort((a, c) => ((a[0] + a[2]) * 0.5 * sinA) - ((c[0] + c[2]) * 0.5 * sinA));
        pts = pts.concat(drawSubBox3D(ctx, jambs[0][0], jambs[0][1], jambs[0][2], jambs[0][3], z0 + baseH, z1 - topH, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
        ctx.save(); ctx.globalAlpha *= 0.42;
        drawSubBox3D(ctx, b.x0 + jw, b.by - 0.1, b.x1 - jw, b.by + 0.1, z0 + baseH, z1 - topH, proj, sinA, cosA, "#93c5fd", "transparent", false, strokeCol, strokeW * 0.6);
        ctx.restore();
        pts = pts.concat(drawSubBox3D(ctx, jambs[1][0], jambs[1][1], jambs[1][2], jambs[1][3], z0 + baseH, z1 - topH, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
      } else {
        const jambs = [
          [b.x0, b.y0, b.x1, b.y0 + jw],
          [b.x0, b.y1 - jw, b.x1, b.y1],
        ].sort((a, c) => ((a[1] + a[3]) * 0.5 * cosA) - ((c[1] + c[3]) * 0.5 * cosA));
        pts = pts.concat(drawSubBox3D(ctx, jambs[0][0], jambs[0][1], jambs[0][2], jambs[0][3], z0 + baseH, z1 - topH, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
        ctx.save(); ctx.globalAlpha *= 0.42;
        drawSubBox3D(ctx, b.bx - 0.1, b.y0 + jw, b.bx + 0.1, b.y1 - jw, z0 + baseH, z1 - topH, proj, sinA, cosA, "#93c5fd", "transparent", false, strokeCol, strokeW * 0.6);
        ctx.restore();
        pts = pts.concat(drawSubBox3D(ctx, jambs[1][0], jambs[1][1], jambs[1][2], jambs[1][3], z0 + baseH, z1 - topH, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
      }
      pts = pts.concat(drawSubBox3D(ctx, b.x0, b.y0, b.x1, b.y1, z1 - topH, z1, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW));
      if (drawStuds && scale >= 4.0) {
        const studRx = Math.max(1.2, 0.27 * scale);
        const studRy = Math.max(0.65, studRx * sinE);
        const studH = Math.max(0.9, 0.17 * scale * cosE);
        const zTopKey = Math.round(b.z1p);
        for (let ix = 0; ix < b.w; ix++) {
          for (let iy = 0; iy < b.h; iy++) {
            const wx = b.x0 + ix + 0.5, wy = b.y0 + iy + 0.5;
            if (occupiedStuds && occupiedStuds.has(`${Math.round(wx * 2)},${Math.round(wy * 2)},${zTopKey}`)) continue;
            const [sx, sy] = proj(wx, wy, z1);
            ctx.fillStyle = shadeHex(b.hex, 0.78);
            ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
            ctx.fillStyle = shadeHex(b.hex, 1.12, 8);
            ctx.beginPath(); ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
    return pts;
  }

  // Helper: draw 3D Tapered Wedge Prism (wide -X, narrow 1-stud +X, side=-1/0/+1)
  function drawWedgePart3D(ctx, b, z0, z1, proj, az, scale, sinE, cosE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const L = b.origL, W = b.origW;
    const x0 = -L / 2, x1 = L / 2, y0 = -W / 2, y1 = W / 2;
    let ny0, ny1;
    if (b.wedgeSide < 0) { ny0 = y0; ny1 = y0 + 1; }
    else if (b.wedgeSide > 0) { ny0 = y1 - 1; ny1 = y1; }
    else { ny0 = -0.5; ny1 = 0.5; }
    const poly = [[x0, y0], [x1, ny0], [x1, ny1], [x0, y1]];
    const cYaw = [1, 0, -1, 0][b.yaw];
    const sYaw = [0, 1, 0, -1][b.yaw];
    const toW = (lx, ly, zz) => proj(b.bx + lx * cYaw - ly * sYaw, b.by + lx * sYaw + ly * cYaw, zz);
    const bot = poly.map(([x, y]) => toW(x, y, z0));
    const top = poly.map(([x, y]) => toW(x, y, z1));
    const vx = Math.sin(az), vy = Math.cos(az);
    const dq = (pts, fill) => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = strokeW; ctx.stroke(); }
    };
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ex = poly[j][0] - poly[i][0], ey = poly[j][1] - poly[i][1];
      const nl = Math.hypot(ex, ey) || 1;
      const lnx = ey / nl, lny = -ex / nl;
      const wnx = lnx * cYaw - lny * sYaw, wny = lnx * sYaw + lny * cYaw;
      if (wnx * vx + wny * vy > -0.05) {
        dq([bot[i], bot[j], top[j], top[i]], shadeHex(b.hex, 0.74 + 0.14 * Math.max(0, wnx * vx + wny * vy)));
      }
    }
    dq(top, shadeHex(b.hex, b.material === "metallic" ? 1.15 : 1.07, 6));
    if (drawStuds && scale >= 4.0) {
      const studRx = Math.max(1.2, 0.27 * scale);
      const studRy = Math.max(0.65, studRx * sinE);
      const studH = Math.max(0.9, 0.17 * scale * cosE);
      const zTopKey = Math.round(b.z1p);
      for (let i = 0; i < L; i++) {
        const u = (i + 0.5) / L;
        const wHere = W * (1 - u) + 1 * u;
        for (let j = 0; j < W; j++) {
          const v = j + 0.5;
          const inside = b.wedgeSide < 0 ? (v <= wHere + 0.18) : (b.wedgeSide > 0 ? ((W - v) <= wHere + 0.18) : (Math.abs(v - W / 2) <= wHere / 2 + 0.18));
          if (!inside) continue;
          const lx = x0 + i + 0.5, ly = y0 + j + 0.5;
          const wx = b.bx + lx * cYaw - ly * sYaw;
          const wy = b.by + lx * sYaw + ly * cYaw;
          if (occupiedStuds && occupiedStuds.has(`${Math.round(wx * 2)},${Math.round(wy * 2)},${zTopKey}`)) continue;
          const [sx, sy] = proj(wx, wy, z1);
          ctx.fillStyle = shadeHex(b.hex, 0.78);
          ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
          ctx.fillStyle = shadeHex(b.hex, 1.12, 8);
          ctx.beginPath(); ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    return [...bot, ...top];
  }

  // Helper: draw 3D Half-Stud Centered Jumper Plate (smooth plate + single dead-center stud)
  function drawJumperPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, drawStuds, occupiedStuds) {
    const pts = drawSubBox3D(ctx, b.x0, b.y0, b.x1, b.y1, z0, z1, proj, sinA, cosA, b.hex, b.material, b.isDarkCol, strokeCol, strokeW);
    if (drawStuds && scale >= 4.0) {
      const zTopKey = Math.round(b.z1p);
      if (!occupiedStuds || !occupiedStuds.has(`${Math.round(b.bx * 2)},${Math.round(b.by * 2)},${zTopKey}`)) {
        const studRx = Math.max(1.2, 0.27 * scale);
        const studRy = Math.max(0.65, studRx * sinE);
        const studH = Math.max(0.9, 0.17 * scale * cosE);
        const [sx, sy] = proj(b.bx, b.by, z1);
        ctx.fillStyle = shadeHex(b.hex, 0.78);
        ctx.fillRect(sx - studRx, sy - studH, studRx * 2, studH);
        ctx.fillStyle = shadeHex(b.hex, 1.14, 10);
        ctx.beginPath(); ctx.ellipse(sx, sy - studH, studRx, studRy, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    return pts;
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
        let strokeCol = b.isDarkCol ? "rgba(255,255,255,0.22)" : "rgba(5, 9, 15, 0.52)";
        if (b.material === "transparent") strokeCol = "rgba(255, 255, 255, 0.38)";
        let strokeW = 0.75;
        if (isProt) { strokeCol = "#14b8a6"; strokeW = 1.5; }
        if (isNeighbor) { strokeCol = "#f59e0b"; strokeW = 1.6; }
        if (isHovered || isSelected) { strokeCol = "#2dd4bf"; strokeW = 2.0; }

        if (b.material === "transparent") {
          alpha *= 0.56;
        }
        if (alpha < 0.99) {
          ctx.save();
          ctx.globalAlpha = alpha;
        }

        if (b.partKind === "round") {
          const hitPts = drawRoundPart3D(ctx, b, z0, z1, proj, scale, sinE, strokeCol, strokeW, true, occupiedStuds);
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of hitPts) {
            if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
            if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
          }
          this._hitPolys.push({ brick: b, polys: [hitPts], minX, maxX, minY, maxY });
          if (alpha < 0.99) ctx.restore();
          continue;
        }
        if (b.partKind === "slope") {
          const hitPts = drawSlopePart3D(ctx, b, z0, z1, proj, az, scale, sinE, cosE, strokeCol, strokeW, true, occupiedStuds);
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of hitPts) {
            if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
            if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
          }
          this._hitPolys.push({ brick: b, polys: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]], minX, maxX, minY, maxY });
          if (alpha < 0.99) ctx.restore();
          continue;
        }
        if (b.partKind === "arch" || b.partKind === "panel" || b.partKind === "wedge" || b.partKind === "jumper") {
          let hitPts;
          if (b.partKind === "arch") hitPts = drawArchPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, true, occupiedStuds);
          else if (b.partKind === "panel") hitPts = drawPanelPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, true, occupiedStuds);
          else if (b.partKind === "wedge") hitPts = drawWedgePart3D(ctx, b, z0, z1, proj, az, scale, sinE, cosE, strokeCol, strokeW, true, occupiedStuds);
          else hitPts = drawJumperPart3D(ctx, b, z0, z1, proj, sinA, cosA, scale, sinE, cosE, strokeCol, strokeW, true, occupiedStuds);
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of hitPts) {
            if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
            if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
          }
          this._hitPolys.push({ brick: b, polys: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]], minX, maxX, minY, maxY });
          if (alpha < 0.99) ctx.restore();
          continue;
        }

        const qX = sinA >= 0
          ? [proj(x1, y0, z1), proj(x1, y1, z1), proj(x1, y1, z0), proj(x1, y0, z0)]
          : [proj(x0, y0, z1), proj(x0, y1, z1), proj(x0, y1, z0), proj(x0, y0, z0)];
        drawQuad(qX, shadeHex(hex, faceShade(sinA >= 0 ? 1 : -1, 0), b.material === "metallic" ? 12 : 0), strokeCol, strokeW);

        const qY = cosA >= 0
          ? [proj(x0, y1, z1), proj(x1, y1, z1), proj(x1, y1, z0), proj(x0, y1, z0)]
          : [proj(x0, y0, z1), proj(x1, y0, z1), proj(x1, y0, z0), proj(x0, y0, z0)];
        drawQuad(qY, shadeHex(hex, faceShade(0, cosA >= 0 ? 1 : -1), b.material === "metallic" ? 8 : 0), strokeCol, strokeW);

        const topQ = [proj(x0, y0, z1), proj(x1, y0, z1), proj(x1, y1, z1), proj(x0, y1, z1)];
        drawQuad(topQ, shadeHex(hex, b.material === "metallic" ? 1.15 : 1.05, b.partKind === "tile" ? 11 : 6), strokeCol, strokeW);

        // Specular bevel highlight on top rim
        ctx.strokeStyle = (isHovered || isSelected)
          ? "rgba(45, 212, 191, 0.9)"
          : (b.partKind === "tile" || b.material === "transparent" ? "rgba(255,255,255,0.42)" : "rgba(255,255,255,0.22)");
        ctx.lineWidth = (isHovered || isSelected) ? 1.4 : (b.partKind === "tile" ? 0.95 : 0.65);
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

        // LEGO Studs with subtle clearcoat highlight (skipped for smooth tiles!)
        if (b.hasTopStuds && scale >= 4.0) {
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
      const isDarkCol = b.isDarkCol;
      const edgeCol = drawEdge
        ? (b.material === "transparent" ? "rgba(255,255,255,0.36)" : (isDarkCol ? "rgba(226,232,240,0.24)" : "rgba(5,9,15,0.48)"))
        : null;
      const isTrans = b.material === "transparent";
      if (isTrans) { ctx.save(); ctx.globalAlpha = 0.56; }

      if (b.partKind === "round") {
        drawRoundPart3D(ctx, b, b.z0, b.z1, proj, scale, sinE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }
      if (b.partKind === "slope") {
        drawSlopePart3D(ctx, b, b.z0, b.z1, proj, az, scale, sinE, cosE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }
      if (b.partKind === "arch") {
        drawArchPart3D(ctx, b, b.z0, b.z1, proj, sinA, cosA, scale, sinE, cosE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }
      if (b.partKind === "panel") {
        drawPanelPart3D(ctx, b, b.z0, b.z1, proj, sinA, cosA, scale, sinE, cosE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }
      if (b.partKind === "wedge") {
        drawWedgePart3D(ctx, b, b.z0, b.z1, proj, az, scale, sinE, cosE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }
      if (b.partKind === "jumper") {
        drawJumperPart3D(ctx, b, b.z0, b.z1, proj, sinA, cosA, scale, sinE, cosE, edgeCol, 0.6, drawStuds, null);
        if (isTrans) ctx.restore();
        continue;
      }

      const p000 = proj(b.x0, b.y0, b.z0), p100 = proj(b.x1, b.y0, b.z0);
      const p110 = proj(b.x1, b.y1, b.z0), p010 = proj(b.x0, b.y1, b.z0);
      const p001 = proj(b.x0, b.y0, b.z1), p101 = proj(b.x1, b.y0, b.z1);
      const p111 = proj(b.x1, b.y1, b.z1), p011 = proj(b.x0, b.y1, b.z1);

      const topFill = shadeHex(b.hex, b.material === "metallic" ? 1.15 : 1.07, isDarkCol ? 16 : (b.partKind === "tile" ? 10 : 5));
      const sideXFill = shadeHex(b.hex, sinA > 0 ? 0.84 : 0.72, isDarkCol ? 8 : 0);
      const sideYFill = shadeHex(b.hex, cosA > 0 ? 0.70 : 0.82, isDarkCol ? 6 : 0);

      if (sinA > 0) drawQuad([p100, p110, p111, p101], sideXFill, edgeCol, 0.6);
      else drawQuad([p000, p010, p011, p001], sideXFill, edgeCol, 0.6);

      if (cosA > 0) drawQuad([p010, p110, p111, p011], sideYFill, edgeCol, 0.6);
      else drawQuad([p000, p100, p101, p001], sideYFill, edgeCol, 0.6);

      drawQuad([p001, p101, p111, p011], topFill, edgeCol, 0.65);

      if (drawStuds && b.hasTopStuds) {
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
      if (isTrans) ctx.restore();
    }
  }

  window.BRICK_COLORS = BRICK_COLORS;
  window.CodebrickBlueprint3D = Blueprint3DViewer;
  window.drawTopDownBlueprint = drawTopDownBlueprint;
  window.renderBlueprintThumb = renderBlueprintThumb;
})();
