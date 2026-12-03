import { createContext, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS } from '../i18n/translations.js';
import { apiFetch } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';

const LanguageContext = createContext(null);
const LANG_STORAGE_KEY = 'mk_preferred_language';

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return ['en', 'hi', 'mr'].includes(saved) ? saved : 'en';
  });

  useEffect(() => {
    if (user?.preferredLanguage && ['en', 'hi', 'mr'].includes(user.preferredLanguage)) {
      setLangState(user.preferredLanguage);
      localStorage.setItem(LANG_STORAGE_KEY, user.preferredLanguage);
    }
  }, [user?.preferredLanguage]);

  const setLang = async (nextLang) => {
    if (!['en', 'hi', 'mr'].includes(nextLang)) return;
    setLangState(nextLang);
    localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    if (user) {
      try {
        await apiFetch('/api/auth/me', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLanguage: nextLang }),
        });
      } catch {
        // Non-fatal sync error
      }
    }
  };

  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}

