export interface LanguageOption {
  code: string;
  bcp47: string;
  name: string;
  nativeName: string;
  region: string;
  rtl?: boolean;
  uiTranslated: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', bcp47: 'en-IN', name: 'English', nativeName: 'English', region: 'Global / India', uiTranslated: true },
  { code: 'ta', bcp47: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', region: 'India / Sri Lanka / Singapore', uiTranslated: true },
  { code: 'hi', bcp47: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', region: 'India', uiTranslated: true },
  { code: 'te', bcp47: 'te-IN', name: 'Telugu', nativeName: 'తెలుగు', region: 'India', uiTranslated: true },
  { code: 'ml', bcp47: 'ml-IN', name: 'Malayalam', nativeName: 'മലയാളം', region: 'India', uiTranslated: true },
  { code: 'kn', bcp47: 'kn-IN', name: 'Kannada', nativeName: 'ಕನ್ನಡ', region: 'India', uiTranslated: true },
  { code: 'bn', bcp47: 'bn-IN', name: 'Bengali', nativeName: 'বাংলা', region: 'India / Bangladesh', uiTranslated: true },
  { code: 'mr', bcp47: 'mr-IN', name: 'Marathi', nativeName: 'मराठी', region: 'India', uiTranslated: true },
  { code: 'es', bcp47: 'es-ES', name: 'Spanish', nativeName: 'Español', region: 'International', uiTranslated: true },
  { code: 'fr', bcp47: 'fr-FR', name: 'French', nativeName: 'Français', region: 'International', uiTranslated: true },
  { code: 'ar', bcp47: 'ar-SA', name: 'Arabic', nativeName: 'العربية', region: 'International', rtl: true, uiTranslated: true },
  { code: 'gu', bcp47: 'gu-IN', name: 'Gujarati', nativeName: 'ગુજરાતી', region: 'India', uiTranslated: false },
  { code: 'pa', bcp47: 'pa-IN', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', region: 'India', uiTranslated: false },
  { code: 'or', bcp47: 'or-IN', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', region: 'India', uiTranslated: false },
  { code: 'ur', bcp47: 'ur-IN', name: 'Urdu', nativeName: 'اردو', region: 'India / Pakistan', rtl: true, uiTranslated: false },
  { code: 'de', bcp47: 'de-DE', name: 'German', nativeName: 'Deutsch', region: 'International', uiTranslated: false },
  { code: 'pt', bcp47: 'pt-BR', name: 'Portuguese', nativeName: 'Português', region: 'International', uiTranslated: false },
  { code: 'zh', bcp47: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', region: 'International', uiTranslated: false },
  { code: 'ja', bcp47: 'ja-JP', name: 'Japanese', nativeName: '日本語', region: 'International', uiTranslated: false },
];

export function getLanguageOption(code: string): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}
