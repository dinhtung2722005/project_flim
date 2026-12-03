param([switch]$EnableAssistant,[switch]$CpuOnly)
$ErrorActionPreference='Stop'
$pjRoot=Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $pjRoot
$env:DOCKER_CONFIG=Join-Path $pjRoot '.local\docker'
[IO.Directory]::CreateDirectory($env:DOCKER_CONFIG)|Out-Null
$pjDocker=(Get-Command docker.exe -ErrorAction Stop).Source
$pjName='pj-flim-assistant-ollama'
$pjNetwork='pj-flim-assistant-local'
$pjVolume='pj-flim-assistant-models'
$pjImage='ollama/ollama:0.40.16@sha256:a372a1c0d1e15b68e9521189785c3ca17795c26c2356f8b1b10122cfb59ed0d7'
if($EnableAssistant -and -not(Test-Path -LiteralPath '.env.assistant.local')){
 npm.cmd run assistant:configure
 if($LASTEXITCODE -ne 0){throw 'Initial assistant configuration failed.'}
}
function Invoke-PjDocker([string[]]$DockerArgs){
 $result=& $pjDocker @DockerArgs
 if($LASTEXITCODE -ne 0){throw 'Local model Docker operation failed; assistant configuration was not changed by this step.'}
 return $result
}
$null=Invoke-PjDocker @('info','--format','{{.ServerVersion}}')
foreach($resource in @(@{Kind='network';Name=$pjNetwork},@{Kind='volume';Name=$pjVolume})){
 $ids=Invoke-PjDocker @($resource.Kind,'ls','--filter',('name=^'+$resource.Name+'$'),'--format','{{.Name}}')
 if($ids -contains $resource.Name -or $ids -eq $resource.Name){
  $labels=(Invoke-PjDocker @($resource.Kind,'inspect','--format','{{json .Labels}}',$resource.Name))|ConvertFrom-Json
  if($labels.'pj-flim.service' -ne 'assistant-model'){throw 'Refusing to reuse an unrelated model resource.'}
 }else{
  $null=Invoke-PjDocker @($resource.Kind,'create','--label','pj-flim.service=assistant-model',$resource.Name)
 }
}
$existing=Invoke-PjDocker @('ps','-aq','--filter',('name=^/'+$pjName+'$'))
if($existing){
 $owned=(Invoke-PjDocker @('inspect','--format','{{json .Config.Labels}}',$pjName))|ConvertFrom-Json
 if($owned.'pj-flim.service' -ne 'assistant-model'){throw 'Refusing to replace an unrelated model container.'}
 $actualImage=Invoke-PjDocker @('inspect','--format','{{.Config.Image}}',$pjName)
 if($actualImage -ne $pjImage){throw 'Unexpected model runtime image; refusing to replace existing data.'}
 $networks=(Invoke-PjDocker @('inspect','--format','{{json .NetworkSettings.Networks}}',$pjName))|ConvertFrom-Json
 if(-not $networks.PSObject.Properties[$pjNetwork]){throw 'Model container is not on the project network.'}
 $ports=(Invoke-PjDocker @('inspect','--format','{{json .HostConfig.PortBindings}}',$pjName))|ConvertFrom-Json
 if($ports -and @($ports.PSObject.Properties).Count){throw 'Model container must not expose host ports.'}
 $mounts=(Invoke-PjDocker @('inspect','--format','{{json .Mounts}}',$pjName))|ConvertFrom-Json
 if(-not @($mounts|Where-Object {$_.Name -eq $pjVolume -and $_.Destination -eq '/root/.ollama'}).Count){throw 'Unexpected model storage.'}
 $null=Invoke-PjDocker @('start',$pjName)
}else{
 Write-Output 'Downloading pinned Ollama runtime. Model data persists in a separate local Docker volume.'
 $null=Invoke-PjDocker @('pull',$pjImage)
 $run=@('run','-d','--name',$pjName,'--label','pj-flim.service=assistant-model','--network',$pjNetwork,'--restart','unless-stopped','--mount',("type=volume,source=$pjVolume,target=/root/.ollama"),'-e','OLLAMA_NUM_PARALLEL=1','-e','OLLAMA_MAX_LOADED_MODELS=1','-e','OLLAMA_KEEP_ALIVE=5m')
 if(-not $CpuOnly){$run+=@('--gpus','all')}
 $null=Invoke-PjDocker ($run+@($pjImage))
}
$ready=$false
for($attempt=0;$attempt -lt 30;$attempt++){
 $oldPreference=$ErrorActionPreference
 try{$ErrorActionPreference='Continue';$null=& $pjDocker exec $pjName ollama list 2>$null;$ready=$LASTEXITCODE -eq 0}finally{$ErrorActionPreference=$oldPreference}
 if($ready){break};Start-Sleep -Milliseconds 500
}
if(-not $ready){throw 'Ollama did not become ready.'}
Write-Output 'Downloading/verifying qwen2.5:7b (~4.7 GB). Repeating this command reuses completed layers.'
$pjFolder=Join-Path $pjRoot '.local\assistant\model'
[IO.Directory]::CreateDirectory($pjFolder)|Out-Null
$pull=Start-Process -FilePath $pjDocker -ArgumentList @('exec',$pjName,'ollama','pull','qwen2.5:7b') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $pjFolder 'pull.stdout.log') -RedirectStandardError (Join-Path $pjFolder 'pull.stderr.log') -Wait -PassThru
if($pull.ExitCode -ne 0){throw 'Model download failed; rerun setup to resume. Inspect private pull logs.'}
$pjDeps=Join-Path $pjRoot '.local\agent-build\deps'
if(-not(Test-Path -LiteralPath (Join-Path $pjDeps 'langchain_ollama'))){
 $pjDeps=Join-Path $pjRoot '.local\assistant\deps'
 [IO.Directory]::CreateDirectory($pjDeps)|Out-Null
 $null=Invoke-PjDocker @('run','--rm','--mount',("type=bind,source=$pjDeps,target=/deps"),'--mount',("type=bind,source=$pjRoot\apps\agent,target=/app,readonly"),'python:3.12-slim','python','-m','pip','install','--disable-pip-version-check','--target','/deps','-r','/app/requirements-website.txt')
}
Write-Output 'Checking real Vietnamese text, tool calling, structured JSON and model digest.'
$report=Invoke-PjDocker @('run','--rm','--network',$pjNetwork,'--mount',("type=bind,source=$pjDeps,target=/deps,readonly"),'--mount',("type=bind,source=$pjRoot\scripts\assistant-model-smoke.py,target=/probe.py,readonly"),'-e','PYTHONPATH=/deps','-e',("ASSISTANT_OLLAMA_ORIGIN=http://"+$pjName+":11434"),'python:3.12-slim','python','/probe.py')
$parsed=($report -join [Environment]::NewLine)|ConvertFrom-Json
if(-not $parsed.passed){throw 'Local model smoke checks failed.'}
if(-not $CpuOnly -and -not $parsed.gpuOffload){throw 'GPU offload not verified. Assistant configuration was not activated.'}
$pjFolder=Join-Path $pjRoot '.local\assistant\model'
[IO.Directory]::CreateDirectory($pjFolder)|Out-Null
[IO.File]::WriteAllText((Join-Path $pjFolder 'runtime-smoke.json'),($report -join [Environment]::NewLine),(New-Object System.Text.UTF8Encoding($false)))
if($EnableAssistant){
 node.exe scripts/configure-assistant-local-model.mjs
 if($LASTEXITCODE -ne 0){throw 'Local model configuration failed.'}
 npm.cmd run assistant:configure
 if($LASTEXITCODE -ne 0){throw 'Assistant service configuration failed.'}
}
Write-Output ('Local model ready. GPU offload: '+$parsed.gpuOffload+'. No Ollama port is published to the host/LAN.')
Write-Output 'Start/restart the website assistant using npm.cmd run assistant:start:local.'
