import { damageClasses } from "@road-triage/domain";
import type { DamageReading, Photo, PhotoReaderPort } from "@road-triage/triage";
import { z } from "zod";
import type { Llm } from "./llm.ts";

/** A vision model's answer, also how triage.json stores it. */
export const DamageReadingSchema = z.object({
  damageClass: z.enum(damageClasses),
  confidence: z.number().min(0).max(1),
  note: z.string(),
});

/** The classes as RDD2022 defines them, which the rules and the simulator use too. */
const INSTRUCTIONS = `You read one photo of a road surface sent to a city's road maintenance desk.
Classify the most serious damage visible, using the RDD2022 classes:
- D00: longitudinal crack, along the direction of travel
- D10: transverse crack, across the direction of travel
- D20: alligator crack, a web of connected cracks
- D40: pothole, a hole where the surface has come off
confidence is how sure you are that this damage is really there (0-1); use a low value when the
photo is unclear or shows no damage. note says in at most 20 Japanese characters what you saw.`;

/** Reads the damage in a report's photo with an OpenAI vision model; answers are cached on disk. */
export class VisionReader implements PhotoReaderPort {
  private readonly llm: Llm;
  readonly model: string;

  constructor(options: { llm: Llm; model: string }) {
    this.llm = options.llm;
    this.model = options.model;
  }

  read(photo: Photo): Promise<DamageReading | undefined> {
    return this.llm.structured({
      role: "vision",
      model: this.model,
      instructions: INSTRUCTIONS,
      input: "Classify the road damage in this photo.",
      images: [photo],
      name: "damage_reading",
      schema: DamageReadingSchema,
    });
  }
}
