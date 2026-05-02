import Vapi from "@vapi-ai/web";

let vapiInstance: Vapi | null = null;
let currentPublicKey: string | null = null;

export const getVapiClient = (publicKey: string) => {
  if (!publicKey.trim()) {
    throw new Error("Support calling is not configured right now.");
  }

  if (!vapiInstance || currentPublicKey !== publicKey) {
    vapiInstance = new Vapi(publicKey);
    currentPublicKey = publicKey;
  }

  return vapiInstance;
};

export const resetVapiClient = () => {
  if (vapiInstance) {
    vapiInstance.removeAllListeners();
  }
  vapiInstance = null;
  currentPublicKey = null;
};
