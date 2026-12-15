# Pocket Pixel app

The offline Expo / React Native version of the expense tracker. All data lives in SQLite on the device.

## Gmail setup

Gmail import reads the user's inbox over IMAP (`imap.gmail.com:993`) with a Gmail app password, so there is no Google Cloud project or OAuth client to set up. Each user creates their own app password and enters it under Settings, Gmail. It's kept in the OS secure store, never in SQLite or backups. Listeners watch Gmail labels, which IMAP exposes as folders.

To create one:

1. Turn on 2-Step Verification at https://myaccount.google.com/security. Google only offers app passwords once it's on.
2. Open https://myaccount.google.com/apppasswords, type a name such as "Pocket Pixel", and click Create.
3. Copy the 16-character password. Google shows it once. If you lose it, delete it and create a new one.
4. Check that IMAP is on in Gmail under Settings, See all settings, Forwarding and POP/IMAP. Older accounts can still have it off.
5. In the app, enter your Gmail address and the app password. Spaces in the password don't matter.

If the app passwords page says the setting isn't available, the account either uses only security keys for 2-Step Verification, is enrolled in Advanced Protection, or is a work or school account whose admin has blocked app passwords. None of those can use this flow.

An app password gives full access to the mailbox, sending included. Delete it from the same page when you stop using the app. Only Gmail is supported for now. Outlook.com and Microsoft 365 no longer accept app passwords over IMAP, so they couldn't use this flow anyway.
