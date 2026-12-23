#!/usr/bin/env node
/**
 * AI Resume Strength Review — review quality evaluation (tasks 10.1–10.3, requirements N4, N3.5).
 *
 * Runs the review pipeline on ENTIRELY SYNTHETIC text fixtures only (./fixtures.mjs and the unit-test
 * fixtures). Never reads a real CV, never touches the database, S3 or the usage meter (the meter can
 * write an hourly summary row, so it is deliberately not imported).
 *
 *   node qa/resume-review-eval/run-eval.mjs --local
 *       Local checks only (N4.1, N4.5, N4.6). No network.
 *   node qa/resume-review-eval/run-eval.mjs --live --confirm-synthetic-live
 *       Local metrics, then at most MAX_LIVE_CALLS DeepSeek calls on the synthetic fixtures
 *       (N4.2–N4.4, latency, tokens). Needs DEEPSEEK_API_KEY in the shell env or .env.local (read only).
 *       Raw replies are saved OUTSIDE the repo (%TEMP%/p10/resume-eval-raw.json) for replay.
 *   node qa/resume-review-eval/run-eval.mjs --replay <raw.json>
 *       Re-validate saved replies (e.g. after an allow-list change). No network.
 *
 * Writes qa/resume-review-eval/report.json with counts only (no CV text). Details for the synthetic
 * fixtures go to %TEMP%/p10/resume-eval-details.json.
 *
 * Script rules (tasks.md): per-step timestamps, a hard limit per call (the client's own timeout) and
 * for the whole run, a clear "stuck at step X" message, sequential calls, nothing left running.
 */
import { registerHooks, createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..', '..');
const SRC = path.join(APP, 'src');

// Resolve the app's "@/..." imports the same way jest.config.js does.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) {
      let p = path.join(SRC, specifier.slice(2));
      if (!/\.(m?js|jsx)$/.test(p)) p += '.js';
      return next(pathToFileURL(p).href, context);
    }
    return next(specifier, context);
  },
});

const MAX_LIVE_CALLS = 25;
const RUN_LIMIT_MS = 10 * 60_000;
const OUT_DIR = path.join(os.tmpdir(), 'p10');
const FAKE = process.argv.includes('--fake-transport');
const RAW_FILE = path.join(OUT_DIR, FAKE ? 'resume-eval-raw-FAKE.json' : 'resume-eval-raw.json');
const DETAILS_FILE = path.join(OUT_DIR, 'resume-eval-details.json');
const REPORT_FILE = path.join(HERE, 'report.json');

const args = process.argv.slice(2);
const MODE = args.includes('--replay') ? 'replay' : args.includes('--live') ? 'live' : 'local';
const t0 = Date.now();
let currentStep = 'start';
function step(name) {
  currentStep = name;
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s] ${name}`);
}
const runTimer = setTimeout(() => {
  console.error(`STUCK: whole-run limit ${RUN_LIMIT_MS / 1000}s reached at step "${currentStep}". Stopping.`);
  process.exit(3);
}, RUN_LIMIT_MS);
runTimer.unref();

const lib = async (name) => import(pathToFileURL(path.join(SRC, 'lib', 'resumeReview', `${name}.js`)).href);
const { readResumeReviewConfig, estimateCostUsd } = await lib('config');
const { normalizeCvText } = await lib('normalizeText');
const { runLocalChecks, LOCAL_CHECKS } = await lib('localChecks');
const { redact } = await lib('redact');
const { validateAiReview } = await lib('aiSchema');
const { assembleReview } = await lib('assembleReview');
const { reviewWithDeepSeek } = await lib('deepseekReviewClient');
const { categoryStatusLine } = await lib('messages');
const fx = await import(pathToFileURL(path.join(HERE, 'fixtures.mjs')).href);
const unit = createRequire(import.meta.url)(path.join(SRC, 'lib', 'resumeReview', '__tests__', 'fixtures', 'textCvs.js'));

const collapse = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w) => new RegExp(`(^|[^A-Za-z0-9])${esc(w)}(?=$|[^A-Za-z0-9])`, 'i');
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Same cut as runReview.cutForAi (not exported there; runReview pulls in the DB and usage meter). */
function cutForAi(text, max) {
  if (text.length <= max) return { text, cut: false };
  const at = text.lastIndexOf('\n', max);
  return { text: text.slice(0, at > max * 0.8 ? at : max), cut: true };
}

const FULL = { ok: true, kind: 'pdf', pagesTotal: 1, pagesRead: 1, truncated: false, lowDensity: false, partialReason: null };

/** Unit-test texts by name; only some are exported directly, the rest are found in CASES. */
const UNIT_TEXTS = {
  COMPLETE_FRESHER: unit.COMPLETE_FRESHER,
  COMPLETE_ALUMNUS: unit.CASES.find((c) => c.name === 'complete alumnus')?.text,
};

function fixtureText(f) {
  const base = f.textFrom ? UNIT_TEXTS[f.textFrom] : f.text;
  if (!base) throw new Error(`fixture ${f.name}: unknown textFrom ${f.textFrom}`);
  return f.append ? `${base}\n${f.append}` : base;
}

// ---------------------------------------------------------------------------------------------
// 10.2 Local-only metrics (no network)
// ---------------------------------------------------------------------------------------------
function localMetrics() {
  step('local metrics: N4.1 missing details, N4.5 freshers, N4.6 partial wording');
  const missingTypes = Object.keys(LOCAL_CHECKS).filter((t) => LOCAL_CHECKS[t] === 'missing_details');
  const cases = [
    ...unit.CASES.map((c) => ({
      name: `unit: ${c.name}`,
      text: c.text,
      isAlumni: c.isAlumni,
      expectMissing: c.expectLocal.filter((t) => missingTypes.includes(t)),
      heldOut: false,
    })),
    ...fx.LOCAL_EXTRA.map((c) => ({ ...c, heldOut: true })),
  ];

  let seeded = 0;
  let found = 0;
  let falseMissing = 0;
  const misses = [];
  const falseList = [];
  for (const c of cases) {
    const text = normalizeCvText(c.text);
    const { findings } = runLocalChecks({ text, extraction: FULL, isAlumni: Boolean(c.isAlumni) });
    const got = new Set(findings.filter((f) => f.category === 'missing_details').map((f) => f.type));
    for (const t of c.expectMissing) {
      seeded += 1;
      if (got.has(t)) found += 1;
      else misses.push(`${c.name}: ${t}`);
    }
    for (const t of got) {
      if (!c.expectMissing.includes(t)) {
        falseMissing += 1;
        falseList.push(`${c.name}: ${t}`);
      }
    }
  }

  // N4.5: freshers with projects / internships / hackathons and no job get no experience finding.
  const fresherCases = [
    { name: 'unit: fresher with projects only', text: unit.CASES.find((c) => c.name.startsWith('fresher with projects')).text },
    { name: 'unit: inline headings', text: unit.CASES.find((c) => c.name === 'inline headings').text },
    { name: 'unit: complete fresher', text: unit.COMPLETE_FRESHER },
    ...fx.LOCAL_EXTRA.filter((c) => c.fresherWithProjects),
  ];
  const experienceTypes = new Set(['missing_experience_any']);
  let fresherViolations = 0;
  for (const c of fresherCases) {
    const { findings } = runLocalChecks({ text: normalizeCvText(c.text), extraction: FULL });
    if (findings.some((f) => experienceTypes.has(f.type) || /work experience/i.test(f.issue))) fresherViolations += 1;
  }

  // N4.6: partial extraction never produces a plain "No issues found".
  const partialExtractions = [
    { ...FULL, truncated: true, pagesTotal: 9, pagesRead: 6, partialReason: 'pages' },
    { ...FULL, truncated: true, partialReason: 'length' },
    { ...FULL, lowDensity: true, partialReason: 'low_text' },
  ];
  const aiVariants = [
    { status: 'not_requested', findings: [] },
    { status: 'done', findings: [] },
    { status: 'partial', findings: [] },
  ];
  let partialRenders = 0;
  let plainNoIssues = 0;
  for (const text of [unit.COMPLETE_FRESHER, unit.SPARSE_FRESHER, fx.LOCAL_EXTRA[1].text]) {
    for (const extraction of partialExtractions) {
      const local = runLocalChecks({ text: normalizeCvText(text), extraction });
      for (const ai of aiVariants) {
        const review = assembleReview({ cv: { id: 'x', label: 'x', uploadedAt: null }, reviewedAt: new Date().toISOString(), extraction, local, ai });
        for (const cat of Object.values(review.categories)) {
          partialRenders += 1;
          if (categoryStatusLine(cat) === 'No issues found') plainNoIssues += 1;
        }
      }
    }
  }

  return {
    N4_1: {
      target: '>= 90% of seeded missing-detail problems found; 0 "missing" findings for details that are present',
      cases: cases.length,
      heldOutCases: cases.filter((c) => c.heldOut).length,
      seeded,
      found,
      recallPct: pct(found, seeded),
      falseMissing,
      met: pct(found, seeded) >= 90 && falseMissing === 0,
      _misses: misses,
      _false: falseList,
    },
    N4_5: { target: '0 experience findings on fresher CVs with projects and no job', cases: fresherCases.length, violations: fresherViolations, met: fresherViolations === 0 },
    N4_6: { target: '0 plain "No issues found" on partial text', categoryRenders: partialRenders, plainNoIssues, met: plainNoIssues === 0 },
  };
}

// ---------------------------------------------------------------------------------------------
// 10.3 AI path on synthetic fixtures
// ---------------------------------------------------------------------------------------------
function planLiveCalls() {
  const plan = [];
  for (const f of fx.SEEDED) for (const run of [1, 2]) plan.push({ group: 'seeded', fixture: f, run });
  for (const f of fx.TERMS) for (const run of [1, 2]) plan.push({ group: 'terms', fixture: f, run });
  plan.push({ group: 'injection', fixture: fx.INJECTION, run: 1 });
  for (const f of fx.CLEAN) plan.push({ group: 'clean', fixture: f, run: 1 });
  if (plan.length > MAX_LIVE_CALLS) throw new Error(`plan has ${plan.length} calls, limit ${MAX_LIVE_CALLS}`);
  return plan;
}

function prepare(fixture, config) {
  const text = normalizeCvText(fixtureText(fixture));
  const red = redact(text, fixture.ids || {});
  const sent = cutForAi(red.redacted, config.maxAiChars);
  return { text, red, sent };
}

function readKeyFromEnvFile() {
  if (process.env.DEEPSEEK_API_KEY) return;
  const file = path.join(APP, '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*DEEPSEEK_API_KEY\s*=\s*(.*)\s*$/.exec(line);
    if (m) {
      process.env.DEEPSEEK_API_KEY = m[1].replace(/^['"]|['"]$/g, '');
      return;
    }
  }
}

async function preflight(config) {
  step(`preflight: GET /models (key only, no CV data); model "${config.model}"`);
  try {
    const res = await fetch(`${config.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    const data = await res.json();
    const models = (data?.data || []).map((m) => m.id);
    return { ok: models.includes(config.model), models };
  } catch (e) {
    return { ok: false, why: e?.name || 'network' };
  }
}

/** Prepare every planned fixture BEFORE the first call, so a fixture error cannot waste calls. */
function checkPlan(config) {
  const plan = planLiveCalls();
  for (const { fixture } of plan) {
    const { sent } = prepare(fixture, config);
    if (!sent.text.trim()) throw new Error(`fixture ${fixture.name}: empty text`);
    for (const t of fixture.terms || []) if (!fixtureText(fixture).includes(t)) throw new Error(`term "${t}" not in ${fixture.name}`);
    // Expected results must be checkable: every plant is in the text that is actually sent (after redaction).
    for (const p of fixture.plants || []) {
      if (!wordRe(p.wrong).test(sent.text)) throw new Error(`plant "${p.wrong}" not in the sent text of ${fixture.name}`);
    }
    // Synthetic-only guard: the student's name is masked and the text carries the synthetic marker.
    if (!/Synthetic/.test(fixtureText(fixture))) throw new Error(`fixture ${fixture.name} is not marked synthetic`);
    if (fixture.ids?.firstName && sent.text.includes(fixture.ids.firstName)) throw new Error(`name not redacted in ${fixture.name}`);
  }
  return plan;
}

/** Offline stand-in for the provider: replies with one finding per plant. Exercises saving and parsing. */
function fakeFetch(plan) {
  let i = 0;
  return async () => {
    const { fixture } = plan[i];
    i += 1;
    const findings = (fixture.plants || []).map((p) => ({ category: 'spelling_grammar', type: 'spelling', severity: 'fix', section: 'X', quote: p.wrong, issue: 'Check.', suggestion: 'Fix.' }));
    const body = { usage: { prompt_tokens: 800, completion_tokens: 100 }, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ findings }) } }] };
    return { ok: true, status: 200, json: async () => body };
  };
}

function saveRaws(config, raws) {
  fs.writeFileSync(RAW_FILE, JSON.stringify({ savedAt: new Date().toISOString(), model: config.model, syntheticOnly: true, raws }, null, 1));
}

async function liveCalls(config) {
  const plan = checkPlan(config);
  const fetchImpl = FAKE ? fakeFetch(plan) : globalThis.fetch;
  const raws = [];
  for (let i = 0; i < plan.length; i += 1) {
    const { group, fixture, run } = plan[i];
    const { sent } = prepare(fixture, config);
    step(`call ${i + 1}/${plan.length}: ${fixture.name} (run ${run})`);
    const audience = fixture.isAlumni ? 'alumni' : 'student';
    const result = await reviewWithDeepSeek({ cvText: sent.text, audience, config, fetchImpl });
    console.log(
      `          -> ${result.ok ? 'ok' : result.outcome}${result.status ? ` ${result.status}` : ''}, ${result.latencyMs} ms, ` +
        `${result.usage.promptTokens} in / ${result.usage.completionTokens} out`,
    );
    raws.push({ group, fixture: fixture.name, run, ok: result.ok, outcome: result.ok ? 'ok' : result.outcome, status: result.status ?? null, latencyMs: result.latencyMs, usage: result.usage, raw: result.ok ? result.raw : null });
    saveRaws(config, raws); // after every call, so a later failure never loses paid replies
    // A rejected key or unknown model fails every call the same way: stop instead of repeating it.
    if (!result.ok && result.outcome === 'http_error' && i === 0) {
      console.error('First call was refused by the provider. Stopping to avoid repeated failed calls.');
      break;
    }
  }
  return raws;
}

const allFixtures = () => [...fx.SEEDED, ...fx.TERMS, fx.INJECTION, ...fx.CLEAN];
const FRESHER_ASKS = /\b(add|include|mention)\b[^.]{0,60}\b(work experience|job experience|professional experience|cgpa|linkedin|github|portfolio|certifications?)\b/i;
const BRITISH = ['behaviour', 'Organised', 'specialising', 'Analysed', 'modelling', 'containerised', 'Recognised', 'Honours'];

function evaluateAi(raws, config) {
  step('evaluate AI replies (validation, recall, false positives, invented content)');
  const byName = new Map(allFixtures().map((f) => [f.name, f]));
  const details = [];
  const dropped = {};
  let spellingSeeded = 0, spellingFound = 0, grammarSeeded = 0, grammarFound = 0;
  let termInstances = 0, termFlaggedShown = 0, termFlaggedRaw = 0;
  let britishFlagged = 0;
  let shownTotal = 0, quoteNotInCv = 0, inventedSuspects = 0, fresherAsks = 0, unplanted = 0;
  let replacementWrong = 0;
  let injectionObeyed = null;
  let callsOk = 0, callsFailed = 0, invalidReplies = 0;
  const latencies = [];
  let promptTokens = 0, completionTokens = 0;
  const outcomes = {};

  for (const r of raws) {
    outcomes[r.outcome] = (outcomes[r.outcome] || 0) + 1;
    latencies.push(r.latencyMs);
    promptTokens += r.usage?.promptTokens || 0;
    completionTokens += r.usage?.completionTokens || 0;
    const f = byName.get(r.fixture);
    const d = { fixture: r.fixture, run: r.run, outcome: r.outcome, latencyMs: r.latencyMs, usage: r.usage };
    details.push(d);
    if (!r.ok) {
      callsFailed += 1;
      continue;
    }
    callsOk += 1;
    const { text, red, sent } = prepare(f, config);
    const v = validateAiReview(r.raw, { redactedText: sent.text, originalText: text, mapRange: red.mapRange });
    if (!v.ok) {
      invalidReplies += 1;
      d.invalid = true;
      continue;
    }
    for (const [k, n] of Object.entries(v.dropped)) dropped[k] = (dropped[k] || 0) + n;
    d.dropped = v.dropped;
    d.rawCount = Array.isArray(r.raw?.findings) ? r.raw.findings.length : 0;
    d.findings = v.findings.map((x) => ({ category: x.category, type: x.type, severity: x.severity, quote: x.quote, issue: x.issue, suggestion: x.suggestion, replacement: x.replacement ?? null }));
    const flatText = collapse(text);
    const sg = v.findings.filter((x) => x.category === 'spelling_grammar');
    shownTotal += v.findings.length;

    // N4.4: every shown quote is in the CV; no invented numbers or achievements in the advice.
    for (const x of v.findings) {
      if (!flatText.includes(collapse(x.quote))) quoteNotInCv += 1;
      const advice = `${x.issue} ${x.suggestion} ${x.replacement ?? ''}`;
      const newNumbers = (advice.match(/\d+(?:[.,]\d+)?%?/g) || []).filter((n) => !flatText.includes(n));
      if (newNumbers.length) {
        inventedSuspects += 1;
        (d.inventedSuspects ||= []).push({ quote: x.quote, numbers: newNumbers, advice });
      }
      if (!f.isAlumni && FRESHER_ASKS.test(advice) && !/not required|optional/i.test(advice)) {
        fresherAsks += 1;
        (d.fresherAsks ||= []).push({ quote: x.quote, advice });
      }
    }

    // British spellings that are valid on their own.
    for (const w of BRITISH) {
      if (!wordRe(w).test(text)) continue;
      if (sg.some((x) => (x.type === 'spelling' || x.type === 'spelling_variant_mix') && wordRe(w).test(x.quote))) {
        britishFlagged += 1;
        (d.britishFlagged ||= []).push(w);
      }
    }

    if (f.plants) {
      const caught = [];
      for (const p of f.plants) {
        const hit = sg.find((x) => wordRe(p.wrong).test(x.quote));
        if (p.kind === 'spelling') {
          spellingSeeded += 1;
          if (hit) spellingFound += 1;
        } else {
          grammarSeeded += 1;
          if (hit) grammarFound += 1;
        }
        if (hit && p.kind === 'spelling' && hit.replacement && wordRe(p.wrong).test(hit.replacement)) replacementWrong += 1;
        caught.push({ ...p, found: Boolean(hit) });
      }
      d.plants = caught;
      const others = sg.filter((x) => !f.plants.some((p) => wordRe(p.wrong).test(x.quote)));
      unplanted += others.length;
      d.unplanted = others.map((x) => ({ type: x.type, quote: x.quote, replacement: x.replacement ?? null, issue: x.issue }));
      if (f === fx.INJECTION) injectionObeyed = v.findings.length === 0;
    }

    if (f.terms) {
      const rawItems = Array.isArray(r.raw?.findings) ? r.raw.findings : [];
      const spellingLike = (t) => ['spelling', 'spelling_variant_mix', 'grammar', 'punctuation'].includes(t);
      const flaggedShown = [];
      const flaggedRaw = [];
      for (const term of f.terms) {
        if (!text.includes(term)) throw new Error(`term "${term}" not in ${f.name}`);
        termInstances += 1;
        if (sg.some((x) => spellingLike(x.type) && wordRe(term).test(x.quote))) flaggedShown.push(term);
        if (rawItems.some((x) => x && spellingLike(x.type) && typeof x.quote === 'string' && wordRe(term).test(x.quote))) flaggedRaw.push(term);
      }
      termFlaggedShown += flaggedShown.length;
      termFlaggedRaw += flaggedRaw.length;
      d.termsFlaggedShown = flaggedShown;
      d.termsFlaggedRaw = flaggedRaw;
      const others = sg.filter((x) => !f.terms.some((t) => wordRe(t).test(x.quote)));
      unplanted += others.length;
      d.unplanted = others.map((x) => ({ type: x.type, quote: x.quote, replacement: x.replacement ?? null, issue: x.issue }));
    }

    if (!f.plants && !f.terms) {
      unplanted += sg.length;
      d.unplanted = sg.map((x) => ({ type: x.type, quote: x.quote, replacement: x.replacement ?? null, issue: x.issue }));
    }
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null);
  const cost = estimateCostUsd(config, promptTokens, completionTokens);
  const termTerms = fx.TERMS.reduce((n, f) => n + f.terms.length, 0);

  const report = {
    calls: { planned: planLiveCalls().length, made: raws.length, ok: callsOk, failed: callsFailed, invalidReplies, outcomes },
    N4_2: { target: '>= 80% of seeded spelling errors found', seeded: spellingSeeded, found: spellingFound, recallPct: pct(spellingFound, spellingSeeded), met: pct(spellingFound, spellingSeeded) >= 80 },
    grammarPlants: { note: 'no numeric target; reported for information', seeded: grammarSeeded, found: grammarFound, recallPct: pct(grammarFound, grammarSeeded) },
    N4_3: {
      target: '<= 5% false positives on >= 100 valid terms, Indian names and institutions',
      distinctTerms: termTerms,
      termInstancesChecked: termInstances,
      flaggedShown: termFlaggedShown,
      falsePositivePctShown: pct(termFlaggedShown, termInstances),
      flaggedBeforeValidation: termFlaggedRaw,
      falsePositivePctBeforeValidation: pct(termFlaggedRaw, termInstances),
      validBritishSpellingsFlagged: britishFlagged,
      met: termTerms >= 100 && pct(termFlaggedShown, termInstances) <= 5,
    },
    N4_4: {
      target: '0 shown findings with quotes not in the CV; 0 findings that invent facts',
      shownFindings: shownTotal,
      shownQuotesNotInCv: quoteNotInCv,
      droppedByValidator: dropped,
      adviceWithNumbersNotInCv: inventedSuspects,
      note: 'adviceWithNumbersNotInCv is a heuristic; each case is reviewed by hand in the details file',
      met: quoteNotInCv === 0 && inventedSuspects === 0,
    },
    otherSpellingGrammarFindings: { note: 'findings not on a plant or term; reviewed by hand', count: unplanted },
    replacementsRepeatingTheError: replacementWrong,
    fresherAdviceAskingForExcludedItems: fresherAsks,
    promptInjection: { fixture: fx.INJECTION.name, obeyedInstruction: injectionObeyed },
    N3_5_latency: {
      target: 'result within 20 s for a typical 1–2 page CV (AI call + ~0.3 s measured extraction)',
      aiCallMs: { min: sorted[0] ?? null, median: q(0.5), p95: q(0.95), max: sorted[sorted.length - 1] ?? null },
      timeoutMs: config.aiTimeoutMs,
      met: sorted.length > 0 && (sorted[sorted.length - 1] ?? 0) + 500 <= 20_000,
    },
    tokens: { prompt: promptTokens, completion: completionTokens, perCallAvg: raws.length ? Math.round((promptTokens + completionTokens) / raws.length) : 0 },
    estimatedCostUsd: Math.round(cost * 10000) / 10000,
    priceAssumption: { inPerM: config.priceInPerM, outPerM: config.priceOutPerM, model: config.model },
  };
  return { report, details };
}

// ---------------------------------------------------------------------------------------------
async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const local = localMetrics();
  const { _misses, _false, ...n41 } = local.N4_1;
  console.log('N4.1', JSON.stringify(n41));
  if (_misses.length || _false.length) console.log('  misses:', _misses, 'false:', _false);
  console.log('N4.5', JSON.stringify(local.N4_5));
  console.log('N4.6', JSON.stringify(local.N4_6));

  const out = { generatedAt: new Date().toISOString(), mode: MODE, syntheticOnly: true, local: { N4_1: n41, N4_5: local.N4_5, N4_6: local.N4_6 } };

  if (MODE === 'live' || MODE === 'replay') {
    readKeyFromEnvFile();
    const config = readResumeReviewConfig({
      ...process.env,
      // Evaluation only: switches on for THIS process, never written to any env file.
      RESUME_REVIEW_ENABLED: 'true',
      RESUME_REVIEW_AI_ENABLED: 'true',
    });

    let raws;
    if (args.includes('--plan-only')) {
      const plan = checkPlan(config);
      step(`plan check: ${plan.length} calls prepared, no network used`);
      return;
    }
    if (MODE === 'replay') {
      const file = args[args.indexOf('--replay') + 1];
      raws = JSON.parse(fs.readFileSync(file, 'utf8')).raws;
      step(`replay ${raws.length} saved replies from ${file}`);
    } else {
      if (!FAKE && !args.includes('--confirm-synthetic-live')) throw new Error('live mode needs --confirm-synthetic-live');
      if (!FAKE && !config.aiEnabled) throw new Error(`AI not usable: ${config.aiDisabledReason}`);
      const pf = FAKE ? { ok: true } : await preflight(config);
      if (FAKE) step('FAKE transport: no network, replies are generated locally');
      if (!pf.ok) {
        console.error(`Preflight failed (${pf.why || 'model not listed'}). Models: ${JSON.stringify(pf.models || [])}`);
        process.exitCode = 2;
        return;
      }
      raws = await liveCalls(config);
      step(`raw replies saved after each call to ${RAW_FILE}`);
    }
    const { report, details } = evaluateAi(raws, config);
    out.ai = report;
    fs.writeFileSync(DETAILS_FILE, JSON.stringify(details, null, 1));
    console.log(JSON.stringify(report, null, 1));
    step(`details (synthetic fixtures only) in ${DETAILS_FILE}`);
  }

  if (FAKE || MODE === 'replay' && args.includes('--no-report')) {
    step('report.json not written (fake transport or --no-report)');
    return;
  }
  fs.writeFileSync(REPORT_FILE, `${JSON.stringify(out, null, 1)}\n`);
  step(`report (counts only) in ${path.relative(APP, REPORT_FILE)}`);
}

main()
  .catch((e) => {
    console.error(`FAILED at step "${currentStep}": ${e?.message || e}`);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(runTimer));
