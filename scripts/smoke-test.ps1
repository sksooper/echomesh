# Szybki test dymny całego systemu EchoMesh: sprawdza kluczowe funkcje przez API i podsumowuje wynik.
# Użycie:  .\scripts\smoke-test.ps1              (podstawowe sprawdzenia; nic trwałego nie zmienia)
#          .\scripts\smoke-test.ps1 -WithChat    (dodatkowo: zgłoszenie hałasu i jego zatwierdzenie; zużywa 1 z 10 zgłoszeń/godz.)
# Wymaga działającego systemu (docker compose up -d), kont demonstracyjnych (SEED_DEMO_USERS=true)
# i zaimportowanych dróg (docker compose exec backend npm run import:osm).
param(
  [string]$Api = "http://localhost:3000",
  [switch]$WithChat
)

$script:ok = 0
$script:bad = 0

function Report([bool]$passed, [string]$name, [string]$detail = "") {
  if ($passed) {
    $script:ok++
    Write-Host "[ OK ] $name" -ForegroundColor Green
  } else {
    $script:bad++
    Write-Host "[BŁĄD] $name $detail" -ForegroundColor Red
  }
}

# Zwraca kod HTTP odpowiedzi (200 = sukces, także 201 / 204); 0 = brak połączenia z serwerem
function Get-Code([scriptblock]$call) {
  try {
    & $call | Out-Null
    return 200
  } catch {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode.value__ }
    return 0
  }
}

function Expect-Code([string]$name, [int]$expected, [scriptblock]$call) {
  $code = Get-Code $call
  Report ($code -eq $expected) "$name (oczekiwano HTTP $expected)" "- otrzymano $code"
}

function ConvertTo-Body($object) { return ($object | ConvertTo-Json -Depth 5 -Compress) }

# Jedno wywołanie API: metoda, ścieżka, nagłówki (token), opcjonalne ciało JSON
function Invoke-Api([string]$method, [string]$path, $headers = @{}, $body = $null) {
  $p = @{ Method = $method; Uri = "$Api$path"; Headers = $headers }
  if ($null -ne $body) {
    $p.ContentType = 'application/json'
    $p.Body = ConvertTo-Body $body
  }
  return Invoke-RestMethod @p
}

function Sign-In([string]$email, [string]$password) {
  $r = Invoke-Api POST '/auth/login' @{} @{ email = $email; password = $password }
  return @{ Authorization = "Bearer $($r.token)" }
}

Write-Host "`n== Serwer i baza danych ==" -ForegroundColor Cyan
try {
  $health = Invoke-RestMethod "$Api/health"
  Report ($health.status -eq 'ok' -and $health.db.up -eq $true) "Backend i baza danych działają"
} catch {
  Report $false "Backend odpowiada na /health" "- uruchom: docker compose up -d"
  exit 1
}

Write-Host "`n== Uwierzytelnianie i role ==" -ForegroundColor Cyan
try {
  $res = Sign-In 'mieszkaniec@echomesh.test' 'Mieszkaniec123!'
  $ana = Sign-In 'analityk@echomesh.test' 'Analityk123!'
  $adm = Sign-In 'admin@echomesh.test' 'Admin123!'
  Report $true "Logowanie: mieszkaniec, analityk, administrator"
} catch {
  Report $false "Logowanie kont demonstracyjnych" "- sprawdź SEED_DEMO_USERS=true w .env"
  exit 1
}
Expect-Code "Bez tokenu: /sensors" 401 { Invoke-Api GET '/sensors' }
Expect-Code "Błędne hasło" 401 { Invoke-Api POST '/auth/login' @{} @{ email = 'mieszkaniec@echomesh.test'; password = 'zle-haslo' } }

Write-Host "`n== Czujniki, pomiary, alerty ==" -ForegroundColor Cyan
$sensors = @(Invoke-Api GET '/sensors' $res)
Report ($sensors.Count -ge 1) "Lista czujników ($($sensors.Count))"
Expect-Code "POST /measurements (publiczny, bez tokenu)" 200 { Invoke-Api POST '/measurements' @{} @{ sensorId = 1; dbLevel = 60 } }
Expect-Code "POST /measurements: wartość poza zakresem" 400 { Invoke-Api POST '/measurements' @{} @{ sensorId = 1; dbLevel = 500 } }
Expect-Code "POST /measurements: nieistniejący czujnik" 404 { Invoke-Api POST '/measurements' @{} @{ sensorId = 999; dbLevel = 60 } }
Expect-Code "Strumień alertów" 200 { Invoke-Api GET '/alerts?hours=24' $res }

Write-Host "`n== Wydarzenia miejskie ==" -ForegroundColor Cyan
$now = (Get-Date).ToUniversalTime()
$event = @{ title = 'Test dymny'; startTime = $now.AddHours(-1).ToString('o'); endTime = $now.AddHours(1).ToString('o'); lat = 51.0850; lng = 17.0200 }
Expect-Code "Lista wydarzeń" 200 { Invoke-Api GET '/city-events' $res }
Expect-Code "Dodawanie wydarzenia: mieszkaniec" 403 { Invoke-Api POST '/city-events' $res $event }
Expect-Code "Dodawanie wydarzenia: analityk" 403 { Invoke-Api POST '/city-events' $ana $event }
try {
  $created = Invoke-Api POST '/city-events' $adm $event
  Report ($created.id -gt 0) "Dodawanie wydarzenia: administrator"
  Expect-Code "Usuwanie wydarzenia: administrator" 200 { Invoke-Api DELETE "/city-events/$($created.id)" $adm }
} catch {
  Report $false "Dodawanie wydarzenia: administrator" "- $($_.Exception.Message)"
}

Write-Host "`n== Chatbot i moderacja ==" -ForegroundColor Cyan
if ($WithChat) {
  try {
    $report = Invoke-Api POST '/chat/report' $res @{ message = 'Bardzo głośna muzyka z imprezy, nie da się spać'; lat = 51.0850; lng = 17.0200 }
    Report ($report.status -eq 'incident') "Zgłoszenie hałasu -> incident (otrzymano: $($report.status))"
    if ($report.status -eq 'incident') {
      $review = Invoke-Api PATCH "/chat/reports/$($report.id)/review" $ana @{ decision = 'approved' }
      Report ($review.reviewStatus -eq 'approved') "Analityk zatwierdza zgłoszenie"
      $reportAlerts = @(Invoke-Api GET '/alerts?source=report&hours=6' $res)
      Report ($reportAlerts.Count -ge 1) "Alert ze zgłoszenia widoczny dla wszystkich"
    }
  } catch {
    Report $false "Chatbot i moderacja" "- $($_.Exception.Message)"
  }
} else {
  Write-Host "  (pominięto tworzenie zgłoszenia: użyj -WithChat)" -ForegroundColor DarkGray
}
Expect-Code "Kolejka moderacji: mieszkaniec" 403 { Invoke-Api GET '/chat/reports' $res }
Expect-Code "Kolejka moderacji: analityk" 200 { Invoke-Api GET '/chat/reports' $ana }
Expect-Code "Moje zgłoszenia" 200 { Invoke-Api GET '/chat/reports/mine' $res }

Write-Host "`n== Trasy piesze ==" -ForegroundColor Cyan
$from = @{ lat = 51.1100; lng = 17.0322 }   # Rynek
$to = @{ lat = 51.1068; lng = 17.0770 }     # Hala Stulecia
try {
  $walk = Invoke-Api POST '/routes/walk' $res @{ from = $from; to = $to }
  Report ($walk.distanceM -gt 3000) "Najkrótsza trasa Rynek -> Hala Stulecia ($($walk.distanceM) m, $($walk.durationMin) min)"
  $quiet = Invoke-Api POST '/routes/quiet' $res @{ from = $from; to = $to; sensitivity = 'high'; maxDetour = $null }
  Report ($quiet.quiet.distanceM -ge $quiet.direct.distanceM - 1) "Cicha trasa: $($quiet.quiet.distanceM) m (śr. $($quiet.quiet.avgDb) dB) vs najkrótsza: $($quiet.direct.distanceM) m (śr. $($quiet.direct.avgDb) dB)"
} catch {
  Report $false "Trasy" "- czy wykonano import dróg? docker compose exec backend npm run import:osm"
}
Expect-Code "Trasa: punkt daleko od dróg (Warszawa)" 400 { Invoke-Api POST '/routes/walk' $res @{ from = @{ lat = 52.23; lng = 21.01 }; to = $to } }

Write-Host "`n== Analityka i administracja ==" -ForegroundColor Cyan
Expect-Code "Statystyki: mieszkaniec" 403 { Invoke-Api GET '/stats/kpi?hours=24' $res }
try {
  $kpi = Invoke-Api GET '/stats/kpi?hours=24' $ana
  Report ($null -ne $kpi.sensorsTotal) "KPI: czujniki online $($kpi.sensorsOnline)/$($kpi.sensorsTotal), anomalie $($kpi.anomalies)"
} catch {
  Report $false "KPI (analityk)" "- $($_.Exception.Message)"
}
try {
  $csv = Invoke-WebRequest -Uri "$Api/stats/export?hours=24" -Headers $ana -UseBasicParsing
  Report ($csv.Content -like '*Czujnik*') "Eksport CSV"
} catch {
  Report $false "Eksport CSV" "- $($_.Exception.Message)"
}
Expect-Code "Użytkownicy: analityk" 403 { Invoke-Api GET '/users' $ana }
Expect-Code "Użytkownicy: administrator" 200 { Invoke-Api GET '/users' $adm }
Expect-Code "Status czujnika: analityk" 403 { Invoke-Api PATCH '/sensors/1/status' $ana @{ status = 'active' } }
Expect-Code "Status czujnika: administrator" 200 { Invoke-Api PATCH '/sensors/1/status' $adm @{ status = 'active' } }
$myId = (Invoke-Api GET '/auth/me' $adm).id
Expect-Code "Administrator nie zmieni własnej roli" 400 { Invoke-Api PATCH "/users/$myId/role" $adm @{ role = 'resident' } }

Write-Host ""
$color = if ($script:bad -eq 0) { 'Green' } else { 'Red' }
Write-Host "Wynik: $($script:ok) OK, $($script:bad) błędów" -ForegroundColor $color
if ($script:bad -gt 0) { exit 1 }
