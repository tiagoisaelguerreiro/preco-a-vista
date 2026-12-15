# One project-scoped task. Do not edit or remove any unrelated task with a similar name.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$sitePath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskName = 'ComparadorPT-Precos-Diarios'
$taskDescription = 'ComparadorPT : recolha de precos as 07:00, Europe/Lisbon. | ' + $sitePath
$taskUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
function Get-SiteTask {
    $task = Get-ScheduledTask -TaskName $taskName -TaskPath '\' -ErrorAction SilentlyContinue
    if ($null -ne $task) {
        if ($task.Description -ne $taskDescription -or @($task.Actions).Count -ne 1 -or $task.Actions[0].WorkingDirectory -ne $sitePath) {
            throw 'O nome da tarefa ja esta em uso por outro projeto. Nenhuma alteracao foi feita.'
        }
    }
    return $task
}
