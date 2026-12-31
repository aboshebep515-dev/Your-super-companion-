package com.supercompanion.notifications;

import android.app.Notification;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.os.Bundle;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class CompanionNotificationListener extends NotificationListenerService {
    private static final int MAX_ITEMS = 60;
    private static final ArrayDeque<NotificationItem> ITEMS = new ArrayDeque<>();

    public static synchronized void add(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;
        CharSequence titleValue = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textValue = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (textValue == null) textValue = extras.getCharSequence(Notification.EXTRA_TEXT);
        String title = titleValue == null ? "" : titleValue.toString();
        String text = textValue == null ? "" : textValue.toString();
        if (title.isEmpty() && text.isEmpty()) return;
        ITEMS.addFirst(new NotificationItem(sbn.getPackageName(), title, text, sbn.getPostTime()));
        while (ITEMS.size() > MAX_ITEMS) ITEMS.removeLast();
    }

    public static synchronized void clear() { ITEMS.clear(); }

    public static synchronized List<NotificationItem> snapshot() {
        return Collections.unmodifiableList(new ArrayList<>(ITEMS));
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        add(sbn);
    }

    public static final class NotificationItem {
        public final String packageName;
        public final String title;
        public final String text;
        public final long postedAt;

        NotificationItem(String packageName, String title, String text, long postedAt) {
            this.packageName = packageName == null ? "" : packageName;
            this.title = title;
            this.text = text;
            this.postedAt = postedAt;
        }
    }
}
