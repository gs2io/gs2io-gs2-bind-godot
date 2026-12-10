import assert from "node:assert/strict";
import test from "node:test";

import { openPullRequest, resolvePullRequestTarget } from "./open-pr.mjs";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}

test("resolvePullRequestTarget maps develop and CU-* branches", () => {
  assert.deepEqual(resolvePullRequestTarget("develop"), {
    head: "develop",
    base: "main",
    title: "Merge from develop to main",
  });
  assert.deepEqual(resolvePullRequestTarget("CU-12345"), {
    head: "CU-12345",
    base: "develop",
    title: "CU-12345",
  });
  assert.equal(resolvePullRequestTarget("main"), null);
  assert.equal(resolvePullRequestTarget("feat/manual"), null);
});

test("openPullRequest opens develop -> main PR when ahead and none exists", async () => {
  const calls = [];
  const result = await openPullRequest(
    {
      branch: "develop",
      buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/10",
      owner: "gs2io",
      repository: "gs2io-gs2-bind-godot",
      token: "test-token",
    },
    async (url, init) => {
      calls.push({ url, method: init.method, body: init.body });
      if (init.method === "GET" && url.includes("/pulls?")) {
        return jsonResponse(200, []);
      }
      if (init.method === "GET" && url.includes("/compare/main...develop")) {
        return jsonResponse(200, { ahead_by: 2 });
      }
      if (init.method === "POST" && url.endsWith("/pulls")) {
        return jsonResponse(201, { html_url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/1" });
      }
      throw new Error(`Unexpected call: ${init.method} ${url}`);
    }
  );

  assert.deepEqual(result, {
    kind: "opened",
    url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/1",
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[2].body), {
    title: "Merge from develop to main",
    body: "Created by https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/10",
    head: "develop",
    base: "main",
  });
});

test("openPullRequest returns alreadyOpen when an open PR exists", async () => {
  const result = await openPullRequest(
    {
      branch: "develop",
      buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/11",
      owner: "gs2io",
      repository: "gs2io-gs2-bind-godot",
      token: "test-token",
    },
    async (url, init) => {
      if (init.method === "GET" && url.includes("/pulls?")) {
        return jsonResponse(200, [{ html_url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/1" }]);
      }
      throw new Error(`Unexpected call: ${init.method} ${url}`);
    }
  );

  assert.deepEqual(result, {
    kind: "alreadyOpen",
    url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/1",
  });
});

test("openPullRequest returns nothingToOpen when branch is not ahead", async () => {
  const result = await openPullRequest(
    {
      branch: "develop",
      buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/12",
      owner: "gs2io",
      repository: "gs2io-gs2-bind-godot",
      token: "test-token",
    },
    async (url, init) => {
      if (init.method === "GET" && url.includes("/pulls?")) {
        return jsonResponse(200, []);
      }
      if (init.method === "GET" && url.includes("/compare/main...develop")) {
        return jsonResponse(200, { ahead_by: 0 });
      }
      throw new Error(`Unexpected call: ${init.method} ${url}`);
    }
  );

  assert.deepEqual(result, {
    kind: "nothingToOpen",
    head: "develop",
    base: "main",
  });
});

test("openPullRequest returns baseMissing when base branch does not exist yet", async () => {
  const result = await openPullRequest(
    {
      branch: "develop",
      buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/13",
      owner: "gs2io",
      repository: "gs2io-gs2-bind-godot",
      token: "test-token",
    },
    async (url, init) => {
      if (init.method === "GET" && url.includes("/pulls?")) {
        return jsonResponse(200, []);
      }
      if (init.method === "GET" && url.includes("/compare/main...develop")) {
        return jsonResponse(404, { message: "Not Found" });
      }
      throw new Error(`Unexpected call: ${init.method} ${url}`);
    }
  );

  assert.deepEqual(result, {
    kind: "baseMissing",
    base: "main",
  });
});

test("openPullRequest recovers cleanly on concurrent 422", async () => {
  let getPullsCount = 0;
  const result = await openPullRequest(
    {
      branch: "CU-abc",
      buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/14",
      owner: "gs2io",
      repository: "gs2io-gs2-bind-godot",
      token: "test-token",
    },
    async (url, init) => {
      if (init.method === "GET" && url.includes("/pulls?")) {
        getPullsCount += 1;
        return jsonResponse(
          200,
          getPullsCount === 1
            ? []
            : [{ html_url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/2" }]
        );
      }
      if (init.method === "GET" && url.includes("/compare/develop...CU-abc")) {
        return jsonResponse(200, { ahead_by: 1 });
      }
      if (init.method === "POST" && url.endsWith("/pulls")) {
        return jsonResponse(422, { message: "Validation Failed" });
      }
      throw new Error(`Unexpected call: ${init.method} ${url}`);
    }
  );

  assert.deepEqual(result, {
    kind: "alreadyOpen",
    url: "https://github.com/gs2io/gs2io-gs2-bind-godot/pull/2",
  });
});

test("openPullRequest ignores main branch", async () => {
  const result = await openPullRequest({
    branch: "main",
    buildUrl: "https://circleci.com/gh/gs2io/gs2io-gs2-bind-godot/15",
    owner: "gs2io",
    repository: "gs2io-gs2-bind-godot",
    token: "test-token",
  });

  assert.deepEqual(result, { kind: "ignored", branch: "main" });
});
