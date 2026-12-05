import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { DecisionCreateParams } from "openai/resources/decisions";
import type { z } from "zod";

export interface LlmUsage {
  calls: number;
  decisionCalls: number;
  cacheHits: number;
  failures: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

type Role = "skill" | "analyst" | "vision";
type Api = "responses" | "decisions";

export interface StructuredRequest<Schema extends z.ZodType> {
  readonly role: Role;
  readonly model: string;
  readonly instructions: string;
  readonly input: string;
  readonly name: string;
  readonly schema: Schema;
  /** Photos sent with the input text (vision models). */
  readonly images?: ReadonlyArray<{ readonly mime: string; readonly base64: string }>;
}

export interface DecisionRequest<Schema extends z.ZodType> {
  readonly role: Role;
  readonly params: DecisionCreateParams;
  readonly schema: Schema;
}

interface LogEntry {
  readonly api: Api;
  readonly role: Role;
  readonly model: string;
  readonly key: string;
  readonly ms: number;
  readonly ok: boolean;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly costUsd?: number;
  readonly error?: string;
}

interface RawAnswer {
  readonly value: unknown;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

type Prices = Readonly<Record<string, { readonly input: number; readonly output: number }>>;

/**
 * Every model call goes through here: disk cache (re-runs cost nothing and replay identically),
 * JSONL log, schema validation (broken output is dropped and logged), and cost accounting.
 * Prices are looked up as `<model>` for the Responses API and `decisions/<model>` for Decisions.
 */
export class Llm {
  readonly usage: LlmUsage = {
    calls: 0,
    decisionCalls: 0,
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
    this.client = new OpenAI({ apiKey: options.apiKey, timeout: 180_000 });
    this.cacheDir = join(options.runsDir, "cache", "llm");
    this.logFile = join(options.runsDir, "llm.jsonl");
    this.prices = options.prices;
    mkdirSync(this.cacheDir, { recursive: true });
  }

  /** Free-form generation constrained to a zod schema (Responses API structured outputs). */
  structured<Schema extends z.ZodType>(
    request: StructuredRequest<Schema>,
  ): Promise<z.output<Schema> | undefined> {
    const { role, model, instructions, input, name, schema, images = [] } = request;
    const imageKeys = images.map(({ base64 }) => createHash("sha256").update(base64).digest("hex"));
    const content = [
      { type: "input_text" as const, text: input },
      ...images.map(({ mime, base64 }) => ({
        type: "input_image" as const,
        image_url: `data:${mime};base64,${base64}`,
        detail: "auto" as const,
      })),
    ];
    const keyParts = [name, instructions, input, ...imageKeys];
    return this.cached("responses", role, model, schema, keyParts, async () => {
      const response = await this.client.responses.parse({
        model,
        instructions,
        input: images.length === 0 ? input : [{ role: "user", content }],
        text: { format: zodTextFormat(schema, name) },
      });
      return {
        value: response.output_parsed,
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      };
    });
  }

  /** Bounded questions with fixed answers and probabilities (Decisions API). */
  decide<Schema extends z.ZodType>(
    request: DecisionRequest<Schema>,
  ): Promise<z.output<Schema> | undefined> {
    const { role, params, schema } = request;
    return this.cached("decisions", role, params.model, schema, [params], async () => {
      const decision = await this.client.decisions.create(params);
      return {
        value: decision,
        inputTokens: decision.usage.input_tokens,
        outputTokens: decision.usage.output_tokens,
      };
    });
  }

  private async cached<Schema extends z.ZodType>(
    api: Api,
    role: Role,
    model: string,
    schema: Schema,
    keyParts: ReadonlyArray<unknown>,
    call: () => Promise<RawAnswer>,
  ): Promise<z.output<Schema> | undefined> {
    const key = createHash("sha256")
      .update(JSON.stringify([api, model, ...keyParts]))
      .digest("hex");
    const cacheFile = join(this.cacheDir, `${key}.json`);
    if (existsSync(cacheFile)) {
      const cached = schema.safeParse(JSON.parse(readFileSync(cacheFile, "utf8")));
      if (cached.success) {
        this.usage.cacheHits += 1;
        return cached.data;
      }
    }

    const started = Date.now();
    this.usage.calls += 1;
    this.usage.decisionCalls += api === "decisions" ? 1 : 0;
    try {
      const answer = await call();
      const price = this.prices[api === "decisions" ? `decisions/${model}` : model];
      const costUsd =
        price === undefined
          ? 0
          : (answer.inputTokens * price.input + answer.outputTokens * price.output) / 1_000_000;
      this.usage.inputTokens += answer.inputTokens;
      this.usage.outputTokens += answer.outputTokens;
      this.usage.costUsd += costUsd;
      const checked = schema.safeParse(answer.value);
      this.log({
        api,
        role,
        model,
        key,
        ms: Date.now() - started,
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
        costUsd,
        ok: checked.success,
        error: checked.success ? undefined : checked.error.message,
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
        api,
        role,
        model,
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
