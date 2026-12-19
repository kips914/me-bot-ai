package app.melbot;

/** Accepts only the fixed, metadata-only format emitted by assets/network.js. */
final class Diagnostic {
 private Diagnostic(){}
 static void network(String message){
  if(message==null||!message.startsWith("[MelbotNet] "))return;
  String safe=message.replaceAll("[\\p{Cntrl}]"," ");
  safe=safe.replaceAll("(?i)(Bearer\\s+)[^\\s,;]+","$1[REDACTED]");
  safe=safe.replaceAll("(?i)((?:password|passwd|hash|token|secret|authorization|session|cookie|api[_-]?key)\\s*[:=]\\s*)[^\\s,;]+","$1[REDACTED]");
  safe=safe.replaceAll("(?i)\\b[0-9a-f]{64}\\b","[REDACTED]");
  if(safe.length()>700)safe=safe.substring(0,700);
  android.util.Log.i("MelbotNet",safe);
 }
}
