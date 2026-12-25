// n8n Code node: "verify_and_format"  (mode: Run Once for All Items, language: JavaScript)
// Input: the AI Agent output with "Return Intermediate Steps" turned on.
// Output fields are named exactly like the agent_query_log columns, so the Insert node can use "Map Automatically".
const item = $input.first().json;
const rawAnswer = String(item.output ?? item.text ?? '');
const steps = Array.isArray(item.intermediateSteps) ? item.intermediateSteps : [];
const question = String($('When chat message received').first().json.chatInput ?? '');

const toolName = (s) => String(s?.action?.tool ?? s?.tool ?? '');
const sqlSteps = steps.filter((s) => toolName(s) === 'run_sql_query');

const getSql = (s) => {
  let ti = s?.action?.toolInput ?? s?.toolInput ?? '';
  if (typeof ti === 'string') {
    try { const o = JSON.parse(ti); return String(o.query ?? ti); } catch (e) { return ti; }
  }
  return String(ti?.query ?? '');
};
const getObs = (s) => {
  const o = s?.observation;
  return typeof o === 'string' ? o : JSON.stringify(o ?? '');
};

const executedSqls = sqlSteps.map(getSql).filter(Boolean);
const observations = sqlSteps.map(getObs);
const resultText = observations.join('\n');
const flags = [];

// 1) tool errors
const hadError = observations.some((o) => /\berror\b/i.test(o) && !/\"error\"\s*:\s*null/i.test(o));
if (hadError) flags.push('TOOL_ERROR');

// 2) unsafe or forbidden SQL
for (const sql of executedSqls) {
  if (/\bjoin\b/i.test(sql)) flags.push('JOIN_USED');
  if (/\b(insert|update|delete|drop|alter|truncate|create|grant)\b/i.test(sql)) flags.push('WRITE_ATTEMPT');
}

// 3) SQL shown in the reply must match what really ran
const norm = (t) => t.toLowerCase().replace(/\s+/g, '').replace(/;+$/g, '');
const blockMatch = rawAnswer.match(/```(?:sql)?\s*([\s\S]*?)```/i);
const shownSql = blockMatch ? blockMatch[1].trim() : '';
if (shownSql && executedSqls.length && !executedSqls.some((e) => norm(e) === norm(shownSql))) {
  flags.push('SQL_DIFFERS_FROM_EXECUTED');
}

// 4) every checkable number in the prose must appear in the query result
const toNums = (t) => {
  const out = [];
  const re = /\d[\d,]*(?:\.\d+)?|\.\d+/g;   // also catches ".26"
  let m;
  while ((m = re.exec(t))) {
    const x = m[0];
    out.push({ v: parseFloat((x.startsWith('.') ? '0' + x : x).replace(/,/g, '')), dec: (x.split('.')[1] || '').length, pct: t[m.index + x.length] === '%' });
  }
  return out;
};
const isYear = (n) => Number.isInteger(n.v) && n.v >= 1900 && n.v <= 2100 && !n.pct;
const prose = rawAnswer.replace(/```[\s\S]*?```/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '');
const known = [...toNums(resultText), ...toNums(question), ...executedSqls.flatMap(toNums)];
const unverified = toNums(prose).filter((n) => {
  if (isYear(n)) return false;                       // years
  if (n.dec === 0 && n.v < 100 && !n.pct) return false; // small counts, days, dates (percentages are always checked)
  return !known.some((k) => Math.abs(k.v - n.v) <= 0.5 * Math.pow(10, -n.dec) + 1e-9);
});
if (unverified.length) flags.push('UNVERIFIED_NUMBERS: ' + unverified.map((n) => n.v).join('; '));
if (!executedSqls.length && toNums(prose).some((n) => !isYear(n) && (n.dec > 0 || n.v >= 100 || n.pct))) flags.push('NUMBERS_WITHOUT_QUERY');

// 5) chart values must come from the query result too
const chartNums = [];
for (const s of steps.filter((x) => toolName(x) === 'generate_chart')) {
  let ti = s?.action?.toolInput ?? s?.toolInput ?? {};
  if (typeof ti === 'string') { try { ti = JSON.parse(ti); } catch (e) { ti = {}; } }
  let cfg = ti.chart_config ?? ti;
  if (typeof cfg === 'string') { try { cfg = JSON.parse(cfg); } catch (e) { cfg = {}; } }
  for (const ds of cfg?.data?.datasets || []) for (const v of ds.data || []) {
    const x = typeof v === 'number' ? v : parseFloat(v);
    if (!isNaN(x)) chartNums.push(x);
  }
}
const resultNums = toNums(resultText);
const badChart = chartNums.filter((x) => !resultNums.some((k) => Math.abs(k.v - x) <= (Number.isInteger(x) ? 0.5 : 0.005) + 1e-9));
if (badChart.length) flags.push('CHART_VALUES_NOT_IN_RESULT: ' + badChart.join('; '));

const uniqueFlags = [...new Set(flags)];
const verified = uniqueFlags.length === 0;

// Final reply: the model's own SQL block is replaced by the SQL that actually ran
let finalAnswer = rawAnswer.replace(/```[\s\S]*?```/g, '').replace(/\n{3,}/g, '\n\n').trim();
if (executedSqls.length) finalAnswer += '\n\nSQL that was executed:\n```sql\n' + executedSqls.join('\n\n') + '\n```';
if (!verified) finalAnswer += '\n\n⚠️ Needs review: ' + uniqueFlags.join(', ');

return [{
  json: {
    final_output: finalAnswer,
    question,
    generated_sql: executedSqls.join('\n\n'),
    result_preview: resultText.slice(0, 4000),
    answer: rawAnswer,
    succeeded: !hadError,
    error_message: hadError ? resultText.slice(0, 500) : null,
    flags: uniqueFlags.join(', '),
    verified,
  },
}];
