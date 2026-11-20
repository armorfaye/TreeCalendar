/** What kind of event it is. Every event gets exactly one. */
export const CATEGORIES = [
  { id: "talk", label: "Talks" },
  { id: "workshop", label: "Workshops" },
  { id: "arts", label: "Arts & Music" },
  { id: "sports", label: "Sports" },
  { id: "social", label: "Social" },
  { id: "career", label: "Career" },
  { id: "wellness", label: "Wellness" },
  { id: "community", label: "Community" },
  { id: "other", label: "Other" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as Category[];
export const isCategory = (value: unknown): value is Category => CATEGORY_IDS.includes(value as Category);

/** Topics students pick at onboarding. Events carry the matching ids in `tags`. */
export const INTERESTS = [
  { id: "ai", label: "AI & CS" },
  { id: "startups", label: "Startups" },
  { id: "science", label: "Science" },
  { id: "health", label: "Health & Med" },
  { id: "climate", label: "Climate" },
  { id: "policy", label: "Policy & Law" },
  { id: "humanities", label: "Humanities" },
  { id: "music", label: "Music" },
  { id: "visual-art", label: "Art & Film" },
  { id: "athletics", label: "Athletics" },
  { id: "culture", label: "Culture & Identity" },
  { id: "service", label: "Service" },
] as const;

export type Interest = (typeof INTERESTS)[number]["id"];
export const INTEREST_IDS = INTERESTS.map((i) => i.id) as Interest[];
export const isInterest = (value: unknown): value is Interest => INTEREST_IDS.includes(value as Interest);
