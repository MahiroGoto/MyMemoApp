# Draws app-icon.png (1024 px), the source for `npm run icon` (tauri icon), in the same design as the other icons.
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'native'))
from make_icons import art, GREEN  # noqa: E402  (importing make_icons also refreshes the Android icons)
art(1024, k=.86, bg=GREEN, shape='square').save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app-icon.png'))
print('app-icon.png written')
