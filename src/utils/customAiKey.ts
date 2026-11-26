export const CUSTOM_GEMINI_KEY_STORAGE = 'omnidoc_custom_gemini_key_v1';
export const CUSTOM_GEMINI_KEY_CHANGED_EVENT = 'omnidoc:custom-key-changed';

export function getCustomGeminiKey(): string {
  try {
    return (localStorage.getItem(CUSTOM_GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setCustomGeminiKey(rawKey: string): void {
  const cleaned = rawKey.trim();
  if (!cleaned) {
    clearCustomGeminiKey();
    return;
  }
  localStorage.setItem(CUSTOM_GEMINI_KEY_STORAGE, cleaned);
  window.dispatchEvent(new CustomEvent(CUSTOM_GEMINI_KEY_CHANGED_EVENT));
}

export function clearCustomGeminiKey(): void {
  localStorage.removeItem(CUSTOM_GEMINI_KEY_STORAGE);
  window.dispatchEvent(new CustomEvent(CUSTOM_GEMINI_KEY_CHANGED_EVENT));
}

export function getAiRequestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const customKey = getCustomGeminiKey();
  if (customKey) {
    headers['X-Custom-Gemini-Key'] = customKey;
  }
  return headers;
}
