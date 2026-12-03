#!/usr/bin/env bash
# Verifies each repo is reachable and extracts license, last commit date, language hints.
# Shallow, blob-less, sparse clone: only root files are fetched. Output: TSV.
set -u
OUT=${1:-repo-audit.tsv}; WORK=$(mktemp -d)
printf "category\trepo\treachable\thead_commit\tcommit_date\tlicense\tmanifests\n" > "$OUT"
while IFS=$'\t' read -r cat repo; do
  d="$WORK/${repo//\//__}"
  if ! timeout 120 git clone -q --depth 1 --filter=blob:none --no-checkout "https://github.com/$repo" "$d" 2>/dev/null; then
    printf "%s\t%s\tNO\t\t\t\t\n" "$cat" "$repo" >> "$OUT"; continue; fi
  ( cd "$d"
    files=$(git ls-tree --name-only HEAD)
    lic=$(echo "$files" | grep -iE '^(LICEN[CS]E|COPYING)' | head -1)
    [ -n "$lic" ] && timeout 60 git checkout -q HEAD -- "$lic" 2>/dev/null
    spdx="unknown"
    if [ -n "$lic" ] && [ -f "$lic" ]; then
      t=$(head -c 4000 "$lic")
      case "$t" in
        *"GNU AFFERO"*) spdx="AGPL-3.0";; *"GNU LESSER"*) spdx="LGPL";; *"GNU GENERAL PUBLIC LICENSE"*"Version 3"*) spdx="GPL-3.0";; *"GNU GENERAL PUBLIC LICENSE"*) spdx="GPL";;
        *"Apache License"*) spdx="Apache-2.0";; *"MIT License"*|*"Permission is hereby granted, free of charge"*) spdx="MIT";;
        *"Mozilla Public License"*) spdx="MPL-2.0";; *"BSD"*|*"Redistribution and use in source and binary forms"*) spdx="BSD";;
        *"ISC"*) spdx="ISC";; *"Elastic License"*) spdx="Elastic-2.0";; *"Business Source License"*) spdx="BUSL-1.1";;
        *"Functional Source License"*) spdx="FSL";; *"Sustainable Use License"*) spdx="SUL (fair-code)";;
        *) spdx="other(see $lic)";; esac
    fi
    man=$(echo "$files" | grep -E '^(package\.json|go\.mod|Cargo\.toml|pyproject\.toml|setup\.py|composer\.json|Gemfile|pubspec\.yaml|mix\.exs|requirements\.txt|Dockerfile|docker-compose\.ya?ml)$' | tr '\n' ',' )
    printf "%s\t%s\tYES\t%s\t%s\t%s\t%s\n" "$cat" "$repo" "$(git rev-parse --short HEAD)" "$(git log -1 --format=%cs)" "$spdx" "$man" ) >> "$OUT"
  rm -rf "$d"
done < "$(dirname "$0")/repos.tsv"
rm -rf "$WORK"
