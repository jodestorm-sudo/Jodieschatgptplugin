import express, { type Request, type Response, type NextFunction } from "express";
import { Octokit } from "@octokit/rest";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

const publicBaseUrl = required("PUBLIC_BASE_URL").replace(/\/$/, "");
const oauthIssuer = required("OAUTH_ISSUER").replace(/\/$/, "") + "/";
const oauthAudience = required("OAUTH_AUDIENCE");
const allowedSubject = required("ALLOWED_OAUTH_SUBJECT");
const requiredScopes = (process.env.OAUTH_REQUIRED_SCOPES ?? "memory:read memory:write")
  .split(/\s+/).filter(Boolean);
const memoryRepository = required("MEMORY_REPOSITORY");
const [owner, repo] = memoryRepository.split("/");
if (!owner || !repo || memoryRepository.split("/").length !== 2) {
  throw new Error("MEMORY_REPOSITORY must use owner/repository format");
}
const branch = process.env.MEMORY_BRANCH ?? "main";
const port = Number(process.env.PORT ?? 3000);

const octokit = new Octokit({ auth: required("GITHUB_TOKEN") });
const jwksUrl = new URL(".well-known/jwks.json", oauthIssuer);
const jwks = createRemoteJWKSet(jwksUrl);

type AuthContext = { sub: string; scopes: string[]; payload: JWTPayload };
declare global {
  namespace Express {
    interface Request { authContext?: AuthContext }
  }
}

function bearerToken(req: Request): string | undefined {
  const header = req.header("authorization");
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1];
}

async function authenticate(req: Request): Promise<AuthContext> {
  const token = bearerToken(req);
  if (!token) throw new Error("missing_token");

  const { payload } = await jwtVerify(token, jwks, {
    issuer: oauthIssuer,
    audience: oauthAudience
  });

  const scopeValue = typeof payload.scope === "string"
    ? payload.scope
    : Array.isArray(payload.scp) ? payload.scp.join(" ") : "";
  const scopes = scopeValue.split(/\s+/).filter(Boolean);
  const missing = requiredScopes.filter((scope) => !scopes.includes(scope));
  if (missing.length) throw new Error("insufficient_scope");

  if (typeof payload.sub !== "string" || payload.sub !== allowedSubject) {
    throw new Error("unauthorized_user");
  }
  return { sub: payload.sub, scopes, payload };
}

function authFailure(res: Response, reason: string): void {
  const metadata = `${publicBaseUrl}/.well-known/oauth-protected-resource`;
  const error = reason === "insufficient_scope" ? "insufficient_scope" : "invalid_token";
  res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${metadata}", scope="${requiredScopes.join(" ")}", error="${error}"`);
  res.status(401).json({ error, message: "Connect or re-authorize your personal memory account." });
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  authenticate(req).then((context) => {
    req.authContext = context;
    next();
  }).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : "invalid_token";
    authFailure(res, reason);
  });
}

function safeMemoryPath(input: string): string {
  const normalized = input.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.startsWith(".") ||
      !normalized.toLowerCase().endsWith(".md") ||
      !(normalized === "memory" || normalized.startsWith("memory/"))) {
    throw new Error("Path must be a Markdown file inside the memory/ directory.");
  }
  return normalized;
}

type GitHubContentFile = {
  type: "file";
  path: string;
  sha: string;
  content?: string;
  encoding?: string;
};

async function getFile(path: string): Promise<GitHubContentFile | null> {
  try {
    const result = await octokit.repos.getContent({ owner, repo, path, ref: branch });
    if (Array.isArray(result.data) || result.data.type !== "file") return null;
    return result.data as GitHubContentFile;
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "status" in error &&
        (error as { status: number }).status === 404) return null;
    throw error;
  }
}

async function readFile(path: string): Promise<string> {
  const file = await getFile(path);
  if (!file?.content) throw new Error(`Memory file not found: ${path}`);
  return Buffer.from(file.content, "base64").toString("utf8");
}

async function listMemoryFiles(path = "memory"): Promise<string[]> {
  const result = await octokit.repos.getContent({ owner, repo, path, ref: branch });
  if (!Array.isArray(result.data)) {
    return result.data.type === "file" ? [result.data.path] : [];
  }
  const files: string[] = [];
  for (const item of result.data) {
    if (item.type === "dir" && item.path.startsWith("memory/")) {
      files.push(...await listMemoryFiles(item.path));
    } else if (item.type === "file" && item.path.toLowerCase().endsWith(".md")) {
      files.push(item.path);
    }
  }
  return files.sort();
}

async function writeFile(path: string, content: string, message: string): Promise<string> {
  const existing = await getFile(path);
  const result = await octokit.repos.createOrUpdateFileContents({
    owner, repo, path, branch, message,
    content: Buffer.from(content, "utf8").toString("base64"),
    ...(existing ? { sha: existing.sha } : {})
  });
  return result.data.commit.sha ?? "committed";
}

const oauthSecurity = [{ type: "oauth2", scopes: requiredScopes }];
const withOAuth = <T extends object>(config: T): T => config;

function makeServer(auth: AuthContext): McpServer {
  const server = new McpServer({
    name: "jodies-personal-memory",
    version: "0.1.0"
  });

  const profileOutput = z.object({
    id: z.string().min(1),
    name: z.string().optional(),
    nickname: z.string().optional()
  });
  const profileConfig = {
    description: "Return the stable identity for the private memory account connected to this request.",
    inputSchema: {},
    outputSchema: profileOutput,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    securitySchemes: oauthSecurity,
    _meta: { "openai/profile": true }
  };
  server.registerTool("get_profile", profileConfig, async () => {
    const profile = { id: auth.sub, name: "Jodie Thompson", nickname: "Jodie's personal memory" };
    return {
      content: [{ type: "text", text: JSON.stringify(profile) }],
      structuredContent: profile
    };
  });

  server.registerTool("memory_search", withOAuth({
    description: "Search Jodie's private, approved memory notes. Use before asking her to repeat established project context or preferences. Search only; do not change files.",
    inputSchema: {
      query: z.string().min(1).max(500),
      limit: z.number().int().min(1).max(20).optional()
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    securitySchemes: oauthSecurity
  }), async ({ query, limit = 10 }) => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const paths = await listMemoryFiles();
    const matches: Array<{ path: string; excerpt: string; score: number }> = [];
    for (const path of paths) {
      const content = await readFile(path);
      const lower = content.toLowerCase();
      const score = terms.reduce((total, term) => total + (lower.split(term).length - 1), 0);
      if (score > 0) {
        const index = Math.max(0, lower.indexOf(terms.find((term) => lower.includes(term)) ?? ""));
        const excerpt = content.slice(Math.max(0, index - 180), Math.min(content.length, index + 420));
        matches.push({ path, excerpt, score });
      }
    }
    matches.sort((a, b) => b.score - a.score);
    return {
      content: [{ type: "text", text: matches.length
        ? JSON.stringify(matches.slice(0, limit), null, 2)
        : "No matching memory notes were found." }]
    };
  });

  server.registerTool("memory_list", withOAuth({
    description: "List Markdown memory files available in Jodie's private memory repository.",
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    securitySchemes: oauthSecurity
  }), async () => ({
    content: [{ type: "text", text: (await listMemoryFiles()).join("\n") || "No memory files exist yet." }]
  }));

  server.registerTool("memory_read", withOAuth({
    description: "Read one named Markdown note from the private memory/ directory.",
    inputSchema: { path: z.string().min(1).max(240) },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    securitySchemes: oauthSecurity
  }), async ({ path }) => ({
    content: [{ type: "text", text: await readFile(safeMemoryPath(path)) }]
  }));

  server.registerTool("memory_save", withOAuth({
    description: "Create a new Markdown memory note. Only save durable information Jodie explicitly asked to remember or clearly approved. Never save secrets or highly sensitive personal details. This tool refuses to overwrite an existing file.",
    inputSchema: {
      path: z.string().min(1).max(240),
      content: z.string().min(1).max(20000)
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    securitySchemes: oauthSecurity
  }), async ({ path, content }) => {
    const safePath = safeMemoryPath(path);
    if (await getFile(safePath)) throw new Error("File already exists. Use memory_update after confirming the intended change.");
    const sha = await writeFile(safePath, content, `Save approved memory note: ${safePath}`);
    return { content: [{ type: "text", text: `Memory note saved: ${safePath} (commit ${sha})` }] };
  });

  server.registerTool("memory_update", withOAuth({
    description: "Update an existing Markdown memory note after Jodie approves the change or corrects the information. Read the file first and preserve unrelated content.",
    inputSchema: {
      path: z.string().min(1).max(240),
      content: z.string().min(1).max(20000)
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    securitySchemes: oauthSecurity
  }), async ({ path, content }) => {
    const safePath = safeMemoryPath(path);
    if (!(await getFile(safePath))) throw new Error("Memory file does not exist. Use memory_save to create it.");
    const sha = await writeFile(safePath, content, `Update approved memory note: ${safePath}`);
    return { content: [{ type: "text", text: `Memory note updated: ${safePath} (commit ${sha})` }] };
  });

  return server;
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => res.json({ status: "ok", service: "jodies-personal-memory" }));

app.get("/.well-known/oauth-protected-resource", (_req, res) => {
  res.json({
    resource: oauthAudience,
    authorization_servers: [oauthIssuer],
    bearer_methods_supported: ["header"],
    scopes_supported: requiredScopes
  });
});

app.all("/mcp", requireAuth, async (req, res) => {
  const server = makeServer(req.authContext!);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { void transport.close(); void server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP request failed:", error instanceof Error ? error.message : "unknown error");
    if (!res.headersSent) res.status(500).json({ error: "internal_error" });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Jodie's memory MCP listening on port ${port}`);
});
