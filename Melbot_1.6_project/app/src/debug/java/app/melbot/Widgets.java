package app.melbot;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class Widgets extends AppWidgetProvider {
 public static class Small extends Widgets {} public static class Medium extends Widgets {} public static class Wide extends Widgets {} public static class Tall extends Widgets {} public static class Large extends Widgets {}
 @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){for(int id:ids) update(c,m,id);}
 static void update(Context c,AppWidgetManager m,int id){
  RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.melbot_widget);
  String text=c.getSharedPreferences("widget",0).getString("reply","Спроси меня…");
  v.setTextViewText(R.id.widget_text,text);String reaction=c.getSharedPreferences("widget",0).getString("reaction","neutral");v.setImageViewResource(R.id.widget_reaction,"sad".equals(reaction)?R.drawable.reaction_sad:"happy".equals(reaction)?R.drawable.reaction_happy:R.drawable.reaction_neutral);Intent i=new Intent(c,WidgetActivity.class);i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,id);
  PendingIntent p=PendingIntent.getActivity(c,id,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);v.setOnClickPendingIntent(R.id.widget_root,p);m.updateAppWidget(id,v);
 }
 static void updateAll(Context c){AppWidgetManager m=AppWidgetManager.getInstance(c);for(Class<?> type:new Class<?>[]{Small.class,Medium.class,Wide.class,Tall.class,Large.class})for(int id:m.getAppWidgetIds(new ComponentName(c,type)))update(c,m,id);}
}
