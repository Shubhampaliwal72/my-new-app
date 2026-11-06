# Installer and floating UI changes

## Application UI

- The profile avatar requests an above-anchor tooltip. Other navigation tooltips keep their existing placement.
- `FloatingLayer.tsx` renders popovers into `document.body`, escaping message scrolling and animated ancestors. It measures the anchor and conversation bounds, flips when needed, constrains size, and closes on outside interaction, Escape or outside scrolling.
- `MessageActions.tsx` owns the shared Reply / Copy text / Delete for me menu. Right-click and its labelled button open the same menu. Arrow keys, Home/End and Escape work without changing chat history or network protocols.
- `ComposerInput.tsx` reuses the layer for file/folder choices and emoji selection in direct and group chats.
- `Dialog.tsx` uses a body portal too, so image previews and other dialogs cannot be clipped by their source message. Its existing focus trap and focus restoration are retained.

## Windows setup

The existing electron-builder NSIS assisted installer remains responsible for application files, registration, app-running checks, installation scope, upgrades and uninstall. Custom include hooks extend those templates instead of replacing them. See the [electron-builder NSIS documentation](https://www.electron.build/docs/nsis/); compile tests use the actual installed 25.1.8 templates.

Interactive fresh setup runs in this order:

1. Welcome.
2. Agreement, with explicit accept/decline radio buttons. Next requires acceptance; Cancel remains available.
3. Existing framework installation-scope choice, when applicable.
4. Destination directory.
5. Start Menu folder: a single valid Windows folder name.
6. Additional tasks: independently choose desktop and Start Menu shortcuts.
7. Ready to install: review the normalized destination and shortcut choices.
8. Installation progress and the existing finish/launch page.

Icons, application ID, signing configuration, public version and build-number pipeline are unchanged. Network consent, Windows startup and notifications remain application onboarding/settings choices; setup does not grant them. Framework update mode skips the new decision pages and preserves recorded shortcut choices. A normal manual reinstall remains interactive. Silent deployment remains the framework's existing explicit command-line behavior.

`electron/package.json` points at `resources/license.txt` and explicitly disables automatic app-data deletion. `scripts/installer.nsh` includes the install/uninstall hooks. `install-pages.nsh` contains the new wizard pages and records shortcut choices in the existing installation registry key. The cleanup script is installed alongside resources and copied to the uninstaller's temporary directory before application files are removed.

## Uninstall and data ownership

The standard uninstaller removes installed application files, registered shortcuts and installation registry entries. Additional cleanup:

- Removes only startup entries targeting this installation's exact executable.
- Removes caches and launch logs in the executing account's known Lymora data folders.
- Removes `%LOCALAPPDATA%\lymoralan-desktop-updater`, including `installer.exe` and pending update files, during a real uninstall whether history is kept or deleted. The installed electron-builder 25.1.8 templates copy the installer there even though Lymora does not implement automatic updates. This cache was previously missed because cleanup covered only Roaming data folders. Only this exact package-owned Local folder is targeted; other updater folders and downloaded installers elsewhere are kept. Upgrades skip the cleanup, and linked cache roots are rejected.
- Keeps chats, managed attachments and preferences by default. An unchecked checkbox and a second confirmation allow their permanent removal.
- Names the Windows account being cleaned. It does not enumerate other user profiles. For an all-user uninstall run under another administrator account, the original user's data remains and must be managed from that user's session.
- Removes only known Lymora firewall rules whose executable filter matches this installation's backend. Legacy rules with no matching executable filter are retained because ownership cannot be established safely.
- Requests administrator permission only if firewall removal needs it. That elevated helper performs firewall cleanup only. Denied access, locked files or a missing helper produce an honest incomplete-cleanup notice, rather than claiming all data was deleted.
- Keeps files saved outside managed application-data folders, including downloaded copies. Does not follow directory junctions or symbolic links into other locations.
- Skips personal-data/startup/firewall cleanup during framework upgrades.

PowerShell helpers target Windows only. No unrelated processes are terminated, and no other installation is intentionally cleaned. Uninstall is not secure disk erasure and cannot remove copies or backups on other devices.

## Agreement draft

`electron/resources/license.txt` includes software-use terms, local-data/privacy explanations, permissions, security limitations, third-party licences, uninstall choices, warranty/liability limitations and mandatory-rights exceptions. It does not claim encryption or authenticated pairing.

This is a general legal draft. Confirm publisher identity/contact, distribution rights, licensing policy and applicable jurisdictions with qualified counsel before public distribution. No legal-compliance guarantee is made. Contact details were deliberately not invented.

## Verification

- `npm run test:frontend`: frontend regression tests.
- `node frontend/node_modules/typescript/bin/tsc --project frontend/tsconfig.json --noEmit`: application type check.
- `npm run test:installer`: configuration checks, isolated cleanup tests and installer/uninstaller NSIS compilation against cached local framework templates. Compile-only fixtures contain dummy payloads, are never executed, and are removed afterward. This does not build Lymora or consume a build number. Compilation skips with an explicit reason if NSIS is not locally cached.
- `npm run test:electron-renderer` with `LYMORA_RENDERER_URL` pointing to a source Vite server: actual renderer/preload tests, including above-avatar tooltips, incoming-message menu bounds/hit testing, keyboard actions, both themes, smaller-window zoom, and image-dialog portals. Uses isolated fixture services and user data.

No production application or installer was built for this change. Compilation and isolated tests do not prove real Windows setup/UAC behavior. Before distributing, exercise a fresh install, upgrade, shortcut opt-outs, cancellation/declined agreement, uninstall with data kept/deleted, locked files, and per-user/all-user modes in disposable Windows VMs, including paths with spaces and a different administrator account. Confirm downloaded copies remain.

Verified locally: application and frontend-test TypeScript checks passed; all 56 frontend tests, 212 isolated Electron renderer checks, and 3 installer/cleanup tests passed. Both installer and uninstaller template compilations completed with warnings treated as errors. Windows setup/uninstall was not executed, and the temporary source UI server was stopped afterward.
