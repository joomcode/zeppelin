# Licensed to the Apache Software Foundation (ASF) under one or more contributor
# license agreements. See the NOTICE file distributed with this work for
# additional information regarding copyright ownership. The ASF licenses this
# file to you under the Apache License, Version 2.0 (the "License"); you may not
# use this file except in compliance with the License. You may obtain a copy at
# http://www.apache.org/licenses/LICENSE-2.0
# Unless required by applicable law or agreed to in writing, software distributed
# under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR
# CONDITIONS OF ANY KIND, either express or implied. See the License for the
# specific language governing permissions and limitations under the License.

FROM eclipse-temurin:11.0.33_10-jre-jammy@sha256:22a7a164657075683c69d83e55183586b1f0e72106cb11bbb96c77e32d4c92f4 AS server
RUN apt-get update && apt-get install -y --no-install-recommends hostname procps tini \
    && rm -rf /var/lib/apt/lists/*
ENV Z_HOME=/zeppelin ZEPPELIN_HOME=/zeppelin HOME=/zeppelin
COPY distribution/ /opt/zeppelin/
RUN useradd --uid 1000 --gid 0 --no-create-home --home-dir /zeppelin --shell /usr/sbin/nologin zeppelin && \
    ln -s /opt/zeppelin /zeppelin && \
    mkdir -p /zeppelin/logs /zeppelin/run /zeppelin/webapps && \
    chmod g+w /opt/zeppelin /zeppelin/logs /zeppelin/run /zeppelin/webapps && \
    chown -R zeppelin:root /zeppelin/conf /zeppelin/notebook
ARG SOURCE_REVISION
ARG IMAGE_VERSION=0.12.1-joom-1
LABEL org.opencontainers.image.source="https://github.com/joomcode/zeppelin" \
      org.opencontainers.image.revision="${SOURCE_REVISION}" \
      org.opencontainers.image.version="${IMAGE_VERSION}" \
      com.joom.retention.maxDays="-1" com.joom.retention.maxCount="0"
USER 1000:0
WORKDIR /zeppelin
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["bin/zeppelin.sh"]
