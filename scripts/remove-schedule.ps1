[CmdletBinding(SupportsShouldProcess=$true)]
param()
. (Join-Path $PSScriptRoot 'Schedule.Common.ps1')
$task = Get-SiteTask
if ($null -eq $task) {
    Write-Output 'Nao existe tarefa deste projeto para remover.'
    return
}
if ($PSCmdlet.ShouldProcess($taskName, 'Remover agenda sem apagar o catalogo nem o historico')) {
    Unregister-ScheduledTask -TaskName $taskName -TaskPath '\' -Confirm:$false -ErrorAction Stop
    if ($null -ne (Get-SiteTask)) { throw 'A tarefa continua registada.' }
    Write-Output 'Agenda removida. Catalogo e historico preservados.'
}
