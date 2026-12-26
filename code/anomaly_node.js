// n8n Code node: "detect_anomaly"  (Run Once for All Items, JavaScript)
// Input: 29 rows from anomaly_alert.sql (28 baseline days + the day being checked).
// Output: ONE item with the alert text when something is unusual, otherwise NO items,
// so the Slack node after it simply does not run on normal days.
const THRESHOLD = 2.0;                       // flag days more than 2 standard deviations from normal
const rows = $input.all().map((i) => i.json);
const isLatest = (r) => r.is_latest === true || r.is_latest === 't' || r.is_latest === 'true';
const latest = rows.find(isLatest);
const base = rows.filter((r) => !isLatest(r));
if (!latest || base.length < 14) return [];  // not enough history to judge

const stats = (key) => {
  const xs = base.map((r) => Number(r[key]));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
  const x = Number(latest[key]);
  return { x, mean, sd, z: sd === 0 ? 0 : (x - mean) / sd };
};
const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const metrics = { 'Net revenue': stats('net_revenue'), 'Completed orders': stats('orders') };

const lines = [];
for (const [name, s] of Object.entries(metrics)) {
  if (Math.abs(s.z) >= THRESHOLD) {
    const dir = s.z > 0 ? 'higher' : 'lower';
    lines.push(`• ${name}: ${fmt(s.x)} vs usual ${fmt(s.mean)} (${Math.abs(s.z).toFixed(1)} std devs ${dir} than the previous 28 days)`);
  }
}
if (!lines.length) return [];

const text = [`:rotating_light: *Anomaly alert for ${latest.day}*`, ...lines,
  '_Compared with the 28 days before. Check for a data issue, an outage or a genuine business change._'].join('\n');
return [{ json: { text } }];
