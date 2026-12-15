import { homeTranslationKeys, defaultLanguage as defaultLang } from "./ui";

// Pages live under /<lang>/ and blog posts under /blog/<lang>/<slug>/.
export function getLangFromUrl(url: URL) {
  const [, first, second] = url.pathname.split("/");
  const lang = first === "blog" ? second : first;
  if (lang in homeTranslationKeys)
    return lang as keyof typeof homeTranslationKeys;
  return defaultLang;
}

export function useTranslations(lang: keyof typeof homeTranslationKeys) {
  return function t(
    key: keyof (typeof homeTranslationKeys)[typeof defaultLang],
  ) {
    return (
      homeTranslationKeys[lang][key] || homeTranslationKeys[defaultLang][key]
    );
  };
}
