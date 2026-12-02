# RED MENACE BINGO Mobile Build Checkpoint

Saved on December 1, 2026, in `work/native-mobile/`.

## Decisions already confirmed

- Build the originally planned native mobile app as a separate Capacitor project. Do not use the recently tested Android app as its visual blueprint.
- Keep the existing public web game and live Supabase backend unchanged while building. No live migration or Edge Function has been applied.
- Use the approved red-and-black RED MENACE branding, the supplied loading screen and launcher icon, the supplied mobile screen references, and the agreed screen flows.
- A verified Bingo win earns 100 points. A fully completed non-winning game earns 10 points only when the player joined before the first mark, marked at least one square, stayed through the end, and the room had at least 3 active players. The first verified win of the daily cycle adds 25 bonus points.
- The daily card and marks persist across rooms and devices until 6:00 PM America/New_York. Phrase edits are shared by web and mobile and affect newly dealt cards/upcoming rounds.
- Usernames and avatars can each be changed once every 30 days. Special avatars remain unlocked through achievements.
- Keep the Admin Dashboard a separate project. Its supplied images are kept as references only.

## Files saved here

- `app/` — separate mobile app screens, styling, browser bootstrap, and artwork.
- `resources/app-icon.png` — supplied launcher icon source.
- `app/loading-screen.png` — supplied startup artwork.
- `design-reference/mobile/` — supplied mobile page designs.
- `design-reference/admin/` — supplied Admin Dashboard page designs, kept separate.
- `supabase/migrations/20261201150000_native_mobile_features.sql` — additive proposed backend migration; not applied live.
- `supabase/functions/bingo-mobile/index.ts` — proposed mobile-facing Edge Function; not deployed live.
- `package-lock.json` — pinned native build dependencies.

## Build status

- JavaScript syntax checks passed after the latest profile/avatar edits.
- `npm run build` passed after the latest edits.
- The app sources, dependency lockfile, migration draft, and this checkpoint are committed to GitHub branch `planned-mobile-experience` at commit `ad92f6e58f26b548809b181a13fdedc303a78559`.
- The two supplied artwork files and 19 design-reference images are copied into this local folder, but have not yet been uploaded to the GitHub branch.
- Android and iOS native project generation and the Android APK build are still pending.
- Final iOS compile/signing requires macOS and Xcode.
- A dependency audit still reports one high-severity transitive `tar` advisory; investigate before release.

## Resume here

1. Add the two supplied artwork files and 19 design references from the local folder to the GitHub branch.
2. Review the mobile designs in `design-reference/mobile/`, especially Lobby, Leaderboard, Chat, Profile, Avatar Customization, Account Settings, Notifications, Support, Achievements, and Report Player.
3. Crop the approved avatar art from `Red Menace Avatar Customization.png`, then finish the avatar picker, seven color themes, achievement progress, and 30-day avatar cooldown.
4. Finish the menu/game actions and connect round completion to the server-verified score rules.
5. Review and correct the proposed migration and Edge Functions against the live schema, RLS, and current function source. Keep database changes unexecuted unless explicitly requested.
6. Generate the Android and iOS platform projects, then build and check Android. iOS final signing/build requires macOS/Xcode.


