import type { PredictInput } from "./validation";

/**
 * The scikit-learn pipeline (scaling + one-hot encoding + 100-tree random forest),
 * evaluated without Python. The trees live in a compact binary file in private
 * storage (see backend/scripts/convert_model.py); the preprocessing constants live here.
 * A retrained model needs a new file, new constants below and a new MODEL_VERSION.
 */
export const MODEL_VERSION = "rf-e8b046afe2";
export const MODEL_BUCKET = "models";
export const MODEL_FILE = "mental-health-rf-e8b046afe2.bin";

const STUDY = { mean: 1.297013933772048, scale: 0.4241550887771701 };
// Age, daily usage, daily unlocks, activity hours, sleep hours.
const NUMERIC_MEAN = [
  20.829616923956547, 5.087707261292167, 171.83476272155517, 1.7461120640365921, 6.625557461406517,
] as const;
const NUMERIC_SCALE = [
  1.7437671153636929, 1.639884129369344, 42.53058796637205, 0.6620074733847761, 1.2210858474844792,
] as const;
const STRESS_ORDER = ["Low", "Medium", "High", "Very High"];
// One-hot column order exactly as the fitted encoder stored it.
const ONE_HOT = {
  gender: ["Female", "Male"],
  academic_level: ["Graduate", "High School", "Undergraduate"],
  most_used_platform: [
    "Facebook",
    "Instagram",
    "KakaoTalk",
    "LINE",
    "LinkedIn",
    "Snapchat",
    "TikTok",
    "Twitter",
    "VKontakte",
    "WeChat",
    "WhatsApp",
    "YouTube",
  ],
  purpose_of_use: ["Education", "Entertainment", "Networking", "News"],
  country: [
    "Australia",
    "Canada",
    "France",
    "Germany",
    "India",
    "Mexico",
    "Other",
    "Turkey",
    "UK",
    "USA",
  ],
} as const;
export const FEATURE_COUNT = 38;

const COUNTRY_ALIASES: Record<string, string> = {
  "united states": "usa",
  "united kingdom": "uk",
  turkiye: "turkey",
};

/** Case-insensitive match against the countries the model knows; anything else is "Other". */
export function groupCountry(country: string): string {
  const raw = country.trim().toLowerCase();
  const key = COUNTRY_ALIASES[raw] ?? raw;
  return ONE_HOT.country.find((c) => c.toLowerCase() === key) ?? "Other";
}

/** Turns one set of answers into the 38 numbers the trees were trained on. */
export function toVector(input: PredictInput): Float32Array {
  const x = new Float32Array(FEATURE_COUNT); // float32, like scikit-learn's tree code
  x[0] = (Math.log1p(input.study_hours) - STUDY.mean) / STUDY.scale;
  const numeric = [
    input.age,
    input.avg_daily_usage_hours,
    input.daily_unlocks,
    input.physical_activity_hours,
    input.sleep_hours_per_night,
  ];
  numeric.forEach((value, i) => {
    x[1 + i] = (value - (NUMERIC_MEAN[i] ?? 0)) / (NUMERIC_SCALE[i] ?? 1);
  });
  x[6] = STRESS_ORDER.indexOf(input.stress_level);
  let offset = 7;
  const hot = (categories: readonly string[], value: string) => {
    const index = categories.indexOf(value);
    if (index >= 0) x[offset + index] = 1;
    offset += categories.length;
  };
  hot(ONE_HOT.gender, input.gender);
  hot(ONE_HOT.academic_level, input.academic_level);
  hot(ONE_HOT.most_used_platform, input.most_used_platform);
  hot(ONE_HOT.purpose_of_use, input.purpose_of_use);
  hot(ONE_HOT.country, groupCountry(input.country));
  return x;
}

/**
 * Averages the trees' answers. File layout (little endian):
 * "RFM1", tree count T, node count N, 0 (4 x uint32), then float64[N] (split threshold, or the
 * answer on a leaf), int32[T+1] (first node of each tree), int32[N] (right child within the
 * tree, -1 on a leaf), int8[N] (feature index, -1 on a leaf). The left child is the next node.
 */
export function evaluateForest(file: ArrayBuffer, x: Float32Array): number {
  const header = new Uint32Array(file, 0, 4);
  const trees = header[1] ?? 0;
  const nodes = header[2] ?? 0;
  if (header[0] !== 0x314d4652 || trees === 0) throw new Error("Unrecognised model file");
  const value = new Float64Array(file, 16, nodes);
  const start = new Int32Array(file, 16 + 8 * nodes, trees + 1);
  const right = new Int32Array(file, 16 + 8 * nodes + 4 * (trees + 1), nodes);
  const feature = new Int8Array(file, 16 + 12 * nodes + 4 * (trees + 1), nodes);

  let sum = 0;
  for (let t = 0; t < trees; t++) {
    const base = start[t] ?? 0;
    let node = base;
    for (;;) {
      const f = feature[node] ?? -1;
      if (f < 0) break;
      node = (x[f] ?? 0) <= (value[node] ?? 0) ? node + 1 : base + (right[node] ?? 0);
    }
    sum += value[node] ?? 0;
  }
  return sum / trees;
}

/** Two decimals, rounding exact halves to the even digit as the original Python service did. */
export function roundScore(raw: number): number {
  // Only x.125, x.375, x.625 and x.875 are exact halves of a hundredth in binary.
  if (Number.isInteger(raw * 8) && !Number.isInteger(raw * 4)) {
    const low = Math.floor(raw * 100);
    return (low % 2 === 0 ? low : low + 1) / 100;
  }
  return Number(raw.toFixed(2));
}
