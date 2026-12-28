# Zeppelin 0.12.1 Joom fork

The maintained release branch is [`joom-0.12`](https://github.com/joomcode/zeppelin/tree/joom-0.12),
following the existing `joom-0.9` branch convention. It contains the migration fixes
and the standard Zeppelin UI. The experimental AI adapter remains in a separate draft PR.

This branch maintains the Joom behaviors documented in [PORTS.md](PORTS.md) on the
unchanged Apache 0.12.1 API shape. Each functional change has its original commit
references in the Git message and its own regression coverage.

## Notebook activity in GCP Loki

The server emits an INFO event under `org.apache.zeppelin.socket.NotebookActivity`
when the WebSocket service accepts a notebook read or paragraph edit. To inspect
opens by authenticated user and notebook, use this LogQL query:

```logql
{namespace="zeppelin", app="zeppelin-server-012", container="zeppelin"}
  |= "notebook_activity "
  | pattern "<_>notebook_activity <event>"
  | line_format "{{.event}}"
  | json
  | op="GET_NOTE"
```

`RELOAD_NOTE` records explicit reloads. Paragraph edits carry `paragraphId` and
the original operation (`COMMIT_PARAGRAPH`, `PATCH_PARAGRAPH`, `INSERT_PARAGRAPH`,
`COPY_PARAGRAPH`, `PARAGRAPH_REMOVE`, or `MOVE_PARAGRAPH`). A copy produces one
event with the new paragraph ID. The optional `msgId` consists of a tab prefix
and sequence number. Both UIs may request the same notebook after reconnecting.
Group reads by `user`, tab prefix and `noteId` when estimating visits. A GET event
means that the server queued the notebook reply. The earlier 0.9 INFO records
counted requests before authentication and use a different format.

## Build

Product images are built explicitly from this branch. As with `joom-0.9` and its
`dev/build_joom_release.sh`, compiling/publishing the product is a separate step
from deploying it. For 0.12, `joom/build.sh` prepares and tests the product artifacts.
Pass `--publish N` to also publish server image release `0.12.1-joom-N` to GAR.
Datasci CI combines those artifacts directly with our Spark/analytics image,
as in the 0.9 build, and deploys the matched test runtime.

Build in a fresh checkout with JDK 11. The release uses the upstream
`zeppelin-distribution` Maven assembly. It packages the server dependencies,
Angular and Classic UI WARs, interpreter modules configured for balloon, Kubernetes launcher,
S3/GCS repositories, scripts and stock configuration from this revision.
The Docker context adds the Jakarta-compatible remote-user extension and
`joom-build.json` to that distribution.

```sh
export JAVA_HOME=/path/to/jdk-11
bash joom/build.sh
```

For a release, run `bash joom/build.sh --publish 2` in a fresh checkout with
Docker Buildx and authenticated Docker/GCloud access to the images repository.
Choose an unused release number. The script builds for linux/amd64, creates
the numbered tag once and prints the digest for deployment. This number
identifies the container build. The version in Zeppelin's API comes from Maven.

The server base is Eclipse Temurin Java 11 pinned by tag and digest. Its
retention labels disable the JFrog cleaner’s age and count limits when used
in JFrog. GAR retention depends on the target repository and external deletion
jobs. Record the release tag and digest together.

Set both the chart server image and datasci interpreter build's `ZEPPELIN_IMAGE`
to the resulting digest. Datasci supplies our Spark 3.5.3 fork, Java 17 and
Python 3.11 for the driver and executors. The product's Maven tests use the
upstream Spark API with provided scope. Validate the assembled pair in a
fresh distributed session on balloon.

### Spark 4.2 interpreter overlay

Build the Spark 4.2 / Scala 2.13 interpreter with Temurin 25. Choose a new
output directory whose parent exists. Maven must have access to the
`4.2.1-joom-1` artifacts through its local repository or a Joom repository
profile in Maven settings.

```sh
JAVA_HOME=/path/to/temurin-25 bash joom/build_spark42_interpreter.sh /path/to/overlay
```

Append `--offline` if the Maven distribution, plugins and dependencies are
already cached. Set `MAVEN_CMD` to an absolute path to a local Maven executable
to use it in place of `./mvnw`.

In the Spark 4.2 interpreter image, replace the server distribution's
`interpreter/spark` directory with the one in `zeppelin-spark42-interpreter.tar.gz`.
It contains the shaded Spark interpreter, its settings and the Scala 2.13 adapter.
The Spark image supplies Java, Scala, Spark, PySpark and Py4J. Package or publish
the Zeppelin server separately with `joom/build.sh`.

## Browser regressions

Against an isolated Shiro fixture, provide the private credentials-file path:

```sh
cd zeppelin-web-angular
ZEPPELIN_REGRESSION_URL=http://127.0.0.1:8080/ \
ZEPPELIN_REGRESSION_CREDENTIALS=/private/path/credentials.json \
  ./node/node ./node_modules/@playwright/test/cli.js test --config=playwright.migration.config.js
```

Run these controls against your own isolated instance built from this branch.
The temporary comparison instance and its localhost UI proxy have been retired;
they are not dependencies of the balloon deployment.

For GCP balloon, use its local port-forward with the /balloon-gcp/ context and
`ZEPPELIN_REGRESSION_REMOTE_USER=aleksandrov`. This header-mode check validates the
backend remote-user integration; it does not replace a real browser SSO-session check.
The inline password-login case is specific to Shiro fixtures and skips in header mode.

Playwright traces can contain session data. Keep them private and outside Git.
The tests create and remove only their own synthetic notebooks. They do not run
Spark jobs or write data tables. Their held NOTE precondition must be observed
before an injection can count as a valid result.

## Balloon deployment

GCP balloon is namespace `zeppelin-test` in context `analytics-gke`, served through
https://analytics.joom.ai/balloon-gcp/. Both versions use the shared S3 notebook
repository `s3://joom-analytics-notebooks/zeppelin-09/notebook/`. The 0.12 release
keeps its own search index and mutable ACL/interpreter state on PVCs; its earlier
local notebook volume is retained as a backup. Preserve the old release for an
explicit rollback. Notebook edits affect the shared repository; reverting the
server does not undo saved edits. Datasci deployment and CI instructions are in
[README-012.md](https://github.com/joomcode/datasci/blob/codex/zeppelin-012-balloon/analytics/joom/deploy/kubernetes-gcp/zeppelin/README-012.md).

Use existing per-team Workload Identity, not copied long-lived keys. Cloud test
operations are restricted to `joom-analytics.junk_aleksandrov` and its approved GCS
location under `gs://joom-analytics-users/aleksandrov/junk_aleksandrov`.
Deployment details, image digests and final regression results are recorded separately.
