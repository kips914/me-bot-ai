package app.melbot;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebSettings;
import android.view.WindowManager;
public class WidgetActivity extends Activity {
 private WebView web;
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.WRAP_CONTENT);web=new WebView(this);WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowUniversalAccessFromFileURLs(true);web.addJavascriptInterface(new Bridge(),"Widget");sendBroadcast(new android.content.Intent(this,Reminder.class).setAction("melbot.visit"));setContentView(web);web.loadUrl("file:///android_asset/widget.html");}
 class Bridge {
  @JavascriptInterface public void complete(String reply,String reaction){getSharedPreferences("widget",0).edit().putString("reply",reply.substring(0,Math.min(reply.length(),250))).putString("reaction",reaction).apply();Widgets.updateAll(WidgetActivity.this);}
  @JavascriptInterface public void close(){runOnUiThread(()->finish());}
  @JavascriptInterface public void networkDiagnostic(String message){Diagnostic.network(message);}
 }
 @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
