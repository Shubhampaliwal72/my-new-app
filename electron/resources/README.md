# Desktop brand assets

Place these individual Canva PNG exports in this directory:

- `icon.png`: 1024 x 1024 px, square application icon, symbol only.
- `tray-icon.png`: 32 x 32 px, simplified transparent tray symbol.
- `tray-icon@2x.png`: 64 x 64 px, identical high-density tray composition.

The complete export checklist, including dark/light frontend logos, is in
[`frontend/src/assets/brand/README.md`](../../frontend/src/assets/brand/README.md).

These source assets are now integrated. Do not place them in `dist-installer/`
or `resources/backend/`. `npm --prefix electron run build:icons` derives
`icon.ico`, `tray-icon.ico`, and the frontend favicon without overwriting PNGs.

The application icon uses its own loader. The tray loads `tray-icon.png` with
the supplied `@2x` representation, avoiding Windows ICO enlargement of small
artwork. Packaging uses `icon.ico` for the executable, installer/uninstaller
and shortcuts. Rebuild the desktop installer to apply those packaged icons;
changing source files does not change an already installed executable.
