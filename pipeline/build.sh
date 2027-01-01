#!/usr/bin/env bash
# Builds models from their recipes, in a container with Blender. Needs podman or docker, git and Node.
#   pipeline/build.sh man          pipeline/people/man.json or pipeline/animals/man.json -> models/man.glb
#   pipeline/build.sh man dog      several
set -euo pipefail
cd "$(dirname "$0")/.."
RUN="${CONTAINER:-$(command -v podman || command -v docker)}" IMAGE="${BLENDER_IMAGE:-open-sourcicus-blender}"
[ $# -gt 0 ] || { echo "Name a recipe: $(basename -s .json pipeline/people/*.json pipeline/animals/*.json | tr '\n' ' ')" >&2; exit 1; }
people=() animals=()
for n in "$@"; do
  if [ -f "pipeline/people/$n.json" ]; then people+=("$n"); elif [ -f "pipeline/animals/$n.json" ]; then animals+=("$n"); else echo "There is no recipe for $n." >&2; exit 1; fi
done
"$RUN" image inspect "$IMAGE" >/dev/null 2>&1 || "$RUN" build -f pipeline/Dockerfile -t "$IMAGE" pipeline
mkdir -p pipeline/out
blender() { "$RUN" run --rm --network none --memory "${BLENDER_MEMORY:-2g}" -v "$PWD:/work:z" -w /work "$IMAGE" blender -b --factory-startup --python-exit-code 1 -P "$@" > pipeline/out/build.log 2>&1 || { tail -30 pipeline/out/build.log >&2; exit 1; }; grep -E '^(BODY|ANIMAL|WARN) ' pipeline/out/build.log || true; }
[ ${#people[@]} -eq 0 ] || { pipeline/fetch_mpfb.sh; blender pipeline/build_people.py -- "${people[@]}"; }
[ ${#animals[@]} -eq 0 ] || blender pipeline/build_animals.py -- "${animals[@]}"
for n in "$@"; do ${NODE:-node} pipeline/finish.js "pipeline/out/$n.glb" "models/$n.glb"; done
