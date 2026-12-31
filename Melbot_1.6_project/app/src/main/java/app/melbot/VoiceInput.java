package app.melbot;

import java.util.List;

/** Selects speech text without assuming that the recognizer returned a result. */
final class VoiceInput {
 private VoiceInput() {}

 static String firstText(List<String> results) {
  if (results == null || results.isEmpty()) return null;
  String text = results.get(0);
  return text == null || text.trim().isEmpty() ? null : text;
 }
}
