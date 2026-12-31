package app.melbot;
import android.app.Activity;import android.content.*;import android.content.res.Configuration;import android.net.Uri;import android.os.Bundle;import android.webkit.*;import android.speech.RecognizerIntent;import android.speech.tts.TextToSpeech;import java.util.Locale;
public class Main extends Activity{
 ValueCallback<Uri[]> cb;WebView w;TextToSpeech tts;
 public void onCreate(Bundle b){super.onCreate(b);w=new WebView(this);WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setMediaPlaybackRequiresUserGesture(false);
  tts=new TextToSpeech(this,new TextToSpeech.OnInitListener(){public void onInit(int i){if(i==0)tts.setLanguage(new Locale("ru"));}});
  w.addJavascriptInterface(new J(),"N");
  w.setWebChromeClient(new WebChromeClient(){public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> c,FileChooserParams p){
   if(cb!=null)cb.onReceiveValue(null);cb=c;Intent i=new Intent(Intent.ACTION_GET_CONTENT);i.setType("image/*");i.addCategory(Intent.CATEGORY_OPENABLE);try{startActivityForResult(i,1);}catch(Exception ex){cb.onReceiveValue(null);cb=null;android.widget.Toast.makeText(Main.this,"Не удалось открыть галерею",android.widget.Toast.LENGTH_SHORT).show();}return true;}});
  setContentView(w);w.loadUrl("file:///android_asset/index.html");}
 class J{
  @JavascriptInterface public boolean isTest(){return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0;}
  @JavascriptInterface public void networkDiagnostic(String message){Diagnostic.network(message);}
  private boolean testBuild(){return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0;}
  private void reminder(String action,boolean enabled){if(!testBuild())return;try{Intent i=new Intent();i.setClassName(getPackageName(),"app.melbot.Reminder");i.setAction(action);i.putExtra("enabled",enabled);sendBroadcast(i);}catch(Exception ignored){}}
  @JavascriptInterface public boolean remindersEnabled(){return testBuild()&&getSharedPreferences("reminders",0).getBoolean("enabled",false);}
  @JavascriptInterface public void reminderVisit(){reminder("melbot.visit",false);}
  @JavascriptInterface public void setReminders(boolean enabled){if(!testBuild())return;reminder("melbot.setting",enabled);if(enabled&&android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED)runOnUiThread(()->requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},19));}
  @JavascriptInterface public boolean dark(){return (getResources().getConfiguration().uiMode&48)==32;}
  @JavascriptInterface public String appVersion(){try{String v=getPackageManager().getPackageInfo(getPackageName(),0).versionName;return v==null?"":v;}catch(Exception e){return "";}}
  @JavascriptInterface public void bar(final String c){runOnUiThread(new Runnable(){public void run(){int x=android.graphics.Color.parseColor(c);getWindow().setStatusBarColor(x);getWindow().setNavigationBarColor(x);getWindow().getDecorView().setSystemUiVisibility(c.equals("#ffffff")?8192|16:0);}});}
  @JavascriptInterface public void openLink(String url){try{Uri uri=Uri.parse(url);if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null)return;Intent i=new Intent(Intent.ACTION_VIEW,uri);startActivity(i);}catch(Exception ignored){}}
  @JavascriptInterface public void copy(String t){((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("m",t));}
  @JavascriptInterface public void say(String t){if(t.length()==0)tts.stop();else{tts.setPitch(0.9f);tts.setSpeechRate(1.2f);tts.speak(t.replaceAll("[\\p{So}\\p{Cs}*]",""),0,null,"m");}}
  @JavascriptInterface public void voice(){runOnUiThread(new Runnable(){public void run(){try{Intent i=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);i.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"ru-RU");i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,"free_form");startActivityForResult(i,2);}catch(Exception e){w.evaluateJavascript("toast('Голосовой ввод недоступен')",null);}}});}
 }
 protected void onActivityResult(int q,int r,Intent d){
  if(q==1&&cb!=null){cb.onReceiveValue(r==RESULT_OK&&d!=null&&d.getData()!=null?new Uri[]{d.getData()}:null);cb=null;}
  if(q==2&&r==RESULT_OK&&d!=null){String t=VoiceInput.firstText(d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS));if(t!=null){w.evaluateJavascript("heard("+org.json.JSONObject.quote(t)+")",null);}else{w.evaluateJavascript("toast('Голос не распознан. Попробуй ещё раз')",null);}}}
 public void onConfigurationChanged(Configuration c){super.onConfigurationChanged(c);w.evaluateJavascript("theme()",null);}
 public void onBackPressed(){w.evaluateJavascript("back()",new ValueCallback<String>(){public void onReceiveValue(String v){if(!"true".equals(v))finish();}});}
 protected void onDestroy(){tts.shutdown();super.onDestroy();}
}
