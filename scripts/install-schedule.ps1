[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$ValidateOnly)
. (Join-Path $PSScriptRoot 'Schedule.Common.ps1')

if ([System.TimeZoneInfo]::Local.Id -ne 'GMT Standard Time') {
    throw 'Este instalador requer a hora de Lisboa no Windows (GMT Standard Time). Nao alterou a hora do PC.'
}
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$nodeMajor = [int](& $node -p 'process.versions.node.split(".")[0]')
if ($nodeMajor -lt 24) { throw 'E necessario o Node.js 24 ou mais recente.' }
$runner = Join-Path $PSScriptRoot 'refresh.mjs'

$missing = @('scripts\refresh.mjs','sources\index.mjs','lib\catalog.mjs') |
    Where-Object { -not (Test-Path -LiteralPath (Join-Path $sitePath $_) -PathType Leaf) }

if ($missing -and -not $ValidateOnly) { throw ('Faltam ficheiros do projeto: ' + ($missing -join ', ')) }
$existing = Get-SiteTask
$at = [DateTime]::Today.AddHours(7)
$daily = New-ScheduledTaskTrigger -Daily -At $at
# Omit any UTC suffix so this stays at 07:00 local across DST.
$daily.StartBoundary = $at.ToString('yyyy-MM-ddTHH:mm:ss', [cultureinfo]::InvariantCulture)
$login = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
# Launch only the project CLI, without keeping a console over the user's work.
# Use a plain, readable command with literal paths. No policy change, .ps1
# startup script, shell profile, credentials, or administrator access needed.
$winps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$command = "& '" + $node.Replace("'","''") + "' '" + $runner.Replace("'","''") + "' --if-due; exit " + '$LASTEXITCODE'
$argsForTask = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "' + $command + '"'
$action = New-ScheduledTaskAction -Execute $winps -Argument $argsForTask -WorkingDirectory $sitePath
$principal = New-ScheduledTaskPrincipal -UserId $taskUser -RunLevel Limited -LogonType Interactive
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 25) -ExecutionTimeLimit (New-TimeSpan -Minutes 12)
$definition = New-ScheduledTask -Action $action -Trigger @($daily, $login) -Settings $settings -Principal $principal -Description $taskDescription
if ($ValidateOnly -or $WhatIfPreference) {
    [PSCustomObject]@{
        Task = $taskName; ValidationOnly = $true; AlreadyInstalled = ($null -ne $existing)
        Missing = @($missing | Where-Object { $_ }); WorkingDirectory = $action.WorkingDirectory
        StartBoundary = $daily.StartBoundary; LogonCatchup = ($login.UserId -eq $taskUser)
        StartWhenAvailable = $settings.StartWhenAvailable; RequiresNetwork = $settings.RunOnlyIfNetworkAvailable
        Instances = [string]$settings.MultipleInstances; AutomaticRetries = $settings.RestartCount
        RetryInterval = $settings.RestartInterval; MaxDuration = $settings.ExecutionTimeLimit
        Action = $action.Execute + ' ' + $action.Arguments; RunLevel = [string]$principal.RunLevel
        LogonType = [string]$principal.LogonType; TriggerCount = @($definition.Triggers).Count
    }
    return
}
if ($PSCmdlet.ShouldProcess($taskName, 'Agendar recolha de precos as 07:00 e ao iniciar sessao')) {
    if ($null -eq $existing) {
        Register-ScheduledTask -TaskName $taskName -TaskPath '\' -InputObject $definition -ErrorAction Stop | Out-Null
    } else {
        Register-ScheduledTask -TaskName $taskName -TaskPath '\' -InputObject $definition -Force -ErrorAction Stop | Out-Null
    }
    $installed = Get-SiteTask
    if ($null -eq $installed -or $installed.State -eq 'Disabled' -or @($installed.Triggers).Count -ne 2) {
        throw 'Nao foi possivel validar a tarefa no Agendador de Tarefas.'
    }
    $info = Get-ScheduledTaskInfo -TaskPath '\' -TaskName $taskName
    [PSCustomObject]@{ Task=$installed.TaskName; State=[string]$installed.State; NextRunTime=$info.NextRunTime; Scheduled='07:00 Europe/Lisbon' }
}

