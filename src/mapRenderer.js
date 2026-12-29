// Sunlit Minecraft Dungeons-style Isometric Overworld Map Renderer
// Warm sage forests, sandstone canyon, rocky slate highlands, volcanic citadel, and drifting clouds.

export function createMapRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawIsoBlock(cx, cy, rx, ry, h, topCol, leftCol, rightCol, strokeCol = 'rgba(255,255,255,0.16)') {
    ctx.beginPath();
    ctx.moveTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.lineTo(cx - rx, cy + h);
    ctx.lineTo(cx, cy + ry + h);
    ctx.closePath();
    ctx.fillStyle = leftCol;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy + ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx + rx, cy + h);
    ctx.lineTo(cx, cy + ry + h);
    ctx.closePath();
    ctx.fillStyle = rightCol;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.fillStyle = topCol;
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawPine(x, y, s) {
    drawIsoBlock(x, y - 3 * s, 3 * s, 1.8 * s, 6 * s, '#6d4c33', '#4e331f', '#362214', 'rgba(0,0,0,0.2)');
    drawIsoBlock(x, y - 13 * s, 12 * s, 7 * s, 8 * s, '#4d8d4a', '#356834', '#244a24', 'rgba(255,255,255,0.12)');
    drawIsoBlock(x, y - 22 * s, 9 * s, 5.2 * s, 7 * s, '#61a85c', '#437c40', '#2e582c', 'rgba(255,255,255,0.15)');
    drawIsoBlock(x, y - 30 * s, 5.5 * s, 3.2 * s, 6 * s, '#7cc476', '#54934f', '#3b6d38', 'rgba(255,255,255,0.2)');
  }

  function drawCactus(x, y, s) {
    drawIsoBlock(x, y - 10 * s, 3.5 * s, 2 * s, 12 * s, '#7cb342', '#558b2f', '#33691e', 'rgba(0,0,0,0.15)');
  }

  function drawTower(x, y, s, topCol, leftCol, rightCol, glowCol) {
    drawIsoBlock(x, y - 30 * s, 13 * s, 7.5 * s, 32 * s, topCol, leftCol, rightCol);
    drawIsoBlock(x, y - 37 * s, 15.5 * s, 9 * s, 6 * s, topCol, leftCol, rightCol);
    ctx.save();
    ctx.fillStyle = glowCol;
    ctx.shadowColor = glowCol;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(x, y - 43 * s, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBridge(x1, y1, x2, y2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(25, 32, 28, 0.35)';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1 + 8);
    ctx.lineTo(x2, y2 + 8);
    ctx.stroke();

    ctx.strokeStyle = '#9e8462';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#d4bc96';
    ctx.lineWidth = 8;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCloud(x, y, s) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 250, 240, 0.24)';
    ctx.fillRect(x, y, 68 * s, 16 * s);
    ctx.fillRect(x + 14 * s, y - 10 * s, 38 * s, 12 * s);
    ctx.restore();
  }

  function render() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Warm sunlit parchment-teal ocean (matches Minecraft Dungeons World Map!)
    const sea = ctx.createRadialGradient(W * 0.5, H * 0.48, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    sea.addColorStop(0, '#4f8c9a');
    sea.addColorStop(0.55, '#356878');
    sea.addColorStop(1, '#1f4150');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    // Subtle sunlit map wave lines
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.14)';
    ctx.lineWidth = 1.6;
    for (let y = 26; y < H; y += 38) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 48) {
        const wy = y + Math.sin(x * 0.014 + y * 0.04) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    const s = Math.min(W / 900, H / 560);

    // Soft clouds drifting near map edges
    drawCloud(W * 0.05, H * 0.09, s * 1.1);
    drawCloud(W * 0.62, H * 0.07, s * 0.9);
    drawCloud(W * 0.72, H * 0.86, s * 1.2);

    // Connecting wooden/sandstone bridges
    drawBridge(W * 0.28, H * 0.64, W * 0.46, H * 0.52);
    drawBridge(W * 0.60, H * 0.48, W * 0.76, H * 0.36);

    // === ISLAND 1: OUTER COURTYARD (Sunlit Creeper Woods green!) ===
    const i1x = W * 0.20;
    const i1y = H * 0.68;
    drawIsoBlock(i1x, i1y, 152 * s, 84 * s, 40 * s, '#6ca956', '#8b6a48', '#664c32');
    drawIsoBlock(i1x - 16 * s, i1y - 12 * s, 98 * s, 54 * s, 16 * s, '#7dc263', '#6b8e4e', '#4d6a37');
    drawPine(i1x - 86 * s, i1y - 6 * s, s * 0.94);
    drawPine(i1x - 60 * s, i1y + 18 * s, s * 0.86);
    drawPine(i1x + 42 * s, i1y - 38 * s, s * 0.88);
    drawPine(i1x + 78 * s, i1y - 16 * s, s * 0.78);
    drawTower(i1x - 26 * s, i1y - 26 * s, s * 0.72, '#94a3b8', '#64748b', '#475569', '#22d3ee');

    // === DAILY EVENT ISLET (Sunlit Crystal Shrine) ===
    const idx = W * 0.19;
    const idy = H * 0.26;
    drawIsoBlock(idx, idy, 68 * s, 38 * s, 26 * s, '#38bdf8', '#475569', '#334155');
    drawTower(idx - 22 * s, idy - 14 * s, s * 0.56, '#0ea5e9', '#0284c7', '#0369a1', '#fef08a');

    // === ISLAND 2: SECURITY ATRIUM (Warm Sandstone Desert & Stone Keep!) ===
    const i2x = W * 0.52;
    const i2y = H * 0.52;
    drawIsoBlock(i2x, i2y, 156 * s, 88 * s, 48 * s, '#dfb979', '#b88f53', '#8a6939');
    drawIsoBlock(i2x + 8 * s, i2y - 14 * s, 98 * s, 54 * s, 18 * s, '#edd095', '#c8a164', '#9a7945');
    drawTower(i2x - 68 * s, i2y - 16 * s, s * 0.78, '#cbd5e1', '#94a3b8', '#64748b', '#38bdf8');
    drawTower(i2x + 72 * s, i2y - 8 * s, s * 0.78, '#cbd5e1', '#94a3b8', '#64748b', '#f59e0b');
    drawCactus(i2x - 28 * s, i2y + 34 * s, s * 0.9);
    drawCactus(i2x + 28 * s, i2y + 42 * s, s * 0.8);

    // === ISLAND 3: OMEGA CITADEL (Volcanic Obsidian Keep & Ember Fissure!) ===
    const i3x = W * 0.80;
    const i3y = H * 0.36;
    drawIsoBlock(i3x, i3y, 148 * s, 84 * s, 56 * s, '#645452', '#473938', '#2e2424');
    drawIsoBlock(i3x + 6 * s, i3y - 16 * s, 90 * s, 48 * s, 20 * s, '#7c625e', '#55413e', '#3a2b29');
    ctx.save();
    ctx.strokeStyle = '#fb923c';
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(i3x - 52 * s, i3y + 12 * s);
    ctx.lineTo(i3x - 10 * s, i3y + 24 * s);
    ctx.lineTo(i3x + 36 * s, i3y + 4 * s);
    ctx.stroke();
    ctx.restore();
    drawTower(i3x + 48 * s, i3y - 28 * s, s * 0.92, '#475569', '#334155', '#1e293b', '#fbbf24');
    drawTower(i3x - 52 * s, i3y - 22 * s, s * 0.72, '#475569', '#334155', '#1e293b', '#ef4444');

    // Gold compass rose
    const crx = W - 56;
    const cry = H - 56;
    ctx.save();
    ctx.translate(crx, cry);
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -30); ctx.lineTo(0, 30);
    ctx.moveTo(-30, 0); ctx.lineTo(30, 0);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -28); ctx.lineTo(5.5, -5.5); ctx.lineTo(0, 0); ctx.lineTo(-5.5, -5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  return { render };
}
