$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $source
$envFile = Join-Path $source '.env'
$example = Join-Path $source '.env.example'
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Configure-Keys {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [Windows.Forms.Application]::EnableVisualStyles()
    $form = New-Object Windows.Forms.Form
    $form.Text = 'DACNTT – Cấu hình API key'
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $form.ClientSize = New-Object Drawing.Size(540,245)
    $form.Font = New-Object Drawing.Font('Segoe UI',10)
    $inputs = @{}
    $top = 12
    foreach ($field in @(
        @('OPENAI_API_KEY','OpenAI key – hỏi câu mới trên báo cáo'),
        @('GEMINI_API_KEY','Gemini key – tùy chọn, chỉ dùng khi OCR PDF mới')
    )) {
        $label = New-Object Windows.Forms.Label
        $label.Text = $field[1]
        $label.SetBounds(16,$top,500,26)
        $box = New-Object Windows.Forms.TextBox
        $box.Name = $field[0]
        $box.AccessibleName = $field[1]
        $box.UseSystemPasswordChar = $true
        $box.SetBounds(16,($top+27),506,28)
        $inputs[$field[0]] = $box
        $form.Controls.AddRange(@($label,$box))
        $top += 69
    }
    $note = New-Object Windows.Forms.Label
    $note.Text = 'Để trống để bỏ qua hoặc giữ key đã lưu. Bấm Lưu rồi mở CHAY_DEMO.bat để web nhận cấu hình.'
    $note.SetBounds(16,150,505,48)
    $ok = New-Object Windows.Forms.Button
    $ok.Text = 'Lưu'
    $ok.SetBounds(334,204,88,30)
    $ok.DialogResult = 'OK'
    $cancel = New-Object Windows.Forms.Button
    $cancel.Text = 'Hủy'
    $cancel.SetBounds(434,204,88,30)
    $cancel.DialogResult = 'Cancel'
    $form.Controls.AddRange(@($note,$ok,$cancel))
    $form.AcceptButton = $ok
    $form.CancelButton = $cancel
    try {
        if ($form.ShowDialog() -ne 'OK') { return }
        $original = if (Test-Path -LiteralPath $envFile) { [IO.File]::ReadAllText($envFile) } else { [IO.File]::ReadAllText($example) }
        $updated = $original
        foreach ($name in @('OPENAI_API_KEY','GEMINI_API_KEY')) {
            $value = $inputs[$name].Text.Trim()
            if (!$value) { continue }
            if ($value -notmatch '^[A-Za-z0-9._-]+$') { throw "Giá trị $name chứa ký tự không hợp lệ. Hãy dán lại key." }
            $pattern = "(?m)^[ \t]*(?:export[ \t]+)?$name[ \t]*=[^\r\n]*"
            if ($updated -match $pattern) {
                $updated = [regex]::Replace($updated,$pattern,"$name=$value")
            } else {
                $updated = $updated.TrimEnd([char[]]"`r`n") + "`r`n$name=$value`r`n"
            }
        }
        if ($updated -cne $original -or !(Test-Path -LiteralPath $envFile)) {
            $scratch = Join-Path $source ('.env.' + [guid]::NewGuid().ToString('N') + '.tmp')
            try {
                [IO.File]::WriteAllText($scratch,$updated,$utf8)
                if ([IO.File]::Exists($envFile)) { [IO.File]::Replace($scratch,$envFile,[System.Management.Automation.Language.NullString]::Value) }
                else { [IO.File]::Move($scratch,$envFile) }
            } finally { if ([IO.File]::Exists($scratch)) { [IO.File]::Delete($scratch) } }
        }
        [void][Windows.Forms.MessageBox]::Show('Đã lưu tại .env. Bấm đúp CHAY_DEMO.bat để mở web.','DACNTT')
    } finally { $form.Dispose() }
}

try { Configure-Keys } catch { Write-Error $_; exit 1 }
