package app.melbot;
import android.app.Activity;import android.content.*;import android.content.res.Configuration;import android.net.Uri;import android.os.Bundle;import android.webkit.*;import android.speech.RecognizerIntent;import android.speech.tts.TextToSpeech;import java.util.Locale;import java.util.HashMap;import java.util.HashSet;import java.nio.charset.StandardCharsets;import org.json.*;import android.provider.DocumentsContract;
public class Main extends Activity{
 ValueCallback<Uri[]> cb;WebView w;TextToSpeech tts; JSONArray pendingProject;
 public void onCreate(Bundle b){super.onCreate(b);w=new WebView(this);WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setMediaPlaybackRequiresUserGesture(false);
  tts=new TextToSpeech(this,new TextToSpeech.OnInitListener(){public void onInit(int i){if(i==0)tts.setLanguage(new Locale("ru"));}});
  w.addJavascriptInterface(new J(),"N");
  w.setWebChromeClient(new WebChromeClient(){public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> c,FileChooserParams p){
   if(cb!=null)cb.onReceiveValue(null);cb=c;Intent i=new Intent(Intent.ACTION_GET_CONTENT);i.setType("image/*");i.addCategory(Intent.CATEGORY_OPENABLE);try{startActivityForResult(i,1);}catch(Exception ex){cb.onReceiveValue(null);cb=null;android.widget.Toast.makeText(Main.this,"Не удалось открыть галерею",android.widget.Toast.LENGTH_SHORT).show();}return true;}});
  setContentView(w);w.loadUrl("file:///android_asset/index.html");}
 class J{
  @JavascriptInterface public void exportProject(final String data){
   if((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)==0)return;
   try{final JSONArray files=validateProject(data);runOnUiThread(()->{if(pendingProject!=null){projectResult("Сохранение уже выполняется.");return;}pendingProject=files;try{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);startActivityForResult(i,3);}catch(Exception e){pendingProject=null;projectResult("Не удалось открыть выбор папки.");}});}catch(Exception e){runOnUiThread(()->projectResult("Некорректный проект. Проверь имена и размер файлов."));}
  }
  @JavascriptInterface public boolean isTest(){return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0;}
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
  if(q==3){final JSONArray files=pendingProject;pendingProject=null;if(files!=null){if(r==RESULT_OK&&d!=null&&d.getData()!=null){final Uri tree=d.getData();new Thread(()->saveProject(tree,files)).start();}else projectResult("Сохранение отменено.");}}
  if(q==2&&r==RESULT_OK&&d!=null){String t=d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS).get(0);w.evaluateJavascript("heard("+org.json.JSONObject.quote(t)+")",null);}}
 private JSONArray validateProject(String data)throws Exception{
  if(data==null||data.length()>1200000)throw new Exception();JSONArray files=new JSONArray(data);if(files.length()<1||files.length()>50)throw new Exception();HashSet<String> paths=new HashSet<>();int total=0;
  for(int i=0;i<files.length();i++){JSONObject f=files.getJSONObject(i);Object p=f.get("path"),c=f.get("content");if(!(p instanceof String)||!(c instanceof String))throw new Exception();String path=(String)p,content=(String)c;if(path.length()>240||content.length()>100000)throw new Exception();total+=content.length();if(total>400000)throw new Exception();String[] parts=path.split("/",-1);if(parts.length>12)throw new Exception();for(String part:parts)if(part.length()==0||part.length()>100||part.equals(".")||part.equals("..")||!part.matches("[A-Za-z0-9_.-]+"))throw new Exception();for(String prev:paths)if(prev.equals(path)||prev.startsWith(path+"/")||path.startsWith(prev+"/"))throw new Exception();paths.add(path);}
  return files;
 }
 private void projectResult(String message){if(w!=null)w.evaluateJavascript("codeExportResult("+JSONObject.quote(message)+")",null);}
 private boolean hasRequestedName(Uri uri,String name){try(android.database.Cursor cursor=getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null)){return cursor!=null&&cursor.moveToFirst()&&name.equals(cursor.getString(0));}catch(Exception e){return false;}}
 private void saveProject(Uri tree,JSONArray files){
  String result;Uri root=null;try{Uri parent=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));String folder="Melcode-"+System.currentTimeMillis();root=DocumentsContract.createDocument(getContentResolver(),parent,DocumentsContract.Document.MIME_TYPE_DIR,folder);if(root==null||!hasRequestedName(root,folder))throw new Exception();HashMap<String,Uri> dirs=new HashMap<>();dirs.put("",root);
   for(int i=0;i<files.length();i++){JSONObject file=files.getJSONObject(i);String[] parts=file.getString("path").split("/");String prefix="";Uri dir=root;for(int j=0;j<parts.length-1;j++){prefix=prefix.isEmpty()?parts[j]:prefix+"/"+parts[j];Uri next=dirs.get(prefix);if(next==null){next=DocumentsContract.createDocument(getContentResolver(),dir,DocumentsContract.Document.MIME_TYPE_DIR,parts[j]);if(next==null||!hasRequestedName(next,parts[j]))throw new Exception();dirs.put(prefix,next);}dir=next;}Uri target=DocumentsContract.createDocument(getContentResolver(),dir,"application/octet-stream",parts[parts.length-1]);if(target==null||!hasRequestedName(target,parts[parts.length-1]))throw new Exception();try(java.io.OutputStream out=getContentResolver().openOutputStream(target,"w")){if(out==null)throw new Exception();out.write(file.getString("content").getBytes(StandardCharsets.UTF_8));}}
   result="Проект сохранён в новую папку "+folder+".";
  }catch(Exception e){result=root==null?"Не удалось создать папку проекта.":"Не удалось сохранить все файлы. В выбранной папке мог остаться неполный проект.";}final String message=result;runOnUiThread(()->projectResult(message));
 }
 public void onConfigurationChanged(Configuration c){super.onConfigurationChanged(c);w.evaluateJavascript("theme()",null);}
 public void onBackPressed(){w.evaluateJavascript("back()",new ValueCallback<String>(){public void onReceiveValue(String v){if(!"true".equals(v))finish();}});}
 protected void onDestroy(){tts.shutdown();super.onDestroy();}
}
