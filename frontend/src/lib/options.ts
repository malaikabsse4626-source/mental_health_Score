// Allowed answers, identical to the lists the prediction model was trained on.
export const GENDERS = ["Male", "Female"] as const;
export const ACADEMIC_LEVELS = ["High School", "Undergraduate", "Graduate"] as const;
export const PLATFORMS = [
  "Facebook",
  "LinkedIn",
  "Instagram",
  "Snapchat",
  "Twitter",
  "YouTube",
  "TikTok",
  "LINE",
  "KakaoTalk",
  "VKontakte",
  "WhatsApp",
  "WeChat",
] as const;
export const PURPOSES = ["Networking", "Education", "Entertainment", "News"] as const;
export const STRESS_LEVELS = ["Low", "Medium", "High", "Very High"] as const;

// Countries the model knows by name; every other country is scored as "Other".
export const TOP_COUNTRIES = [
  "Other",
  "India",
  "USA",
  "Canada",
  "Australia",
  "UK",
  "Germany",
  "Mexico",
  "Turkey",
  "France",
] as const;
