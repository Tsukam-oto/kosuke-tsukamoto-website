#!/usr/bin/env bash
set -euo pipefail

path=assets/site-activity.json
if git diff --quiet -- "$path"; then
  if [[ "${VERIFY_APP_PUBLICATION:-false}" != true ]]; then
    echo "No verified activity change."
    exit 0
  fi
  jq -e 'all(.[]; .result == "ok")' "$RUNNER_TEMP/activity-current/status.json" >/dev/null
  formatted="$RUNNER_TEMP/activity-publication-proof.json"
  jq --indent 4 . "$path" > "$formatted"
  if cmp -s "$path" "$formatted"; then
    jq --indent 2 . "$path" > "$formatted"
  fi
  diff -q <(jq -cS . "$path") <(jq -cS . "$formatted")
  mv "$formatted" "$path"
  echo "Testing App publication with JSON formatting only."
fi

case "$PR_AUTH" in
  app)
    export GH_TOKEN="${APP_PR_TOKEN:?GitHub App installation token unavailable}"
    ;;
  pat)
    export GH_TOKEN="${LEGACY_PR_TOKEN:?Missing Actions secret ACTIVITY_PR_TOKEN}"
    if [[ "$(gh api user --jq .login)" != "${GITHUB_REPOSITORY%%/*}" ]]; then
      echo "::error::ACTIVITY_PR_TOKEN must belong to the repository owner."
      exit 1
    fi
    ;;
  *)
    echo "::error::Unknown activity publication authentication mode."
    exit 1
    ;;
esac
unset APP_PR_TOKEN LEGACY_PR_TOKEN

existing="$(gh api --paginate "repos/$GITHUB_REPOSITORY/pulls?state=open&base=main&per_page=100" \
  --jq '.[] | select((.head.ref | startswith("activity-sync-")) and (.title | startswith("活動実績同期 "))) | .number')"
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
gh api "repos/$GITHUB_REPOSITORY/pulls" --method POST --jq .html_url \
  -f base=main -f head="$branch" -f title="活動実績同期 $day" \
  -f body="GitHub Actionsで確認した公開実績を反映します。変更は公開JSONのみです。取得結果は実行ログとシークレットを含まないステータスに記録しています。"
