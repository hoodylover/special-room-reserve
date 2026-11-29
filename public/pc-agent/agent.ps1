# 특별실 사용 확인 팝업 (윈도우용)
#
# 특별실 컴퓨터에 설치해 두면:
#   1) 컴퓨터가 켜지면(로그인되면) 지금 예약을 '사용 중'으로 바꿔요.
#   2) 예약 시간이 시작됐는데 아직 '예약됨'이면 "실제 사용하십니까?" 창을 띄워요.
#      정해진 시간(기본 5분) 안에 대답이 없으면 한 번 더 묻고, 두 번 다 대답이 없으면 '미사용'으로 바꿔요.
#   3) 컴퓨터를 끄면(로그아웃하면) '사용 중'인 예약을 '사용 완료'로 바꿔요.
#
# 설정은 같은 폴더의 config.json 에 있어요. 설치 파일이 자동으로 만들어 줘요.
#   { "server": "https://...", "room": 3, "key": "", "waitMinutes": 5, "autoStartOnBoot": true }

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogPath = Join-Path $Dir 'log.txt'

function Write-Log([string]$text) {
  try {
    if ((Test-Path $LogPath) -and (Get-Item $LogPath).Length -gt 512KB) { Remove-Item $LogPath -Force }
    Add-Content -Path $LogPath -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $text) -Encoding UTF8
  } catch { }
}

# 한 컴퓨터에서 하나만 실행
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\SpecialRoomPopup', [ref]$createdNew)
if (-not $createdNew) { exit 0 }

try {
  $Config = Get-Content -Path (Join-Path $Dir 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
} catch {
  [System.Windows.Forms.MessageBox]::Show("설정 파일(config.json)을 읽지 못했어요. 설치 파일을 다시 실행해 주세요.", '특별실 사용 확인') | Out-Null
  exit 1
}
$Server = ([string]$Config.server).TrimEnd('/')
$Room = [int]$Config.room
$Key = [string]$Config.key
$WaitMinutes = 5
if ($Config.waitMinutes) { $WaitMinutes = [int]$Config.waitMinutes }
$AutoStartOnBoot = $true
if ($null -ne $Config.autoStartOnBoot) { $AutoStartOnBoot = [bool]$Config.autoStartOnBoot }
$MaxAsks = 2

# 서버 호출 (한글이 깨지지 않도록 UTF-8로 직접 읽음)
function Invoke-Api([string]$method, [string]$path, $body, [int]$timeoutMs = 8000) {
  $req = [System.Net.HttpWebRequest]::Create("$Server$path")
  $req.Method = $method
  $req.Timeout = $timeoutMs
  $req.ReadWriteTimeout = $timeoutMs
  $req.Accept = 'application/json'
  if ($Key) { $req.Headers.Add('x-pc-key', $Key) }
  if ($null -ne $body) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
    $req.ContentType = 'application/json; charset=utf-8'
    $req.ContentLength = $bytes.Length
    $s = $req.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close()
  }
  try {
    $res = $req.GetResponse()
  } catch [System.Net.WebException] {
    $res = $_.Exception.Response
    if ($null -eq $res) { throw }
  }
  $reader = New-Object System.IO.StreamReader($res.GetResponseStream(), [System.Text.Encoding]::UTF8)
  $text = $reader.ReadToEnd(); $reader.Close(); $res.Close()
  return ($text | ConvertFrom-Json)
}

function Send-Event([string]$eventName, $reservationId, [int]$timeoutMs = 8000) {
  $body = @{ room = $Room; event = $eventName }
  if ($null -ne $reservationId) { $body.reservationId = [int]$reservationId }
  try {
    $r = Invoke-Api 'POST' '/api/pc/event' $body $timeoutMs
    Write-Log "$eventName -> $($r.message)$($r.error)"
    return $r
  } catch {
    Write-Log "$eventName 실패: $($_.Exception.Message)"
    return $null
  }
}

# ---------- 트레이 아이콘 ----------
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Information
$tray.Text = '특별실 사용 확인'
$tray.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miOpen = $menu.Items.Add('특별실 현황 열기')
$miOpen.add_Click({ Start-Process $Server })
$miLog = $menu.Items.Add('기록(log) 보기')
$miLog.add_Click({ if (Test-Path $LogPath) { Start-Process notepad.exe $LogPath } })
$miQuit = $menu.Items.Add('이번만 끄기 (다음 로그인 때 다시 켜져요)')
$miQuit.add_Click({ $script:quitting = $true; $main.Close() })
$tray.ContextMenuStrip = $menu

function Show-Balloon([string]$text) {
  $tray.BalloonTipTitle = '특별실 사용 확인'
  $tray.BalloonTipText = $text
  $tray.ShowBalloonTip(5000)
}

# ---------- 숨은 메인 창 (컴퓨터 종료를 알아채려고 씀) ----------
$main = New-Object System.Windows.Forms.Form
$main.ShowInTaskbar = $false
$main.FormBorderStyle = 'None'
$main.Opacity = 0
$main.Size = New-Object System.Drawing.Size(1, 1)
$main.StartPosition = 'Manual'
$main.Location = New-Object System.Drawing.Point(-2000, -2000)
$script:quitting = $false

$main.add_FormClosing({
  param($s, $e)
  $reason = $e.CloseReason
  if ($reason -eq [System.Windows.Forms.CloseReason]::WindowsShutDown) {
    # 컴퓨터 종료·로그아웃: 사용 중인 예약을 사용 완료로 (종료가 늦어지지 않게 3초만 기다림)
    Send-Event 'power_off' $null 3000 | Out-Null
  } elseif (-not $script:quitting) {
    $e.Cancel = $true
    return
  }
  $tray.Visible = $false
  $tray.Dispose()
})

# ---------- "실제 사용하십니까?" 창 ----------
$script:asking = $null   # @{ id; round; deadline; startTime; endTime }
$script:handled = @{}    # 이미 처리한 예약 번호
$script:askForm = $null

function Close-AskForm {
  $f = $script:askForm
  $script:askForm = $null
  if ($f -and -not $f.IsDisposed) {
    try { $f.Tag = 'done'; $f.Close(); $f.Dispose() } catch { }
  }
}

function Finish-Ask([string]$eventName) {
  $a = $script:asking
  if (-not $a) { return }
  $script:handled[[string]$a.id] = $true
  $script:asking = $null
  Close-AskForm
  $r = Send-Event $eventName $a.id
  if ($r -and $r.message) { Show-Balloon $r.message }
  elseif (-not $r) { Show-Balloon '서버에 연결하지 못했어요. 특별실 현황에서 직접 바꿔 주세요.' }
}

function Show-AskForm($res) {
  Close-AskForm
  $f = New-Object System.Windows.Forms.Form
  $f.Text = '특별실 사용 확인'
  $f.TopMost = $true
  $f.StartPosition = 'CenterScreen'
  $f.FormBorderStyle = 'FixedDialog'
  $f.ControlBox = $false
  $f.ClientSize = New-Object System.Drawing.Size(460, 260)
  $f.BackColor = [System.Drawing.Color]::White
  $font = 'Malgun Gothic'

  $l1 = New-Object System.Windows.Forms.Label
  $l1.Text = "$($res.roomName)  ·  $($res.startTime)–$($res.endTime)"
  $l1.Font = New-Object System.Drawing.Font($font, 11)
  $l1.ForeColor = [System.Drawing.Color]::FromArgb(3, 105, 161)
  $l1.TextAlign = 'MiddleCenter'
  $l1.SetBounds(10, 18, 440, 26)

  $l2 = New-Object System.Windows.Forms.Label
  $l2.Text = '실제 사용하십니까?'
  $l2.Font = New-Object System.Drawing.Font($font, 20, [System.Drawing.FontStyle]::Bold)
  $l2.TextAlign = 'MiddleCenter'
  $l2.SetBounds(10, 48, 440, 44)

  $l3 = New-Object System.Windows.Forms.Label
  $l3.Text = "$($res.roleLabel) · $($res.purpose)"
  $l3.Font = New-Object System.Drawing.Font($font, 10)
  $l3.ForeColor = [System.Drawing.Color]::DimGray
  $l3.TextAlign = 'MiddleCenter'
  $l3.SetBounds(10, 94, 440, 24)

  $yes = New-Object System.Windows.Forms.Button
  $yes.Text = '네, 사용해요'
  $yes.Font = New-Object System.Drawing.Font($font, 13, [System.Drawing.FontStyle]::Bold)
  $yes.BackColor = [System.Drawing.Color]::FromArgb(3, 105, 161)
  $yes.ForeColor = [System.Drawing.Color]::White
  $yes.FlatStyle = 'Flat'
  $yes.SetBounds(30, 132, 190, 56)
  $yes.add_Click({ Finish-Ask 'confirm' })

  $no = New-Object System.Windows.Forms.Button
  $no.Text = '아니요'
  $no.Font = New-Object System.Drawing.Font($font, 13, [System.Drawing.FontStyle]::Bold)
  $no.FlatStyle = 'Flat'
  $no.SetBounds(240, 132, 190, 56)
  $no.add_Click({ Finish-Ask 'unused' })

  $l4 = New-Object System.Windows.Forms.Label
  $l4.Name = 'countdown'
  $l4.Font = New-Object System.Drawing.Font($font, 9)
  $l4.ForeColor = [System.Drawing.Color]::DimGray
  $l4.TextAlign = 'MiddleCenter'
  $l4.SetBounds(10, 204, 440, 40)

  $f.Controls.AddRange(@($l1, $l2, $l3, $yes, $no, $l4))
  # Alt+F4로 닫아도 대답으로 치지 않음 (버튼으로만 닫힘)
  $f.add_FormClosing({
    param($s, $e)
    if ($s.Tag -ne 'done' -and $e.CloseReason -eq [System.Windows.Forms.CloseReason]::UserClosing) { $e.Cancel = $true }
  })
  $script:askForm = $f
  $f.Show()
  $f.Activate()
  [System.Media.SystemSounds]::Exclamation.Play()
}

# 1초마다: 남은 시간 표시, 무응답 처리
$tick = New-Object System.Windows.Forms.Timer
$tick.Interval = 1000
$tick.add_Tick({
  $a = $script:asking
  if (-not $a -or -not $script:askForm) { return }
  $left = [int][Math]::Ceiling(($a.deadline - (Get-Date)).TotalSeconds)
  $label = $script:askForm.Controls['countdown']
  $mmss = '{0}:{1:00}' -f [Math]::Floor([Math]::Max(0, $left) / 60), ([Math]::Max(0, $left) % 60)
  if ($a.round -lt $MaxAsks) { $label.Text = "대답이 없으면 한 번 더 물어요 · $mmss" }
  else { $label.Text = "다시 묻는 중이에요. 대답이 없으면 미사용으로 바뀌어요 · $mmss" }
  if ($left -gt 0) { return }
  if ($a.round -lt $MaxAsks) {
    $a.round = $a.round + 1
    $a.deadline = (Get-Date).AddMinutes($WaitMinutes)
    Write-Log "예약 $($a.id): 대답 없음, 다시 물음"
    Show-AskForm $a
  } else {
    Write-Log "예약 $($a.id): 두 번 대답 없음"
    Finish-Ask 'unused'
  }
})

# 30초마다: 서버에 지금 예약 확인
function Check-Now {
  try {
    $st = Invoke-Api 'GET' "/api/pc/status?room=$Room" $null
  } catch {
    Write-Log "상태 확인 실패: $($_.Exception.Message)"
    return
  }
  if ($st.error) { Write-Log "상태 확인 오류: $($st.error)"; return }
  $cur = $st.current
  # 묻는 중인 예약이 다른 곳에서 바뀌었으면 창을 닫음
  if ($script:asking -and (-not $st.ask -or -not $cur -or [int]$cur.id -ne [int]$script:asking.id)) {
    $script:handled[[string]$script:asking.id] = $true
    $script:asking = $null
    Close-AskForm
    return
  }
  if ($script:asking -or -not $st.ask -or -not $cur) { return }
  if ($script:handled.ContainsKey([string]$cur.id)) { return }
  $script:asking = @{
    id = [int]$cur.id; round = 1; deadline = (Get-Date).AddMinutes($WaitMinutes)
    roomName = $st.room.name; startTime = $cur.startTime; endTime = $cur.endTime
    roleLabel = $cur.roleLabel; purpose = $cur.purpose
  }
  Write-Log "예약 $($cur.id) ($($cur.startTime)-$($cur.endTime)): 사용 여부 물음"
  Show-AskForm $script:asking
}

$poll = New-Object System.Windows.Forms.Timer
$poll.Interval = 30000
$poll.add_Tick({ Check-Now })

$main.add_Shown({
  $main.Hide()
  Write-Log "시작 (특별실 $Room, 서버 $Server)"
  if ($AutoStartOnBoot) {
    $r = Send-Event 'power_on' $null
    if ($r -and $r.changed) { Show-Balloon $r.message }
  }
  $firstRun = Join-Path $Dir 'first-run.flag'
  if (Test-Path $firstRun) {
    Remove-Item $firstRun -Force
    Show-Balloon '설치가 끝났어요. 수업이 시작되면 사용 여부를 물어볼게요.'
  }
  Check-Now
  $poll.Start()
  $tick.Start()
})

[System.Windows.Forms.Application]::Run($main)
$mutex.ReleaseMutex()
