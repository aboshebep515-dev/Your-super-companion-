# Local Notification Bridge

A repository-owned Capacitor Android plugin for explicitly consented, on-device notification access.

- Requests no permission automatically. The user must open Android Notification Access settings and enable the app manually.
- Captures notification title/text in a bounded in-memory queue (maximum 60 entries).
- Does not write notification content to disk, localStorage, IndexedDB, or any server.
- Does not transmit notifications or send replies.
- The queue is cleared when Android kills the app process.

This plugin is Android-only. Web builds show an explanatory unavailable state.
