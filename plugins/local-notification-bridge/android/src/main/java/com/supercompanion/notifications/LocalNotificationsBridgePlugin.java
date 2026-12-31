package com.supercompanion.notifications;

import android.content.Intent;
import android.provider.Settings;
import android.text.TextUtils;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import org.json.JSONException;

@CapacitorPlugin(name = "LocalNotificationsBridge")
public class LocalNotificationsBridgePlugin extends Plugin {
    @PluginMethod
    public void hasAccess(PluginCall call) {
        String enabled = Settings.Secure.getString(
            getContext().getContentResolver(),
            "enabled_notification_listeners"
        );
        String own = getContext().getPackageName();
        boolean granted = false;
        if (!TextUtils.isEmpty(enabled)) {
            for (String component : enabled.split(":")) {
                if (component.startsWith(own + "/")) {
                    granted = true;
                    break;
                }
            }
        }
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("تعذر فتح إعدادات الوصول إلى الإشعارات.", error);
        }
    }

    @PluginMethod
    public void clearRecent(PluginCall call) {
        CompanionNotificationListener.clear();
        call.resolve();
    }

    @PluginMethod
    public void getRecent(PluginCall call) {
        JSArray items = new JSArray();
        for (CompanionNotificationListener.NotificationItem item : CompanionNotificationListener.snapshot()) {
            JSObject row = new JSObject();
            row.put("packageName", item.packageName);
            row.put("title", item.title);
            row.put("text", item.text);
            row.put("postedAt", item.postedAt);
            items.put(row);
        }
        JSObject result = new JSObject();
        result.put("notifications", items);
        call.resolve(result);
    }
}
