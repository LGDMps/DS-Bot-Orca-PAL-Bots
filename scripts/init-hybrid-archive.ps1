<#
.SYNOPSIS
    初始化 DS-Bot + Orca 跨 Harness 协作项目的弹性 .pal/ 共享工作区。

.DESCRIPTION
    在 <ProjectPath>\.pal\ 创建 DS-Bot (L2) 与 Orca (L1 / L1b / L0 Workers) 共享的 PAL v0.3.0 档案结构：
    - Mode A（默认）：向主仓 .git/info/exclude 写入 /.pal/，并在 .pal/ 内部初始化独立 Git 仓库。
    - Mode B（历史保护）：检测到主仓已跟踪 .pal/ 文件时跳过嵌套 git init，仅排除未跟踪子目录。

.EXAMPLE
    pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "C:\path\to\project" -ProjectName "demo" -DsL2Bot "demo-L2" -OrcaL1Bots @("demo-Orca-L1-001", "demo-Orca-L1-002")
.EXAMPLE
    pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "C:\path\to\project" -ProjectName "demo" -DsL2Bot "demo-L2" -OrcaL1Bots @("demo-Orca-L1-001") -DsL1Bots @("demo-DS-L1-001") -DsL0Bots @("demo-DS-L0-001")
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ProjectPath,

    [string]$ProjectName = "",

    [string]$ArchId = "",

    [ValidateSet("mandatory", "risk_gated", "none")]
    [string]$ReviewPolicy = "risk_gated",

    [string]$Upstream = "Human",

    [string]$DsL2Bot = "",

    [Alias("OrcaL1Bot")]
    [string[]]$OrcaL1Bots = @(),

    [string[]]$DsL1Bots = @(),

    [string]$DsL1bBot = "",

    [string[]]$DsL0Bots = @(),

    [switch]$NoInitialCommit
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Write-Utf8File {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][AllowEmptyString()][string]$Content
    )
    $parent = Split-Path -Path $Path -Parent
    if (-not [string]::IsNullOrWhiteSpace($parent) -and -not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
}

function Ensure-ExcludeLines {
    param(
        [Parameter(Mandatory = $true)][string]$ExcludePath,
        [Parameter(Mandatory = $true)][string[]]$Lines
    )
    $existing = @()
    if (Test-Path -LiteralPath $ExcludePath) {
        $raw = [System.IO.File]::ReadAllText($ExcludePath, $Utf8NoBom)
        $existing = $raw -split "`r?`n"
    }
    $toAdd = @()
    foreach ($line in $Lines) {
        if ($existing -notcontains $line) {
            $toAdd += $line
        }
    }
    if ($toAdd.Count -gt 0) {
        $parent = Split-Path -Path $ExcludePath -Parent
        if (-not (Test-Path -LiteralPath $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }
        $prefix = ""
        if ((Test-Path -LiteralPath $ExcludePath) -and ((Get-Item -LiteralPath $ExcludePath).Length -gt 0)) {
            $tail = [System.IO.File]::ReadAllText($ExcludePath, $Utf8NoBom)
            if (-not $tail.EndsWith("`n")) {
                $prefix = "`n"
            }
        }
        [System.IO.File]::AppendAllText($ExcludePath, $prefix + ($toAdd -join "`n") + "`n", $Utf8NoBom)
    }
}

$ResolvedProject = (Resolve-Path -LiteralPath $ProjectPath).Path
if ([string]::IsNullOrWhiteSpace($ProjectName)) {
    $ProjectName = Split-Path -Path $ResolvedProject -Leaf
}
if ([string]::IsNullOrWhiteSpace($ArchId)) {
    $ArchId = ($ProjectName.ToLowerInvariant() -replace '[^a-z0-9_-]+', '-').Trim('-')
    if ([string]::IsNullOrWhiteSpace($ArchId)) { $ArchId = "project" }
}
if ([string]::IsNullOrWhiteSpace($DsL2Bot)) { $DsL2Bot = "$ProjectName-L2" }
$OrcaL1List = @($OrcaL1Bots | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
if ($OrcaL1List.Count -eq 0) { $OrcaL1List = @("$ProjectName-Orca-L1-001") }
$DsL1List = @($DsL1Bots | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
$DsL0List = @($DsL0Bots | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
$OrcaL1Display = $OrcaL1List -join ", "
$DsLaneParts = @()
if ($DsL1List.Count -gt 0) { $DsLaneParts += "L1: $($DsL1List -join ', ')" }
if (-not [string]::IsNullOrWhiteSpace($DsL1bBot)) { $DsLaneParts += "L1b: $DsL1bBot" }
if ($DsL0List.Count -gt 0) { $DsLaneParts += "L0: $($DsL0List -join ', ')" }
$DsLaneDisplay = if ($DsLaneParts.Count -gt 0) { $DsLaneParts -join " | " } else { "none" }

$RepoRoot = Split-Path -Path $PSScriptRoot -Parent
$PalRoot = Join-Path $ResolvedProject ".pal"
$Today = (Get-Date).ToString("yyyy-MM-dd")

# 检测 Mode A vs Mode B
$IsGitRepo = Test-Path -LiteralPath (Join-Path $ResolvedProject ".git")
$HasTrackedPal = $false
if ($IsGitRepo) {
    $tracked = & git -C $ResolvedProject ls-files ".pal" 2>$null
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace(($tracked -join ""))) {
        $HasTrackedPal = $true
    }
}

# 创建标准目录树
$dirs = @(
    $PalRoot,
    (Join-Path $PalRoot "templates"),
    (Join-Path $PalRoot "L2"),
    (Join-Path $PalRoot "L2\tasks"),
    (Join-Path $PalRoot "L2\probes"),
    (Join-Path $PalRoot "L1"),
    (Join-Path $PalRoot "L1\tasks"),
    (Join-Path $PalRoot "L1b"),
    (Join-Path $PalRoot "L1b\rounds"),
    (Join-Path $PalRoot "L0"),
    (Join-Path $PalRoot "L0\tasks"),
    (Join-Path $PalRoot "L0\probes")
)
foreach ($d in $dirs) {
    if (-not (Test-Path -LiteralPath $d)) {
        New-Item -ItemType Directory -Path $d -Force | Out-Null
    }
}

# .gitignore
$gitignorePath = Join-Path $PalRoot ".gitignore"
if (-not (Test-Path -LiteralPath $gitignorePath)) {
    Write-Utf8File -Path $gitignorePath -Content @"
AGENT-LAYERS.local.md
MODEL-SCHEDULE.local.md
*.local.md
*.token
.DS_Store
Thumbs.db
"@
}

# topology.md
$topologyPath = Join-Path $PalRoot "topology.md"
if (-not (Test-Path -LiteralPath $topologyPath)) {
    $activeLayers = if ($ReviewPolicy -eq "none") { "L0, L1, L2" } else { "L0, L1, L1b, L2" }
    $topologyContent = @'
# PAL Topology (`__ARCH_ID__`)

- **Arch-ID**: `__ARCH_ID__`
- **Project-Name**: `__PROJECT_NAME__`
- **Harness-Split**: DS-Bot (L2: `__DS_L2_BOT__`; Optional DS-Bot Lane: `__DS_LANE__`) + Orca (L1 Pool: `__ORCA_L1_BOTS__` / Worktree Workers)
- **L_top**: `L2` (`__DS_L2_BOT__`)
- **Active-Layers**: `__ACTIVE_LAYERS__`
- **L0-Mode**: `MUTATING_AND_PROBE`
- **Review-Policy**: `__REVIEW_POLICY__`
- **Upstream**: `__UPSTREAM__`
- **Created-At**: `__TODAY__`
'@
    $topologyContent = $topologyContent.Replace("__ARCH_ID__", $ArchId).Replace("__PROJECT_NAME__", $ProjectName).Replace("__DS_L2_BOT__", $DsL2Bot).Replace("__DS_LANE__", $DsLaneDisplay).Replace("__ORCA_L1_BOTS__", $OrcaL1Display).Replace("__ACTIVE_LAYERS__", $activeLayers).Replace("__REVIEW_POLICY__", $ReviewPolicy).Replace("__UPSTREAM__", $Upstream).Replace("__TODAY__", $Today)
    Write-Utf8File -Path $topologyPath -Content $topologyContent
}

# AGENT-LAYERS.md
$agentLayersDst = Join-Path $PalRoot "AGENT-LAYERS.md"
$agentLayersSrc = Join-Path $RepoRoot "templates\ds-bot\AGENT-LAYERS.md"
if (-not (Test-Path -LiteralPath $agentLayersDst) -and (Test-Path -LiteralPath $agentLayersSrc)) {
    $content = [System.IO.File]::ReadAllText($agentLayersSrc, $Utf8NoBom)
    Write-Utf8File -Path $agentLayersDst -Content $content
}

# 复制主仓标准交接模板（若当前位于 personal-agent-layers 子模块内）
$frameworkTemplates = Join-Path (Split-Path -Path (Split-Path -Path $RepoRoot -Parent) -Parent) "framework\templates"
if (Test-Path -LiteralPath $frameworkTemplates) {
    $handoffsDir = Join-Path $frameworkTemplates "handoffs"
    if (Test-Path -LiteralPath $handoffsDir) {
        Get-ChildItem -LiteralPath $handoffsDir -File | ForEach-Object {
            $dst = Join-Path (Join-Path $PalRoot "templates") $_.Name
            if (-not (Test-Path -LiteralPath $dst)) {
                Copy-Item -LiteralPath $_.FullName -Destination $dst
            }
        }
    }
    $guideFile = Join-Path $frameworkTemplates "guides\gpt-defense-review.md"
    if (Test-Path -LiteralPath $guideFile) {
        $dst = Join-Path (Join-Path $PalRoot "templates") "gpt-defense-review.md"
        if (-not (Test-Path -LiteralPath $dst)) {
            Copy-Item -LiteralPath $guideFile -Destination $dst
        }
    }
}

# 复制 Orca 侧契约前导模板至 .pal/templates/
foreach ($orcaTpl in @("worker-spec-preamble.md", "blind-review-preamble.md")) {
    $src = Join-Path (Join-Path $RepoRoot "templates\orca") $orcaTpl
    $dst = Join-Path (Join-Path $PalRoot "templates") $orcaTpl
    if ((Test-Path -LiteralPath $src) -and -not (Test-Path -LiteralPath $dst)) {
        Copy-Item -LiteralPath $src -Destination $dst
    }
}

# 初始化基础账本文件
$seedFiles = @{
    (Join-Path $PalRoot "L2\charter.md") = "# $ProjectName Charter`n`n- 版本：v0.1（$Today）`n- 架构：DS-Bot (L2) + Orca (L1/Workers)`n"
    (Join-Path $PalRoot "L2\charter-changelog.md") = "# Charter Changelog`n`n- $Today`: 初始化 $ProjectName 跨 Harness 架构。`n"
    (Join-Path $PalRoot "L2\roadmap.md") = "# $ProjectName Roadmap`n`n| Task-ID | 标题 | 状态 | 备注 |`n|---|---|---|---|`n"
    (Join-Path $PalRoot "L2\direct-log.md") = "# L2 Direct Log`n`n| 日期 | 摘要 | 是否发 sync-notice |`n|---|---|---|`n"
    (Join-Path $PalRoot "L1\direct-log.md") = "# L1 Direct Log`n`n| 日期 | 来源 Bot | 摘要 | 已通知 DS-Bot L2 (`sync-notice`) |`n|---|---|---|---|`n"
    (Join-Path $PalRoot "L1b\review-log.md") = "# L1b Review Log`n`n| 日期 | 来源通道/审校方 | Task-ID | 轮次 | 结论 | 落盘路径 |`n|---|---|---|---|---|---|`n"
}
foreach ($l1Name in ($OrcaL1List + $DsL1List)) {
    $safeName = $l1Name -replace '[\\/:*?"<>|]+', '-'
    $seedFiles[(Join-Path $PalRoot "L1\_dispatch-$safeName.md")] = "# Dispatch Index ($l1Name)`n`n| Task-ID | 状态 | 分支/Worktree | 备注 |`n|---|---|---|---|`n"
}
foreach ($kv in $seedFiles.GetEnumerator()) {
    if (-not (Test-Path -LiteralPath $kv.Key)) {
        Write-Utf8File -Path $kv.Key -Content $kv.Value
    }
}

# 配置隔离与独立 Git 初始化
if ($IsGitRepo) {
    $excludeFile = Join-Path $ResolvedProject ".git\info\exclude"
    if ($HasTrackedPal) {
        Ensure-ExcludeLines -ExcludePath $excludeFile -Lines @("/.pal/L0/", "/.pal/L1/", "/.pal/L1b/", "/.pal/L2/", "/.pal/*.local.md", "/.pal/*.token")
        Write-Output "Mode B: 检测到主仓已跟踪 .pal/，跳过嵌套 git init，已排除过程目录。"
    } else {
        Ensure-ExcludeLines -ExcludePath $excludeFile -Lines @("/.pal/")
        if (-not (Test-Path -LiteralPath (Join-Path $PalRoot ".git"))) {
            & git -C $PalRoot init | Out-Null
            if (-not $NoInitialCommit) {
                & git -C $PalRoot add -A | Out-Null
                & git -C $PalRoot commit -m "chore(pal): init hybrid DS-Bot+Orca archive ($ArchId)" | Out-Null
            }
        }
        Write-Output "Mode A: 已将 /.pal/ 写入 .git/info/exclude 并初始化独立档案仓。"
    }
} else {
    Write-Output "Notice: $ResolvedProject 非 Git 仓库，已创建 .pal/ 目录结构。"
}

Write-Output "Done: $PalRoot (DS-Bot L2: $DsL2Bot | Orca L1s: $OrcaL1Display | DS-Bot Lane: $DsLaneDisplay | ReviewPolicy: $ReviewPolicy)"
