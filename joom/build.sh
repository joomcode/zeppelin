#!/usr/bin/env bash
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

set -euo pipefail
cd "$(dirname "$0")/.."
release_number=
if [[ $# -gt 0 ]]; then
  if [[ $# -ne 2 || $1 != --publish || ! ${2:-} =~ ^[1-9][0-9]*$ ]]; then
    echo "Usage: bash joom/build.sh [--publish IMAGE_RELEASE_NUMBER]" >&2
    exit 2
  fi
  release_number=$2
fi
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 11 installation}"
: "${SPARK4_JAVA_HOME:?Set SPARK4_JAVA_HOME to a Temurin 25 JDK}"
if [[ ! -x $SPARK4_JAVA_HOME/bin/javac ]] ||
   ! spark_java_version=$("$SPARK4_JAVA_HOME/bin/java" -version 2>&1) ||
   [[ ! $spark_java_version =~ version[[:space:]]+\"25([.\"-]) || $spark_java_version != *Temurin* ]]; then
  printf 'SPARK4_JAVA_HOME must point to a Temurin 25 JDK.\n' >&2
  exit 2
fi
export MAVEN_OPTS="${MAVEN_OPTS:--Xmx3g}"
# The upstream assembly includes complete directories (including notebooks).
# Build from a fresh checkout to avoid mixing stale modules or local data into it.
if [[ -n "$(git status --porcelain --untracked-files=all)" ||
      -n "$(git ls-files --others -- interpreter plugins notebook conf bin scripts k8s licenses)" ]]; then
  echo "Build the release in a fresh, clean checkout." >&2
  exit 1
fi
mkdir -p joom/cache
modules=zeppelin-server,markdown,shell,jdbc,livy,bigquery,python,rlang,zeppelin-plugins/launcher/k8s-standard,zeppelin-plugins/notebookrepo/gcs,zeppelin-plugins/notebookrepo/s3
# Runtime Spark/PySpark comes from datasci's Spark image, not an Apache archive.
common=(-B -ntp -Dmaven.gitcommitid.nativegit=true -Ddownload.plugin.skip=true -DskipBundledPySpark=true -Dcheckstyle.skip=true)
./mvnw "${common[@]}" -pl "$modules" -am install -DskipTests
./mvnw "${common[@]}" -pl "$modules" -am test -Dsurefire.failIfNoSpecifiedTests=false '-Dtest=AuthorizationPolicyTest,NoteAuthTest,NoteTest,LuceneSearchTest,GCSNotebookRepoTest,NotebookRepoPathValidationTest,NotebookServiceTest,NotebookActivityTest,NotebookRestApiTest#testRestParagraphEditsUpdateSearch,RemoteInterpreterCloseTest,ManagedInterpreterGroupTest,PooledRemoteFailureTest,BigQueryResultTest,DnsReadyTest,IndexHtmlServletTest'
# Reuse the JDK 11 dependencies without rebuilding their staged artifacts on JDK 25.
spark=(-pl spark,spark/spark-common,spark/interpreter,spark/spark-scala-parent,spark/scala-2.13 -Pspark-4.2)
JAVA_HOME="$SPARK4_JAVA_HOME" ./mvnw "${common[@]}" "${spark[@]}" install -DskipTests
JAVA_HOME="$SPARK4_JAVA_HOME" SPARK_LOCAL_IP=127.0.0.1 ./mvnw "${common[@]}" "${spark[@]}" test \
  -Dsurefire.failIfNoSpecifiedTests=false '-Dtest=SparkVersionTest,SparkUtilsTest,SparkInterpreterTest#testSparkInterpreter,SparkSqlInterpreterTest#test'
python3 joom/test_impersonation.py
python3 joom/check_changed_style.py
./mvnw -B -ntp org.apache.maven.plugins:maven-install-plugin:3.1.2:install-file   -Dfile=joom/vendor/shiro-remote-user-0.0.1-SNAPSHOT.jar -DgroupId=com.joom.vendor   -DartifactId=shiro-remote-user -Dversion=0.0.1 -Dpackaging=jar -DgeneratePom=true
./mvnw -B -ntp -f joom/shiro-jakarta/pom.xml package
./mvnw -B -ntp -pl zeppelin-web-angular 'frontend:install-node-and-npm@install node'
(
  cd zeppelin-web-angular
  export PATH="$PWD/node:$PATH"
  HUSKY=0 ./node/node ./node/node_modules/npm/bin/npm-cli.js ci --ignore-scripts
  ./node/node ./node/node_modules/npm/bin/npm-cli.js run build:projects
  ./node/node ./node/node_modules/npm/bin/npm-cli.js run build
)
./mvnw -B -ntp -pl zeppelin-web-angular war:war
version=$(python3 -c 'import xml.etree.ElementTree as E; print(E.parse("pom.xml").findtext("{*}version"))')
./mvnw -B -ntp org.apache.maven.plugins:maven-install-plugin:3.1.2:install-file \
  -Dfile="zeppelin-web-angular/target/zeppelin-web-angular-${version}.war" \
  -DpomFile=zeppelin-web-angular/pom.xml
./mvnw -B -ntp -Pweb-classic -pl zeppelin-web 'frontend:install-node-and-npm@install node and npm'
(
  cd zeppelin-web
  export PATH="$PWD/node:$PATH"
  ./node/node ./node/node_modules/npm/bin/npm-cli.js ci --no-audit
  ./node/node ./node/node_modules/npm/bin/npm-cli.js run build:dist
)
./mvnw -B -ntp -Pweb-classic -pl zeppelin-web war:war
./mvnw -B -ntp org.apache.maven.plugins:maven-install-plugin:3.1.2:install-file \
  -Dfile="zeppelin-web/target/zeppelin-web-${version}.war" -DpomFile=zeppelin-web/pom.xml
./mvnw -B -ntp -pl zeppelin-distribution -Pbuild-distr,web-classic package
python3 joom/prepare_context.py

if [[ -n "$release_number" ]]; then
  project=gcp-joomanalytics-platform
  location=europe-west4
  repository=images
  package=zeppelin
  image="$location-docker.pkg.dev/$project/$repository/$package"
  tag="${version%-joom-*}-joom-$release_number"
  revision=$(git rev-parse HEAD)
  metadata=joom/cache/server-image.json
  docker buildx build --platform linux/amd64 --target server \
    --build-arg SOURCE_REVISION="$revision" --build-arg IMAGE_VERSION="$tag" \
    --metadata-file "$metadata" --tag "$image:$tag-$revision" --push joom/build-context
  digest=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["containerimage.digest"])' "$metadata")
  # Create-only, so concurrent publishers cannot move an existing release tag.
  gcloud artifacts tags create "$tag" --project="$project" --location="$location" \
    --repository="$repository" --package="$package" --version="$digest"
  printf 'Published %s:%s\nDeploy %s@%s\n' "$image" "$tag" "$image" "$digest"
fi
