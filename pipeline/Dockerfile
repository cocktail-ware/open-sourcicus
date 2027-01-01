# Headless Blender for pipeline/build.sh, which builds this image when it is missing.
FROM docker.io/library/debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends blender python3-numpy python3-pil && rm -rf /var/lib/apt/lists/*
WORKDIR /work
