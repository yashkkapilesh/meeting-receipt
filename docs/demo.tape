# Record a terminal demo with vhs (https://github.com/charmbracelet/vhs):
#   vhs docs/demo.tape
Output docs/demo.gif
Set FontSize 15
Set Width 1200
Set Height 820
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Type "npx meeting-receipt demo"
Enter
Sleep 5s
Type "clear && npx meeting-receipt demo --meeting 1"
Enter
Sleep 4s
Type "npx meeting-receipt demo --card timecard.svg --badge -q"
Enter
Sleep 3s
