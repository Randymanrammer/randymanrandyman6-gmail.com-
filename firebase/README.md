# Firebase pieces (INSTANT ONLINE SUCCESS)

The site uses two Firebase parts. Both live in Google Cloud:

1. **Firestore** - the database (members, sites, enrollments, leads, the Oracle log).
   `firestore.rules` locks it so only the website server can use it; browsers get no direct access.
2. **Firebase Authentication (Google sign-in)** - how Randy signs in to the owner console at `/owner`.
   The site needs two plain settings for it: `FIREBASE_API_KEY` and `FIREBASE_PROJECT_ID`
   (the Firebase web API key is a public identifier, not a secret).

Apply the rules (Randy, in Cloud Shell; `firebase` is built into Cloud Shell):
```
cd ~/ios-app/firebase && firebase deploy --only firestore:rules --project studio-3817082963-bb722 #
```
If the database is in the data project (`FIRESTORE_PROJECT_ID`, see `~/.ios-data-project`), use that project name instead.
