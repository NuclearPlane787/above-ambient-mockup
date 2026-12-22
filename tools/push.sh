#!/bin/sh
# Commit everything in this game's folder and push it to its own public repository:
#   sh tools/push.sh v0.1.0
# from games/above-ambient/. The first run also makes the repository. Shane runs it; agents never do.
REMOTE="${AA_REMOTE:-https://github.com/NuclearPlane787/above-ambient-mockup.git}"

cd "$(dirname "$0")/.." || exit 1
case "$1" in
  v[0-9]*) ;;
  *) echo "Give the version, for example: sh tools/push.sh v0.1.0"; exit 1 ;;
esac

# The repository is public: refuse to publish this computer's home path.
if grep -rIlF --exclude-dir=.git --exclude-dir=node_modules -- "$HOME/" . ; then
  echo "The files above contain this computer's home path, so nothing was committed or pushed."
  exit 1
fi

# Always this folder's own .git, never GameDump's.
if [ ! -d .git ]; then
  echo "First run: making the repository ($REMOTE)."
  git init -q -b main || exit 1
fi
git remote get-url origin >/dev/null 2>&1 || git remote add origin "$REMOTE" || exit 1

git add -A || exit 1
if git diff --cached --quiet; then
  echo "Nothing new to commit."
else
  git commit -q -m "$1" || exit 1
  echo "Committed as $1."
fi
if ! git push -u origin main; then
  echo "The push failed. The commit is safe: run sh tools/push.sh $1 again."
  exit 1
fi
echo "Done: $1."
