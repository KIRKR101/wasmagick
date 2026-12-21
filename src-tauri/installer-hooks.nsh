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
!macroend
