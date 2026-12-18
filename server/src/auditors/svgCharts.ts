export interface BarMetric {
  label: string;
  score: number; // 0..100
  color?: string;
}

export interface RadarPoint {
  label: string;
  score: number; // 0..100
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderScoreBarChartSvg(
  items: BarMetric[],
  options?: { width?: number; barHeight?: number; primaryColor?: string; accentColor?: string }
): string {
  const width = options?.width ?? 560;
  const barHeight = options?.barHeight ?? 20;
  const gap = 12;
  const labelWidth = 140;
  const valueWidth = 48;
  const chartWidth = Math.max(120, width - labelWidth - valueWidth - 16);
  const height = Math.max(60, items.length * (barHeight + gap) + 16);
  const primary = options?.primaryColor ?? "#0f172a";
  const accent = options?.accentColor ?? "#0d9488";

  const rows = items
    .map((item, idx) => {
      const clamped = Math.max(0, Math.min(100, item.score));
      const y = 10 + idx * (barHeight + gap);
      const fillW = Math.round((clamped / 100) * chartWidth);
      const color =
        item.color ?? (clamped >= 75 ? accent : clamped >= 50 ? "#d97706" : "#dc2626");
      return [
        `<text x="0" y="${y + barHeight * 0.7}" font-family="Arial, sans-serif" font-size="11" fill="${escapeXml(primary)}" font-weight="600">${escapeXml(item.label)}</text>`,
        `<rect x="${labelWidth}" y="${y}" width="${chartWidth}" height="${barHeight}" rx="4" fill="#e2e8f0" />`,
        `<rect x="${labelWidth}" y="${y}" width="${fillW}" height="${barHeight}" rx="4" fill="${escapeXml(color)}" />`,
        `<text x="${labelWidth + chartWidth + 10}" y="${y + barHeight * 0.7}" font-family="Arial, sans-serif" font-size="11" fill="#334155" font-weight="700">${clamped}/100</text>`,
      ].join("");
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Channel score bar chart">${rows}</svg>`;
}

export function renderRadarChartSvg(
  points: RadarPoint[],
  options?: { size?: number; primaryColor?: string; accentColor?: string }
): string {
  const safePoints = points.slice(0, 8);
  if (safePoints.length < 3) {
    return renderScoreBarChartSvg(safePoints, {
      primaryColor: options?.primaryColor,
      accentColor: options?.accentColor,
    });
  }

  const size = options?.size ?? 260;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const primary = options?.primaryColor ?? "#0f172a";
  const accent = options?.accentColor ?? "#0d9488";
  const n = safePoints.length;

  const angleFor = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;

  const rings = [0.25, 0.5, 0.75, 1]
    .map((level) => {
      const poly = Array.from({ length: n }, (_, i) => {
        const a = angleFor(i);
        const x = cx + Math.cos(a) * radius * level;
        const y = cy + Math.sin(a) * radius * level;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ");
      return `<polygon points="${poly}" fill="none" stroke="#cbd5e1" stroke-width="1" />`;
    })
    .join("");

  const axes = safePoints
    .map((p, i) => {
      const a = angleFor(i);
      const x2 = cx + Math.cos(a) * radius;
      const y2 = cy + Math.sin(a) * radius;
      const lx = cx + Math.cos(a) * (radius + 22);
      const ly = cy + Math.sin(a) * (radius + 22);
      return [
        `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#cbd5e1" stroke-width="1" />`,
        `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="9.5" fill="${escapeXml(primary)}" font-weight="600">${escapeXml(p.label)}</text>`,
      ].join("");
    })
    .join("");

  const dataPoly = safePoints
    .map((p, i) => {
      const a = angleFor(i);
      const r = (Math.max(0, Math.min(100, p.score)) / 100) * radius;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const dots = safePoints
    .map((p, i) => {
      const a = angleFor(i);
      const r = (Math.max(0, Math.min(100, p.score)) / 100) * radius;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${escapeXml(accent)}" />`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Channel balance radar chart">${rings}${axes}<polygon points="${dataPoly}" fill="${escapeXml(accent)}" fill-opacity="0.22" stroke="${escapeXml(accent)}" stroke-width="2" />${dots}</svg>`;
}
