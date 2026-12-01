import React from "react";
import { getLocale, setLocale, isRTL, type SupportedLocale } from "../i18n";

export interface LanguagePickerProps {
  onLanguageChange?: (locale: SupportedLocale) => void;
}

const languages: Array<{ code: SupportedLocale; label: string; nativeName: string }> = [
  { code: "ar", label: "Arabe", nativeName: "العربية" },
  { code: "fr", label: "Français", nativeName: "Français" },
  { code: "en", label: "Anglais", nativeName: "English" },
];

export function LanguagePicker({ onLanguageChange }: LanguagePickerProps) {
  const current = getLocale();
  const rtl = isRTL();

  const handleSelect = (code: SupportedLocale) => {
    setLocale(code);
    onLanguageChange?.(code);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        gap: 8,
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      {languages.map((lang) => {
        const isSelected = current === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            data-testid={`lang-btn-${lang.code}`}
            onClick={() => handleSelect(lang.code)}
            style={{
              padding: "8px 14px",
              borderRadius: 10,
              border: isSelected ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
              backgroundColor: isSelected ? "#fbf2f6" : "#ffffff",
              color: isSelected ? "#7a1a4c" : "#221319",
              fontWeight: isSelected ? 600 : 400,
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {lang.nativeName}
          </button>
        );
      })}
    </div>
  );
}
