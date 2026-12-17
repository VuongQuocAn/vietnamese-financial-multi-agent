#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Preflight','Isolate','Apply','Open')]
    [string]$Action = 'Preflight',
    [ValidateSet('eastasia','malaysiawest')]
    [string]$Region = 'eastasia',
    [ValidateSet('Portfolio','DemoDay')]
    [string]$Profile = 'Portfolio',
    [switch]$Drained,
    [switch]$EnableAi
)
$ErrorActionPreference = 'Stop'
$sub = $env:AZURE_SUBSCRIPTION_ID
$tenant = $env:AZURE_TENANT_ID
foreach ($id in $sub,$tenant) {
    if ($id -notmatch '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') {
        throw 'Set expected AZURE_TENANT_ID and AZURE_SUBSCRIPTION_ID before any operation.'
    }
}
if ($EnableAi -and $Region -eq 'eastasia' -and $Action -in 'Apply','Open') {
    throw 'OpenAI rejected the East Asia deployment region. Use Guest only.'
}
$rg = 'fintrace-production'
$base = "https://management.azure.com/subscriptions/$sub"
$provider = "$base/resourceGroups/$rg/providers/Microsoft.App"
$suffix = if ($Region -eq 'malaysiawest') { '-my' } else { '' }
$envName = "fintrace-env$suffix"
$apiName = "fintrace-api$suffix"
$webName = "fintrace-web$suffix"
$apiVersion = '2026-01-01'
if ($Profile -cnotin 'DemoDay','Portfolio') { throw 'Use exact profile spelling.' }

function Invoke-CheckedAz {
    param([string[]]$Arguments)
    # Do not echo native arguments or responses on failure. No secrets in the arguments.
    $ErrorActionPreference = 'Continue'
    $result = & az @Arguments --only-show-errors --output json 2>$null
    if ($LASTEXITCODE -ne 0) {
        throw "Azure CLI failed ($($Arguments[0]) $($Arguments[1])). Inspect the operation privately."
    }
    if ($result) { return (($result -join [Environment]::NewLine) | ConvertFrom-Json) }
}
function Read-Arm([string]$Url) {
    Invoke-CheckedAz @('rest','--method','get','--url',"${Url}?api-version=$apiVersion",'--subscription',$sub)
}
function Read-App([string]$Name) {
    Read-Arm "$provider/containerApps/$Name"
}
function Set-FrontendVisibility([bool]$External) {
    # No app secrets in PATCH. Keep the backend permanently internal.
    $file = [IO.Path]::GetTempFileName()
    try {
        $body = @{properties=@{configuration=@{ingress=@{external=$External; allowInsecure=$false; targetPort=3000; transport="auto"}}}}
        [IO.File]::WriteAllText($file, ($body | ConvertTo-Json -Depth 5))
        $url = "$provider/containerApps/${webName}?api-version=$apiVersion"
        $null = Invoke-CheckedAz @('rest','--method','patch','--url',$url,'--body',"@$file",'--subscription',$sub)
    } finally {
        Remove-Item -LiteralPath $file
    }
    for ($i = 0; $i -lt 60; $i++) {
        $web = (Read-App $webName).properties
        if ($web.provisioningState -eq 'Succeeded' -and $web.configuration.ingress.external -eq $External) {
            return
        }
        Start-Sleep -Seconds 5
    }
    throw 'Timed out waiting for frontend ingress. Verify its actual state before proceeding.'
}
function Assert-Release {
    $api = Read-App $apiName
    $web = Read-App $webName
    foreach ($app in $api,$web) {
        $p = $app.properties
        if ($app.tags.application -ne 'fintrace' -or $app.tags.profile -ne $Profile -or
            $p.provisioningState -ne 'Succeeded' -or !$p.latestRevisionName -or
            $p.latestRevisionName -ne $p.latestReadyRevisionName -or
            $p.configuration.activeRevisionsMode -ne 'Single' -or $p.template.scale.maxReplicas -ne 1 -or
            $p.template.scale.minReplicas -ne [int]($Profile -eq 'DemoDay')) {
            throw 'Release is not ready or profile differs. Inspect revisions. Keep ingress isolated.'
        }
    }
    $revisions = Read-Arm "$provider/containerApps/$apiName/revisions"
    $writers = @($revisions.value | Where-Object { $_.properties.active })
    if ($writers.Count -ne 1 -or $writers[0].name -ne $api.properties.latestReadyRevisionName) {
        throw 'Wait for the old backend revision to deactivate. Do not reopen ingress.'
    }
    $ai = $api.properties.template.containers[0].env | Where-Object name -eq 'FINTRACE_AI_ENABLED'
    $jobs = $api.properties.template.containers[0].env | Where-Object name -eq 'FINTRACE_JOBS_ENABLED'
    $runtime = $api.properties.template.containers[0].env
    if (($runtime | Where-Object name -eq 'FINTRACE_MODE').value -ne 'cloud' -or
        ($web.properties.template.containers[0].env.name -contains 'OPENAI_API_KEY') -or
        ($EnableAi -and ($api.tags.aiKeyConfigured -ne 'yes' -or
            ($runtime | Where-Object name -eq 'OPENAI_API_KEY').secretRef -ne 'openai')) -or
        (!$EnableAi -and $runtime.name -contains 'OPENAI_API_KEY')) {
        throw 'Unexpected runtime mode or AI key.'
    }
    if ($api.properties.template.containers[0].image -cne $env:FINTRACE_API_IMAGE -or
        $web.properties.template.containers[0].image -cne $env:FINTRACE_WEB_IMAGE -or
        $api.properties.configuration.ingress.external -ne $false -or
        $web.properties.configuration.ingress.allowInsecure -eq $true -or
        $jobs.value -ne ([int]($EnableAi -or $Profile -eq 'DemoDay')).ToString() -or
        $ai.value -ne ([int][bool]$EnableAi).ToString()) {
        throw 'Image, AI switch or ingress mismatch. Inspect the deployment.'
    }
}

$account = Invoke-CheckedAz @('account','show')
if ($account.id -ne $sub -or $account.tenantId -ne $tenant -or $account.state -ne 'Enabled' -or
    $account.environmentName -ne 'AzureCloud') { throw 'Wrong Azure context or subscription not enabled.' }

$exists = Invoke-CheckedAz @('group','exists','-n',$rg,'--subscription',$sub)
$items = @()
if ($exists) {
    $group = Invoke-CheckedAz @('group','show','-n',$rg,'--subscription',$sub)
    if ($group.tags.application -ne 'fintrace' -or $group.location -ne 'eastasia') {
        throw 'The resource group is not owned by FinTrace or its region differs.'
    }
    $items = @(Invoke-CheckedAz @('resource','list','-g',$rg,'--subscription',$sub))
    foreach ($item in $items) {
        $stem = $item.name -replace '-my$',''
        $expected = if ($item.name.EndsWith('-my')) { 'malaysiawest' } else { 'eastasia' }
        if ($item.tags.application -ne 'fintrace' -or $item.location -ne $expected -or
            "$($item.type)/$stem" -notin @('Microsoft.App/managedEnvironments/fintrace-env',
                'Microsoft.App/containerApps/fintrace-web','Microsoft.App/containerApps/fintrace-api')) {
            throw 'Unexpected resource in the dedicated resource group. Inspect ownership.'
        }
        if ($expected -ne $Region -and $stem -eq 'fintrace-web' -and $Action -in 'Apply','Open' -and
            (Read-App $item.name).properties.configuration.ingress.external -ne $false) {
            throw 'Isolate the previous region and verify drain before cutover.'
        }
    }
    $items = @($items | Where-Object { $_.location -eq $Region })
}
$webExists = $items.name -contains $webName
if ($Action -eq 'Isolate') {
    if (!$webExists) { throw 'No existing FinTrace frontend.' }
    if ((Read-App $webName).properties.configuration.ingress.external) {
        Set-FrontendVisibility $false
    }
    Write-Host 'Frontend internal. Verify public access is closed and wait for all work to drain.'
    return
}

$rp = Invoke-CheckedAz @('provider','show','--namespace','Microsoft.App','--subscription',$sub)
if ($rp.registrationState -ne 'Registered') { throw 'Microsoft.App is not registered.' }
foreach ($type in 'managedEnvironments','containerApps') {
    $regions = ($rp.resourceTypes | Where-Object resourceType -eq $type).locations -replace ' ',''
    if ($regions -notcontains $Region) { throw "Unsupported $type region." }
}
$policy = Invoke-CheckedAz @('policy','assignment','list','--scope',"/subscriptions/$sub",'--subscription',$sub)
foreach ($assignment in $policy) {
    $allowed = $assignment.parameters.listOfAllowedLocations.value
    if ($allowed -and $allowed -notcontains $Region) { throw 'Region excluded by an allowed-locations assignment.' }
}
$usages = Read-Arm "$base/providers/Microsoft.App/locations/$Region/usages"
$count = $usages.value | Where-Object { $_.name.value -eq 'ManagedEnvironmentCount' }
if ($null -eq $count.limit -or $null -eq $count.currentValue -or
    ($items.name -notcontains $envName -and $count.currentValue -ge $count.limit)) {
    throw 'Managed environment quota missing or exhausted.'
}
Write-Host "Verified subscription, Microsoft.App, $Region, environment usage $($count.currentValue)/$($count.limit)."
Write-Host "Plan: $rg / $envName / $apiName + $webName, $Profile, paid AI $([bool]$EnableAi)."
if ($Action -eq 'Preflight') { return }

if ($env:FINTRACE_API_IMAGE -cnotmatch '^ghcr\.io/([a-z0-9-]+)/fintrace-runtime-api@sha256:[a-f0-9]{64}$') {
    throw 'Set FINTRACE_API_IMAGE to the full pinned GHCR digest reference.'
}
$owner = $Matches[1]
if ($env:FINTRACE_WEB_IMAGE -cnotmatch "^ghcr\.io/$owner/fintrace-runtime-web@sha256:[a-f0-9]{64}$") {
    throw 'Set FINTRACE_WEB_IMAGE to the corresponding pinned GHCR digest reference.'
}

if ($Action -eq 'Apply') {
    if ($items.Count -and !$Drained) { throw 'Existing stack. Isolate and confirm -Drained before applying.' }
    if ($webExists -and (Read-App $webName).properties.configuration.ingress.external -ne $false) {
        throw 'Run Isolate before updating.'
    }
    foreach ($var in 'GHCR_PULL_USER','GHCR_READ_TOKEN','SUPABASE_PUBLISHABLE_KEY','FINTRACE_SUPABASE_SECRET_KEY') {
        if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($var))) { throw "Missing $var." }
    }
    if ($env:SUPABASE_URL -cnotmatch '^https://[a-z0-9-]+\.supabase\.co$') { throw 'Invalid SUPABASE_URL.' }
    if ($env:SUPABASE_PUBLISHABLE_KEY -cnotmatch '^sb_publishable_' -or
        $env:SUPABASE_PUBLISHABLE_KEY -ceq $env:FINTRACE_SUPABASE_SECRET_KEY) { throw 'Invalid public key.' }
    $hasKey = ![string]::IsNullOrWhiteSpace($env:OPENAI_API_KEY)
    if ($hasKey -and ($env:OPENAI_API_KEY -eq 'disabled' -or $env:OPENAI_API_KEY -match '\s')) {
        throw 'Invalid key or placeholder. Refusing to alter secrets.'
    }
    if (!$hasKey) {
        if ($EnableAi) { throw 'Missing OpenAI key.' }
        if ($items.name -contains $apiName) {
            $current = Read-App $apiName
            if ($current.tags.aiKeyConfigured -eq 'yes' -or
                $current.properties.template.containers[0].env.name -contains 'OPENAI_API_KEY') {
                throw 'Restore the production secret before Apply. Refusing to erase a configured key.'
            }
        }
    }
    if ($items.name -notcontains $envName) { throw 'Provision environment.bicep and verify Consumption cores first.' }
    $envInfo = Invoke-CheckedAz @('rest','--method','get','--url',"$provider/managedEnvironments/${envName}?api-version=2026-07-01",'--subscription',$sub)
    if ($envInfo.properties.environmentMode -ne 'WorkloadProfiles' -or
        $envInfo.properties.workloadProfiles.Count -ne 1 -or
        $envInfo.properties.workloadProfiles[0].workloadProfileType -ne 'Consumption') {
        throw 'Expected WorkloadProfiles with Consumption only. Verify internal service discovery.'
    }
    $env:FINTRACE_REGION = $Region
    $env:FINTRACE_PROFILE = $Profile
    $env:FINTRACE_ENABLE_AI = ([bool]$EnableAi).ToString().ToLowerInvariant()
    $env:FINTRACE_AI_KEY = if ($hasKey) { $env:OPENAI_API_KEY } else { 'disabled' }
    try {
        $params = Join-Path $PSScriptRoot 'production.bicepparam'
        $deployment = Invoke-CheckedAz @('deployment','group','create','--subscription',$sub,'-g',$rg,
            '--mode','Incremental','--parameters',$params,'--query','properties.outputs.siteUrl.value')
        Write-Host "Prepared URL: $deployment"
    } finally {
        Remove-Item Env:FINTRACE_AI_KEY -ErrorAction SilentlyContinue
    }
    # ARM may finish before the previous revision has drained.
    for ($attempt = 0; $attempt -lt 18; $attempt++) {
        try {
            Assert-Release
            break
        } catch {
            if ($attempt -eq 17 -or $_.Exception.Message -notmatch '^(Release is not ready|Wait for the old backend revision)') {
                throw
            }
            Start-Sleep -Seconds 10
        }
    }
    Write-Host 'Deployment ready internally. Verify the OAuth callback and use Open separately.'
    return
}

if ($Action -eq 'Open') {
    if (!$webExists) { throw 'No existing release.' }
    Assert-Release
    $opening = !(Read-App $webName).properties.configuration.ingress.external
    try {
        if ($opening) { Set-FrontendVisibility $true }
        $hostName = (Read-App $webName).properties.configuration.ingress.fqdn
        if ($hostName -notmatch ("^" + $webName + '\.[a-z0-9-]+\.' + $Region + '\.azurecontainerapps\.io$')) {
            throw 'Unexpected public FQDN. Inspect DNS and ingress.'
        }
        $site = "https://$hostName"
        $ready = Invoke-RestMethod "$site/readyz" -TimeoutSec 120 -MaximumRedirection 0
        # A cold internal upstream can outlive the first proxy request.
        foreach ($delay in 0, 2, 4) {
            if ($delay) { Start-Sleep -Seconds $delay }
            try {
                $guest = Invoke-RestMethod "$site/api/health" -TimeoutSec 60 -MaximumRedirection 0
                if ($guest.status -eq 'ready') { break }
            } catch {
                if ($delay -eq 4 -or [int]$_.Exception.Response.StatusCode -notin 408,500,502,503,504) { throw }
            }
        }
        if ($ready.status -ne 'ready' -or $guest.status -ne 'ready') { throw 'Readiness failed.' }
        Write-Host "Frontend and Guest ready: $site"
    } catch {
        if ($opening) {
            try { Set-FrontendVisibility $false }
            catch { throw 'Open failed and isolation could not be verified. Run Isolate and inspect ingress immediately.' }
            throw 'Open failed. Frontend set back to internal. Check ingress, DNS, and both readiness endpoints.'
        }
        throw 'Smoke failed on an already public release. Check the cause and run Isolate if necessary.'
    }
}
