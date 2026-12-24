# HYPERMIND AI — Day 11 Language Support Matrix

**Honesty & Capabilities Notice:** HYPERMIND AI separates **verified platform infrastructure** (Unicode script/lexical detection, preference persistence, localization strings, RTL layout, moderation) from **provider-dependent LLM fluency** (which depends on configured cloud/local inference credentials).

| ISO Code | Language | Native Name | Script | Direction | Speech BCP-47 | Platform Status | Notes |
|---|---|---|---|---|---|---|---|
| `en` | English | English | Latin | `ltr` | `en-US` | `verified_script` | Full platform UI, detection, moderation & localization verified |
| `ta` | Tamil | தமிழ் | Tamil | `ltr` | `ta-IN` | `verified_script` | Unicode script detection, localized moderation, greetings & refusals verified |
| `hi` | Hindi | हिन्दी | Devanagari | `ltr` | `hi-IN` | `verified_script` | Unicode Devanagari detection, Hinglish mixed-language support & refusals verified |
| `es` | Spanish | Español | Latin | `ltr` | `es-ES` | `verified_script` | Lexical/diacritic detection & localized safety/greeting strings verified |
| `fr` | French | Français | Latin | `ltr` | `fr-FR` | `verified_script` | Lexical/diacritic detection & localized safety/greeting strings verified |
| `de` | German | Deutsch | Latin | `ltr` | `de-DE` | `verified_script` | Lexical/diacritic detection & localized safety/greeting strings verified |
| `pt` | Portuguese | Português | Latin | `ltr` | `pt-BR` | `verified_script` | Lexical/diacritic detection & localized safety/greeting strings verified |
| `ar` | Arabic | العربية | Arabic | `rtl` | `ar-SA` | `verified_script` | Right-to-left (`dir="rtl"`) UI rendering, Unicode detection & localized safety verified |
| `zh` | Chinese | 中文 | Han | `ltr` | `zh-CN` | `verified_script` | CJK Unicode detection & localized safety/greeting strings |
| `ja` | Japanese | 日本語 | Kana/Kanji | `ltr` | `ja-JP` | `verified_script` | Kana/CJK detection & localized safety/greeting strings |
| `ko` | Korean | 한국어 | Hangul | `ltr` | `ko-KR` | `verified_script` | Hangul detection & localized safety/greeting strings |
| `bn` | Bengali | বাংলা | Bengali | `ltr` | `bn-IN` | `verified_script` | Bengali Unicode detection & localized safety/greeting strings |
| `te` | Telugu | తెలుగు | Telugu | `ltr` | `te-IN` | `verified_script` | Telugu Unicode detection & localized safety/greeting strings |
| `ml` | Malayalam | മലയാളം | Malayalam | `ltr` | `ml-IN` | `verified_script` | Malayalam Unicode detection & localized safety/greeting strings |
| `kn` | Kannada | ಕನ್ನಡ | Kannada | `ltr` | `kn-IN` | `verified_script` | Kannada Unicode detection & localized safety/greeting strings |
| `mr` | Marathi | मराठी | Devanagari | `ltr` | `mr-IN` | `verified_script` | Devanagari + Marathi lexical marker disambiguation & localization |
| `ur` | Urdu | اردو | Arabic-Perso | `rtl` | `ur-PK` | `verified_script` | Right-to-left (`dir="rtl"`) UI rendering & Urdu script/lexical detection |
