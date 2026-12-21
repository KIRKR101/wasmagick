!macro WEBVIEW_CONTEXT_MENU EXT
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\WASMagick" "MUIVerb" "Edit with WASMagick"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\WASMagick" "Icon" "$INSTDIR\wasmagick.exe"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\WASMagick\command" "" '"$INSTDIR\wasmagick.exe" "%1"'
!macroend

!macro WEBVIEW_REMOVE_CONTEXT_MENU EXT
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\WASMagick"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro WEBVIEW_CONTEXT_MENU png
  !insertmacro WEBVIEW_CONTEXT_MENU jpg
  !insertmacro WEBVIEW_CONTEXT_MENU jpeg
  !insertmacro WEBVIEW_CONTEXT_MENU gif
  !insertmacro WEBVIEW_CONTEXT_MENU webp
  !insertmacro WEBVIEW_CONTEXT_MENU bmp
  !insertmacro WEBVIEW_CONTEXT_MENU tif
  !insertmacro WEBVIEW_CONTEXT_MENU tiff
  !insertmacro WEBVIEW_CONTEXT_MENU avif
  !insertmacro WEBVIEW_CONTEXT_MENU svg
  !insertmacro WEBVIEW_CONTEXT_MENU ico
  !insertmacro WEBVIEW_CONTEXT_MENU heic
  !insertmacro WEBVIEW_CONTEXT_MENU heif
  !insertmacro WEBVIEW_CONTEXT_MENU 3fr
  !insertmacro WEBVIEW_CONTEXT_MENU arw
  !insertmacro WEBVIEW_CONTEXT_MENU cr2
  !insertmacro WEBVIEW_CONTEXT_MENU cr3
  !insertmacro WEBVIEW_CONTEXT_MENU crw
  !insertmacro WEBVIEW_CONTEXT_MENU dcr
  !insertmacro WEBVIEW_CONTEXT_MENU dng
  !insertmacro WEBVIEW_CONTEXT_MENU erf
  !insertmacro WEBVIEW_CONTEXT_MENU fff
  !insertmacro WEBVIEW_CONTEXT_MENU iiq
  !insertmacro WEBVIEW_CONTEXT_MENU k25
  !insertmacro WEBVIEW_CONTEXT_MENU kdc
  !insertmacro WEBVIEW_CONTEXT_MENU mef
  !insertmacro WEBVIEW_CONTEXT_MENU mos
  !insertmacro WEBVIEW_CONTEXT_MENU mrw
  !insertmacro WEBVIEW_CONTEXT_MENU nef
  !insertmacro WEBVIEW_CONTEXT_MENU nrw
  !insertmacro WEBVIEW_CONTEXT_MENU orf
  !insertmacro WEBVIEW_CONTEXT_MENU pef
  !insertmacro WEBVIEW_CONTEXT_MENU raf
  !insertmacro WEBVIEW_CONTEXT_MENU raw
  !insertmacro WEBVIEW_CONTEXT_MENU rmf
  !insertmacro WEBVIEW_CONTEXT_MENU rw2
  !insertmacro WEBVIEW_CONTEXT_MENU rwl
  !insertmacro WEBVIEW_CONTEXT_MENU sr2
  !insertmacro WEBVIEW_CONTEXT_MENU srf
  !insertmacro WEBVIEW_CONTEXT_MENU srw
  !insertmacro WEBVIEW_CONTEXT_MENU x3f
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU png
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU jpg
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU jpeg
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU gif
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU webp
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU bmp
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU tif
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU tiff
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU avif
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU svg
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU ico
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU heic
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU heif
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU 3fr
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU arw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU cr2
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU cr3
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU crw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU dcr
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU dng
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU erf
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU fff
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU iiq
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU k25
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU kdc
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU mef
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU mos
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU mrw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU nef
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU nrw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU orf
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU pef
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU raf
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU raw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU rmf
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU rw2
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU rwl
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU sr2
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU srf
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU srw
  !insertmacro WEBVIEW_REMOVE_CONTEXT_MENU x3f
!macroend
