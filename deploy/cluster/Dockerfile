# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0

# The tool that makes the cluster's keys and certificates (cluster.py runs it for a moment, with no network, and it
# keeps nothing). It exists because post-quantum signatures (ML-DSA, FIPS 204) need OpenSSL 3.5, and the server's own
# OpenSSL is older. Nothing of GateCape runs in it and nothing is stored in it.
# The base is named by its digest (Ubuntu 26.04), so that what is built is what was looked at; change it on purpose only.
FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd
RUN apt-get update -q && apt-get install -y -q --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
