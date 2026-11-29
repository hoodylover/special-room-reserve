import "server-only";

/**
 * 윈도우 팝업 프로그램 설치·삭제 스크립트.
 * 설치 파일(.bat)은 영어(ASCII)만 담고, 한글이 들어간 실제 작업은 서버에서 UTF-8로 받은 PowerShell 스크립트가 한다.
 * (cmd 창은 한글 인코딩이 PC마다 달라 깨지기 쉬움)
 */

const APP_DIR = `Join-Path $env:LOCALAPPDATA 'SpecialRoomPopup'`;
const SHORTCUT = `Join-Path ([Environment]::GetFolderPath('Startup')) '특별실 사용 확인.lnk'`;

/** PowerShell 작은따옴표 문자열 */
function psq(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const STOP_RUNNING = `
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*SpecialRoomPopup*agent.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
`;

export function installScript(opts: { server: string; room: number; roomName: string; key: string; waitMinutes: number }) {
  const config = JSON.stringify({
    server: opts.server,
    room: opts.room,
    key: opts.key,
    waitMinutes: opts.waitMinutes,
    autoStartOnBoot: true,
  });
  return `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try {
  $dir = ${APP_DIR}
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  ${STOP_RUNNING}
  $wc = New-Object Net.WebClient
  $wc.DownloadFile(${psq(`${opts.server}/pc-agent/agent.ps1`)}, (Join-Path $dir 'agent.ps1'))
  Set-Content -Path (Join-Path $dir 'config.json') -Value ${psq(config)} -Encoding UTF8
  Set-Content -Path (Join-Path $dir 'first-run.flag') -Value '1'
  # 창 없이 실행하는 실행기 (경로에 한글 사용자 이름이 있어도 되도록 상대 경로 사용)
  $vbs = 'Set fso = CreateObject("Scripting.FileSystemObject")' + [Environment]::NewLine +
    'd = fso.GetParentFolderName(WScript.ScriptFullName)' + [Environment]::NewLine +
    'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & d & "\\agent.ps1""", 0, False'
  Set-Content -Path (Join-Path $dir 'launch.vbs') -Value $vbs -Encoding ASCII
  # 로그인할 때마다 자동 실행
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut((${SHORTCUT}))
  $lnk.TargetPath = Join-Path $env:WINDIR 'System32\\wscript.exe'
  $lnk.Arguments = '"' + (Join-Path $dir 'launch.vbs') + '"'
  $lnk.WorkingDirectory = $dir
  $lnk.Description = '특별실 사용 확인 팝업'
  $lnk.Save()
  Start-Process -FilePath (Join-Path $env:WINDIR 'System32\\wscript.exe') -ArgumentList ('"' + (Join-Path $dir 'launch.vbs') + '"')
  [System.Windows.Forms.MessageBox]::Show(${psq(`설치가 끝났어요.\n\n이 컴퓨터: ${opts.roomName} (특별실 ${opts.room}번)\n\n수업(예약) 시간이 시작되면 "실제 사용하십니까?" 창이 떠요. ${opts.waitMinutes}분씩 두 번 대답이 없으면 미사용으로 바뀌어요.\n컴퓨터를 켜면 사용 중, 끄면 사용 완료로 바뀌어요.\n\n화면 오른쪽 아래 알림 영역에 아이콘이 생겨요.`)}, '특별실 사용 확인') | Out-Null
} catch {
  [System.Windows.Forms.MessageBox]::Show("설치하지 못했어요.\`n\`n$($_.Exception.Message)", '특별실 사용 확인') | Out-Null
  exit 1
}
`;
}

export function uninstallScript() {
  return `$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms
$dir = ${APP_DIR}
${STOP_RUNNING}
Remove-Item -Path (${SHORTCUT}) -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item -Path $dir -Recurse -Force -ErrorAction SilentlyContinue
[System.Windows.Forms.MessageBox]::Show('특별실 사용 확인 프로그램을 지웠어요.', '특별실 사용 확인') | Out-Null
`;
}

/** 더블클릭하는 설치 파일. 영어(ASCII)만, 줄바꿈은 CRLF. */
export function batFile(scriptUrl: string, title: string) {
  const url = scriptUrl.replace(/%/g, "%%");
  return [
    "@echo off",
    `title ${title}`,
    `echo ${title} ...`,
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.ServicePointManager]::SecurityProtocol -bor 3072; $w=New-Object Net.WebClient; $w.Encoding=[Text.Encoding]::UTF8; iex $w.DownloadString('${url}')"`,
    "if errorlevel 1 pause",
    "",
  ].join("\r\n");
}
