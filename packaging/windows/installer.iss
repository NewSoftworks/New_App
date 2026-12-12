#define Root "..\.."

[Setup]
AppId={{6B0C1B7C-6C0F-4B52-9C2E-7C1D3B9E5A41}
AppName=New
AppVersion={#Version}
AppPublisher=NewSoftworks
AppPublisherURL=https://github.com/NewSoftworks/New_App
DefaultDirName={localappdata}\Programs\New
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile={#Root}\LICENSE
SetupIconFile={#Root}\dist\new.ico
UninstallDisplayIcon={app}\New.exe
UninstallDisplayName=New
OutputDir={#Root}\release
OutputBaseFilename=New-{#Version}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "pt"; MessagesFile: "compiler:Languages\Portuguese.isl"

[CustomMessages]
en.Startup=Start New with Windows
fr.Startup=Lancer New au démarrage de Windows
de.Startup=New mit Windows starten
es.Startup=Iniciar New con Windows
it.Startup=Avvia New con Windows
pt.Startup=Iniciar o New com o Windows

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked
Name: "startup"; Description: "{cm:Startup}"; Flags: unchecked

[Files]
Source: "{#Root}\dist\hey-new\hey-new-win_x64.exe"; DestDir: "{app}"; DestName: "New.exe"; Flags: ignoreversion
Source: "{#Root}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\New"; Filename: "{app}\New.exe"
Name: "{userdesktop}\New"; Filename: "{app}\New.exe"; Tasks: desktopicon
Name: "{userstartup}\New"; Filename: "{app}\New.exe"; Tasks: startup

[Run]
Filename: "{app}\New.exe"; Description: "{cm:LaunchProgram,New}"; Flags: nowait postinstall skipifsilent
