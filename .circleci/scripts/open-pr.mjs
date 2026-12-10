import { fileURLToPath } from "node:url";

const DEFAULT_HEAD_TO_BASE = [
  {
    matches: (branch) => branch === "develop",
    base: "main",
    title: (branch) => `Merge from ${branch} to main`,
  },
  {
    matches: (branch) => branch.startsWith("CU-"),
    base: "develop",
    title: (branch) => branch,
  },
];

export function resolvePullRequestTarget(branch) {
  for (const rule of DEFAULT_HEAD_TO_BASE) {
    if (rule.matches(branch)) {
      return {
        head: branch,
        base: rule.base,
        title: rule.title(branch),
      };
    }
  }
  return null;
}

export async function openPullRequest(input, request = fetch) {
  const target = resolvePullRequestTarget(input.branch);
  if (target === null) {
    return { kind: "ignored", branch: input.branch };
  }

  const headers = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${input.token}`,
    "x-github-api-version": "2022-11-28",
  };
  const api = `https://api.github.com/repos/${input.owner}/${input.repository}`;

  const callJson = async (url, init) => {
    const response = await request(url, {
      ...init,
      headers: { ...headers, ...init.headers },
    });
    if (!response.ok) {
      throw new Error(
        `OPEN_PR_FAILED: ${init.method} ${url} ${response.status} ${await response.text()}`
      );
    }
    return response.json();
  };

  const findOpenPullRequest = async () => {
    const pulls = await callJson(
      `${api}/pulls?state=open&head=${encodeURIComponent(`${input.owner}:${target.head}`)}&base=${encodeURIComponent(target.base)}`,
      { method: "GET" }
    );
    if (pulls.length > 0) {
      return { kind: "alreadyOpen", url: pulls[0].html_url };
    }
    return null;
  };

  const existing = await findOpenPullRequest();
  if (existing !== null) {
    return existing;
  }

  const compareResponse = await request(
    `${api}/compare/${encodeURIComponent(target.base)}...${encodeURIComponent(target.head)}`,
    { method: "GET", headers }
  );
  if (compareResponse.status === 404) {
    return { kind: "baseMissing", base: target.base };
  }
  if (!compareResponse.ok) {
    throw new Error(
      `OPEN_PR_FAILED: GET ${api}/compare/${target.base}...${target.head} ${compareResponse.status} ${await compareResponse.text()}`
    );
  }
  const comparison = await compareResponse.json();
  if ((comparison.ahead_by ?? 0) === 0) {
    return { kind: "nothingToOpen", head: target.head, base: target.base };
  }

  const createResponse = await request(`${api}/pulls`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      title: target.title,
      body: `Created by ${input.buildUrl}`,
      head: target.head,
      base: target.base,
    }),
  });
  if (createResponse.ok) {
    const created = await createResponse.json();
    return { kind: "opened", url: created.html_url };
  }

  const refusal = await createResponse.text();
  if (createResponse.status === 422) {
    const settled = await findOpenPullRequest();
    if (settled !== null) {
      return settled;
    }
  }
  throw new Error(`OPEN_PR_FAILED: POST ${api}/pulls ${createResponse.status} ${refusal}`);
}

function requiredEnv(name) {
  const value = process.env[name];
  if (value === undefined || value.length === 0) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

async function main() {
  const outcome = await openPullRequest({
    branch: requiredEnv("CIRCLE_BRANCH"),
    buildUrl: requiredEnv("CIRCLE_BUILD_URL"),
    owner: requiredEnv("CIRCLE_PROJECT_USERNAME"),
    repository: requiredEnv("CIRCLE_PROJECT_REPONAME"),
    token: requiredEnv("GITHUB_TOKEN"),
  });

  switch (outcome.kind) {
    case "ignored":
      console.log(`Branch ${outcome.branch} does not open an automatic pull request.`);
      return;
    case "alreadyOpen":
      console.log(`Pull request is already open: ${outcome.url}`);
      return;
    case "baseMissing":
      console.log(`Base branch ${outcome.base} does not exist yet; skipping pull request creation.`);
      return;
    case "nothingToOpen":
      console.log(`${outcome.head} has no commits ahead of ${outcome.base}; no pull request needed.`);
      return;
    case "opened":
      console.log(`Opened pull request: ${outcome.url}`);
      return;
    default:
      throw new Error(`Unexpected pull request outcome: ${JSON.stringify(outcome)}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
