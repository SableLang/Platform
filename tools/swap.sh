#!/bin/bash
# Gives a Linux runner of GitHub's 16 GB more swap. It has 16 GB of memory, and
# compiling platform-ui's tests takes the compiler about 25 GB there: without
# this the runner is stopped partway, and its job with it. tools/capped.sh
# keeps some of the memory for the runner's own agent.
set -euo pipefail
file=/platform-swap
sudo fallocate -l 16G "$file"
sudo chmod 600 "$file"
sudo mkswap "$file" > /dev/null
sudo swapon "$file"
free -h
