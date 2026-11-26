import { clearAllBooks } from './bookshelfDb';
import { clearCustomGeminiKey } from './customAiKey';
import { clearAllStudyDecks } from './studyDeckDb';
import { notifyWorkspaceRestored } from './workspaceBackup';

export const AI_CONSENT_STORAGE_KEY = 'nexuspdf_ai_consent_v1';
export const LEGAL_LANG_STORAGE_KEY = 'nexuspdf_legal_lang_v1';
export const REQUEST_AI_CONSENT_EVENT = 'omnidoc:request-ai-consent';
export const AI_CONSENT_CHANGED_EVENT = 'omnidoc:ai-consent-changed';
export const OPEN_LEGAL_MODAL_EVENT = 'omnidoc:open-legal-modal';

export type LegalModalTab = 'impressum' | 'privacy' | 'agb';
export type LegalLanguage = 'de' | 'en';

export interface AiConsentRecord {
  accepted: boolean;
  confirmedAdult18Plus: boolean;
  acceptedAt: number;
  version: number;
}

export function getAiConsentRecord(): AiConsentRecord | null {
  try {
    const raw = localStorage.getItem(AI_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AiConsentRecord>;
    if (parsed && parsed.accepted === true && parsed.confirmedAdult18Plus === true) {
      return {
        accepted: true,
        confirmedAdult18Plus: true,
        acceptedAt: Number(parsed.acceptedAt) || Date.now(),
        version: Number(parsed.version) || 1,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasAiConsent(): boolean {
  return Boolean(getAiConsentRecord()?.accepted);
}

export function grantAiConsent(): AiConsentRecord {
  const record: AiConsentRecord = {
    accepted: true,
    confirmedAdult18Plus: true,
    acceptedAt: Date.now(),
    version: 1,
  };
  try {
    localStorage.setItem(AI_CONSENT_STORAGE_KEY, JSON.stringify(record));
    window.dispatchEvent(new CustomEvent(AI_CONSENT_CHANGED_EVENT, { detail: record }));
  } catch {
    // Ignore private-mode storage restrictions
  }
  return record;
}

export function revokeAiConsent(): void {
  try {
    localStorage.removeItem(AI_CONSENT_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(AI_CONSENT_CHANGED_EVENT, { detail: null }));
  } catch {
    // Ignore storage issues
  }
}

export function getSavedLegalLanguage(): LegalLanguage {
  try {
    const val = localStorage.getItem(LEGAL_LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'de';
  } catch {
    return 'de';
  }
}

export function saveLegalLanguage(lang: LegalLanguage): void {
  try {
    localStorage.setItem(LEGAL_LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore
  }
}

export function openLegalModal(tab: LegalModalTab, lang?: LegalLanguage): void {
  window.dispatchEvent(
    new CustomEvent(OPEN_LEGAL_MODAL_EVENT, {
      detail: { tab, lang },
    })
  );
}

export function ensureAiConsent(featureName?: string): Promise<boolean> {
  if (hasAiConsent()) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const safeResolve = (accepted: boolean) => {
      if (settled) return;
      settled = true;
      resolve(accepted);
    };
    window.dispatchEvent(
      new CustomEvent(REQUEST_AI_CONSENT_EVENT, {
        detail: {
          featureName: featureName || 'AI Document Processing',
          resolve: safeResolve,
        },
      })
    );
  });
}

export async function deleteAllLocalBrowserData(): Promise<{
  clearedLocalStorageKeys: number;
}> {
  let clearedLocalStorageKeys = 0;
  try {
    await clearAllBooks();
  } catch {
    // Continue wiping remaining stores
  }
  try {
    await clearAllStudyDecks();
  } catch {
    // Continue wiping remaining stores
  }
  try {
    clearCustomGeminiKey();
  } catch {
    // Ignore
  }
  try {
    clearedLocalStorageKeys = localStorage.length;
    localStorage.clear();
  } catch {
    // Ignore
  }
  try {
    sessionStorage.clear();
  } catch {
    // Ignore
  }
  window.dispatchEvent(new CustomEvent(AI_CONSENT_CHANGED_EVENT, { detail: null }));
  notifyWorkspaceRestored();
  return { clearedLocalStorageKeys };
}
