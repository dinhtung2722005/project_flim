param([switch]$Install)
$ErrorActionPreference='Stop'
$pjRoot='E:\pj-Flim'
Set-Location -LiteralPath $pjRoot
$pjDeps=Join-Path $pjRoot '.local\assistant\semantic-deps'
$pjModels=Join-Path $pjRoot '.local\assistant\embedding-models'
[IO.Directory]::CreateDirectory($pjDeps)|Out-Null
[IO.Directory]::CreateDirectory($pjModels)|Out-Null
if($Install){
 docker run --rm --mount "type=bind,source=$pjDeps,target=/deps" --mount "type=bind,source=$pjRoot\apps\agent,target=/app,readonly" -e PYTHONPATH=/deps python:3.12-slim python -m pip install --disable-pip-version-check --target /deps -r /app/requirements-semantic.txt torch==2.9.1+cpu --extra-index-url https://download.pytorch.org/whl/cpu
 if($LASTEXITCODE -ne 0){throw 'CPU embedding dependency setup failed.'}
 docker run --rm --mount "type=bind,source=$pjDeps,target=/deps,readonly" --mount "type=bind,source=$pjRoot\apps\agent,target=/app,readonly" --mount "type=bind,source=$pjModels,target=/models" -e PYTHONPATH=/deps:/app -e HF_HOME=/models -e HF_HUB_DISABLE_XET=1 -e HF_HUB_DISABLE_TELEMETRY=1 -e HF_HUB_DISABLE_PROGRESS_BARS=1 -w /app python:3.12-slim python -m pjflim_agent.website_semantic --warm
 if($LASTEXITCODE -ne 0){throw 'Embedding model download/smoke failed.'}
 node.exe scripts/configure-assistant-search.mjs
 if($LASTEXITCODE -ne 0){throw 'Assistant search configuration failed.'}
}
if(-not(Test-Path -LiteralPath (Join-Path $pjDeps 'sentence_transformers')) -or -not(Test-Path -LiteralPath '.local\assistant\semantic.env')){throw 'Run npm.cmd run assistant:semantic:setup first.'}
$pjName='pj-flim-assistant-semantic'
$pjExisting=docker ps -aq --filter "name=^/$pjName$"
if($pjExisting){
 $pjLabel=docker inspect --format '{{json .Config.Labels}}' $pjExisting|ConvertFrom-Json
 if($pjLabel.'pj-flim.service' -ne 'assistant-semantic'){throw 'Unrelated container refused.'}
 docker stop $pjExisting|Out-Null
 docker rm $pjExisting|Out-Null
}
docker run -d --name $pjName --label pj-flim.service=assistant-semantic --restart unless-stopped --memory 2g --cpus 2 -p 127.0.0.1:8011:8011 --env-file "$pjRoot\.local\assistant\semantic.env" --mount "type=bind,source=$pjDeps,target=/deps,readonly" --mount "type=bind,source=$pjRoot\apps\agent,target=/app,readonly" --mount "type=bind,source=$pjModels,target=/models,readonly" -e PYTHONPATH=/deps:/app -w /app python:3.12-slim python -m pjflim_agent.website_semantic
if($LASTEXITCODE -ne 0){throw 'Embedding service failed to start.'}
$pjReady=$false
for($pjTry=0;$pjTry -lt 240;$pjTry++){
 try{$pjHealth=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8011/health' -TimeoutSec 2;if($pjHealth.StatusCode -eq 200){$pjReady=$true;break}}catch{}
 Start-Sleep -Milliseconds 500
}
if(-not $pjReady){throw 'Embedding service not ready; inspect private Docker logs.'}
Write-Output 'E5 CPU semantic search is ready on loopback port 8011; model weights remain private.'
