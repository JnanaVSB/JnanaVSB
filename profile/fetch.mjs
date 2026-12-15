// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits cleanly (cards then use sample data).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: no GITHUB_TOKEN set, skipping. The cards will use sample data.');
  process.exit(0);
}

const query = `
query ($login: String!, $after: String) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 100, after: $after) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        isFork
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

async function gql(variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data.user;
}

let after = null;
let first = null;
const repos = [];
do {
  const user = await gql({ login: config.username, after });
  first ??= user;
  repos.push(...user.repositories.nodes);
  after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (after);

const own = repos.filter((r) => !r.isFork);
const languages = {};
for (const r of own) {
  for (const e of r.languages.edges) {
    languages[e.node.name] = (languages[e.node.name] ?? 0) + e.size;
  }
}

const cc = first.contributionsCollection;
const data = {
  fetchedAt: new Date().toISOString(),
  stats: {
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: first.pullRequests.totalCount,
    issues: first.issues.totalCount,
    stars: own.reduce((s, r) => s + r.stargazerCount, 0),
    repos: own.length,
    followers: first.followers.totalCount,
  },
  languages,
  calendar: cc.contributionCalendar.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
  ),
  totalContributions: cc.contributionCalendar.totalContributions,
};

await mkdir(join(here, 'data'), { recursive: true });
await writeFile(join(here, 'data', 'github.json'), JSON.stringify(data, null, 2));
console.log(`fetch: saved ${data.calendar.length} days, ${own.length} repos, ${Object.keys(languages).length} languages.`);
