import { describe, expect, it } from "vitest";

import { evaluateForest, groupCountry, MODEL_VERSION, roundScore, toVector } from "@/lib/model";
import {
  correlation,
  describeAssociation,
  missingDates,
  parseUsageCsv,
  periodAverages,
} from "@/lib/insights";
import {
  currentLevel,
  ESTIMATE_BANDS,
  crisisServices,
  helplinesFor,
  TIER_RULES,
  tierFromCheckins,
  tierFromEstimate,
  TIERS,
} from "@/lib/tiers";
import { shareSummary, telLink, whatsappLink } from "@/lib/referrals";
import {
  activitySchema,
  ageFrom,
  checkinSchema,
  passwordProblem,
  predictSchema,
  profileUpdateSchema,
  registerSchema,
} from "@/lib/validation";

const PREDICT = {
  age: 21,
  gender: "Male",
  country: "usa",
  academic_level: "Undergraduate",
  most_used_platform: "Instagram",
  purpose_of_use: "Entertainment",
  avg_daily_usage_hours: 5,
  daily_unlocks: 170,
  study_hours: 3,
  physical_activity_hours: 1.5,
  sleep_hours_per_night: 6.5,
  stress_level: "High",
};

describe("prediction inputs", () => {
  it("accepts a normal submission", () => {
    expect(predictSchema.safeParse(PREDICT).success).toBe(true);
  });

  it("only accepts ages 18 to 24, the range the model was trained on", () => {
    expect(predictSchema.safeParse({ ...PREDICT, age: 30 }).success).toBe(false);
    expect(predictSchema.safeParse({ ...PREDICT, age: 10 }).success).toBe(false);
    expect(predictSchema.safeParse({ ...PREDICT, age: 18 }).success).toBe(true);
    expect(predictSchema.safeParse({ ...PREDICT, age: 24 }).success).toBe(true);
  });

  it("rejects study + activity + sleep above 24 hours", () => {
    const over = {
      ...PREDICT,
      study_hours: 12,
      sleep_hours_per_night: 10,
      physical_activity_hours: 4,
    };
    expect(predictSchema.safeParse(over).success).toBe(false);
  });

  it("rejects answers outside the allowed lists", () => {
    expect(predictSchema.safeParse({ ...PREDICT, stress_level: "Extreme" }).success).toBe(false);
    expect(predictSchema.safeParse({ ...PREDICT, gender: "Robot" }).success).toBe(false);
  });
});

describe("password rules", () => {
  it("accepts weak 8-character passwords and rejects shorter or overlong values", () => {
    expect(passwordProblem("12345678")).toBeNull();
    expect(passwordProblem("password")).toBeNull();
    expect(passwordProblem("1234567")).not.toBeNull();
    expect(passwordProblem("a".repeat(129))).not.toBeNull();
  });
});

describe("sign-up and onboarding", () => {
  const base = {
    full_name: "Ana Silva",
    email: "ana@example.com",
    password: "Sup3r-secret-pass",
    accepted: true,
  };

  it("never asks for country, age, most-used app or purpose", () => {
    const banned = ["country", "age", "date_of_birth", "most_used_platform", "purpose_of_use"];
    for (const schema of [registerSchema, profileUpdateSchema, checkinSchema]) {
      for (const key of banned) expect(Object.keys(schema.shape)).not.toContain(key);
    }
  });

  it("requires accepting the privacy policy", () => {
    expect(registerSchema.safeParse(base).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, accepted: false }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "12345678" }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, password: "1234567" }).success).toBe(false);
  });

  it("tidies names and rejects digits or one-letter names", () => {
    const tidy = registerSchema.safeParse({ ...base, full_name: "  Ana   Maria  Silva " });
    expect(tidy.success && tidy.data.full_name).toBe("Ana Maria Silva");
    expect(registerSchema.safeParse({ ...base, full_name: "A" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, full_name: "Ana 123" }).success).toBe(false);
  });

  it("counts age in whole years up to the birthday", () => {
    expect(ageFrom("2000-11-16", new Date(2026, 10, 15))).toBe(25);
    expect(ageFrom("2000-11-16", new Date(2026, 10, 16))).toBe(26);
  });
});

describe("daily check-in and activities", () => {
  const checkin = {
    entry_date: "2026-12-16",
    overall_score: 7,
    mood: 4,
    stress: 2,
    anxiety: 2,
    energy: 3,
    sleep_quality: 4,
    pressure: 3,
    social: 3,
    physical_activity: 2,
    notes: "  ",
  };

  it("accepts a complete check-in and treats blank notes as none", () => {
    const parsed = checkinSchema.safeParse(checkin);
    expect(parsed.success && parsed.data.notes).toBe(null);
  });

  it("keeps the score within 1-10 and ratings within 1-5, all required", () => {
    expect(checkinSchema.safeParse({ ...checkin, overall_score: 11 }).success).toBe(false);
    expect(checkinSchema.safeParse({ ...checkin, mood: 6 }).success).toBe(false);
    expect(checkinSchema.safeParse({ ...checkin, stress: null }).success).toBe(false);
  });

  it("limits an activity to 1 minute - 24 hours in a known category", () => {
    const activity = {
      entry_date: "2026-12-16",
      category: "study",
      minutes: 90,
      sessions: null,
      label: "",
      notes: "",
    };
    expect(activitySchema.safeParse(activity).success).toBe(true);
    expect(activitySchema.safeParse({ ...activity, minutes: 0 }).success).toBe(false);
    expect(activitySchema.safeParse({ ...activity, minutes: 1441 }).success).toBe(false);
    expect(activitySchema.safeParse({ ...activity, category: "gaming" }).success).toBe(false);
  });
});

describe("insights", () => {
  it("lists the days without a check-in, never before the person joined", () => {
    const now = new Date(2026, 11, 16);
    expect(missingDates(["2026-12-15", "2026-12-13"], 4, null, now)).toEqual([
      "2026-12-14",
      "2026-12-12",
    ]);
    expect(missingDates([], 7, "2026-12-14", now)).toEqual(["2026-12-15", "2026-12-14"]);
  });

  it("averages by week and month", () => {
    const rows = [
      { entry_date: "2026-11-30", v: 4 },
      { entry_date: "2026-12-01", v: 6 },
      { entry_date: "2026-12-07", v: 8 },
    ];
    expect(periodAverages(rows, "week", (r) => r.v)).toEqual([
      { period: "2026-11-30", average: 5, days: 2 },
      { period: "2026-12-07", average: 8, days: 1 },
    ]);
    expect(periodAverages(rows, "month", (r) => r.v).map((m) => m.average)).toEqual([4, 7]);
  });

  it("words relationships as possible patterns and waits for 7 days of data", () => {
    const rising: [number, number][] = [1, 2, 3, 4, 5, 6, 7].map((x) => [x, x + 1]);
    expect(correlation(rising)).toBeCloseTo(1);
    expect(describeAssociation("sleep", rising.slice(0, 6))).toContain("Not enough days");
    const text = describeAssociation("sleep", rising);
    expect(text).toContain("Possible pattern");
    expect(text).toContain("higher");
    expect(text).toContain("not a cause");
    expect(text.toLowerCase()).not.toContain("diagnos");
    const flat: [number, number][] = [1, 2, 3, 4, 5, 6, 7].map((x) => [x, x % 2 ? 5 : 6]);
    expect(describeAssociation("sleep", flat)).toContain("No clear pattern");
  });

  it("reads a usage file and skips lines that are not date,minutes", () => {
    const parsed = parseUsageCsv(
      "date,minutes,sessions\n2026-12-01,95,12\n2026-12-02;40\nbad,line\n2026-12-03,0\n",
    );
    expect(parsed.rows).toEqual([
      { entry_date: "2026-12-01", minutes: 95, sessions: 12 },
      { entry_date: "2026-12-02", minutes: 40, sessions: null },
    ]);
    expect(parsed.skipped).toBe(2);
  });
});

describe("model", () => {
  it("groups countries without caring about case", () => {
    expect(groupCountry("usa")).toBe("USA");
    expect(groupCountry(" India ")).toBe("India");
    expect(groupCountry("United Kingdom")).toBe("UK");
    expect(groupCountry("Spain")).toBe("Other");
  });

  it("encodes answers in the column order the model was trained on", () => {
    const x = toVector(predictSchema.parse(PREDICT));
    expect(x).toHaveLength(38);
    expect(x[6]).toBe(2); // High stress
    expect(x[8]).toBe(1); // Male
    expect(x[11]).toBe(1); // Undergraduate
    expect(x[13]).toBe(1); // Instagram
    expect(x[25]).toBe(1); // Entertainment
    expect(x[37]).toBe(1); // USA
    expect(Array.from(x).filter((v) => v === 1)).toHaveLength(5);
  });

  it("averages the trees and follows the split in each", () => {
    // Two trees: "feature 0 <= 0.5 ? 2 : 4" and a single leaf answering 10.
    const nodes = 4;
    const trees = 2;
    const file = new ArrayBuffer(16 + 8 * nodes + 4 * (trees + 1) + 4 * nodes + nodes);
    new Uint32Array(file, 0, 4).set([0x314d4652, trees, nodes, 0]);
    new Float64Array(file, 16, nodes).set([0.5, 2, 4, 10]);
    new Int32Array(file, 16 + 8 * nodes, trees + 1).set([0, 3, 4]);
    new Int32Array(file, 16 + 8 * nodes + 4 * (trees + 1), nodes).set([2, -1, -1, -1]);
    new Int8Array(file, 16 + 12 * nodes + 4 * (trees + 1), nodes).set([0, -1, -1, -1]);
    const x = new Float32Array(38);
    expect(evaluateForest(file, x)).toBe(6);
    x[0] = 1;
    expect(evaluateForest(file, x)).toBe(7);
  });

  it("rounds scores to two decimals, exact halves to the even digit", () => {
    expect(roundScore(7.334)).toBe(7.33);
    expect(roundScore(7.125)).toBe(7.12);
    expect(roundScore(7.375)).toBe(7.38);
  });
});

describe("levels and routing", () => {
  const V = "rf-e8b046afe2";
  const now = new Date(2026, 11, 17);
  const day = (d: number, s: number) => ({ entry_date: `2026-12-${d}`, overall_score: s });

  it("bands a model estimate by training-score percentiles: lowest 5%, 5-20%, 20-50%, the rest", () => {
    expect(tierFromEstimate(4.19, V)).toBe("urgent");
    expect(tierFromEstimate(4.2, V)).toBe("high");
    expect(tierFromEstimate(4.99, V)).toBe("high");
    expect(tierFromEstimate(5, V)).toBe("moderate");
    expect(tierFromEstimate(6.09, V)).toBe("moderate");
    expect(tierFromEstimate(6.1, V)).toBe("low");
  });

  it("has bands for the model in use and gives no level for a model without them", () => {
    expect(ESTIMATE_BANDS[MODEL_VERSION]).toBeDefined();
    expect(tierFromEstimate(4, "rf-unknown")).toBeNull();
  });

  it("leads each level to a different experience", () => {
    expect(TIER_RULES.low.sections[0]).toBe("self_help");
    expect(TIER_RULES.moderate.sections[0]).toBe("guided_plan");
    expect(TIER_RULES.high.sections[0]).toBe("counsellor");
    expect(TIER_RULES.urgent.sections[0]).toBe("crisis");
    expect(TIER_RULES.low.sections).not.toContain("crisis");
  });

  const svc = (name: string, service_type: string, crisis_flag: boolean, sort_order: number) => ({
    name,
    service_type,
    crisis_flag,
    sort_order,
  });
  const directory = [
    svc("Umang", "helpline", true, 40),
    svc("Rozan", "helpline", false, 20),
    svc("JPMC", "emergency", true, 2),
    svc("Taskeen", "helpline", false, 30),
    svc("1122", "emergency", true, 1),
  ];
  const names = (list: { name: string }[]) => list.map((s) => s.name);

  it("offers one helpline at moderate, two at high and urgent, and never an emergency line as counselling", () => {
    expect(names(helplinesFor("moderate", directory))).toEqual(["Rozan"]);
    expect(names(helplinesFor("high", directory))).toEqual(["Rozan", "Taskeen"]);
    expect(names(helplinesFor("urgent", directory))).toEqual(["Rozan", "Taskeen"]);
    expect(TIER_RULES.low.sections).not.toContain("counsellor");
    expect(names(helplinesFor("low", directory))).toEqual(["Rozan", "Taskeen", "Umang"]);
    expect(names(helplinesFor(null, directory))).toEqual(["Rozan", "Taskeen", "Umang"]);
  });

  it("puts emergency numbers first in a crisis, then crisis helplines", () => {
    expect(names(crisisServices(directory))).toEqual(["1122", "JPMC", "Umang"]);
    expect(TIER_RULES.urgent.sections.slice(0, 2)).toEqual(["crisis", "counsellor"]);
  });

  it("builds call and WhatsApp links, and shares only dates and scores", () => {
    expect(telLink("0304-111-1741")).toBe("tel:03041111741");
    expect(telLink("1122")).toBe("tel:1122");
    expect(whatsappLink("0316-827-5336")).toBe("https://wa.me/923168275336");
    expect(shareSummary([day(17, 4), day(16, 6)])).toBe(
      "My daily check-in scores (my own rating, 1-10):\n2026-12-16: 6/10\n2026-12-17: 4/10",
    );
  });

  it("names levels without clinical words", () => {
    for (const tier of TIERS) {
      const words = `${TIER_RULES[tier].label} ${TIER_RULES[tier].summary}`.toLowerCase();
      for (const banned of ["depress", "disorder", "diagnos", "anxiety", "ill"]) {
        expect(words.split(/\W+/).some((w) => w.startsWith(banned))).toBe(false);
      }
    }
  });

  it("needs three check-ins in the last week and bands their average", () => {
    expect(tierFromCheckins([day(16, 2), day(17, 2)], now)).toBeNull();
    expect(tierFromCheckins([day(9, 2), day(10, 2), day(17, 2)], now)).toBeNull();
    expect(tierFromCheckins([day(15, 3), day(16, 2), day(17, 4)], now)).toBe("urgent");
    expect(tierFromCheckins([day(15, 5), day(16, 4), day(17, 5)], now)).toBe("high");
    expect(tierFromCheckins([day(15, 7), day(16, 6), day(17, 7)], now)).toBe("moderate");
    expect(tierFromCheckins([day(15, 8), day(16, 8), day(17, 7)], now)).toBe("low");
  });

  it("starts from the model estimate and lets a week of check-ins take over", () => {
    const estimate = { prediction: 4.5, model_version: V };
    expect(currentLevel(null, [], now)).toBeNull();
    expect(currentLevel(estimate, [day(17, 9)], now)).toEqual({ tier: "high", source: "estimate" });
    expect(currentLevel(estimate, [day(15, 9), day(16, 8), day(17, 9)], now)).toEqual({
      tier: "low",
      source: "checkins",
    });
  });
});
