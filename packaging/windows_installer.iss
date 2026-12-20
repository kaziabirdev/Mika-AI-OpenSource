; Mika AI Windows Installer (Inno Setup 6)
; Packages PyInstaller `--onedir` output (`dist\MikaAI`) into `dist\Mika-AI-Setup.exe`.
; User chats, settings, and downloaded models stored in `%LOCALAPPDATA%\MikaAI`
; are strictly preserved across upgrades and uninstalls.

#define MyAppName "Mika AI"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Mika AI Open Source"
#define MyAppURL "https://github.com/kaziabir/Mika-AI-OpenSource"
#define MyAppExeName "MikaAI.exe"

[Setup]
AppId={{8F9B3A42-6D1C-4E8B-9A2D-5C7E1F3B8D90}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\Programs\MikaAI
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=Mika-AI-Setup
SetupIconFile=..\frontend\public\favicon.ico
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\{#MyAppExeName}
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\dist\MikaAI\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

; NOTE: Do NOT add `[UninstallDelete]` for `{localappdata}\MikaAI` so user chats,
; vault keys, and downloaded GGUF models are preserved across upgrades and reinstalls.
