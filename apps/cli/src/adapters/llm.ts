import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";

export interface LlmUsage {
  calls: number;
  cacheHits: number;
  failures: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface StructuredRequest<Schema extends z.ZodType> {
  readonly role: "skill" | "analyst";
  readonly model: string;
  readonly instructions: string;
  readonly input: string;
  readonly name: string;
  readonly schema: Schema;
}

interface LogEntry {
  readonly role: "skill" | "analyst";
  readonly model: string;
  readonly key: string;
  readonly ms: number;
  readonly ok: boolean;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly costUsd?: number;
  readonly error?: string;
}

type Prices = Readonly<Record<string, { readonly input: number; readonly output: number }>>;

/**
 * Every model call goes through here: disk cache (re-runs cost nothing and replay identically),
 * JSONL log, schema validation (broken output is dropped and logged), and cost accounting.
 */
export class Llm {
  readonly usage: LlmUsage = {
    calls: 0,
    cacheHits: 0,
    failures: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  };
  private readonly client: OpenAI;
  private readonly cacheDir: string;
  private readonly logFile: string;
  private readonly prices: Prices;

  constructor(options: { apiKey: string; runsDir: string; prices: Prices }) {
    this.client = new OpenAI({ apiKey: options.apiKey });
    this.cacheDir = join(options.runsDir, "cache", "llm");
    this.logFile = join(options.runsDir, "llm.jsonl");
    this.prices = options.prices;
    mkdirSync(this.cacheDir, { recursive: true });
  }

  async structured<Schema extends z.ZodType>(
    request: StructuredRequest<Schema>,
  ): Promise<z.output<Schema> | undefined> {
    const key = createHash("sha256")
      .update(JSON.stringify([request.model, request.name, request.instructions, request.input]))
      .digest("hex");
    const cacheFile = join(this.cacheDir, `${key}.json`);
    if (existsSync(cacheFile)) {
      const cached = request.schema.safeParse(JSON.parse(readFileSync(cacheFile, "utf8")));
      if (cached.success) {
        this.usage.cacheHits += 1;
        return cached.data;
      }
    }

    const started = Date.now();
    this.usage.calls += 1;
    try {
      const response = await this.client.responses.parse({
        model: request.model,
        instructions: request.instructions,
        input: request.input,
        text: { format: zodTextFormat(request.schema, request.name) },
      });
      const inputTokens = response.usage?.input_tokens ?? 0;
      const outputTokens = response.usage?.output_tokens ?? 0;
      const price = this.prices[request.model];
      const costUsd =
        price === undefined
          ? 0
          : (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
      this.usage.inputTokens += inputTokens;
      this.usage.outputTokens += outputTokens;
      this.usage.costUsd += costUsd;
      const checked = request.schema.safeParse(response.output_parsed);
      this.log({
        role: request.role,
        model: request.model,
        key,
        ms: Date.now() - started,
        inputTokens,
        outputTokens,
        costUsd,
        ok: checked.success,
      });
      if (!checked.success) {
        this.usage.failures += 1;
        return undefined;
      }
      writeFileSync(cacheFile, JSON.stringify(checked.data));
      return checked.data;
    } catch (error) {
      this.usage.failures += 1;
      this.log({
        role: request.role,
        model: request.model,
        key,
        ms: Date.now() - started,
        ok: false,
        error: String(error),
      });
      return undefined;
    }
  }

  private log(entry: LogEntry): void {
    appendFileSync(this.logFile, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
  }
}
