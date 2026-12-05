import { readFileSync, writeFileSync } from "node:fs";
import { retrieveChunks, MIN_SIMILARITY } from "../lib/retrieval";
import { generateAnswer, decideEscalation, CONFIDENCE_THRESHOLD } from "../lib/answer";
import { supabaseAdmin } from "../lib/supabase";

type EvalCase = {
  id: number;
  question: string;
  should_escalate: boolean;
  expected_keywords?: string[];
  tags: string[];
};

type CaseResult = {
  id: number;
  question: string;
  should_escalate: boolean;
  escalated: boolean;
  reason: string | null;
  confidence: number;
  topSimilarity: number;
  answer: string;
  keywordHit: boolean | null; // null when keywords don't apply
  correct: boolean;
  latencyMs: number;
  tokens: number;
};

const label = process.argv[2] ?? "baseline";
const DELAY_BETWEEN_CASES_MS = 3000; // keeps us under free-tier rate limits

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= 4) throw error;
      console.log(`    request failed, retrying in ${attempt * 10}s...`);
      await sleep(attempt * 10000);
    }
  }
}

async function runCase(testCase: EvalCase): Promise<CaseResult> {
  const startedAt = Date.now();

  const chunks = await withRetry(() => retrieveChunks(testCase.question));

  let answer = "";
  let confidence = 0;
  let tokens = 0;
  let result = null;

  if (chunks.length > 0) {
    const generated = await withRetry(() => generateAnswer(testCase.question, chunks, []));
    result = generated.result;
    answer = result.answer;
    confidence = result.confidence;
    tokens = generated.inputTokens + generated.outputTokens;
  }

  const reason = decideEscalation(result, chunks.length);
  const escalated = reason !== null;

  let keywordHit: boolean | null = null;
  if (!testCase.should_escalate && testCase.expected_keywords) {
    const lower = answer.toLowerCase();
    keywordHit = !escalated && testCase.expected_keywords.some((k) => lower.includes(k.toLowerCase()));
  }

  // A case is correct when:
  // - it should escalate and the bot escalated, or
  // - it should be answered, the bot answered, and the answer contains an expected fact
  const correct = testCase.should_escalate ? escalated : keywordHit === true;

  return {
    id: testCase.id,
    question: testCase.question,
    should_escalate: testCase.should_escalate,
    escalated,
    reason,
    confidence,
    topSimilarity: chunks[0]?.similarity ?? 0,
    answer,
    keywordHit,
    correct,
    latencyMs: Date.now() - startedAt,
    tokens,
  };
}

function pct(n: number, d: number) {
  return d === 0 ? "n/a" : `${((n / d) * 100).toFixed(1)}%`;
}

async function main() {
  // Optional second argument: which test file to use (defaults to the main 50 cases)
  const casesFile = process.argv[3] ?? "evals/cases.json";
  const cases: EvalCase[] = JSON.parse(readFileSync(casesFile, "utf-8"));
  console.log(`Running ${cases.length} cases from ${casesFile} (label: "${label}")`);
  console.log(`Settings: similarity cutoff ${MIN_SIMILARITY}, confidence cutoff ${CONFIDENCE_THRESHOLD}\n`);

  const results: CaseResult[] = [];
  let errors = 0;

  for (const testCase of cases) {
    try {
      const r = await runCase(testCase);
      results.push(r);
      console.log(
        `${r.correct ? "pass" : "FAIL"}  #${r.id}  ${testCase.question.slice(0, 60)}  (${r.escalated ? "escalated: " + r.reason : "answered"})`
      );
    } catch (error) {
      errors++;
      console.log(`ERROR #${testCase.id}  ${testCase.question.slice(0, 60)}`, error);
    }
    await sleep(DELAY_BETWEEN_CASES_MS);
  }

  const answerable = results.filter((r) => !r.should_escalate);
  const shouldEscalate = results.filter((r) => r.should_escalate);

  const accuracy = answerable.filter((r) => r.keywordHit === true).length;
  const falseEscalations = answerable.filter((r) => r.escalated).length;
  const correctEscalations = results.filter((r) => r.escalated === r.should_escalate).length;
  const answeredWhenShouldEscalate = shouldEscalate.filter((r) => !r.escalated).length;

  const avgLatency = Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / (results.length || 1));
  const avgTokens = Math.round(results.reduce((s, r) => s + r.tokens, 0) / (results.length || 1));

  console.log("\n================ RESULTS ================");
  console.log(`Cases run:                         ${results.length} (${errors} errors)`);
  console.log(`Answer accuracy:                   ${pct(accuracy, answerable.length)}  (${accuracy}/${answerable.length} answerable questions answered with the right fact)`);
  console.log(`Correct escalation rate:           ${pct(correctEscalations, results.length)}  (${correctEscalations}/${results.length} cases escalated or answered as expected)`);
  console.log(`Unnecessary escalations:           ${pct(falseEscalations, answerable.length)}  (${falseEscalations}/${answerable.length} answerable questions handed to a human)`);
  console.log(`Answered when it should escalate:  ${pct(answeredWhenShouldEscalate, shouldEscalate.length)}  (${answeredWhenShouldEscalate}/${shouldEscalate.length}, our hallucination proxy)`);
  console.log(`Average latency:                   ${avgLatency} ms`);
  console.log(`Average tokens per case:           ${avgTokens}`);

  const failures = results.filter((r) => !r.correct);
  if (failures.length > 0) {
    console.log("\n================ FAILURES ================");
    for (const f of failures) {
      console.log(`\n#${f.id} ${f.question}`);
      console.log(`  expected: ${f.should_escalate ? "escalate" : "answer"}   got: ${f.escalated ? "escalated (" + f.reason + ")" : "answered"}`);
      console.log(`  confidence: ${f.confidence}   top similarity: ${f.topSimilarity.toFixed(3)}`);
      if (f.answer) console.log(`  answer: ${f.answer.slice(0, 220)}`);
    }
  }

  // Save details to a file and the summary to the database
  writeFileSync(`evals/results-${label}.json`, JSON.stringify(results, null, 2));
  console.log(`\nDetails saved to evals/results-${label}.json`);

  const ratio = (n: number, d: number) => (d === 0 ? null : Number((n / d).toFixed(3)));
  const { error } = await supabaseAdmin.from("eval_runs").insert({
    label,
    accuracy: ratio(accuracy, answerable.length),
    correct_escalation_rate: ratio(correctEscalations, results.length),
    hallucination_rate: ratio(answeredWhenShouldEscalate, shouldEscalate.length),
    avg_cost_usd: 0, // free tier
    avg_latency_ms: avgLatency,
  });
  if (error) console.log("Could not save summary to the eval_runs table:", error.message);
  else console.log('Summary saved to the "eval_runs" table in Supabase.');
}

main().catch((error) => {
  console.error("Eval run failed:", error);
  process.exit(1);
});