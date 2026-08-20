Set WShell = CreateObject("WScript.Shell")
' Gets the directory where this script is running
strPath = WScript.ScriptFullName
Set objFSO = CreateObject("Scripting.FileSystemObject")
strFolder = objFSO.GetParentFolderName(strPath)

' Runs the batch file invisibly (0 = Hide window, False = Don't wait for completion)
WShell.Run chr(34) & strFolder & "\start-agent.bat" & chr(34), 0, False