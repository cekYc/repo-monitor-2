import { Octokit } from "@octokit/rest";

/** The OAuth application's own Basic credential can read public data only.
 * It is never sent to a user-controlled URL or included in an error response. */
export function publicOctokit(token?: string) {
  if (token && !token.startsWith("gho_")) throw new Error("Invalid public credential");
  const client = new Octokit({ log: { debug() {}, info() {}, warn() {}, error() {} } });
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = process.env;
  client.hook.before("request", (options) => {
    const url = new URL(options.url, options.baseUrl);
    if (options.method !== "GET" || url.origin !== "https://api.github.com") {
      throw new Error("Public read rejected");
    }
    options.request = { ...options.request, redirect: "error" };
    if (token) options.headers.authorization = "Bearer " + token;
    else if (id && secret) options.headers.authorization = "Basic " + Buffer.from(id + ":" + secret).toString("base64");
  });
  return client;
}
