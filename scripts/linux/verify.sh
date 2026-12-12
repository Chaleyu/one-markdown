#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
mkdir -p .acceptance
set -eu
run=$(mktemp -d "$PWD/.acceptance/linux-XXXXXX")
echo "$run"
cp dist/*.vsix dist/*.sha256 test/writing/{vscode-suite,audit-regressions}.cjs "$run/"
cp -R test/writing/harness "$run/"
(cd "$run" && shasum -a 256 -c *.sha256)
node_modules/.bin/esbuild src/extension/list-editing-host.ts --bundle --platform=node --format=cjs --target=node22 --external:vscode --outfile="$run/list.cjs"
node_modules/.bin/esbuild src/document/table-editing.ts --bundle --platform=node --format=cjs --target=node22 --external:vscode --outfile="$run/table.cjs"
docker run --network none --pull=never --rm --shm-size=512m -v "${CODE_LINUX_ROOT:-$PWD/.local/linux/VSCode-linux-arm64}:/opt/vscode:ro" -v "$run:/inputs:ro" om-vscode-check:local sh -ec '
mkdir -p workspace/.vscode
echo "{}" > workspace/.vscode/settings.json
export ONE_MARKDOWN_WRITING_RESULT=$PWD/result.json ONE_MARKDOWN_WRITING_READY_PATH=$PWD/ready.json ONE_MARKDOWN_WRITING_WORKSPACE=$PWD/workspace ONE_MARKDOWN_LIST_RUNTIME=/inputs/list.cjs ONE_MARKDOWN_TABLE_RUNTIME=/inputs/table.cjs
set -- --user-data-dir=$PWD/user --extensions-dir=$PWD/extensions --disable-telemetry --disable-updates
/opt/vscode/bin/code "$@" --install-extension /inputs/*.vsix --force >&2
ret=0
timeout 160 xvfb-run -a /opt/vscode/code "$@" --disable-gpu --disable-dev-shm-usage --no-sandbox --skip-welcome --skip-release-notes --no-cached-data --extensionDevelopmentPath=/inputs/harness --extensionTestsPath=/inputs/vscode-suite.cjs "$PWD/workspace" >&2 || ret=$?
cat result.json
exit "$ret"
' > "$run/result.json" 2>"$run/log" || { tail -12 "$run/log" |cut -c1-210; exit 1; }
node -e 'const r=require(process.argv[1]);console.log(r.success,r.failures);if(!r.success)process.exit(1)' "$run/result.json"
