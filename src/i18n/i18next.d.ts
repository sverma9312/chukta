import type en from "./en";

// Makes t("...") keys type-checked against the English messages.
declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}
