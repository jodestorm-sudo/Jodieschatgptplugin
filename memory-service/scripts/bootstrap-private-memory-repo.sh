#!/usr/bin/env bash
set -euo pipefail

: "${MEMORY_REPOSITORY:?Set MEMORY_REPOSITORY to owner/repository, e.g. jodestorm-sudo/jodies-private-memory}"

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is required. Install it from https://cli.github.com/." >&2
  exit 1
fi

gh auth status >/dev/null

if gh repo view "$MEMORY_REPOSITORY" >/dev/null 2>&1; then
  echo "Repository already exists: $MEMORY_REPOSITORY" >&2
  echo "This script will not change an existing repository." >&2
  exit 1
fi

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

mkdir -p "$tmp_dir/memory"
cat > "$tmp_dir/README.md" <<'EOF'
# Jodie's Private Memory Store

Private storage for Jodie's custom assistant. Keep user-approved memory notes under memory/.
Never store passwords, API keys, access tokens, identity document numbers, or other secrets.
EOF
cat > "$tmp_dir/memory/README.md" <<'EOF'
# Private Memory Index

This repository is the private, persistent memory store for Jodie's custom assistant.

Keep only concise, useful, user-approved notes here. Do not store passwords, API keys, access tokens, identity document numbers, or other secrets.

## Files

Create topic files as useful information is approved:

- \`profile.md\` — stable, non-sensitive communication preferences.
- \`active-projects.md\` — project goals, decisions, constraints and next steps.
- \`technical-notes.md\` — confirmed hardware/software details and troubleshooting.
- \`conversation-context.md\` — other user-approved continuity notes.

## Memory entry format

\`\`\`markdown
## Short descriptive title
- **Recorded:** YYYY-MM-DD
- **Context:** Optional source or project.
- **Details:** Confirmed information only.
- **Status:** Current / needs verification / superseded.
\`\`\`

Update outdated information rather than leaving conflicting versions. The connected memory service reads and writes Markdown files under this directory.

EOF

git -C "$tmp_dir" init --initial-branch=main
git -C "$tmp_dir" config user.name "Jodie's Memory Bootstrap"
git -C "$tmp_dir" config user.email "memory-bootstrap@users.noreply.github.com"
git -C "$tmp_dir" add README.md memory/README.md
git -C "$tmp_dir" commit -m "Initialize private memory store"

gh repo create "$MEMORY_REPOSITORY" \
  --private \
  --description "Private memory store for Jodie's custom assistant" \
  --source "$tmp_dir" \
  --remote origin \
  --push

echo "Created private memory repository: https://github.com/$MEMORY_REPOSITORY"
