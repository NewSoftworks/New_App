mkdir -p results
ls -la release > results/files.txt 2>&1
cd results
git init -q -b main
git config user.name ci; git config user.email ci@users.noreply.github.com
git add -A && git commit -qm "Results $1"
git push -qf "https://x-access-token:${GITHUB_TOKEN:-$TOKEN}@github.com/$GITHUB_REPOSITORY" "HEAD:refs/heads/ci-results-$1"
