package app.melbot;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class VoiceInputTest {
 @Test public void acceptsFirstResultAndPreservesItsWhitespace() {
  assertEquals(" Привет ", VoiceInput.firstText(Arrays.asList(" Привет ", "другой вариант")));
 }

 @Test public void rejectsMissingOrEmptyResults() {
  assertNull(VoiceInput.firstText(null));
  assertNull(VoiceInput.firstText(Collections.emptyList()));
  assertNull(VoiceInput.firstText(Arrays.asList((String) null)));
  assertNull(VoiceInput.firstText(Arrays.asList("", " ", "\n\t")));
 }
}
