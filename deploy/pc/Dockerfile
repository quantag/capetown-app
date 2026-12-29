# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
#
# The service behind "PC" in Apps, Development: a Docker of its own, gVisor in front of every machine, and the door
# (door.mjs) the API talks to. README.md, "PC", says what guards what.

# What a new PC starts with. It is packed into the image and taken from there, so nothing is downloaded for a new PC.
FROM ubuntu:24.04 AS machine
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl wget git nano vim-tiny less htop tmux python3 python3-pip python3-venv unzip xz-utils bzip2 file procps bash-completion openssh-sftp-server locales tzdata man-db \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*.deb \
 && { locale-gen C.UTF-8 >/dev/null 2>&1 || true; }
COPY motd /etc/motd
RUN printf '\n[ -t 1 ] && [ -z "$PC_GREETED" ] && export PC_GREETED=1 && cat /etc/motd\n' > /etc/profile.d/greeting.sh

FROM ubuntu:24.04 AS gvisor
ARG GVISOR=20261221.0
ARG GVISOR_SHA512=65c0f20ad32e048f78b9cd93f9802a2fb6d6ba22cc1e2cd9036efd5b091c2605775bcb8d666ec7157335969bd829e7e4b8509f51ab0cb53ef2265becf8f92f2c
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl bzip2
RUN mkdir /out && curl -fsSL -o /g.tar.bz2 "https://storage.googleapis.com/gvisor/releases/release/$GVISOR/x86_64/gvisor.tar.bz2" \
 && echo "$GVISOR_SHA512  /g.tar.bz2" | sha512sum -c - && tar -xjf /g.tar.bz2 -C /out --no-same-owner

FROM docker:29-dind AS docker
FROM node:22-slim AS node

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends btrfs-progs iptables iproute2 util-linux ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=docker /usr/local/bin/ /usr/local/bin/
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=gvisor /out/ /usr/local/bin/
COPY --from=machine / /machine/
# No machine may ever run without gVisor: the ordinary runtime is not here at all.
RUN printf '#!/bin/sh\necho "there is no runc here" >&2\nexit 1\n' > /usr/local/bin/runc && chmod 755 /usr/local/bin/runc && rm -f /usr/local/bin/crun
COPY daemon.json /etc/docker/daemon.json
COPY entry.sh door.mjs /opt/pc/
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD ["node", "/opt/pc/door.mjs", "health"]
CMD ["bash", "/opt/pc/entry.sh"]
