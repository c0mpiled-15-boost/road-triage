import { createInterface } from "node:readline/promises";
import type { ApprovalPort, GateResult, RuleProposal } from "@road-triage/factory";
import { describeRule } from "../format.ts";

/** The person says yes or no after the replay gate passed. `--auto-approve` records "auto". */
export class TerminalApproval implements ApprovalPort {
  private readonly autoApprove: boolean;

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
        `  replay   risk ${evidence.baselineRisk.toFixed(2)} → ${evidence.candidateRisk.toFixed(2)} (−${change.toFixed(1)}%), guardrail violations ${evidence.candidateViolations}`,
        "",
      ].join("\n"),
    );
    if (this.autoApprove) {
      process.stdout.write("  adopt?   yes (--auto-approve)\n");
      return "auto";
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question("  adopt? [y/N] ");
    prompt.close();
    return /^y(es)?$/i.test(answer.trim()) ? "human" : undefined;
  }
}
