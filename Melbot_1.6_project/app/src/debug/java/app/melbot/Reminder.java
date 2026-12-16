package app.melbot;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.content.pm.PackageManager;
public class Reminder extends BroadcastReceiver {
 private static final long GAP=3L*24*60*60*1000;
 static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,11,new Intent(c,Reminder.class).setAction("melbot.remind"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 static void schedule(Context c){AlarmManager a=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);a.cancel(alarm(c));long last=c.getSharedPreferences("reminders",0).getLong("last",0);if(c.getSharedPreferences("reminders",0).getBoolean("enabled",false)&&last>0){long delay=Math.max(1000,last+GAP-System.currentTimeMillis());a.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,SystemClock.elapsedRealtime()+delay,alarm(c));}}
 @Override public void onReceive(Context c,Intent i){String action=i.getAction();if("melbot.visit".equals(action)){c.getSharedPreferences("reminders",0).edit().putLong("last",System.currentTimeMillis()).apply();schedule(c);return;}if("melbot.setting".equals(action)){c.getSharedPreferences("reminders",0).edit().putBoolean("enabled",i.getBooleanExtra("enabled",false)).apply();schedule(c);if(!i.getBooleanExtra("enabled",false))((NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(41);return;}if(!"melbot.remind".equals(action)||!c.getSharedPreferences("reminders",0).getBoolean("enabled",false))return;long last=c.getSharedPreferences("reminders",0).getLong("last",0);if(System.currentTimeMillis()-last<GAP){schedule(c);return;}if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED)return;NotificationManager manager=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel("melbot_reminders","Напоминания Мелбота",NotificationManager.IMPORTANCE_DEFAULT));PendingIntent open=PendingIntent.getActivity(c,41,new Intent(c,Main.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,"melbot_reminders"):new Notification.Builder(c);manager.notify(41,b.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Мелбот скучает").setContentText("Давно не общались — загляни, когда будет удобно.").setAutoCancel(true).setContentIntent(open).build());}
}
