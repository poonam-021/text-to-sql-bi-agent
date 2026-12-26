# Conversational SQL & Charting Analyst

**An AI analytics assistant that answers business questions from a database, shows the SQL it ran, checks its own answers, and reports on a schedule.**

n8n - PostgreSQL - Google Gemini - JavaScript - Slack

[**Watch the 1-minute demo on YouTube**](https://youtu.be/SvXCuojojnM)

A business user asks a question in plain English. An AI agent writes SQL against a **read-only** database, returns the answer together with the query that actually ran, and draws a chart when useful. Two more workflows, a weekly KPI report and a daily anomaly alert, post to Slack with no AI in the loop.

The part I care about most is not the demo but the **evidence that it works**: a 66-question evaluation across three rounds, a verification layer that checks every answer against the executed query, and a written record of what failed and how I fixed it.

## Screenshots

**The agent workflow** (chat trigger, AI agent with SQL and chart tools, verification, logging)
![Agent workflow](docs/screenshots/01-agent-workflow.png)

**An answer with a chart, the metric definition, a partial-month note and the SQL that was executed**
![Answer with chart](docs/screenshots/02-answer-with-chart.png)

**A correct answer flagged for review** because the query used a JOIN against the agent's rules
![Flagged for review](docs/screenshots/03-needs-review-flag.png)

**Every question is logged** with the executed SQL, flags and a verified true/false (one false positive on a refusal was found in evaluation and fixed)
![Query log](docs/screenshots/04-query-log-table.png)

**Weekly KPI report in Slack** (plain SQL, no AI)
![Weekly KPI report](docs/screenshots/05-slack-weekly-report.png)

**Daily anomaly alert in Slack** (replaying 4 April 2026, 5.6 standard deviations above normal)
![Anomaly alert](docs/screenshots/06-slack-anomaly-alert.png)

## What is in this project

| Workflow | Trigger | AI? | What it does |
|---|---|---|---|
| **Text-to-SQL BI Agent** | Chat message | Yes | Turns a question into SQL, runs it read-only, explains the result, charts it, verifies and logs it |
| **Weekly KPI report** | Schedule (Mon 09:00) | No | Fixed SQL for the last 7 days vs the week before: net revenue, orders, AOV, refund rate, top region and category, posted to Slack |
| **Anomaly alert** | Schedule (daily) | No | Compares the latest day with the previous 28 days (z-score) and posts to Slack only when revenue or orders look unusual |

Not everything needs an agent. Open-ended questions use one; fixed reports use plain SQL so the numbers cannot be misquoted.

## Architecture

```mermaid
flowchart LR
  U[User question] --> T[Chat trigger]
  T --> A[AI Agent<br/>Gemini Flash-Lite<br/>system prompt + memory]
  A -->|SELECT only| SQL[(PostgreSQL<br/>read-only user<br/>semantic views)]
  A -->|values from result| C[QuickChart tool]
  A --> V[verify_and_format<br/>Code node]
  V -->|executed SQL, flags| L[(agent_query_log<br/>insert-only user)]
  V --> R[Answer + executed SQL<br/>+ review flag]
  S1[Weekly schedule] --> Q1[SQL] --> M1[Code: format] --> SL[Slack]
  S2[Daily schedule] --> Q2[SQL] --> Z[Code: z-score] -->|only if unusual| SL
```

## Design decisions

- **Read-only by construction.** The agent connects as `n8n_readonly`, which can only `SELECT` from three views. A prompt that says "never delete" is a request; the database permission is the guarantee. Logging uses a separate insert-only account.
- **A semantic layer in the database.** The agent queries three views (`v_orders`, `v_order_items`, `v_data_anchor`) instead of raw tables. Business definitions (net revenue = completed orders minus refunds, a unique customer is deduplicated by email, "today" = last date in the data) live in the views, so the model writes short queries and cannot get them wrong.
- **Failure-proofing in the data layer, not only the prompt.** Money and unit columns are 0 for cancelled and pending orders (a forgotten filter cannot distort a metric), customers appear only as a hashed key (no emails), and the line-level view has no `order_id` (it cannot be joined to the order-level view, which inflates totals).
- **The reply never trusts the model's own SQL.** A Code node reads the agent's intermediate steps, appends the **SQL that was actually executed**, and flags the answer for review if it used a JOIN, attempted a write, contained a number that is not in the query result, or charted values that are not in the result.
- **Everything is logged** (question, executed SQL, result, answer, flags, verified) for audit and prompt improvement.
- **Retries on model errors.** The free-tier model occasionally returns 503; the model node retries automatically.

## Results

Each round has questions with expected answers computed directly from the data with reference SQL.

| Round | Questions | First attempt | After fixes | Notes |
|---|---|---|---|---|
| 1. Metric and behaviour basics | 33 | 32 / 33 | 33 / 33 | The one miss: asked for profit margin, it ran a different query instead of saying no cost data exists |
| 2. Harder: reworded, multi-step, traps | 14 | 10 / 14 | 14 / 14 | Four failures, all fixed (see below) |
| **3. Held-out: never used for tuning** | **19** | **18 / 19 (94.7%)** | | One wrong digit (".26%" instead of 7.26%); the verifier missed it, then was patched |

Rounds 1 and 2 "after fixes" reuse the questions the fixes were built for, so they are **not independent evidence. Round 3 is the honest number.** Typical response time was 5 to 30 seconds per question on a free-tier model (longer with a chart); a simple question used roughly 3 to 4 thousand tokens. Question sets, expected answers and results are in [`evaluation/`](evaluation/).

## Failures I found and how I fixed them

| What went wrong | Root cause | Fix |
|---|---|---|
| Refund rate came out 4.45% instead of 5.2% | The query missed `status = 'completed'`, so cancelled orders diluted the denominator | Money columns are 0 for non-completed orders in the views |
| Asked "who is our top customer?", it returned an email address | The customer key was built from the email | The key is now an MD5 hash; the agent never sees emails |
| Electronics "net revenue" was about 3x too high and was labelled gross | The agent joined the order-level and line-level views, repeating each order's amount per line, and showed different SQL in the reply than it ran | Removed the join key, added a no-JOIN rule, replaced the displayed SQL with the executed SQL, flag any JOIN |
| July 2026 vs July 2025 called "significant growth" | The latest month is partial (data ends 24 July) | Prompt rule, plus a flag |
| Reply said ".26%" for a true 7.26% | The model dropped a digit; my verifier ignored small numbers | Percentages and leading-dot decimals are now always checked |
| Chart bars could differ from the query | Chart values were typed by the model and never verified | Chart values are checked against the query result |
| A refusal containing only years was flagged | The no-query check counted "2026" as a number | Years are excluded from that check |

## Tech stack

n8n (self-hosted, Docker) - PostgreSQL 16 - Google Gemini Flash-Lite - QuickChart (Chart.js) - Slack incoming webhooks - JavaScript (Code nodes) - SQL

## Repository layout

```
database/    schema.sql, views.sql (semantic layer), logging.sql, generate_seed.py, seed.sql
prompts/     system_prompt.md (the agent's instructions, schema and metric definitions)
code/        verify_node.js, report_node.js, anomaly_node.js (n8n Code nodes)
sql/         weekly_report.sql, anomaly_alert.sql
workflows/   text-to-sql-agent.json, weekly-kpi-report.json, anomaly-alert.json
evaluation/  eval_round1.csv, eval_round2.csv, eval_round3.csv
docs/        screenshots
```

## Run it yourself

1. Install PostgreSQL, create the database and load it as the `postgres` user:
   `createdb shopdb`, then run `schema.sql`, `seed.sql`, `views.sql`, `logging.sql` (from `database/`). Change the two example role passwords in those files first.
2. Run n8n in Docker:
   `docker run -it --name n8n -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n`
   Use host `host.docker.internal` for the Postgres credentials.
3. In n8n, create credentials for the read-only user, the logging user and a Gemini API key, then import the three files from `workflows/`.
4. Paste `prompts/system_prompt.md` into the AI Agent's System Message, and the scripts from `code/` into the matching Code nodes.
5. Create a Slack incoming webhook and put its URL into the two HTTP Request nodes (the exported files contain `YOUR_WEBHOOK_URL` as a placeholder).

The dataset is synthetic (about 420 customers, 5,100 orders, 13,000 order lines, 320 refunds, January 2025 to July 2026) with deliberate mess: NULL regions, duplicate customers that differ only in email case, cancelled and pending orders, and partial refunds.

## Limitations and next steps

- Tested on one small schema. With 50+ tables I would add a schema-lookup step (retrieval) so only the relevant tables enter the prompt.
- The verifier checks numbers and SQL shape, not whether the question was understood correctly. An answer can pass every check and still answer the wrong question.
- The anomaly alert ignores weekday patterns, so a quiet weekend can trigger a false alarm. Comparing against the same weekday in earlier weeks would fix that.
- One run per question. A production evaluation would repeat each question several times and track accuracy as the prompt or model changes.
- It runs while n8n runs on my machine. A real deployment needs an always-on host, authentication, per-role data access and a read replica.

## About

Built as a portfolio project for data analyst and analytics roles.
Poonam Rout - https://www.linkedin.com/in/poonam-rout-0a743831a/ - poonamrout7786@gmail.com
