export const APP_CONFIG = {
  name: "رفيقك الخارق",
  version: "1.0.0",
  language: "ar",
  direction: "rtl",

  memory: {
    mode: "selective",
    saveOnlyWithPermission: true
  },

  permissions: {
    mode: "sensitive",
    requireApprovalFor: [
      "publish",
      "send",
      "delete",
      "external_action",
      "sensitive_change"
    ]
  },

  voice: {
    enabled: false,
    speechToText: true,
    textToSpeech: false
  },

  privacy: {
    shareDataWithoutPermission: false,
    storeSecretsInLocalStorage: false
  },

  safety: {
    emergencyStop: true,
    verifyBeforeCompletion: true,
    saveProjectCheckpoint: true
  }
};

export default APP_CONFIG;
