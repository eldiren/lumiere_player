; Inno Setup script of the Windows installer. The bundle scripts pass:
;   /DAppVersion=<version>   /DAppDir=<folder with the app>   /DIcon=<appIcon.ico>
;   /O<output folder>        /F<output name>

#define AppName "Lumiere Player"
#define AppExe "Lumiere Player.exe"

[Setup]
; Never change AppId: it is how a new version finds the installed one.
AppId={{3E0B7C1D-6A54-4F2B-9C8E-D17A52B4E960}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=Logiciel Lumiere
VersionInfoVersion={#AppVersion}
; For the current user only, without administrator rights: the app replaces its own files
; when it updates itself, which it could not do in Program Files.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\{#AppName}
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
SetupIconFile={#Icon}
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; What the app's own updates (src/updater.rs) leave beside the installed files.
Type: files; Name: "{app}\*.old"
Type: filesandordirs; Name: "{app}\.update"
