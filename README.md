<div align="center">

# Repo Monitor

**Visualize the language DNA of any GitHub profile.**

Analyze any GitHub user's public (non-fork) repositories and get a complete breakdown of their programming language usage — per repo and across all projects — with interactive charts and detailed statistics. Sign in with GitHub to also analyze your **private repositories**.

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-repom.eraycicek.dev-black?style=for-the-badge&logo=vercel)](https://repom.eraycicek.dev)

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![Recharts](https://img.shields.io/badge/Recharts-2-8884d8)
![License](https://img.shields.io/badge/License-MIT-green)

🇹🇷 [Türkçe dokümantasyon](README.tr.md)

### Language Badge (powered by Repo Monitor)

![cekYc Languages](https://repom.eraycicek.dev/api/badge/cekYc)

> Add your own badge: `![Languages](https://repom.eraycicek.dev/api/badge/YOUR_USERNAME)`

</div>

---

## The Problem

GitHub profiles show a tiny language bar, but it doesn't tell you much. If you want to understand how a developer actually spends their time — which languages dominate their work, how their stack is distributed across projects, or how large each project is — you're left clicking through repos one by one.

**Repo Monitor** solves this by pulling all non-fork repos for any user and generating a full language analysis with interactive visualizations, all in one view.

## Features

### 📌 Tracking & Monitoring _(new)_
- **Time Machine** — Pick a recorded date on your watchlist to compare a profile or repository with its latest check. History starts when tracking begins and covers up to 60 checks per item in this browser. Select “Check now” to update the comparison.
- **Watchlist** — "Watch" any user or repo; your list lives in the browser (IndexedDB), no account needed
- **Change Diffs** — Every check is snapshotted and compared to the last one: new repos, star/fork growth, new releases, open issue/PR shifts, and language-share movement appear as compact change chips
- **Baseline → Delta** — First check records a baseline; subsequent checks surface exactly what changed since then
- **Sparklines & History** — Per-item trend line over the last snapshots (up to 60 kept per item)
- **Check All / Check Now** — Refresh the whole list or a single item on demand (rate-limit friendly, sequential)

### 🔬 Deep Repo Analysis _(new)_
- **Dedicated repo page** — `/repo/{owner}/{repo}` with everything GitHub doesn't show on one screen
- **Bus Factor** — How many contributors own >50% of all commits, with a low/healthy verdict
- **Contributor Breakdown** — Top contributors with avatars and contribution bars
- **Commit Cadence** — Recent daily activity + commits by weekday + by hour (UTC)
- **Releases Timeline** — Latest releases with dates and total release count
- **Issue / PR Split** — Real open-issue vs open-PR counts (PRs counted via pagination headers)
- **Project Hygiene** — README / CI / License presence, archived flag, creation & last-commit dates

### Authentication
- **GitHub OAuth Login** — Sign in with your GitHub account via OAuth 2.0
- **Personal overview** — Sign in with the read-only GitHub App to see your own public and authorized private repositories together. Switch between all, public and private to recalculate the table, languages, code size and GitHub disk usage. The private chart counts each repository once on its last push date. Insights also compares public and private language shares. The separate `/private` workspace includes organization repositories you have authorized.
- **Privacy** — Only the signed-in owner loads private metadata, in sequential batches. It stays out of public reports, PNG exports, watch checks and browser analysis caches. Commit history, project scores and source-dependent tools use public data only. No private source or write permission is requested.
- **Session security** — Encrypted HttpOnly cookie, PKCE and an eight-hour maximum session. Personal access tokens are not accepted.
- **CSRF Protection** — OAuth state parameter validation on every login flow

### Core Analysis
- **Profile Overview** — Avatar, bio, follower count, total codebase size
- **Overall Language Distribution** — Aggregated across all repos (Pie Chart + Bar Chart + Table)
- **Per-Repo Breakdown** — Language bar, percentages, size, dates for each repository
- **Project collections** — Open Overview → Repositories → New collection to group repositories in bulk. Use the folder beside a repo to add it to multiple collections. Collections filter only the table and stay in this browser's IndexedDB, separated by profile and by sample, public or owner view.
- **Private Repo Badge** — 🔒 badge clearly marks private repositories in the list
- **Expandable Detail View** — Click any repo card for a mini pie chart + full language table
- **Commit History Timeline** — Stacked area chart showing language usage over time per repo
- **12 Insight Metrics** — Dominant language, average repo size, most active repo, and more

### Search & Navigation
- **URL Sharing** — `repom.eraycicek.dev/?user=cekYc` → auto-analyze
- **Recent Searches** — Last 8 searches saved as clickable chips
- **Sort & Filter** — Filter by language, sort by update date / stars / size / language count / name
- **Forks** — Public profiles exclude forks. The GitHub App owner's personal overview includes them.

### Comparison & Export
- **User Comparison** — Compare two users side-by-side with head-to-head metric bars, winner badges, and grouped bar chart
- **Export Profile as PNG** — Download the profile card + charts as a high-res image
- **Export Repo Cards as PNG** — Select one or more repos and export them as a single image
- **Export Comparison as PNG** — Download the full comparison view

### Visualization
- **Contribution Heatmap** — GitHub-style 365-day contribution calendar (full data with token via GraphQL API, ~90 days without)
- **Embeddable Badge Generator** — SVG language badge for your GitHub README with Markdown/HTML copy
- **Language-Based Suggestions** — "You love TypeScript — check these trending repos" powered by GitHub Search

### Advanced Analytics
- **Repo Health & Security Score** — Checks README, LICENSE, CI/CD, description, recency, issue ratio per repo → 0-100 score with Excellent/Good/Fair/Poor grades and gauge chart
- **Action Center** — Run checks under Health to see confirmed maintenance tasks for public, non-fork repositories. Filter by repository or check, follow GitHub links and review priorities based on existing score weights. Unverified checks are flagged separately.
- **Where was I?** — Check one project or up to five in last-commit order. Each project suggests an open pull request, an open issue or a branch comparison, in that order. The rules use GitHub data directly. Partial results are labeled.
- **Weekly digest** — Compare today and the previous six UTC days with the preceding seven. Pick a day to see which projects changed. Commit counts cover all authors in the profile’s own repositories, using up to 100 recent commits per default branch. Watched repo changes use the first and last local checks within the period. The digest runs in your browser with no additional GitHub requests, email or scheduling.
- **Public developer showcase** — Open Overview → Showcase, pick and order up to six projects, then copy the link. `/p/<login>` highlights the three most starred public projects by default. Each custom link keeps its own selection without changing the GitHub account. Public counts cover all verified, non-fork repositories owned by the profile. The page rechecks visibility anonymously on every load. Try the isolated demo at `/p`.
- **Developer Persona & Gamification** — Commit time analysis → 6 unlockable badges: 🦉 Night Owl, 🐦 Early Bird, ⚔️ Weekend Warrior, 🌍 Polyglot, 🔥 Streaker, ♻️ Refactor Master
- **Custom Extension Scanner** — Define custom file extensions (e.g. `.cky` → Ceky Lang) and scan all repos using GitHub Trees API
- **Smart Server Cache** — Stale-while-revalidate caching with background revalidation, `X-Cache` headers (HIT/STALE/MISS)

### Organization & PWA
- **Organization Analysis** — Analyze any GitHub org's public repos with language distribution
- **PWA Support** — Install as a native app, offline-capable with service worker
- **Rate Limit Badge** — Live API rate limit countdown with color-coded warnings

### UX
- **Dark / Light Mode** — Toggle between themes instantly
- **English / Turkish (i18n)** — Full bilingual support with 250+ translation keys
- **Real-time Progress** — SSE streaming shows which repo is being analyzed
- **Client-Side Caching** — Results cached for 30 minutes
- **Anonymous access** — Public profile analysis works without a login.

## Tech Stack

| Technology | Role |
|---|---|
| [**Next.js 15**](https://nextjs.org/) (App Router) | Framework, SSE streaming, API routes |
| [**TypeScript 5**](https://www.typescriptlang.org/) | Type safety |
| [**Tailwind CSS 4**](https://tailwindcss.com/) | Utility-first styling |
| [**Recharts**](https://recharts.org/) | Pie charts, bar charts, area charts |
| [**Octokit**](https://github.com/octokit/rest.js) | GitHub REST API client |
| [**jose**](https://github.com/panva/jose) | JWT signing & verification (edge-runtime compatible) |
| [**html-to-image**](https://github.com/bubkoo/html-to-image) | PNG export |

## Getting Started

### Prerequisites

- Node.js 18+
- npm, yarn, or pnpm

### Installation

```bash
git clone https://github.com/cekYc/repo-monitor-2.git
cd repo-monitor-2
npm install
```

### Environment Variables

Create a `.env.local` file in the project root:

```env
# Optional OAuth app for public analytics. Only read:user is accepted.
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret

# Use at least 32 random bytes for session encryption.
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
APP_SESSION_KEY=
GITHUB_APP_ID=
GITHUB_APP_SLUG=
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=

# App URL
NEXTAUTH_URL=http://localhost:3000
```

Register a [GitHub App](https://github.com/settings/apps) with **Metadata → Read-only**. Leave Contents and every write permission off. Disable webhooks. Append `/api/auth/callback` to your app origin for the callback and use `/private` for the post-installation page. No GitHub App private key is used.

Older cookies are rejected. Revoke previous OAuth authorizations in [GitHub settings](https://github.com/settings/applications). Redeploy after changing the environment.

Optional OAuth app for public profiles
1. Go to [github.com/settings/developers](https://github.com/settings/developers) → **New OAuth App**
2. Set **Authorization callback URL** to `http://localhost:3000/api/auth/callback` (for local dev)
3. Copy the **Client ID** and generate a **Client Secret**

### Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Usage

1. Enter a GitHub username to analyze public repositories.
2. Open **Private** and select repositories on GitHub. Code size sums the bytes per language. This view skips commit history, file trees and README checks.

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/analyze?username=` | Public profile analysis |
| `GET /api/private?offset=0` | Up to 20 private repositories and their language breakdowns. Access is checked on every request. |
| `GET /api/private?profile=<login>&offset=0` | Owner overview only. Requires the session login and limits results to that GitHub account ID. |
| `GET /api/analyze-stream?username=` | SSE streaming analysis with progress |
| `GET /api/analyze-org?org=` | Organization analysis |
| `GET /api/repo-analysis?owner=&repo=` | Deep single-repo analysis (contributors, bus factor, commit cadence, releases, hygiene) |
| `GET /api/badge/{username}` | SVG language badge (1hr cache) |
| `GET /api/contributions?username=` | 365-day contribution data |
| `GET /api/suggestions?languages=` | Trending repo suggestions |
| `GET /api/commit-history?owner=&repo=` | Commit history by language |
| `GET /api/health-score?username=` | Repo health & security score |
| `POST /api/resume` | Check one project's open PRs, issues and branches. JSON fields are `owner`, `repo` and optional `defaultBranch`. |
| `GET /api/public-profile?user=` | Anonymous showcase data only. No OAuth, PAT or fallback to a saved owner report. |
| `GET /api/persona?username=` | Developer persona & badges |
| `GET /api/scan-extensions?username=&extensions=` | Custom extension scan |
| `GET /api/rate-limit` | GitHub API rate limit status |
| `GET /api/auth/signin` | Redirect to GitHub OAuth |
| `GET /api/auth/callback` | OAuth callback — sets session cookie |
| `POST /api/auth/signout` | Clear session cookie |
| `GET /api/auth/session` | Current user info (no token exposed) |

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── auth/
│   │   │   ├── signin/route.ts      # GitHub OAuth redirect
│   │   │   ├── callback/route.ts    # OAuth callback + JWT cookie
│   │   │   ├── signout/route.ts     # Clear session
│   │   │   └── session/route.ts     # Current user (safe, no token)
│   │   ├── analyze/route.ts         # Batch user analysis
│   │   ├── analyze-stream/route.ts  # SSE streaming analysis
│   │   ├── analyze-org/route.ts     # Organization analysis
│   │   ├── badge/[username]/route.ts
│   │   ├── contributions/route.ts
│   │   ├── suggestions/route.ts
│   │   ├── commit-history/route.ts
│   │   ├── health-score/route.ts
│   │   ├── persona/route.ts
│   │   ├── scan-extensions/route.ts
│   │   └── rate-limit/route.ts
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── AuthButton.tsx               # GitHub login/logout button
│   ├── BadgeGenerator.tsx
│   ├── CommitHistory.tsx
│   ├── ContributionHeatmap.tsx
│   ├── LocaleProvider.tsx
│   ├── LocaleToggle.tsx
│   ├── OrgAnalyzer.tsx
│   ├── OverallStats.tsx
│   ├── RepoCard.tsx
│   ├── RepoSuggestions.tsx
│   ├── SearchForm.tsx
│   ├── ThemeProvider.tsx
│   ├── ThemeToggle.tsx
│   ├── UserCompare.tsx
│   ├── HealthScore.tsx
│   ├── DeveloperPersona.tsx
│   └── CustomExtensionScanner.tsx
└── lib/
    ├── auth.ts                      # JWT create/verify, session cookie helpers
    ├── github.ts                    # Octokit service + type definitions
    ├── i18n.ts                      # Translation keys (250+ TR/EN)
    ├── cache.ts                     # Server-side smart cache (SWR)
    └── utils.ts                     # Colors, formatBytes, formatDate
```

## Contributing

Contributions are welcome! Feel free to open an issue or submit a pull request.

## Author

Built by [**@cekYc**](https://github.com/cekYc)

## License

[MIT](LICENSE)
