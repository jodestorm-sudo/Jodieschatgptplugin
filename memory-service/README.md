# Jodie's Private Memory MCP Service

This service connects ChatGPT to a **separate private GitHub repository** containing Jodie's approved memory notes. It exposes authenticated MCP tools for searching, listing, reading, saving and updating notes.

## Security boundary

The main `Jodieschatgptplugin` repository is public. **Do not store Jodie's personal memory in that repository.** Create a separate private repository (for example, `jodies-private-memory`) and set `MEMORY_REPOSITORY` to that repository.

The GitHub token is held only by this server as `GITHUB_TOKEN`. It is never returned to ChatGPT. Use a fine-grained token restricted to the private memory repository with Contents read/write permission. Store it in your hosting provider's secret manager, not in Git or an environment file committed to the repository.

Every MCP request is protected by OAuth access-token validation. The service checks token signature, issuer, audience, subject and configured scopes. A static shared bearer token is deliberately not used as the production authentication method.

## MCP tools

| Tool | Purpose |
|---|---|
| `memory_search` | Search note contents and return matching excerpts. |
| `memory_list` | List available Markdown memory files. |
| `memory_read` | Read one note under `memory/`. |
| `memory_save` | Create a new note; refuses to overwrite. |
| `memory_update` | Update an existing note. |

The tools do not delete notes. The agent instructions require explicit user approval before saving durable personal information, and prohibit saving credentials or highly sensitive details.

## Requirements

- Node.js 20 or later.
- A private GitHub repository dedicated to memory.
- A fine-grained GitHub token restricted to that repository.
- An OAuth 2.1 / OpenID Connect provider that is compatible with ChatGPT's custom MCP authorization flow.
- A public HTTPS deployment for the MCP endpoint.

## Configure OAuth

Create an API/resource in your OAuth provider:

- **Issuer:** the provider's exact issuer URL.
- **Audience:** a unique API identifier, set as `OAUTH_AUDIENCE`.
- **Scopes:** `memory:read` and `memory:write`.
- Enable authorization-code flow with PKCE and refresh tokens as supported by your provider.
- Configure the provider for ChatGPT's supported MCP OAuth client-registration method (CIMD or DCR, as applicable).
- Ensure its issuer metadata and JWKS endpoint are publicly reachable.

Set the same exact issuer and audience in the service environment. The service expects signed JWT access tokens whose issuer, audience and scope claims can be verified against the provider's JWKS. If your provider issues opaque access tokens, use a token introspection implementation instead of this JWT verifier.

## Create the private memory repository

Create a new GitHub repository under Jodie's account and set its visibility to **Private** (for example, `jodies-private-memory`). Initialize it with a `memory/README.md` file. Do not reuse the public `Jodieschatgptplugin` repository. The helper script `scripts/bootstrap-private-memory-repo.sh` can create and initialize it using the GitHub CLI. Run it from a trusted computer after installing and authenticating `gh`:

```bash
cd memory-service
MEMORY_REPOSITORY=jodestorm-sudo/jodies-private-memory bash scripts/bootstrap-private-memory-repo.sh
```

The script creates a new private repository and refuses to proceed if that repository name already exists.

Then set `MEMORY_REPOSITORY` to the private repository's exact `owner/name`. Create a fine-grained GitHub token restricted to that repository, with Contents read/write access, and store it as the hosting secret `GITHUB_TOKEN`.

## Environment

Copy `.env.example` to `.env` for local development and fill in the values. Never commit `.env`.

Required values:

- `PUBLIC_BASE_URL`: public HTTPS origin of this service.
- `OAUTH_ISSUER`: exact OAuth/OIDC issuer URL.
- `OAUTH_AUDIENCE`: API audience / resource identifier expected in access tokens.
- `ALLOWED_OAUTH_SUBJECT`: Jodie's exact, stable OAuth `sub` claim. The server rejects all other identities.
- `GITHUB_TOKEN`: server-side GitHub token.
- `MEMORY_REPOSITORY`: private repository in `owner/name` format.
- `MEMORY_BRANCH`: branch containing the `memory/` folder.

## Run locally

```bash
cd memory-service
cp .env.example .env
npm install
npm run dev
```

The service exposes:

- `GET /health` — health check.
- `GET /.well-known/oauth-protected-resource` — protected-resource metadata.
- `/mcp` — MCP Streamable HTTP endpoint.

Local development still requires valid OAuth access tokens. Do not disable authentication to make testing easier.

## Build and run

```bash
npm install
npm run typecheck
npm run build
npm start
```

A Dockerfile is included. Deploy behind HTTPS and configure the environment variables as platform secrets.

## OAuth provider requirements

The authorization provider must support the MCP-compatible OAuth authorization-code flow with PKCE (S256), discovery metadata and a supported client registration method (CIMD or DCR). It must issue signed JWT access tokens with the configured issuer, audience and scopes. Configure the API/resource to include the MCP resource identifier in the token audience and grant both memory scopes to Jodie's user.

The server currently validates JWTs using the provider's JWKS endpoint. Opaque access tokens are not supported by this starter version.

## Connect to ChatGPT

After deploying to a stable HTTPS URL:

1. Open ChatGPT on the web.
2. Open Plugins and choose **Add custom MCP server** (availability depends on the ChatGPT plan and workspace permissions).
3. Enter the MCP URL: `https://YOUR-HOST/mcp`.
4. Select OAuth authentication and complete the provider linking flow.
5. Review the discovered tools and test read operations before enabling write operations.

ChatGPT's current custom MCP connection flow is web-based; mobile clients may not expose server setup. Check current workspace and plan availability before deployment.

## Important implementation notes

- This is a starter implementation, not a deployed service.
- Creating these source files does not create the private memory repository, issue a GitHub token, configure an OAuth provider, or deploy an HTTPS endpoint.
- The current implementation uses GitHub Contents API calls. Each successful save/update creates a Git commit in the private memory repository.
- Memory notes are ordinary Markdown files. The service only permits paths inside `memory/`.
- Search is a simple local text match over Markdown files, not semantic/vector search.
- Add rate limiting, request-size limits, monitoring and operational alerting before production use.
- Review the MCP SDK version and ChatGPT authorization requirements before exposing the service publicly.

## Official references

- [ChatGPT custom MCP server connections](https://developers.openai.com/api/docs/guides/custom-mcp-server)
- [MCP plugin authentication](https://developers.openai.com/plugins/build/auth)
- [MCP server build guide](https://developers.openai.com/plugins/build/mcp-server)
