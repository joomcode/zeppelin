#!/usr/bin/env python3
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

"""Prepare a Docker context from the Apache distribution produced by Maven."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import xml.etree.ElementTree as ET
import zipfile

root = Path(__file__).resolve().parents[1]
version = ET.parse(root / 'pom.xml').findtext('{*}version')
name = f'zeppelin-{version}-bin'
release = root / 'zeppelin-distribution/target' / name / name
context = root / 'joom/build-context'
war = release / f'zeppelin-web-angular-{version}.war'
with zipfile.ZipFile(war) as ui:
    if 'index.html' not in ui.namelist() or not any(n.startswith('main.') for n in ui.namelist()):
        raise ValueError('Angular WAR has no application bundle')
with zipfile.ZipFile(release / f'zeppelin-web-{version}.war') as classic:
    if 'index.html' not in classic.namelist() or not any(n.startswith('app.') and n.endswith('.js') for n in classic.namelist()):
        raise ValueError('Classic WAR has no application bundle')
for required in ['LICENSE', 'bin/zeppelin.sh', 'conf/zeppelin-site.xml.template',
                 f'lib/zeppelin-server-{version}.jar', f'interpreter/zeppelin-interpreter-shaded-{version}.jar',
                 f'interpreter/spark/spark-interpreter-{version}.jar',
                 f'interpreter/spark/scala-2.13/spark-scala-2.13-{version}.jar',
                 'interpreter/spark/interpreter-setting.json', 'interpreter/bigquery', 'interpreter/jdbc',
                 'interpreter/livy', 'interpreter/md', 'interpreter/python', 'plugins/Launcher/K8sStandardInterpreterLauncher',
                 'plugins/NotebookRepo/GCSNotebookRepo', 'plugins/NotebookRepo/S3NotebookRepo']:
    if not (release / required).exists():
        raise FileNotFoundError(required)
if (release / 'interpreter/spark/scala-2.12').exists():
    raise ValueError('Unexpected Scala 2.12 Spark adapter in distribution')
if (release / 'interpreter/spark/pyspark').exists():
    raise ValueError('Unexpected bundled PySpark in distribution')
if context.exists():
    shutil.rmtree(context)
dist = context / 'distribution'
shutil.copytree(release, dist)
shiro = root / f'joom/shiro-jakarta/target/shiro-remote-user-jakarta-{version}.jar'
with zipfile.ZipFile(shiro) as archive:
    classes = [archive.read(n) for n in archive.namelist() if n.endswith('.class')]
    if any(b'javax/servlet' in c for c in classes) or not any(b'jakarta/servlet' in c for c in classes):
        raise ValueError('Incompatible remote-user extension')
shutil.copy2(shiro, dist / 'lib')
revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
metadata = {'version': version, 'source_revision': revision, 'upstream': 'ae9cb72ff',
            'distribution': name, 'shiro_sha256': hashlib.sha256(shiro.read_bytes()).hexdigest()}
(dist / 'joom-build.json').write_text(json.dumps(metadata, indent=2) + '\n')
shutil.copy2(root / 'joom/Dockerfile', context)
print(f'{name} at {revision} ready in {context}')
