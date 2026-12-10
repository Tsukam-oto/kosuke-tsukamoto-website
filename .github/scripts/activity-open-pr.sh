#!/usr/bin/env bash
set -euo pipefail

path=assets/site-activity.json
if git diff --quiet -- "$path"; then
  echo "No verified activity change."
  exit 0
fi

: "${GH_TOKEN:?Missing Actions secret ACTIVITY_PR_TOKEN}"
owner="${GITHUB_REPOSITORY%%/*}"
if [[ "$(gh api user --jq .login)" != "$owner" ]]; then
  echo "::error::ACTIVITY_PR_TOKEN must belong to the repository owner."
  exit 1
fi

existing="$(gh pr list --repo "$GITHUB_REPOSITORY" --base main --state open --limit 100 \
  --json number,headRefName,title --jq '.[] | select((.headRefName | startswith("activity-sync-")) and (.title | startswith("活動実績同期 "))) | .number')"
if [[ -n "$existing" ]]; then
  echo "::notice::An activity PR is already open (#$existing). The existing publisher will process it."
  exit 0
fi

local_base="$(git rev-parse HEAD)"
remote_base="$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)"
if [[ "$local_base" != "$remote_base" ]]; then
  echo "::notice::main advanced during collection. The next run will collect from the new main."
  exit 0
fi

day="$(TZ=Asia/Tokyo date +%F)"
branch="activity-sync-${day//-/}-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
gh api "repos/$GITHUB_REPOSITORY/git/refs" --method POST \
  -f ref="refs/heads/$branch" -f sha="$local_base" --silent
blob="$(git rev-parse "HEAD:$path")"
base64 -w0 "$path" | jq -Rs --arg branch "$branch" --arg sha "$blob" \
  '{message:"Sync verified site activity", branch:$branch, sha:$sha, content:.}' |
  gh api "repos/$GITHUB_REPOSITORY/contents/$path" --method PUT --input - --silent
gh pr create --repo "$GITHUB_REPOSITORY" --base main --head "$branch" \
  --title "活動実績同期 $day" \
  --body "GitHub Actionsで確認した公開実績を反映します。変更は公開JSONのみです。取得結果は実行ログとシークレットを含まないステータスに記録しています。"
