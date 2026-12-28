#!/usr/bin/env bash
# Licensed to the Apache Software Foundation (ASF) under one or more
# contributor license agreements.  See the NOTICE file distributed with
# this work for additional information regarding copyright ownership.
# The ASF licenses this file to You under the Apache License, Version 2.0
# (the "License"); you may not use this file except in compliance with
# the License.  You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 || -z $1 || $1 == -* || ( $# -eq 2 && $2 != --offline ) ]]; then
  printf 'Usage: %s NEW_OUTPUT_DIR [--offline]\n' "$0" >&2
  exit 2
fi

output_dir=$1
shift
if [[ $output_dir != /* ]]; then
  output_dir=$PWD/$output_dir
fi
if [[ -e $output_dir || -L $output_dir || ! -d $(dirname "$output_dir") ]]; then
  printf 'Choose a new output directory with an existing parent: %s\n' "$output_dir" >&2
  exit 2
fi

: "${JAVA_HOME:?Set JAVA_HOME to a Temurin 25 JDK}"
if [[ ! -x $JAVA_HOME/bin/javac ]] || ! java_version=$("$JAVA_HOME/bin/java" -version 2>&1) ||
   [[ ! $java_version =~ version[[:space:]]+\"25([.\"-]) || $java_version != *Temurin* ]]; then
  printf 'JAVA_HOME must point to a Temurin 25 JDK.\n' >&2
  exit 2
fi

cd "$(dirname "$0")/.."
build_started=$(python3 -B -c 'import time; print(time.time_ns())')
"${MAVEN_CMD:-./mvnw}" "$@" -B -ntp -pl spark/scala-2.13 -am -Pspark-4.2 \
  -Dmaven.gitcommitid.nativegit=true -Dcheckstyle.skip=true -DskipTests \
  -Ddownload.plugin.skip=true -DskipBundledPySpark=true -Dmaven.jar.forceCreation=true package

# The Maven staging tree can also contain a previous Spark 3.5 build. Copy
# only the current shaded interpreter, its settings, and the Scala 2.13 jar.
python3 -B - "$output_dir" "$build_started" <<'PY'
from pathlib import Path
import sys
import tarfile
import xml.etree.ElementTree as ET

version = ET.parse('pom.xml').findtext('{*}version')
source = Path('interpreter/spark')
files = (
    Path(f'spark-interpreter-{version}.jar'),
    Path(f'scala-2.13/spark-scala-2.13-{version}.jar'),
    Path('interpreter-setting.json'),
)
for path in files:
    artifact = source / path
    if not artifact.is_file() or artifact.stat().st_size == 0:
        raise SystemExit(f'Missing Spark interpreter artifact: {artifact}')
    if path.suffix == '.jar' and artifact.stat().st_mtime_ns < int(sys.argv[2]):
        raise SystemExit(f'Expected a jar from this Maven build: {artifact}')

output_dir = Path(sys.argv[1])
output_dir.mkdir()
overlay = output_dir / 'zeppelin-spark42-interpreter.tar.gz'
with tarfile.open(overlay, 'x:gz') as archive:
    for path in files:
        archive.add(source / path, arcname=str(source / path))
print(f'Spark 4.2 interpreter overlay: {overlay}')
PY
