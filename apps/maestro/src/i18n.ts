import { initializeGT } from "gt-i18n";

// client-runtime renders its English error text with gt-i18n's mSource, which throws until
// initializeGT runs; the connection supervisor then dies and no project ever loads.
void initializeGT({ defaultLocale: "en" });
