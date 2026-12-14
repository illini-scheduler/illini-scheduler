// Everyone who has committed to this repository or illini-scheduler/data, shown in the footer as a thank-you, plus
// collaborators added by hand (smyans, data collection), whom the script keeps like everyone else.
// Most commits first, as GitHub orders them; bots (Dependabot, GitHub Actions) are left out. Each avatar is saved in
// public/contributors/<login>.png (96 px), so the footer makes no request to GitHub.
// `python -m tools.contributors` refreshes it, and contributors.yml runs that every Monday (D142).
export type Contributor = { login: string; name: string };

export const CONTRIBUTORS: Contributor[] = [
  { login: "ishaanmanoor", name: "Ishaan M." },
  { login: "claude", name: "Claude" },
  { login: "ishaanman7898", name: "Ishaan M." },
  { login: "kamransingri", name: "Kamran Singri" },
  { login: "NityaGehlot", name: "Nitya Gehlot" },
  { login: "MeridianAlgo-Developer", name: "MeridianAlgo" },
  { login: "MC-git-lab", name: "MC-git-lab" },
  { login: "smyans", name: "smyans" },
];

export const CONTRIBUTORS_URL = "https://github.com/illini-scheduler/illini-scheduler/graphs/contributors";
