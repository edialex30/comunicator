// Imaginea camerei (în oglindă, ca într-o oglindă obișnuită) cu punctele ochilor desenate peste.

const EYE_IDX = [33, 160, 159, 158, 133, 153, 145, 144, 263, 387, 386, 385, 362, 380, 374, 373];
const IRIS_IDX = [468, 473];

export function drawPreview(canvas, pipeline, frame, markEyes = true) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.fillStyle = '#05070a';
  ctx.fillRect(0, 0, W, H);
  const label = (text, color) => {
    ctx.fillStyle = color;
    ctx.font = `bold ${Math.round(H / 8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2);
  };
  if (!pipeline) return label('…', '#888');
  if (pipeline.sim) return label('SIMULARE', '#f59e0b');
  const v = pipeline.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return label('camera pornește…', '#888');

  const scale = Math.max(W / v.videoWidth, H / v.videoHeight);
  const dw = v.videoWidth * scale;
  const dh = v.videoHeight * scale;
  const dx = (W - dw) / 2;
  const dy = (H - dh) / 2;
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(v, dx, dy, dw, dh);
  ctx.restore();

  const lm = pipeline.landmarks;
  if (!markEyes || !lm || !frame || !frame.face) return;
  const closed = frame.gesture && frame.gesture.phase === 'closed';
  const px = p => W - (dx + p.x * dw);
  const py = p => dy + p.y * dh;
  ctx.fillStyle = closed ? '#22c55e' : '#ffd400';
  for (const i of EYE_IDX) {
    const p = lm[i];
    if (p) ctx.fillRect(px(p) - 2, py(p) - 2, 4, 4);
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  for (const i of IRIS_IDX) {
    const p = lm[i];
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(px(p), py(p), 4, 0, Math.PI * 2);
    ctx.stroke();
  }
}
