import { createInterface } from "node:readline";
import type { ApprovalPort, GateResult, RuleProposal } from "@road-triage/factory";
import { describeRule, describeShifts } from "../format.ts";

/**
 * The person says yes or no after the replay gate passed. `--auto-approve` records "auto".
 * One line reader for the whole run, so piped answers are not lost; end of input means "no".
 */
export class TerminalApproval implements ApprovalPort {
  private readonly autoApprove: boolean;
  private lines: AsyncIterator<string> | undefined;
  private close: (() => void) | undefined;

  constructor(autoApprove: boolean) {
    this.autoApprove = autoApprove;
  }

  async approve(
    proposal: RuleProposal,
    evidence: GateResult,
  ): Promise<"human" | "auto" | undefined> {
    const change = (1 - evidence.candidateRisk / evidence.baselineRisk) * 100;
    process.stdout.write(
      [
        "",
        `  proposal ${describeRule(proposal)}`,
        `  why      ${proposal.rationale}`,
        ...(proposal.code?.source.trim().split("\n") ?? []).map(
          (line, index) => `  ${index === 0 ? "code    " : "        "} ${line}`,
        ),
        `  replay   risk ${evidence.baselineRisk.toFixed(2)} → ${evidence.candidateRisk.toFixed(2)} (−${change.toFixed(1)}%), guardrail violations ${evidence.candidateViolations}`,
        ...describeShifts(evidence.shifts).map(
          (line, index) => `  ${index === 0 ? "moves   " : "        "} ${line}`,
        ),
        "",
      ].join("\n"),
    );
    if (this.autoApprove) {
      process.stdout.write("  adopt?   yes (--auto-approve)\n");
      return "auto";
    }
    process.stdout.write("  adopt? [y/N] ");
    const answer = await this.nextLine();
    if (answer === undefined) {
      process.stdout.write("(no input: declined)\n");
    }
    return /^y(es)?$/i.test(answer?.trim() ?? "") ? "human" : undefined;
  }

  /** Releases stdin so the process can exit. */
  dispose(): void {
    this.close?.();
  }

  private async nextLine(): Promise<string | undefined> {
    if (this.lines === undefined) {
      const reader = createInterface({ input: process.stdin, terminal: false });
      this.lines = reader[Symbol.asyncIterator]();
      this.close = () => reader.close();
    }
    const next = await this.lines.next();
    return next.done === true ? undefined : next.value;
  }
}
