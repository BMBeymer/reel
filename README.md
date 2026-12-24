# Reel

A plain text log of the movies and TV you have watched and want to watch.
Built with Expo (React Native). Lists are stored on the phone, with a copy in your own iCloud.

## Put it on your iPhone with TestFlight (no Mac needed)

You need Node.js 22 or later on a Windows, Mac or Linux computer, a free account
at expo.dev, and your Apple Developer account.

    npm install
    npx eas-cli@latest login
    npx eas-cli@latest build --platform ios --profile production --auto-submit

Say yes when it offers to create the project and the Apple certificates. You sign
in to Apple yourself. When the build is done, open the TestFlight app.

## First run

1. More > Import from Notes: paste the whole note.
2. More > TMDB key: paste a key from themoviedb.org (Settings > API).
3. More > Match automatically, then tap shortened names to match them by hand.

## Updating the app

Export first (More > Export as text) and keep the text somewhere safe. Then build
again the same way as before, into the same app, so the lists on the phone stay.

## Alerts

Turn them on under More. They are made on the phone, with no server and no push
key. Yellow titles get one at 9 in the morning on release day. The check for new
streaming services runs when the app opens, and otherwise when iOS allows it.

## iCloud backup

Lists and the profile are copied to iCloud a few seconds after each change, with a few
older copies kept. Restore from the profile, or from the first screen of an empty app.
The TMDB key is not included. `modules/cloud-store` is the small native part, and
`plugins/with-icloud.js` asks Apple for the permission when the app is built, so the
first build with it needs you to be signed in to Apple.

## Widgets

Tonight's pick and Next episodes are in `src/home.ios.tsx`, made with `expo-widgets`. The app
hands iOS two weeks at a time (`planHome` in `src/insights.ts`), so they change each day while it
is closed. After two weeks without opening the app they stop changing until it is opened.

"Left Netflix" is noticed when the app checks TMDB, once a day at most. TMDB does not say in
advance what is about to leave.

## Development

    npm run web        # open it in a browser
    npm test           # note format tests
    npm run typecheck

The export includes custom lists, rewatches and notes. It does not keep a hand-made order
of the watched list, or which TMDB title something was matched to.

`NOTES_FILE=path/to/note.txt npm test` also checks that a real note survives an
import and export. Keep that file out of the repository.
