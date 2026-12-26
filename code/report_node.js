// n8n Code node: "build_report"  (Run Once for All Items, JavaScript)
// Input: one row from weekly_report.sql. Output: a single "text" field to send to Slack or Discord.
const r = $input.first().json;
const num = (x) => Number(x ?? 0);
const money = (x) => num(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (cur, prev) => (num(prev) === 0 ? null : ((num(cur) - num(prev)) / num(prev)) * 100);
const arrow = (p) => (p === null ? '' : ` (${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}% vs previous week)`);

const orders = num(r.orders);
const aov = orders ? num(r.gross) / orders : 0;
const refundRate = num(r.gross) ? (num(r.refunds) / num(r.gross)) * 100 : 0;
const week = String(r.week_ending).slice(0, 10);

const text = [
  `*Weekly KPI report - 7 days ending ${week}*`,
  `• Net revenue: ${money(r.net)}${arrow(pct(r.net, r.prev_net))}`,
  `• Completed orders: ${orders}${arrow(pct(r.orders, r.prev_orders))}`,
  `• Average order value: ${money(aov)}`,
  `• Refund rate: ${refundRate.toFixed(1)}%`,
  `• Top region: ${r.top_region}`,
  `• Top category (gross): ${r.top_category}`,
  `_The data ends on ${week}, so the week is measured to that date. Figures come straight from SQL._`,
].join('\n');

return [{ json: { text } }];
