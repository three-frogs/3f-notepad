; 3f-notepad Windows shell integration hooks
; Registers the app in the "Open with" list and adds a direct context-menu verb
; for the supported text/code file extensions. Written under HKCU (per-user install).

!define THREEF_PROGID "ThreeF.Notepad"
!define THREEF_EXE "3f-notepad.exe"

; --- Register a single extension: OpenWithProgids + direct verb ---
!macro THREEF_REGISTER_EXT EXT
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${THREEF_PROGID}" ""
  WriteRegStr HKCU "Software\Classes\.${EXT}\shell\threef-notepad" "" "Open with 3f-notepad"
  WriteRegStr HKCU "Software\Classes\.${EXT}\shell\threef-notepad" "Icon" '"$INSTDIR\${THREEF_EXE}",0'
  WriteRegStr HKCU "Software\Classes\.${EXT}\shell\threef-notepad\command" "" '"$INSTDIR\${THREEF_EXE}" "%1"'
!macroend

; --- Remove our entries for a single extension (leaves other handlers intact) ---
!macro THREEF_UNREGISTER_EXT EXT
  DeleteRegKey HKCU "Software\Classes\.${EXT}\shell\threef-notepad"
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${THREEF_PROGID}"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; ProgID definition
  WriteRegStr HKCU "Software\Classes\${THREEF_PROGID}" "" "3f-notepad text file"
  WriteRegStr HKCU "Software\Classes\${THREEF_PROGID}\DefaultIcon" "" '"$INSTDIR\${THREEF_EXE}",0'
  WriteRegStr HKCU "Software\Classes\${THREEF_PROGID}\shell\open\command" "" '"$INSTDIR\${THREEF_EXE}" "%1"'

  ; App-level registration so it shows up in the Open with list
  WriteRegStr HKCU "Software\Classes\Applications\${THREEF_EXE}\shell\open\command" "" '"$INSTDIR\${THREEF_EXE}" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\${THREEF_EXE}\OpenWithProgids" "${THREEF_PROGID}" ""

  ; Supported extensions
  !insertmacro THREEF_REGISTER_EXT "txt"
  !insertmacro THREEF_REGISTER_EXT "md"
  !insertmacro THREEF_REGISTER_EXT "markdown"
  !insertmacro THREEF_REGISTER_EXT "mdown"
  !insertmacro THREEF_REGISTER_EXT "mkd"
  !insertmacro THREEF_REGISTER_EXT "mkdn"
  !insertmacro THREEF_REGISTER_EXT "mdwn"
  !insertmacro THREEF_REGISTER_EXT "rmd"
  !insertmacro THREEF_REGISTER_EXT "csv"
  !insertmacro THREEF_REGISTER_EXT "json"
  !insertmacro THREEF_REGISTER_EXT "jsonc"
  !insertmacro THREEF_REGISTER_EXT "log"
  !insertmacro THREEF_REGISTER_EXT "xml"
  !insertmacro THREEF_REGISTER_EXT "yaml"
  !insertmacro THREEF_REGISTER_EXT "yml"
  !insertmacro THREEF_REGISTER_EXT "html"
  !insertmacro THREEF_REGISTER_EXT "htm"
  !insertmacro THREEF_REGISTER_EXT "xhtml"
  !insertmacro THREEF_REGISTER_EXT "svg"
  !insertmacro THREEF_REGISTER_EXT "xsl"
  !insertmacro THREEF_REGISTER_EXT "rss"
  !insertmacro THREEF_REGISTER_EXT "atom"
  !insertmacro THREEF_REGISTER_EXT "plist"
  !insertmacro THREEF_REGISTER_EXT "js"
  !insertmacro THREEF_REGISTER_EXT "mjs"
  !insertmacro THREEF_REGISTER_EXT "cjs"
  !insertmacro THREEF_REGISTER_EXT "jsx"
  !insertmacro THREEF_REGISTER_EXT "esm"
  !insertmacro THREEF_REGISTER_EXT "ts"
  !insertmacro THREEF_REGISTER_EXT "tsx"
  !insertmacro THREEF_REGISTER_EXT "css"
  !insertmacro THREEF_REGISTER_EXT "sh"
  !insertmacro THREEF_REGISTER_EXT "bash"
  !insertmacro THREEF_REGISTER_EXT "zsh"
  !insertmacro THREEF_REGISTER_EXT "ini"
  !insertmacro THREEF_REGISTER_EXT "conf"
  !insertmacro THREEF_REGISTER_EXT "cfg"
  !insertmacro THREEF_REGISTER_EXT "py"
  !insertmacro THREEF_REGISTER_EXT "python"
  !insertmacro THREEF_REGISTER_EXT "rs"
  !insertmacro THREEF_REGISTER_EXT "sql"

  ; Notify the shell that file associations changed
  System::Call "shell32::SHChangeNotify(i,i,i,i) (0x08000000, 0x1000, 0, 0)"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro THREEF_UNREGISTER_EXT "txt"
  !insertmacro THREEF_UNREGISTER_EXT "md"
  !insertmacro THREEF_UNREGISTER_EXT "markdown"
  !insertmacro THREEF_UNREGISTER_EXT "mdown"
  !insertmacro THREEF_UNREGISTER_EXT "mkd"
  !insertmacro THREEF_UNREGISTER_EXT "mkdn"
  !insertmacro THREEF_UNREGISTER_EXT "mdwn"
  !insertmacro THREEF_UNREGISTER_EXT "rmd"
  !insertmacro THREEF_UNREGISTER_EXT "csv"
  !insertmacro THREEF_UNREGISTER_EXT "json"
  !insertmacro THREEF_UNREGISTER_EXT "jsonc"
  !insertmacro THREEF_UNREGISTER_EXT "log"
  !insertmacro THREEF_UNREGISTER_EXT "xml"
  !insertmacro THREEF_UNREGISTER_EXT "yaml"
  !insertmacro THREEF_UNREGISTER_EXT "yml"
  !insertmacro THREEF_UNREGISTER_EXT "html"
  !insertmacro THREEF_UNREGISTER_EXT "htm"
  !insertmacro THREEF_UNREGISTER_EXT "xhtml"
  !insertmacro THREEF_UNREGISTER_EXT "svg"
  !insertmacro THREEF_UNREGISTER_EXT "xsl"
  !insertmacro THREEF_UNREGISTER_EXT "rss"
  !insertmacro THREEF_UNREGISTER_EXT "atom"
  !insertmacro THREEF_UNREGISTER_EXT "plist"
  !insertmacro THREEF_UNREGISTER_EXT "js"
  !insertmacro THREEF_UNREGISTER_EXT "mjs"
  !insertmacro THREEF_UNREGISTER_EXT "cjs"
  !insertmacro THREEF_UNREGISTER_EXT "jsx"
  !insertmacro THREEF_UNREGISTER_EXT "esm"
  !insertmacro THREEF_UNREGISTER_EXT "ts"
  !insertmacro THREEF_UNREGISTER_EXT "tsx"
  !insertmacro THREEF_UNREGISTER_EXT "css"
  !insertmacro THREEF_UNREGISTER_EXT "sh"
  !insertmacro THREEF_UNREGISTER_EXT "bash"
  !insertmacro THREEF_UNREGISTER_EXT "zsh"
  !insertmacro THREEF_UNREGISTER_EXT "ini"
  !insertmacro THREEF_UNREGISTER_EXT "conf"
  !insertmacro THREEF_UNREGISTER_EXT "cfg"
  !insertmacro THREEF_UNREGISTER_EXT "py"
  !insertmacro THREEF_UNREGISTER_EXT "python"
  !insertmacro THREEF_UNREGISTER_EXT "rs"
  !insertmacro THREEF_UNREGISTER_EXT "sql"

  DeleteRegKey HKCU "Software\Classes\Applications\${THREEF_EXE}"
  DeleteRegKey HKCU "Software\Classes\${THREEF_PROGID}"

  System::Call "shell32::SHChangeNotify(i,i,i,i) (0x08000000, 0x1000, 0, 0)"
!macroend
